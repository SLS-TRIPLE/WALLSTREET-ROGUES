// ================================================
// julgamento.js
// Rank de Ciclo + curva dinâmica de Meta pras salas multiplayer, extraído de
// engine.js:processarRankDeCiclo e engine.js:avancarQuinzena como uma função
// pura por jogador. No single-player esses dois passos ficam separados por
// um clique em "CONTINUAR" no card de Rank; aqui, sem uma tela modal
// bloqueando o resto da sala, os dois rodam juntos — o jogador só recebe
// uma `ofertaPactos` pendente pra resolver depois, sem travar o mercado
// compartilhado nem os outros jogadores.
//
// Diferente do single-player, não existe "a run acaba" (Game Over) aqui —
// por decisão de design, um jogador que não bate a própria Meta só é
// marcado `eliminado` por quem chama esta função; a sala e os outros
// jogadores continuam.
// ================================================
import { upgradesData, CURVA_META } from './data.js';
import { getRankCiclo, getSomaModificador } from './selectors.js';
import { calcularSinergias, addKarma } from './progressao.js';

// Os parâmetros da curva vivem em data.js (CURVA_META) e não mais duplicados
// aqui: eram três constantes copiadas entre este arquivo e engine.js, e
// duplicata de número é duplicata que desencontra. Os testes checam a curva
// uma vez só, valendo pros dois motores.

// Sorteia 3 pactos ainda não possuídos (4 com 'leilao_sombrio') + a opção em
// dinheiro — mesma lógica de ui.js:renderizarLoja, rodando no servidor pra
// não poder ser forjada pelo cliente.
function sortearOfertaPactos(jogador, quinzenaAtual) {
  const disponiveis = upgradesData.filter(up => !jogador.upgrades.includes(up.id));
  const embaralhados = [...disponiveis].sort(() => 0.5 - Math.random());
  const tamanho = jogador.upgrades.includes('leilao_sombrio') ? 4 : 3;
  const opcoes = embaralhados.slice(0, tamanho).map(u => u.id);
  const dinheiro = +(100 * Math.pow(1.2, quinzenaAtual - 1)).toFixed(2);
  return { opcoes, dinheiro };
}

// Resolve a ofertaPactos pendente ('DINHEIRO' ou o id de um pacto).
export function aplicarEscolhaPacto(jogador, escolhaId) {
  if (!jogador.ofertaPactos) return { erro: 'nenhuma_oferta_pendente' };
  if (escolhaId === 'DINHEIRO') {
    jogador.saldo = +(jogador.saldo + jogador.ofertaPactos.dinheiro).toFixed(2);
  } else {
    if (!jogador.ofertaPactos.opcoes.includes(escolhaId)) return { erro: 'opcao_fora_da_oferta' };
    const up = upgradesData.find(u => u.id === escolhaId);
    if (!up || jogador.upgrades.includes(escolhaId)) return { erro: 'pacto_invalido' };
    jogador.upgrades.push(escolhaId);
    calcularSinergias(jogador);
  }
  jogador.ofertaPactos = null;
  return { ok: true };
}

// Núcleo de processarRankDeCiclo + avancarQuinzena: calcula desempenho e
// rank, aplica as recompensas do rank (dinheiro/pactos grátis/pontos de
// sinergia), sorteia a nova Meta (mesma distribuição normal via Box-Muller
// do single-player) e reseta os rituais do novo ciclo. Só é chamada quando
// `patrimonioFinal >= jogador.meta` — quem chama decide o caminho de falha
// (marcar `jogador.eliminado = true`).
export function processarJulgamentoCiclo(jogador, patrimonioFinal, quinzenaAtual) {
  // Mede a nota contra a Meta que o ciclo PEDIU (`metaBase`), não contra
  // `jogador.meta`, que maturarTitulos() já pode ter abatido antes desta
  // chamada (ver a ordem em sala.js/sala-online-logica.js). Quem chama usa a
  // meta abatida pra decidir quem sobreviveu — e deve continuar usando, esse
  // é o benefício de investir em Título. Mas deixar o abatimento entrar
  // também na NOTA invertia o incentivo: meta menor inflava o desempenho, e
  // o desempenho é exatamente a média do sorteio que faz a PRÓXIMA metaBase
  // crescer (logo abaixo) — em cima do valor cheio. Usar bem os Títulos
  // acabava punindo o jogador com uma Meta impossível no ciclo seguinte.
  const metaFinal = jogador.metaBase || jogador.meta;
  const desempenhoPct = metaFinal > 0 ? Math.max(0, ((patrimonioFinal - metaFinal) / metaFinal) * 100) : 0;
  const rank = getRankCiclo(desempenhoPct);

  jogador.desempenhoUltimoCiclo = desempenhoPct;
  jogador.rankUltimoCiclo = rank.letra;
  jogador.historicoRanksRun = jogador.historicoRanksRun || [];
  jogador.historicoRanksRun.push({ quinzena: quinzenaAtual, letra: rank.letra, desempenhoPct });

  // Dados BRUTOS da recompensa, não texto pronto — quem chama (sala.js/
  // sala-online-logica.js) empacota isso num evento {codigo, params} que o
  // CLIENTE de cada jogador traduz pro próprio idioma (ver eventosMultiplayer.js).
  // Servidor não sabe (nem deveria saber) em que idioma cada jogador está.
  const recompensas = { karmaGanho: 0, pactosGratisIds: [], sinergiaBonusTag: null, sinergiaBonusPontos: 0 };

  // Reforça o alinhamento que o jogador já está seguindo, em vez de dar
  // dinheiro (mesma mudança do single-player — ver comentário em
  // RANKS_CICLO em data.js: prêmio em dinheiro inflava patrimônio e
  // deixava os primeiros ciclos fáceis demais).
  if (rank.karmaBonus > 0) {
    const direcao = jogador.karma > 0 ? 1 : jogador.karma < 0 ? -1 : 0;
    if (direcao !== 0) {
      addKarma(jogador, direcao * rank.karmaBonus);
      recompensas.karmaGanho = direcao * rank.karmaBonus;
    }
  }
  if (rank.upgradesGratis > 0) {
    for (let i = 0; i < rank.upgradesGratis; i++) {
      const disponiveis = upgradesData.filter(u => !jogador.upgrades.includes(u.id));
      if (disponiveis.length === 0) break;
      const up = disponiveis[Math.floor(Math.random() * disponiveis.length)];
      jogador.upgrades.push(up.id);
      recompensas.pactosGratisIds.push(up.id);
    }
    calcularSinergias(jogador);
  }
  if (rank.bonusSinergia > 0) {
    const tagsPossuidas = Object.entries(jogador.contagemSinergias || {}).filter(([, qtd]) => qtd > 0);
    if (tagsPossuidas.length > 0) {
      tagsPossuidas.sort((a, b) => b[1] - a[1]);
      const tagAlvo = tagsPossuidas[0][0];
      jogador.bonusSinergias = jogador.bonusSinergias || {};
      jogador.bonusSinergias[tagAlvo] = (jogador.bonusSinergias[tagAlvo] || 0) + rank.bonusSinergia;
      calcularSinergias(jogador);
      recompensas.sinergiaBonusTag = tagAlvo;
      recompensas.sinergiaBonusPontos = rank.bonusSinergia;
    }
  }

  // Curva ancorada no PATRIMÔNIO, igual ao single-player (ver CURVA_META em
  // data.js pro raciocínio completo): a Meta nova é "supere em ~18% o que
  // você tem", não a Meta anterior multiplicada pelo desempenho. O desempenho
  // continua decidindo o Rank e as recompensas acima — só não governa mais a
  // dificuldade, porque a âncora já carrega o quanto o jogador foi bem.
  const u1 = Math.max(1e-9, Math.random());
  const u2 = Math.random();
  const normalPadrao = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  const crescimentoReal = Math.min(CURVA_META.MAX, Math.max(CURVA_META.MIN, CURVA_META.MEDIA + normalPadrao * CURVA_META.DESVIO));
  // Piso na Meta anterior: os Credores não baixam pedágio. Sem ele, um ciclo
  // fechado com patrimônio abaixo da Meta (os Títulos podem ter abatido a
  // cobrança) faria a Meta encolher e a pressão da sala evaporar.
  let novaMetaBase = Math.max(jogador.metaBase, Math.round(patrimonioFinal * (1 + crescimentoReal / 100)));

  const sinergiaKarma = jogador.contagemSinergias?.['karma_eq'] || 0;
  if (sinergiaKarma >= 10 && Math.abs(jogador.karma) >= 70) novaMetaBase = Math.round(novaMetaBase * 0.9);
  const reducaoMeta = Math.max(0, Math.min(0.5, getSomaModificador(jogador, 'meta_reducao_pct')));
  if (reducaoMeta > 0) novaMetaBase = Math.round(novaMetaBase * (1 - reducaoMeta));

  jogador.metaBase = novaMetaBase;
  jogador.meta = novaMetaBase;

  // Reset dos rituais do novo ciclo (mesma regra do avanço de quinzena).
  const sinergiaCaos = jogador.contagemSinergias?.['caos_algo'] || 0;
  let bonusOps = jogador.upgrades.includes('hft') ? (sinergiaCaos >= 3 ? 5 : 3) : 0;
  bonusOps += getSomaModificador(jogador, 'rituais_bonus_dia');
  jogador.opsRestantes = jogador.opsBase + bonusOps;
  (jogador.titulos || []).forEach(titulo => {
    if (titulo.tipo === 'BDT') jogador.opsRestantes++;
    if (titulo.tipo === 'CTE' && sinergiaKarma < 10) jogador.opsRestantes = Math.max(0, jogador.opsRestantes - 1);
  });

  jogador.ofertaPactos = sortearOfertaPactos(jogador, quinzenaAtual);

  return { rank, desempenhoPct, recompensas, novaMetaBase, crescimentoReal };
}
