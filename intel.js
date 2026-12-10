// ================================================
// intel.js
// Clarividência (Intel do Anjo e do Demônio) pras salas multiplayer —
// extraído de engine.js:consultarAnjo/consultarDemonio como funções puras
// por jogador. Diferente do single-player (que grava `acao.intelAnjo`/
// `intelDemonio` como HTML pronto na própria ação, visível a todo mundo que
// olhar aquela ação), aqui o resultado é dado estruturado devolvido só na
// resposta da chamada de quem pediu — não fica gravado na sala, então não
// vaza pra quem não pagou pela informação.
// ================================================
import { TABELAS_ESTADO, padroesMercado } from './data.js';
import { getGoodMultiplier, getEvilMultiplier, getSomaModificador } from './selectors.js';
import { addKarma } from './progressao.js';

export function consultarAnjo(jogador, acao) {
  if (!acao) return { erro: 'escolha_entidade_alvo' };

  const multGood = getGoodMultiplier(jogador);
  let custo = jogador.upgrades.includes('pupila_dil') ? 15 : 30;
  custo = Math.max(1, Math.round(custo * (1 + getSomaModificador(jogador, 'custo_intel_anjo'))));
  if (jogador.saldo < custo) return { erro: 'faltam_almas_anjo', erroParams: { custo } };

  jogador.saldo = +(jogador.saldo - custo).toFixed(2);

  const dist = TABELAS_ESTADO[acao.tipo] || TABELAS_ESTADO.media;
  const contagem = {};
  dist.forEach((s) => { contagem[s] = (contagem[s] || 0) + 1; });

  const accuracy = Math.min(100, 100 * multGood);
  const ruido = 100 - accuracy;

  const probabilidades = Object.entries(contagem).map(([k, v]) => ({
    estado: k,
    label: padroesMercado[k].label,
    prob: +((v / 8 * 100) * (accuracy / 100)).toFixed(0),
  }));

  let bonusRitual = false;
  if (multGood > 1.0) { jogador.opsRestantes++; bonusRitual = true; }

  return {
    ok: true,
    ticker: acao.ticker,
    estadoAtual: acao.estadoMercado,
    estadoAtualLabel: padroesMercado[acao.estadoMercado]?.label || acao.estadoMercado,
    diasNoEstado: acao.diasNoEstado,
    diasRestantes: (padroesMercado[acao.estadoMercado]?.duracaoMax || 3) - acao.diasNoEstado,
    probabilidades,
    ruido: +ruido.toFixed(0),
    bonusRitual,
  };
}

export function consultarDemonio(jogador, acao, propinaBruta) {
  if (!acao) return { erro: 'escolha_entidade_alvo' };
  if (jogador.opsRestantes <= 0) return { erro: 'faltam_rituais_suborno' };

  const multEvil = getEvilMultiplier(jogador);
  const propina = Math.max(0, Math.floor(Number(propinaBruta)) || 0);
  const sinergiaOlho = jogador.contagemSinergias?.['olho_abismo'] || 0;

  let custoFinal = sinergiaOlho >= 10 ? propina * 2 : propina;
  custoFinal = Math.max(0, Math.round(custoFinal * (1 + getSomaModificador(jogador, 'custo_intel_demonio'))));
  if (jogador.saldo < custoFinal) return { erro: 'almas_insuficientes_propina' };

  const qtd = jogador.carteira[acao.ticker] || 0;
  const posVal = qtd * acao.preco;
  const propinaEfetiva = propina * multEvil;
  const limiar = Math.max(0, posVal * 0.15 * (1 - getSomaModificador(jogador, 'chance_traicao_reducao')));

  jogador.saldo = +(jogador.saldo - custoFinal).toFixed(2);
  jogador.opsRestantes--;
  addKarma(jogador, -10);

  const chanceTraicao = propinaEfetiva < limiar && posVal > 0;
  const clarividenciaTotal = sinergiaOlho >= 10;

  if (!clarividenciaTotal && chanceTraicao) {
    acao.estadoMercado = 'mega_dump';
    acao.proximoEstado = 'mega_dump';
    acao.diasNoEstado = 0;
    acao.estadoInstancia = (acao.estadoInstancia || 0) + 1;
    return {
      ok: true,
      traicao: true,
      ticker: acao.ticker,
      codigo: 'demonio_traicao',
      params: { propina, ticker: acao.ticker },
    };
  }

  const px = acao.proximoEstado;
  const posStates = ['micro_bull', 'hype', 'recuperacao', 'galinha', 'mega_pump'];
  const isPos = posStates.includes(px);

  // Nível de detalhe cresce com a propina — o CÓDIGO muda (não só os
  // parâmetros) porque cada nível também usa uma frase de "voz" diferente
  // (fofoca vaga vs. informação privilegiada precisa). Manda a CHAVE crua do
  // estado (`estado: px`), não `padroesMercado[px].label` já traduzido —
  // este módulo roda no servidor (Node/Deno), onde `data.js` fica travado em
  // português (ver storage.js:loadJson); é o CLIENTE quem resolve o label no
  // próprio idioma a partir da chave (ver eventosMultiplayer.js).
  let codigo, params;
  if (propina <= 40) {
    const direcao = isPos ? 'positiva' : (px === 'lateral' ? 'neutra' : 'negativa');
    codigo = 'demonio_info_vaga';
    params = { direcao };
  } else if (propina <= 100) {
    codigo = 'demonio_info_exata';
    params = { estado: px };
  } else {
    codigo = 'demonio_info_completa';
    params = { estado: px, dias: padroesMercado[px].duracaoMax };
  }

  return {
    ok: true,
    traicao: false,
    ticker: acao.ticker,
    codigo,
    params,
    clarividenciaTotal,
  };
}
