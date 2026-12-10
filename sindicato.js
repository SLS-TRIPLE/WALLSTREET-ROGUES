// ================================================
// sindicato.js
// Crimes do Sindicato pras salas multiplayer — extraído de
// engine.js:contratarCrime/getCustoDinamico/getSuspeitaDinamica como
// funções puras por jogador. Os efeitos que mexem numa ação (pump/dump,
// fraude, embargo) afetam o mercado COMPARTILHADO — decisão explícita do
// usuário: crimes/súplicas devem valer pra sala inteira, não só pra quem
// contratou o serviço.
//
// 'fuga_vip' e 'bode' foram adaptados: o single-player usa NPCs
// (tradersAtivos) e um sistema de auto-liquidação em crashes futuros que
// não existem no motor multiplayer — aqui 'fuga_vip' liquida a posição
// atual na hora (proteção imediata em vez de futura) e 'bode' sempre limpa
// a suspeita (não há NPC pra incriminar em uma sala só de jogadores reais).
// ================================================
import { SINDICATO_CRIMES } from './data.js';
import { getEvilMultiplier, getSomaModificador } from './selectors.js';

const CRIMES_COM_ALVO = new Set(['ataque_pump', 'ataque_dump', 'fuga_vip', 'fraude_eco', 'embargo']);

export function getCustoDinamicoCrime(jogador, percentual) {
  return Math.max(1, Math.round(jogador.metaBase * percentual));
}

export function getSuspeitaDinamica(jogador, suspeitaOriginal) {
  if (suspeitaOriginal <= 0) return suspeitaOriginal; // Não mexe em ações de "Lavagem"
  let multiplicador = 1;
  if (jogador.karma < 0) {
    const desconto = Math.min(0.5, Math.abs(jogador.karma) / 200);
    multiplicador *= (1 - desconto);
  }
  multiplicador *= (1 + getSomaModificador(jogador, 'suspeita_crime_reducao'));
  return Math.max(0, Math.round(suspeitaOriginal * multiplicador));
}

// Retorna sempre {erro: 'codigo'} (chave estável, não prose) ou
// {ok:true, codigo, params} — nunca texto pronto. O servidor não sabe em
// que idioma cada jogador está; quem traduz é o cliente de cada um (ver
// eventosMultiplayer.js), usando esse código como chave de busca.
export function contratarCrime(jogador, acao, idCrime) {
  const crime = SINDICATO_CRIMES.find((c) => c.id === idCrime);
  if (!crime) return { erro: 'crime_desconhecido' };
  if (CRIMES_COM_ALVO.has(idCrime) && !acao) return { erro: 'escolha_entidade_alvo' };

  let custoReal = getCustoDinamicoCrime(jogador, crime.custoPct);
  custoReal /= getEvilMultiplier(jogador);
  custoReal = Math.max(0, Math.round(custoReal * (1 + getSomaModificador(jogador, 'custo_crime_reducao'))));

  if (jogador.saldo < custoReal && custoReal > 0) return { erro: 'fundos_insuficientes' };

  const suspeitaReal = getSuspeitaDinamica(jogador, crime.suspeitaBase);

  jogador.saldo = +(jogador.saldo - custoReal).toFixed(2);
  jogador.suspeita = Math.max(0, (jogador.suspeita || 0) + suspeitaReal);
  jogador.crimesContratadosRun = (jogador.crimesContratadosRun || 0) + 1;

  let codigo = 'crime_executado';
  let params = { crimeId: idCrime };

  switch (idCrime) {
    case 'ataque_pump':
      acao.proximoEstado = 'hype';
      break;
    case 'ataque_dump':
      acao.proximoEstado = 'panico';
      break;
    case 'fuga_vip': {
      const qtd = jogador.carteira[acao.ticker] || 0;
      if (qtd > 0) {
        const total = +(acao.preco * qtd).toFixed(2);
        jogador.saldo = +(jogador.saldo + total).toFixed(2);
        jogador.carteira[acao.ticker] = 0;
        jogador.precoMedio[acao.ticker] = 0;
        acao.disponivel += qtd;
        codigo = 'crime_fuga_vip_sucesso';
        params = { ticker: acao.ticker, total };
      } else {
        codigo = 'crime_fuga_vip_vazio';
        params = {};
      }
      break;
    }
    case 'lavagem':
      // A matemática da suspeita acima já aplicou a redução (suspeitaBase negativo).
      break;
    case 'fraude_eco':
      acao.precoBase = +(acao.precoBase * 1.20).toFixed(2);
      break;
    case 'embargo':
      acao.embargoDias = 3;
      break;
    case 'bode':
      jogador.suspeita = 0;
      codigo = 'crime_bode';
      params = {};
      break;
    default:
      break;
  }

  return { ok: true, codigo, params };
}
