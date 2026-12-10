// ================================================
// server/sala.js
// A Sala é o "autoritativo" do multiplayer: o único lugar que decide o
// preço real das entidades e o saldo real de cada jogador. Os clientes
// nunca calculam nada sozinhos — só mandam a intenção (`comprar`, `vender`,
// `avancarDia`) e recebem de volta o estado já resolvido.
//
// Importa `simulacao.js` e `data.js` da raiz do projeto sem nenhuma
// adaptação — são módulos puros (sem `document`/`window`/Audio), prontos
// pra rodar tanto no navegador quanto aqui no Node. Essa reutilização é o
// que evita reescrever o motor de preços quando a Fase 2 (nuvem) chegar:
// só o transporte muda, a Sala e o motor continuam os mesmos.
// ================================================
import { acoesData } from '../data.js';
import { criarAcoesSala, atualizarPrecosSala } from '../simulacao.js';
import { on } from '../events.js';
import { patrimonioJogador } from '../progressao.js';
import { comprarTitulo as comprarTituloPuro, maturarTitulos } from '../titulos.js';
import { processarJulgamentoCiclo, aplicarEscolhaPacto } from '../julgamento.js';
import { contratarCrime as contratarCrimePuro } from '../sindicato.js';
import { executarLigacao as executarLigacaoPuro } from '../suplicas.js';
import { consultarAnjo as consultarAnjoPuro, consultarDemonio as consultarDemonioPuro } from '../intel.js';

const SALDO_INICIAL = 500;
const MAX_JOGADORES = 6;
const TAMANHO_LOG = 50;
const META_INICIAL = 300;
const OPS_INICIAL = 5;
const DIAS_POR_CICLO = 10;

export class Sala {
  constructor(codigo) {
    this.codigo = codigo;
    this.acoes = criarAcoesSala(acoesData);
    this.dia = 1;
    this.diasPorCiclo = DIAS_POR_CICLO;
    this.quinzena = 1;
    this.jogadores = new Map(); // id -> { nome, saldo, carteira, precoMedio, karma, upgrades, ... }
    this.hostId = null;
    this.log = [];
    this._capturandoNoticias = false;

    // atualizarPrecosSala() (via atualizarHistorico, em simulacao.js) emite
    // 'news:add' com texto já pronto num idioma fixo (não tem como saber o
    // idioma de cada jogador aqui no servidor) — ignoramos esse texto de
    // propósito e registramos só o evento estrutural equivalente
    // (mercado_flutuou), que o cliente de cada jogador traduz sozinho.
    on('news:add', (payload) => {
      // atualizarPrecosSala (a versão multiplayer, sem dízimo/suspensão) só
      // emite esse evento com a própria ticker como tag — ver
      // simulacao.js:atualizarHistorico.
      if (this._capturandoNoticias) this._registrar('mercado_flutuou', { ticker: payload.tag });
    });

    this._registrar('sistema_sala_criada', {});
  }

  // `params` nunca é texto pronto — é sempre {codigo, params} language-
  // -neutro. Quem traduz é o cliente de cada jogador (ver
  // eventosMultiplayer.js), usando o próprio `t()` local. O servidor não
  // sabe (nem deveria saber) em que idioma cada jogador está.
  _registrar(codigo, params = {}) {
    this.log.unshift({ codigo, params, ts: Date.now() });
    if (this.log.length > TAMANHO_LOG) this.log.length = TAMANHO_LOG;
  }

  adicionarJogador(id, nomeSolicitado) {
    if (this.jogadores.size >= MAX_JOGADORES) return { erro: 'sala_cheia' };

    const nome = (nomeSolicitado || '').trim().slice(0, 24) || `Condenado ${this.jogadores.size + 1}`;
    const carteira = {};
    const precoMedio = {};
    this.acoes.forEach(a => { carteira[a.ticker] = 0; precoMedio[a.ticker] = 0; });

    this.jogadores.set(id, {
      nome, saldo: SALDO_INICIAL, carteira, precoMedio,
      karma: 0,
      upgrades: [],
      contagemSinergias: {},
      bonusSinergias: {},
      titulos: [],
      opsBase: OPS_INICIAL,
      opsRestantes: OPS_INICIAL,
      metaBase: META_INICIAL,
      meta: META_INICIAL,
      desempenhoUltimoCiclo: 0,
      rankUltimoCiclo: null,
      historicoRanksRun: [],
      ofertaPactos: null,
      eliminado: false,
      pronto: false,
      suspeita: 0,
      usouMilagreGarantido: false,
    });
    if (!this.hostId) this.hostId = id;

    this._registrar('sistema_entrou', { nome });
    return { ok: true };
  }

  removerJogador(id) {
    const jogador = this.jogadores.get(id);
    if (!jogador) return;
    this.jogadores.delete(id);
    this._registrar('sistema_saiu', { nome: jogador.nome });

    if (this.hostId === id) {
      this.hostId = this.jogadores.keys().next().value || null;
      if (this.hostId) this._registrar('sistema_novo_host', { nome: this.jogadores.get(this.hostId).nome });
    }
  }

  comprar(id, ticker, qtdBruta) {
    const jogador = this.jogadores.get(id);
    const acao = this.acoes.find(a => a.ticker === ticker);
    if (!jogador) return { erro: 'nao_esta_na_sala' };
    if (jogador.eliminado) return { erro: 'eliminado_apenas_observa' };
    if (!acao) return { erro: 'entidade_desconhecida' };

    const qtd = Math.max(1, Math.floor(Number(qtdBruta)) || 1);
    if (qtd > acao.disponivel) return { erro: 'vasos_insuficientes' };

    const custoTotal = +(acao.preco * qtd).toFixed(2);
    if (jogador.saldo < custoTotal) return { erro: 'almas_insuficientes' };

    const qtyAtual = jogador.carteira[ticker] || 0;
    const pmAtual = jogador.precoMedio[ticker] || 0;
    const novoPM = ((qtyAtual * pmAtual) + (qtd * acao.preco)) / (qtyAtual + qtd);

    jogador.saldo = +(jogador.saldo - custoTotal).toFixed(2);
    jogador.carteira[ticker] = qtyAtual + qtd;
    jogador.precoMedio[ticker] = novoPM;
    acao.disponivel -= qtd;
    acao.calorSala = (acao.calorSala || 0) + (qtd / acao.supplyTotal);

    this._registrar('invocacao', { nome: jogador.nome, qtd, ticker, preco: acao.preco });
    return { ok: true };
  }

  vender(id, ticker, qtdBruta) {
    const jogador = this.jogadores.get(id);
    const acao = this.acoes.find(a => a.ticker === ticker);
    if (!jogador) return { erro: 'nao_esta_na_sala' };
    if (jogador.eliminado) return { erro: 'eliminado_apenas_observa' };
    if (!acao) return { erro: 'entidade_desconhecida' };

    const qtd = Math.max(1, Math.floor(Number(qtdBruta)) || 1);
    const posse = jogador.carteira[ticker] || 0;
    if (posse < qtd) return { erro: 'nao_possui_quantidade' };

    const total = +(acao.preco * qtd).toFixed(2);
    jogador.saldo = +(jogador.saldo + total).toFixed(2);
    jogador.carteira[ticker] = posse - qtd;
    if (jogador.carteira[ticker] === 0) jogador.precoMedio[ticker] = 0;
    acao.disponivel += qtd;
    acao.calorSala = (acao.calorSala || 0) - (qtd / acao.supplyTotal);

    this._registrar('banimento', { nome: jogador.nome, qtd, ticker, preco: acao.preco });
    return { ok: true };
  }

  comprarTitulo(id, tipoId, valorFace) {
    const jogador = this.jogadores.get(id);
    if (!jogador) return { erro: 'nao_esta_na_sala' };
    if (jogador.eliminado) return { erro: 'eliminado_apenas_observa' };
    const resultado = comprarTituloPuro(jogador, tipoId, valorFace, this.quinzena);
    if (resultado.erro) return resultado;
    this._registrar('titulo_alocado', { nome: jogador.nome, valorFace, tipoId });
    return resultado;
  }

  escolherPacto(id, upgradeId) {
    const jogador = this.jogadores.get(id);
    if (!jogador) return { erro: 'nao_esta_na_sala' };
    const resultado = aplicarEscolhaPacto(jogador, upgradeId);
    if (resultado.erro) return resultado;
    if (upgradeId === 'DINHEIRO') this._registrar('pacto_escolhido_dinheiro', { nome: jogador.nome });
    else this._registrar('pacto_escolhido_upgrade', { nome: jogador.nome, upgradeId });
    return resultado;
  }

  contratarCrime(id, ticker, idCrime) {
    const jogador = this.jogadores.get(id);
    if (!jogador) return { erro: 'nao_esta_na_sala' };
    if (jogador.eliminado) return { erro: 'eliminado_apenas_observa' };
    const acao = this.acoes.find(a => a.ticker === ticker);
    const resultado = contratarCrimePuro(jogador, acao, idCrime);
    if (resultado.erro) return resultado;
    this._registrar(resultado.codigo, { nome: jogador.nome, ...resultado.params });
    return resultado;
  }

  executarLigacao(id, ticker, milagreId) {
    const jogador = this.jogadores.get(id);
    if (!jogador) return { erro: 'nao_esta_na_sala' };
    if (jogador.eliminado) return { erro: 'eliminado_apenas_observa' };
    const acao = this.acoes.find(a => a.ticker === ticker);
    const resultado = executarLigacaoPuro(jogador, acao, milagreId);
    if (resultado.erro) return resultado;
    resultado.eventos.forEach(ev => this._registrar(ev.codigo, { nome: jogador.nome, ...ev.params }));
    return resultado;
  }

  // Intel (Anjo/Demônio) devolve a informação só na resposta direta pra
  // quem perguntou (ver server.js) — não fica gravada na sala nem entra no
  // broadcast geral, então não vaza pra quem não pagou por ela.
  consultarAnjo(id, ticker) {
    const jogador = this.jogadores.get(id);
    if (!jogador) return { erro: 'nao_esta_na_sala' };
    if (jogador.eliminado) return { erro: 'eliminado_apenas_observa' };
    const acao = this.acoes.find(a => a.ticker === ticker);
    return consultarAnjoPuro(jogador, acao);
  }

  consultarDemonio(id, ticker, propina) {
    const jogador = this.jogadores.get(id);
    if (!jogador) return { erro: 'nao_esta_na_sala' };
    if (jogador.eliminado) return { erro: 'eliminado_apenas_observa' };
    const acao = this.acoes.find(a => a.ticker === ticker);
    const resultado = consultarDemonioPuro(jogador, acao, propina);
    if (resultado.ok && resultado.traicao) this._registrar('demonio_traicao', { nome: jogador.nome, ...resultado.params });
    return resultado;
  }

  // Julgamento: roda pra todo jogador ativo quando a rotação cruza o limite
  // do ciclo (mesmo ponto onde o single-player mostra o card de Rank). Quem
  // não bate a própria Meta é só marcado `eliminado` — a sala continua pros
  // outros, ninguém é expulso nem o servidor trava.
  _processarJulgamento() {
    // Captura o ciclo que ACABOU DE SER CONCLUÍDO antes de incrementar —
    // processarJulgamentoCiclo (histórico de rank + oferta de pactos) e
    // maturarTitulos precisam concordar sobre qual ciclo é esse. Antes,
    // maturarTitulos usava `this.quinzena - 1` (corrigindo o incremento) mas
    // processarJulgamentoCiclo usava `this.quinzena` já incrementado — o
    // histórico de rank registrava o ciclo errado (1 à frente) e a oferta de
    // dinheiro da loja saía ~20% inflada (escala com quinzenaAtual).
    const cicloConcluido = this.quinzena;
    this.quinzena++;
    for (const jogador of this.jogadores.values()) {
      if (jogador.eliminado) continue;
      const eventosTitulos = maturarTitulos(jogador, cicloConcluido);
      eventosTitulos.forEach(e => this._registrar(e.codigo, { nome: jogador.nome, ...e.params }));

      const patrimonio = patrimonioJogador(jogador, this);
      if (patrimonio >= jogador.meta) {
        const resultado = processarJulgamentoCiclo(jogador, patrimonio, cicloConcluido);
        this._registrar('rank_batido', { nome: jogador.nome, rankLetra: resultado.rank.letra, desempenhoPct: resultado.desempenhoPct, ...resultado.recompensas });
      } else {
        jogador.eliminado = true;
        this._registrar('morte_eliminado', { nome: jogador.nome, meta: jogador.meta, patrimonio });
      }
    }
    this.dia = 1;
  }

  // Núcleo do avanço de rotação — sem checagem de host de propósito. A sala
  // não depende mais de uma única conexão pra decidir quando o dia passa:
  // isso evita o problema de um host "fantasma" (aba fechada sem clicar em
  // Sair) travar a sala pra sempre. Ver marcarPronto() pro fluxo normal
  // (todo mundo pronto) e avancarDia() pro botão de forçar manualmente.
  _avancarRotacao() {
    this._capturandoNoticias = true;
    atualizarPrecosSala(this.acoes);
    this._capturandoNoticias = false;

    if (this.dia < this.diasPorCiclo) {
      this.dia++;
      this._registrar('rotacao', { dia: this.dia });
    } else {
      this._processarJulgamento();
      this._registrar('julgamento_inicio', { quinzena: this.quinzena });
    }
  }

  // Botão de emergência: qualquer jogador pode forçar a rotação a avançar,
  // sem esperar todo mundo ficar pronto (útil se alguém travou/ficou
  // fantasma na sala). Não depende de host.
  avancarDia() {
    this._avancarRotacao();
    this.jogadores.forEach(j => { j.pronto = false; });
    return { ok: true };
  }

  // Alterna o "pronto" do jogador. Quando todo mundo ainda ativo (não
  // eliminado) está pronto, a rotação avança sozinha e o "pronto" de todos
  // é resetado pro próximo round.
  marcarPronto(id) {
    const jogador = this.jogadores.get(id);
    if (!jogador) return { erro: 'nao_esta_na_sala' };
    jogador.pronto = !jogador.pronto;
    this._registrar(jogador.pronto ? 'sistema_pronto' : 'sistema_aguardando', { nome: jogador.nome });

    const ativos = [...this.jogadores.values()].filter(j => !j.eliminado);
    const todosProntos = ativos.length > 0 && ativos.every(j => j.pronto);
    if (todosProntos) {
      this._avancarRotacao();
      this.jogadores.forEach(j => { j.pronto = false; });
    }
    return { ok: true, avancou: todosProntos };
  }

  // Formato enviado pra todo mundo a cada mudança. Simples e completo de
  // propósito (sem diff incremental) — o tamanho da sala é pequeno o
  // suficiente pra isso não ser um problema numa rede local.
  paraEstadoPublico() {
    return {
      codigo: this.codigo,
      dia: this.dia,
      diasPorCiclo: this.diasPorCiclo,
      quinzena: this.quinzena,
      hostId: this.hostId,
      acoes: this.acoes.map(a => ({
        ticker: a.ticker,
        nome: a.nome,
        cor: a.cor,
        desc: a.desc,
        preco: a.preco,
        precoBase: a.precoBase,
        historico: a.historico,
        estadoMercado: a.estadoMercado,
        disponivel: a.disponivel,
        supplyTotal: a.supplyTotal,
      })),
      jogadores: Array.from(this.jogadores.entries()).map(([id, j]) => ({
        id,
        nome: j.nome,
        saldo: j.saldo,
        carteira: j.carteira,
        precoMedio: j.precoMedio,
        karma: j.karma,
        upgrades: j.upgrades,
        contagemSinergias: j.contagemSinergias,
        titulos: j.titulos,
        opsRestantes: j.opsRestantes,
        metaBase: j.metaBase,
        meta: j.meta,
        desempenhoUltimoCiclo: j.desempenhoUltimoCiclo,
        rankUltimoCiclo: j.rankUltimoCiclo,
        historicoRanksRun: j.historicoRanksRun,
        ofertaPactos: j.ofertaPactos,
        eliminado: j.eliminado,
        pronto: j.pronto,
        suspeita: j.suspeita,
      })),
      log: this.log.slice(0, 20),
    };
  }
}
