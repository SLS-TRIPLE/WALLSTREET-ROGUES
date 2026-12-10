// ================================================
// supabase/functions/_shared/sala-online-logica.js
// Lógica autoritativa da Sala Online (Fase 2) — adaptada de server/sala.js
// (Fase 1) pro modelo STATELESS das Edge Functions: aqui não existe uma
// instância de classe vivendo na memória entre requisições. Cada chamada
// recebe o `estadoSala` atual (lido de uma linha do Postgres pelo
// index.ts), aplica a ação, e devolve o mesmo objeto já mutado — quem
// chamou é responsável por gravar de volta no banco.
//
// Reaproveita simulacao.js (sincronizado da raiz do projeto por
// scripts/sync-edge-functions.mjs) pra tudo que é regra de mercado — só a
// orquestração de "quem tem o quê" muda em relação à Fase 1.
//
// `estadoSala.jogadores` é um ARRAY (não um Map, nem um objeto por id):
// isso é proposital. O Supabase Realtime transmite a coluna `estado` da
// linha exatamente como ela está gravada, então a forma armazenada e a
// forma que o cliente recebe via Realtime precisam ser a MESMA — um Map
// não sobrevive a JSON.stringify, e um objeto-por-id obrigaria o cliente a
// entender dois formatos diferentes (um na resposta do 'entrar', outro nas
// atualizações via Realtime). Um array único evita essa divergência.
// ================================================
import { criarAcoesSala, atualizarPrecosSala } from './simulacao.js';
import { acoesData } from './data.js';
import { patrimonioJogador } from './progressao.js';
import { comprarTitulo as comprarTituloPuro, maturarTitulos } from './titulos.js';
import { processarJulgamentoCiclo, aplicarEscolhaPacto } from './julgamento.js';
import { tocarAtividade, estaPresente } from './presenca.js';
import { contratarCrime as contratarCrimePuro } from './sindicato.js';
import { executarLigacao as executarLigacaoPuro } from './suplicas.js';
import { consultarAnjo as consultarAnjoPuro, consultarDemonio as consultarDemonioPuro } from './intel.js';

const SALDO_INICIAL = 500;
const MAX_JOGADORES = 6;
const TAMANHO_LOG = 30;
const META_INICIAL = 300;
const OPS_INICIAL = 5;
const DIAS_POR_CICLO = 10;
const CARACTERES_CODIGO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sem O/0/I/1 (evita confusão ao ler em voz alta)

export function gerarCodigo(tamanho = 5) {
  let codigo = '';
  for (let i = 0; i < tamanho; i++) {
    codigo += CARACTERES_CODIGO[Math.floor(Math.random() * CARACTERES_CODIGO.length)];
  }
  return codigo;
}

export function criarEstadoSalaOnline() {
  return {
    dia: 1,
    diasPorCiclo: DIAS_POR_CICLO,
    quinzena: 1,
    hostId: null,
    acoes: criarAcoesSala(acoesData),
    jogadores: [], // [{ id, nome, saldo, carteira, precoMedio, karma, upgrades, ... }]
    log: [],
  };
}

// `params` nunca é texto pronto — é sempre {codigo, params} language-
// -neutro. Quem traduz é o cliente de cada jogador (ver eventosMultiplayer.js
// no lado do navegador), usando o próprio `t()` local. A Edge Function não
// sabe (nem deveria saber) em que idioma cada jogador está.
function registrar(estadoSala, codigo, params = {}) {
  estadoSala.log.unshift({ codigo, params, ts: Date.now() });
  if (estadoSala.log.length > TAMANHO_LOG) estadoSala.log.length = TAMANHO_LOG;
}
// (Diferente do Local/server/sala.js, esta versão não captura os eventos
// 'news:add' de flutuação de preço pro log — cada requisição aqui é uma
// invocação isolada e potencialmente concorrente com outras no mesmo
// isolate, então um listener global de módulo pra isso seria uma fonte
// real de corrida entre salas diferentes. Não existia antes, não é uma
// regressão.)

function acharJogador(estadoSala, id) {
  return estadoSala.jogadores.find((j) => j.id === id);
}

export function adicionarJogador(estadoSala, id, nomeSolicitado) {
  if (estadoSala.jogadores.length >= MAX_JOGADORES) {
    return { erro: 'sala_cheia' };
  }

  const nome = (nomeSolicitado || '').trim().slice(0, 24) || `Condenado ${estadoSala.jogadores.length + 1}`;
  const carteira = {};
  const precoMedio = {};
  estadoSala.acoes.forEach((a) => { carteira[a.ticker] = 0; precoMedio[a.ticker] = 0; });

  estadoSala.jogadores.push({
    id, nome, saldo: SALDO_INICIAL, carteira, precoMedio,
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
    ultimaAtividade: Date.now(),
    suspeita: 0,
    usouMilagreGarantido: false,
  });
  if (!estadoSala.hostId) estadoSala.hostId = id;

  registrar(estadoSala, 'sistema_entrou', { nome });
  return { ok: true };
}

export function removerJogador(estadoSala, id) {
  const indice = estadoSala.jogadores.findIndex((j) => j.id === id);
  if (indice === -1) return;
  const [jogador] = estadoSala.jogadores.splice(indice, 1);
  registrar(estadoSala, 'sistema_saiu', { nome: jogador.nome });

  if (estadoSala.hostId === id) {
    estadoSala.hostId = estadoSala.jogadores[0]?.id || null;
    if (estadoSala.hostId) registrar(estadoSala, 'sistema_novo_host', { nome: acharJogador(estadoSala, estadoSala.hostId).nome });
  }
}

export function comprar(estadoSala, id, ticker, qtdBruta) {
  const jogador = acharJogador(estadoSala, id);
  const acao = estadoSala.acoes.find((a) => a.ticker === ticker);
  if (!jogador) return { erro: 'nao_esta_na_sala' };
  if (jogador.eliminado) return { erro: 'eliminado_apenas_observa' };
  if (!acao) return { erro: 'entidade_desconhecida' };
  tocarAtividade(jogador);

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

  registrar(estadoSala, 'invocacao', { nome: jogador.nome, qtd, ticker, preco: acao.preco });
  return { ok: true };
}

export function vender(estadoSala, id, ticker, qtdBruta) {
  const jogador = acharJogador(estadoSala, id);
  const acao = estadoSala.acoes.find((a) => a.ticker === ticker);
  if (!jogador) return { erro: 'nao_esta_na_sala' };
  if (jogador.eliminado) return { erro: 'eliminado_apenas_observa' };
  if (!acao) return { erro: 'entidade_desconhecida' };
  tocarAtividade(jogador);

  const qtd = Math.max(1, Math.floor(Number(qtdBruta)) || 1);
  const posse = jogador.carteira[ticker] || 0;
  if (posse < qtd) return { erro: 'nao_possui_quantidade' };

  const total = +(acao.preco * qtd).toFixed(2);
  jogador.saldo = +(jogador.saldo + total).toFixed(2);
  jogador.carteira[ticker] = posse - qtd;
  if (jogador.carteira[ticker] === 0) jogador.precoMedio[ticker] = 0;
  acao.disponivel += qtd;
  acao.calorSala = (acao.calorSala || 0) - (qtd / acao.supplyTotal);

  registrar(estadoSala, 'banimento', { nome: jogador.nome, qtd, ticker, preco: acao.preco });
  return { ok: true };
}

export function comprarTitulo(estadoSala, id, tipoId, valorFace) {
  const jogador = acharJogador(estadoSala, id);
  if (!jogador) return { erro: 'nao_esta_na_sala' };
  if (jogador.eliminado) return { erro: 'eliminado_apenas_observa' };
  tocarAtividade(jogador);
  const resultado = comprarTituloPuro(jogador, tipoId, valorFace, estadoSala.quinzena);
  if (resultado.erro) return resultado;
  registrar(estadoSala, 'titulo_alocado', { nome: jogador.nome, valorFace, tipoId });
  return resultado;
}

export function escolherPacto(estadoSala, id, upgradeId) {
  const jogador = acharJogador(estadoSala, id);
  if (!jogador) return { erro: 'nao_esta_na_sala' };
  tocarAtividade(jogador);
  const resultado = aplicarEscolhaPacto(jogador, upgradeId);
  if (resultado.erro) return resultado;
  if (upgradeId === 'DINHEIRO') registrar(estadoSala, 'pacto_escolhido_dinheiro', { nome: jogador.nome });
  else registrar(estadoSala, 'pacto_escolhido_upgrade', { nome: jogador.nome, upgradeId });
  return resultado;
}

// Ação sem efeito nenhum além de marcar o jogador como "ativo agora" — o
// cliente Online manda isso periodicamente (redeOnline.js) enquanto a aba
// segue aberta, pra marcarPronto saber quem realmente ainda está na sala.
export function heartbeat(estadoSala, id) {
  const jogador = acharJogador(estadoSala, id);
  if (!jogador) return { erro: 'nao_esta_na_sala' };
  tocarAtividade(jogador);
  return { ok: true };
}

export function contratarCrime(estadoSala, id, acao, idCrime) {
  const jogador = acharJogador(estadoSala, id);
  if (!jogador) return { erro: 'nao_esta_na_sala' };
  if (jogador.eliminado) return { erro: 'eliminado_apenas_observa' };
  tocarAtividade(jogador);
  const resultado = contratarCrimePuro(jogador, acao, idCrime);
  if (resultado.erro) return resultado;
  registrar(estadoSala, resultado.codigo, { nome: jogador.nome, ...resultado.params });
  return resultado;
}

export function executarLigacao(estadoSala, id, acao, milagreId) {
  const jogador = acharJogador(estadoSala, id);
  if (!jogador) return { erro: 'nao_esta_na_sala' };
  if (jogador.eliminado) return { erro: 'eliminado_apenas_observa' };
  tocarAtividade(jogador);
  const resultado = executarLigacaoPuro(jogador, acao, milagreId);
  if (resultado.erro) return resultado;
  resultado.eventos.forEach((ev) => registrar(estadoSala, ev.codigo, { nome: jogador.nome, ...ev.params }));
  return resultado;
}

export function consultarAnjo(estadoSala, id, acao) {
  const jogador = acharJogador(estadoSala, id);
  if (!jogador) return { erro: 'nao_esta_na_sala' };
  if (jogador.eliminado) return { erro: 'eliminado_apenas_observa' };
  tocarAtividade(jogador);
  // Deliberadamente NÃO registra no log da sala — a leitura é privada de
  // quem perguntou (ver comentário no topo do arquivo).
  return consultarAnjoPuro(jogador, acao);
}

export function consultarDemonio(estadoSala, id, acao, propina) {
  const jogador = acharJogador(estadoSala, id);
  if (!jogador) return { erro: 'nao_esta_na_sala' };
  if (jogador.eliminado) return { erro: 'eliminado_apenas_observa' };
  tocarAtividade(jogador);
  const resultado = consultarDemonioPuro(jogador, acao, propina);
  // A TRAIÇÃO derruba o mercado de verdade (afeta todo mundo) — isso sim
  // vale registrar no log da sala. A informação privilegiada em si continua
  // privada (só na resposta de quem perguntou).
  if (resultado.ok && resultado.traicao) registrar(estadoSala, 'demonio_traicao', { nome: jogador.nome, ...resultado.params });
  return resultado;
}

// Julgamento: roda pra todo jogador ativo quando a rotação cruza o limite
// do ciclo (mesmo ponto onde o single-player mostra o card de Rank). Quem
// não bate a própria Meta é só marcado `eliminado` — a sala continua pros
// outros, ninguém é expulso nem a Edge Function trava.
function processarJulgamento(estadoSala) {
  // Captura o ciclo CONCLUÍDO antes de incrementar — processarJulgamentoCiclo
  // e maturarTitulos precisam concordar sobre qual ciclo é esse (antes,
  // maturarTitulos corrigia com `- 1` mas processarJulgamentoCiclo usava o
  // valor já incrementado: histórico de rank gravava o ciclo errado e a
  // oferta de dinheiro da loja saía inflada).
  const cicloConcluido = estadoSala.quinzena;
  estadoSala.quinzena++;
  estadoSala.jogadores.forEach((jogador) => {
    if (jogador.eliminado) return;
    const eventosTitulos = maturarTitulos(jogador, cicloConcluido);
    eventosTitulos.forEach((e) => registrar(estadoSala, e.codigo, { nome: jogador.nome, ...e.params }));

    const patrimonio = patrimonioJogador(jogador, estadoSala);
    if (patrimonio >= jogador.meta) {
      const resultado = processarJulgamentoCiclo(jogador, patrimonio, cicloConcluido);
      registrar(estadoSala, 'rank_batido', { nome: jogador.nome, rankLetra: resultado.rank.letra, desempenhoPct: resultado.desempenhoPct, ...resultado.recompensas });
    } else {
      jogador.eliminado = true;
      registrar(estadoSala, 'morte_eliminado', { nome: jogador.nome, meta: jogador.meta, patrimonio });
    }
  });
  estadoSala.dia = 1;
}

// Núcleo do avanço de rotação — sem checagem de host de propósito. A sala
// não depende de uma única conexão pra decidir quando o dia passa: isso
// evita o problema de um host "fantasma" (aba fechada sem clicar em Sair,
// o que o Realtime não detecta sozinho) travar a sala pra sempre. Ver
// escolherPacto/marcarPronto pro fluxo normal (todo mundo pronto) e
// avancarDia pro botão de forçar manualmente.
function avancarRotacao(estadoSala) {
  atualizarPrecosSala(estadoSala.acoes);

  if (estadoSala.dia < estadoSala.diasPorCiclo) {
    estadoSala.dia++;
    registrar(estadoSala, 'rotacao', { dia: estadoSala.dia });
  } else {
    processarJulgamento(estadoSala);
    registrar(estadoSala, 'julgamento_inicio', { quinzena: estadoSala.quinzena });
  }
}

// Botão de emergência: qualquer jogador pode forçar a rotação a avançar,
// sem esperar todo mundo ficar pronto (útil se alguém travou/ficou
// fantasma na sala). Não depende de host.
export function avancarDia(estadoSala) {
  avancarRotacao(estadoSala);
  estadoSala.jogadores.forEach((j) => { j.pronto = false; });
  return { ok: true };
}

// Alterna o "pronto" do jogador. Quando todo mundo ainda ativo (não
// eliminado) está pronto, a rotação avança sozinha e o "pronto" de todos é
// resetado pro próximo round.
export function marcarPronto(estadoSala, id) {
  const jogador = acharJogador(estadoSala, id);
  if (!jogador) return { erro: 'nao_esta_na_sala' };
  tocarAtividade(jogador);
  jogador.pronto = !jogador.pronto;
  registrar(estadoSala, jogador.pronto ? 'sistema_pronto' : 'sistema_aguardando', { nome: jogador.nome });

  // Só exige "pronto" de quem realmente está na sala AGORA (heartbeat
  // recente) — um jogador fantasma (aba fechada sem clicar em Sair) nunca
  // vai ficar pronto, mas também não trava mais os outros esperando por ele.
  const ativos = estadoSala.jogadores.filter((j) => !j.eliminado && estaPresente(j));
  const todosProntos = ativos.length > 0 && ativos.every((j) => j.pronto);
  if (todosProntos) {
    avancarRotacao(estadoSala);
    estadoSala.jogadores.forEach((j) => { j.pronto = false; });
  }
  return { ok: true, avancou: todosProntos };
}

// Formato enviado pro cliente — igual ao que fica gravado em `estado`, já
// que Realtime transmite a coluna crua. Mantido como função separada só
// pra deixar explícito "isto é o que o cliente vê" em um lugar só.
export function paraEstadoPublico(codigo, estadoSala) {
  return {
    codigo,
    dia: estadoSala.dia,
    diasPorCiclo: estadoSala.diasPorCiclo,
    quinzena: estadoSala.quinzena,
    hostId: estadoSala.hostId,
    acoes: estadoSala.acoes,
    jogadores: estadoSala.jogadores,
    log: estadoSala.log.slice(0, 20),
  };
}
