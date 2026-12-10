// ================================================
// progressao.js
// Motor de progressão do jogador (Karma, Pactos, Sinergias) extraído pra ser
// puro e reutilizável nas salas multiplayer (server/sala.js e
// supabase/functions/_shared/sala-online-logica.js), que passam o `jogador`
// da sala como parâmetro em vez de fechar sobre o singleton `estado` do
// single-player (engine.js segue com sua própria versão, mais entrelaçada a
// UI/Yumi/Drift de personagem — não duplicamos esses dois arquivos, cada um
// serve um "mundo" diferente com a mesma lógica de base).
//
// Deliberadamente NÃO inclui: reação da Yumi (puramente cosmética em todo
// lugar que a chama no single-player — nenhuma mecânica depende dela pro
// efeito numérico acontecer) nem o sistema de Drift Cármico por Personagem
// (bônus/penalidades ligados à escolha de alma no início da run; jogadores
// de sala não escolhem alma, só nome, então esse sistema fica de fora).
// ================================================
import { upgradesData, sinergiasData } from './data.js';
import {
  calcularPatrimonio,
  calcularTravados,
  getSomaModificador,
  getGoodMultiplier,
  getEvilMultiplier,
  getRankCiclo,
  getMinValTituloAjustado,
  getRendimentoTituloAjustado,
} from './selectors.js';

export {
  getSomaModificador,
  getGoodMultiplier,
  getEvilMultiplier,
  getRankCiclo,
  getMinValTituloAjustado,
  getRendimentoTituloAjustado,
};

// selectors.js foi escrito pro `estado` do single-player (que tem `acoes`,
// `dia`, `quinzena`, `diasPorCiclo` no mesmo objeto que `saldo`/`carteira`).
// Numa sala, essas informações estão espalhadas entre `jogador` e
// `estadoSala` — este "estado-sombra" só junta as duas pra reusar
// calcularPatrimonio/calcularTravados sem duplicar a fórmula.
function estadoSombra(jogador, estadoSala) {
  return {
    saldo: jogador.saldo,
    carteira: jogador.carteira,
    titulos: jogador.titulos,
    acoes: estadoSala.acoes,
    diasPorCiclo: estadoSala.diasPorCiclo,
    quinzena: estadoSala.quinzena,
    dia: estadoSala.dia,
  };
}

export function patrimonioJogador(jogador, estadoSala) {
  return calcularPatrimonio(estadoSombra(jogador, estadoSala));
}

export function travadosJogador(jogador, estadoSala) {
  return calcularTravados(estadoSombra(jogador, estadoSala));
}

// Versão parametrizada de engine.js:addKarma.
export function addKarma(jogador, val) {
  const minKarma = jogador.upgrades.includes('caderno_citacoes') ? -40 : -100;
  const valAjustado = val > 0 ? val * (1 + getSomaModificador(jogador, 'karma_ganho_bonus')) : val;
  jogador.karma = Math.max(minKarma, Math.min(100, (jogador.karma || 0) + valAjustado));
}

// Versão parametrizada de engine.js:getAlinhamentoYumi — a classificação em
// si (anjo/demonio/normal) é estado de jogo puro, só o nome original era
// ligado à Yumi porque ela é quem "fala" com base nisso no single-player.
// Aqui serve só pra escolher intensidade de efeitos, nunca pra narração.
export function getAlinhamentoJogador(jogador) {
  if (!jogador || jogador.karma === undefined) return 'normal';
  if (jogador.karma >= 50) return 'anjo';
  if (jogador.karma <= -50) return 'demonio';
  return 'normal';
}

// Versão parametrizada de engine.js:calcularSinergias — mesma lógica, mas
// retorna o resultado em vez de mutar um singleton; quem chama decide o que
// fazer com `desbloqueadas` (ex.: registrar no log da sala).
export function calcularSinergias(jogador) {
  const contagemAnterior = { ...(jogador.contagemSinergias || {}) };
  const contagemSinergias = {};
  const desbloqueadas = [];

  (jogador.upgrades || []).forEach(upgradeId => {
    const upgradeInfo = upgradesData.find(u => u.id === upgradeId);
    upgradeInfo?.sinergias?.forEach(tag => {
      const contagemAtual = (contagemSinergias[tag] || 0) + 1;
      contagemSinergias[tag] = contagemAtual;
      const dadosSinergia = sinergiasData[tag];
      // `.tiers` fica em ordem crescente de req (3, 6, 10) — sem inverter, o
      // `.find()` sempre para no tier mais baixo que a contagem já bate e
      // nunca alcança o 6/10 (mesmo bug corrigido em engine.js:calcularSinergias).
      const tiersDesc = [...dadosSinergia.tiers].reverse();
      const tierAnterior = tiersDesc.find(tier => (contagemAnterior[tag] || 0) >= tier.req);
      const tierAtual = tiersDesc.find(tier => contagemAtual >= tier.req);
      if (tierAtual && (!tierAnterior || tierAtual.req > tierAnterior.req)) desbloqueadas.push(tag);
    });
  });

  Object.entries(jogador.bonusSinergias || {}).forEach(([tag, bonus]) => {
    if (!bonus || !sinergiasData[tag]) return;
    const contagemAtual = (contagemSinergias[tag] || 0) + bonus;
    contagemSinergias[tag] = contagemAtual;
    const dadosSinergia = sinergiasData[tag];
    const tiersDescBonus = [...dadosSinergia.tiers].reverse();
    const tierAnterior = tiersDescBonus.find(tier => (contagemAnterior[tag] || 0) >= tier.req);
    const tierAtual = tiersDescBonus.find(tier => contagemAtual >= tier.req);
    if (tierAtual && (!tierAnterior || tierAtual.req > tierAnterior.req) && !desbloqueadas.includes(tag)) desbloqueadas.push(tag);
  });

  jogador.contagemSinergias = contagemSinergias;
  return { contagemSinergias, desbloqueadas };
}
