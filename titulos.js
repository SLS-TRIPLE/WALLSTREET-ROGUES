// ================================================
// titulos.js
// Pactos de Dízimo Garantido (títulos/bonds) pras salas multiplayer —
// extraído de engine.js:comprarTitulo e do loop de maturidade inline dentro
// do avanço de dia (engine.js:1240-1274), como funções puras que recebem o
// `jogador` da sala em vez de ler valor de um <input> do DOM ou mutar um
// singleton. A elegibilidade/rendimento reaproveita os mesmos ajustes de
// sinergia de selectors.js (getMinValTituloAjustado/getRendimentoTituloAjustado)
// que a Loja de Títulos do single-player já usa — mesmo número dos dois lados.
// ================================================
import { upgradesData, TITULOS_CONFIG } from './data.js';
import { getGoodMultiplier, getMinValTituloAjustado, getRendimentoTituloAjustado, getSomaModificador } from './selectors.js';

export function comprarTitulo(jogador, tipoId, valorFace, quinzenaAtual) {
  const config = TITULOS_CONFIG.find(t => t.id === tipoId);
  if (!config) return { erro: 'titulo_desconhecido' };

  const multGood = getGoodMultiplier(jogador);
  const rendimentoEfetivo = getRendimentoTituloAjustado(jogador, config.rendimento * multGood);
  const minValEfetivo = getMinValTituloAjustado(jogador, config.min);

  const valor = Math.floor(Number(valorFace));
  if (!valor || valor < minValEfetivo) return { erro: 'valor_minimo_titulo', erroParams: { minValEfetivo } };
  if (jogador.saldo < valor) return { erro: 'caixa_insuficiente_titulo' };

  jogador.saldo = +(jogador.saldo - valor).toFixed(2);
  jogador.titulos = jogador.titulos || [];
  jogador.titulos.push({
    tipo: tipoId,
    valorInvestido: valor,
    cicloCompra: quinzenaAtual,
    cicloResgate: quinzenaAtual + config.ciclos,
    rendimento: rendimentoEfetivo,
  });

  return { ok: true, rendimentoEfetivo };
}

// Roda no cruzamento de ciclo (mesmo ponto do avanço de quinzena no
// single-player). Muta jogador.saldo/jogador.titulos/jogador.upgrades e
// jogador.meta (o valor maturado abate a Meta, igual ao single-player), e
// retorna eventos BRUTOS {codigo, params} — não texto pronto — pra quem
// chamou empacotar no log da sala. O cliente de cada jogador traduz esses
// eventos pro próprio idioma (ver eventosMultiplayer.js); o servidor não
// sabe em que idioma cada um está.
export function maturarTitulos(jogador, quinzenaAtual) {
  const eventos = [];
  jogador.titulos = (jogador.titulos || []).filter(titulo => {
    if (titulo.cicloResgate > quinzenaAtual) return true;

    let valorMaturado = titulo.valorInvestido * (1 + titulo.rendimento);
    valorMaturado *= (1 + getSomaModificador(jogador, 'bonus_dizimo_titulo_maturado'));
    jogador.saldo = +(jogador.saldo + valorMaturado).toFixed(2);

    if (jogador.upgrades.includes('clausula_de_resgate') && Math.random() < 0.25) {
      const bonusOculto = +(titulo.valorInvestido * 0.5).toFixed(2);
      jogador.saldo = +(jogador.saldo + bonusOculto).toFixed(2);
      eventos.push({ codigo: 'titulo_clausula_oculta', params: { tipoTitulo: titulo.tipo, bonus: bonusOculto } });
    }

    if (titulo.tipo === 'TDA') {
      const disponiveis = upgradesData.filter(u => !jogador.upgrades.includes(u.id));
      if (disponiveis.length > 0) {
        const up = disponiveis[Math.floor(Math.random() * disponiveis.length)];
        jogador.upgrades.push(up.id);
        eventos.push({ codigo: 'titulo_milagre_final', params: { upgradeId: up.id } });
      }
    }

    jogador.meta = Math.max(0, Math.round(jogador.meta - valorMaturado));
    eventos.push({ codigo: 'titulo_abatimento', params: { valor: valorMaturado, tipoTitulo: titulo.tipo } });
    return false;
  });
  return eventos;
}
