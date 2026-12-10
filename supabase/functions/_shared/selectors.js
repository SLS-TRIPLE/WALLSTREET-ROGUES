// ================================================
// core/selectors.js
// Funções puras para calcular dados a partir do estado.
// ================================================
import { getEstado } from './state.js';
import { upgradesData, RANKS_CICLO } from './data.js';

// Soma o modificador `tipo` de todos os pactos (upgrades) que o jogador possui
// e que declaram esse tipo em seu campo `mods`. É o que permite adicionar
// dezenas de aprimoramentos numéricos novos sem precisar de um `if` bespoke
// pra cada um espalhado pelo motor — cada um só declara `mods: { tipo: valor }`
// e o efeito já se aplica em qualquer lugar que chame getSomaModificador.
// Convenção dos valores: fracionários funcionam como delta multiplicativo
// (ex.: -0.10 em 'desconto_compra' vira `custo *= (1 + soma)`, ou seja -10%);
// 'rituais_bonus_dia' e pontos de chance (ex.: 'chance_suplica_bonus') são
// somados diretamente (inteiros/pontos percentuais, não frações).
export function getSomaModificador(estado, tipo) {
  if (!estado?.upgrades) return 0;
  let soma = 0;
  estado.upgrades.forEach(id => {
    const u = upgradesData.find(x => x.id === id);
    if (u?.mods?.[tipo] !== undefined) soma += u.mods[tipo];
  });
  return soma;
}

// Todas as funções abaixo aceitam `estado` como argumento opcional. Quando ele
// é omitido (esquecido numa chamada, como já aconteceu antes), cai no estado
// global atual em vez de estourar um TypeError/ReferenceError — mas o ideal
// continua sendo passar `estado` explicitamente quando ele já está em escopo.
export function calcularTravados(estado = getEstado()) {
    if (!estado || !estado.titulos) return 0;
    return estado.titulos.reduce((acc, tit) => {
        const diasPorCiclo = estado.diasPorCiclo || 1;
        const ciclosTotais = (tit.cicloResgate - tit.cicloCompra) + 1;
        const diasTotais = ciclosTotais * diasPorCiclo;
        // Guarda contra divisão por zero/NaN (ex.: dados de sala ainda sem
        // diasPorCiclo/quinzena/dia definidos) — nesse caso conta o título
        // só pelo valor investido em vez de propagar NaN pro patrimônio inteiro.
        if (!diasTotais || !Number.isFinite(estado.quinzena) || !Number.isFinite(estado.dia)) {
          return acc + tit.valorInvestido;
        }
        const diasPassados = Math.max(0, ((estado.quinzena - tit.cicloCompra) * diasPorCiclo) + estado.dia - 1);
        const maturidade = Math.min(1, diasPassados / diasTotais);
        return acc + tit.valorInvestido + (tit.valorInvestido * tit.rendimento * maturidade);
    }, 0);
}

export function calcularPatrimonio(estado = getEstado()) {
    if (!estado) return 0;
    let t = estado.saldo;
    (estado.acoes || []).forEach(a => { t += (estado.carteira[a.ticker] || 0) * a.preco; });
    t += calcularTravados(estado);
    return +t.toFixed(2);
}

// Tier 1 (req 3) da sinergia karma_eq ("Escala Calibrada"): "aumenta
// significativamente o peso da influência passiva do Carma" — na prática, os
// dois multiplicadores abaixo escalam ainda mais rápido, na mesma linha do
// que o pacto "Balança Partida" já faz.
function getEscalaKarma(estado) {
  let escala = (estado?.upgrades || []).includes('balanca_partida') ? 1.5 : 1.0;
  if ((estado?.contagemSinergias?.['karma_eq'] || 0) >= 3) escala *= 1.25;
  return escala;
}

export function getGoodMultiplier(estado = getEstado()) {
  const k = estado?.karma || 0;
  const escala = getEscalaKarma(estado); if (estado?.penalidadeDrift?.olharFrioCapivara) return 1.0;
  // Unicórnio: pureza intensifica a luz — o multiplicador de Karma bom
  // (positivo OU negativo) escala 25% mais forte nos dois sentidos.
  const escalaUnicornio = estado?.personagem === 'unicornio' ? 1.25 : 1.0;
  if (k >= 0) return 1.0 + (k / 100) * 0.50 * escala * escalaUnicornio;
  return 1.0 + (k / 100) * 0.75 * escala * escalaUnicornio;
}

export function getEvilMultiplier(estado = getEstado()) {
  const k = estado?.karma || 0;
  const escala = getEscalaKarma(estado);
  if (k <= 0) return 1.0 + (Math.abs(k) / 100) * 0.50 * escala;
  return 1.0 - (k / 100) * 0.75 * escala;
}

// Retorna a entrada de RANKS_CICLO (data.js) correspondente a um
// `desempenhoPct` (quanto % o Peso da Alma passou da Meta no julgamento).
// Usada tanto pelo motor (pra conceder as recompensas do rank) quanto pela
// UI (pra exibir o mesmo resultado sem recalcular a lógica em dois lugares).
export function getRankCiclo(desempenhoPct) {
  const pct = desempenhoPct || 0;
  const ranks = [...RANKS_CICLO].sort((a, b) => b.min - a.min);
  return ranks.find(r => pct >= r.min) || RANKS_CICLO[0];
}

// Ambos os helpers abaixo existem pra manter a Loja de Títulos (ui.js) e a
// cobrança real (comprarTitulo em engine.js) sempre mostrando o MESMO número.
// Tier 1 (req 3) de titulos_eternos ("Depósito Inicial"): -20% no valor mínimo.
export function getMinValTituloAjustado(estado, minValBase) {
  const sinergia = estado?.contagemSinergias?.['titulos_eternos'] || 0;
  const desconto = sinergia >= 3 ? 0.20 : 0;
  return Math.max(1, Math.round(minValBase * (1 - desconto)));
}

// Tier 2 (req 6) de titulos_eternos ("Juros Antecipados"): +10% no rendimento
// de todo título novo, empilhado com o modificador genérico 'rendimento_titulo_bonus'.
export function getRendimentoTituloAjustado(estado, rendimentoBase) {
  const sinergia = estado?.contagemSinergias?.['titulos_eternos'] || 0;
  const bonusTier = sinergia >= 6 ? 0.10 : 0;
  return rendimentoBase * (1 + bonusTier + getSomaModificador(estado, 'rendimento_titulo_bonus'));
}