// ================================================
// suplicas.js
// Súplica Divina (Telefone) pras salas multiplayer — extraído de
// engine.js:executarLigacao como função pura por jogador.
//
// Só um SUBCONJUNTO de MILAGRES_DATA foi portado: 'habeas_corpus',
// 'chuva_mana' e 'escudo_eter' dependem de sistemas exclusivos do
// single-player (suspensão/Limbo, dízimo dobrado, selo de seguro) que não
// existem no motor de mercado compartilhado (simulacao.js) — portá-los
// exigiria trazer o sistema de dízimos inteiro pro motor multiplayer, uma
// mudança bem maior no motor de preços em si. Os 5 que sobraram
// ('absolvicao', 'logistico', 'doutora', 'marombeira', 'enxadrista') usam
// só campos que a ação e o jogador de sala já têm.
// ================================================
import { MILAGRES_DATA } from './data.js';
import { getGoodMultiplier, getSomaModificador } from './selectors.js';
import { addKarma } from './progressao.js';

export const MILAGRES_PORTAVEIS = ['absolvicao', 'logistico', 'doutora', 'marombeira', 'enxadrista'];

export function getMilagresDisponiveis() {
  return MILAGRES_DATA.filter((m) => MILAGRES_PORTAVEIS.includes(m.id));
}

function aplicarEstadoImediato(acao, novoEstado) {
  acao.estadoMercado = novoEstado;
  acao.proximoEstado = novoEstado;
  acao.diasNoEstado = 0;
  acao.estadoInstancia = (acao.estadoInstancia || 0) + 1;
}

// Retorna sempre {erro: 'codigo'} ou {ok:true, sucesso, eventos: [{codigo,
// params}, ...]} — nunca texto pronto (ver nota em sindicato.js). Um
// milagre pode gerar mais de um evento (ex.: falha + reembolso do Milagre
// Garantido), por isso `eventos` é uma lista, não um único objeto.
export function executarLigacao(jogador, acao, milagreId) {
  const milagre = MILAGRES_DATA.find((m) => m.id === milagreId && MILAGRES_PORTAVEIS.includes(m.id));
  if (!milagre) return { erro: 'milagre_indisponivel' };
  if (milagreId !== 'absolvicao' && !acao) return { erro: 'escolha_entidade_alvo' };

  let custo = Math.max(1, Math.round(jogador.metaBase * milagre.custoPct));
  custo /= getGoodMultiplier(jogador);
  custo *= (1 + getSomaModificador(jogador, 'custo_suplica'));
  const sinergiaFe = jogador.contagemSinergias?.['fe_cega'] || 0;
  if (sinergiaFe >= 3) custo *= 0.90; // Tier "Primeira Comunhão"
  custo = Math.max(0, Math.round(custo));

  if (jogador.saldo < custo) return { erro: 'faltam_almas_dizimo' };
  if (jogador.opsRestantes <= 0) return { erro: 'faltam_rituais_oracao' };

  jogador.saldo = +(jogador.saldo - custo).toFixed(2);
  jogador.opsRestantes--;
  jogador.suplicasFeitasRun = (jogador.suplicasFeitasRun || 0) + 1;

  let chance = Math.max(5, Math.min(100, milagre.baseChance + (jogador.karma / 2)));
  chance += getSomaModificador(jogador, 'chance_suplica_bonus');
  if (sinergiaFe >= 6) chance += 10; // Tier "Círculo de Oração"
  chance = Math.max(5, Math.min(100, chance));

  const sucesso = (Math.random() * 100) <= chance;
  const ticker = acao?.ticker;
  const eventos = [];

  if (sucesso) {
    addKarma(jogador, 5);
    if (milagreId === 'absolvicao') jogador.suspeita = 0;
    if (milagreId === 'logistico') aplicarEstadoImediato(acao, 'recuperacao');
    if (milagreId === 'doutora') aplicarEstadoImediato(acao, 'micro_bull');
    if (milagreId === 'marombeira') aplicarEstadoImediato(acao, 'hype');
    if (milagreId === 'enxadrista') aplicarEstadoImediato(acao, 'mega_pump');
    eventos.push({ codigo: `milagre_sucesso_${milagreId}`, params: { ticker } });
  } else {
    if (sinergiaFe >= 10) {
      eventos.push({ codigo: 'milagre_fe_perdao', params: {} });
    } else {
      addKarma(jogador, -10);
    }
    if (jogador.upgrades.includes('milagre_garantido') && !jogador.usouMilagreGarantido && custo > 0) {
      jogador.usouMilagreGarantido = true;
      const reembolso = +(custo / 2).toFixed(2);
      jogador.saldo = +(jogador.saldo + reembolso).toFixed(2);
      eventos.push({ codigo: 'milagre_garantido_refund', params: { valor: reembolso } });
    }
    if (milagreId === 'absolvicao') jogador.suspeita = 100;
    if (milagreId === 'logistico') aplicarEstadoImediato(acao, 'mega_dump');
    if (milagreId === 'doutora') { addKarma(jogador, -20); aplicarEstadoImediato(acao, 'panico'); }
    if (milagreId === 'marombeira') aplicarEstadoImediato(acao, 'lateral');
    if (milagreId === 'enxadrista') aplicarEstadoImediato(acao, 'mega_dump');
    eventos.push({ codigo: `milagre_falha_${milagreId}`, params: { ticker } });
  }

  return { ok: true, sucesso, eventos };
}
