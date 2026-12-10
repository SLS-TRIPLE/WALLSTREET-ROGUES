// ================================================
// market.js
// Ações de mercado do jogo SINGLE-PLAYER (compra, venda, rituais, limites).
//
// O motor de simulação de preços (que era definido aqui) foi extraído para
// simulacao.js, um módulo puro sem dependências de navegador, compartilhado
// com o servidor multiplayer (server/sala.js). Este arquivo reexporta essas
// funções pra ninguém que já importava daqui precisar mudar nada.
// ================================================
import { t, WAIFU_FALAS, TABELAS_ESTADO } from './data.js';
import { sfxClick, sfxLucro, sfxTerror } from './audio.js';
import { getEstado, getAppState } from './state.js';
import { emit } from './events.js';
import { calcularPatrimonio, getSomaModificador } from './selectors.js';
import { escolherEstado, atualizarPrecos, registrarTeseDeMercado } from './simulacao.js';

export { escolherEstado, atualizarPrecos };

export function podeRealizarRitual() {
  const estado = getEstado();
  if (estado.opsRestantes > 0) return true;
  let sinergiaSangue = estado.contagemSinergias?.['pacto_sangue'] || 0;
  let sinergiaCaos = estado.contagemSinergias?.['caos_algo'] || 0;
  return (sinergiaSangue >= 10 && !estado.usouRitualExtra) || (sinergiaCaos >= 10 && estado.saldo >= 25);
}

function cobrarRitual(isCompra) {
  const estado = getEstado();
  let sinergiaSangue = estado.contagemSinergias?.['pacto_sangue'] || 0;
  if (estado.opsRestantes <= 0) {
    let sinergiaCaos = estado.contagemSinergias?.['caos_algo'] || 0;
    if (sinergiaSangue >= 10 && !estado.usouRitualExtra) {
      estado.usouRitualExtra = true;
      emit('news:add', { tag: t('SANGUE VIVO', 'LIVE BLOOD', 'SANGRE VIVA', '活血'), msg: t('Operação além do limite realizada!', 'Operation beyond the limit performed!', '¡Operación más allá del límite realizada!', '超出限额的操作已完成！'), corClass: 'tag-down' });
    } else if (sinergiaCaos >= 10) {
      estado.saldo -= 25;
      estado.saldo = +estado.saldo.toFixed(2);
      emit('news:add', { tag: t('SINGULARIDADE', 'SINGULARITY', 'SINGULARIDAD', '奇点'), msg: t('Ritual forçado por $25 almas!', 'Ritual forced for $25 souls!', '¡Ritual forzado por $25 almas!', '花费25灵魂强行完成仪式！'), corClass: 'tag-warn' });
    }
  }
  if (sinergiaSangue >= 3 && Math.random() <= 0.20) { //NOSONAR
    emit('news:add', { tag: t('PULSO VITAL', 'VITAL PULSE', 'PULSO VITAL', '生命脉动'), msg: t(`Tinta Fresca: ${isCompra ? 'O Pacto de Sangue pagou o ritual por você!' : 'A carnificina restaurou o seu ritual!'}`, `Fresh Ink: ${isCompra ? 'The Blood Pact paid for the ritual for you!' : 'The carnage restored your ritual!'}`, `Tinta Fresca: ${isCompra ? '¡El Pacto de Sangre pagó el ritual por ti!' : '¡La carnicería restauró tu ritual!'}`, `鲜血墨迹：${isCompra ? '血契替你支付了仪式！' : '杀戮恢复了你的仪式！'}`), corClass: 'tag-pink' });
  } else if (estado.opsRestantes > 0 && !getAppState().cheats.energia) {
    estado.opsRestantes--;
  }
}

// Limite físico de vasos disponível pra compra além de `acao.disponivel`,
// somando a Concessão do Estige, o modificador genérico 'limite_supply_bonus'
// e o Tier 2 (req 6) de mercado_sombrio ("Estoque Duplo"). Compartilhado por
// setarMax() e comprar() pra nunca ficarem em desacordo.
function calcularLimiteSupply(estado, acao) {
  let bonusFrac = estado.upgrades.includes('concessao_estige') ? 0.2 : 0;
  bonusFrac += getSomaModificador(estado, 'limite_supply_bonus');
  const sinergiaSombrio = estado.contagemSinergias?.['mercado_sombrio'] || 0;
  if (sinergiaSombrio >= 6) bonusFrac += 0.10;
  return bonusFrac > 0 ? acao.disponivel + Math.floor(acao.supplyTotal * bonusFrac) : acao.disponivel;
}

export function atualizarQtd(ticker, val) {
    const estado = getEstado();
    const acao = estado.acoes.find(a => a.ticker === ticker);
    if (acao) acao.qtdDesejada = Math.max(1, parseInt(val) || 1);
}

export function setarMax(ticker, tipo) {
  const estado = getEstado();
  const acao = estado.acoes.find(a => a.ticker === ticker);
  if (!acao) return;
  if (tipo === 'compra') {
    const limit = calcularLimiteSupply(estado, acao);
    let sinergiaCaronte = estado.contagemSinergias?.['sindicato_caronte'] || 0;
    let limiteEfetivo = sinergiaCaronte >= 10 ? Infinity : limit;
    acao.qtdDesejada = Math.min(Math.floor(estado.saldo / acao.preco), limiteEfetivo);
    if (acao.qtdDesejada === 0) acao.qtdDesejada = 1; // Se pode comprar 0, mostra 1 no input
  } else {
    acao.qtdDesejada = estado.carteira[ticker] || 1;
  }
  document.getElementById(`qtd-${ticker}`).value = acao.qtdDesejada;
}

export function comprar(ticker) {
  const estado = getEstado();
  emit('sfx:play', { sfx: sfxClick });
  if (!podeRealizarRitual()) return emit('news:add', { tag: t('ERRO', 'ERROR', 'ERROR', '错误'), msg: t('Seu corpo astral não suporta mais invocações por hoje!', 'Your astral body cannot handle more summons today!', '¡Tu cuerpo astral no soporta más invocaciones por hoy!', '你的星界之躯今天无法承受更多召唤了！'), corClass: 'tag-down' });

  const acao = estado.acoes.find(a => a.ticker === ticker);
  if (!acao.ativa || acao.suspensa) return;

  const qtd = Math.max(1, parseInt(document.getElementById(`qtd-${ticker}`).value) || 1);

  const limit = calcularLimiteSupply(estado, acao);
  let sinergiaCaronte = estado.contagemSinergias?.['sindicato_caronte'] || 0;
  let limiteEfetivo = sinergiaCaronte >= 10 ? Infinity : limit;
  if (qtd > limiteEfetivo) {
      emit('sfx:play', { sfx: sfxTerror, volume: 0.3 });
      emit('yumi:react', {tag: 'ERRO', msg: t('O receptáculo esgotou! Não há vasos físicos disponíveis no abismo.', 'The receptacle is depleted! No physical vessels available in the abyss.', '¡El receptáculo se agotó! No hay vasos físicos disponibles en el abismo.', '容器已耗尽！深渊中没有可用的实体容器了。'), corClass: 'tag-down'});
      return;
  }
  let sinergiaPoetica = estado.contagemSinergias?.['poetica_ruina'] || 0;
  let desconto = (estado.upgrades.includes('hipertrofia_desespero') && estado.diasQueda >= 2) ? (sinergiaPoetica >= 10 ? 0.50 : 0.85) : 1;
  if (desconto === 0.50) emit('news:add', { tag: t('OBRA PRIMA', 'MASTERPIECE', 'OBRA MAESTRA', '杰作'), msg: t('O sofrimento virou arte: -50% de desconto na invocação!', 'Suffering became art: -50% discount on summoning!', '¡El sufrimiento se convirtió en arte: -50% de descuento en la invocación!', '苦难化作艺术：召唤享5折优惠！'), corClass: 'tag-lavender' });
  // Desconto genérico dos pactos ('desconto_compra') + Tier 3 (req 10) de
  // mercado_sombrio ("Monopólio Sombrio": -10% permanente em toda invocação).
  let descontoExtra = getSomaModificador(estado, 'desconto_compra');
  let sinergiaSombrioCompra = estado.contagemSinergias?.['mercado_sombrio'] || 0;
  if (sinergiaSombrioCompra >= 10) descontoExtra -= 0.10;
  desconto *= Math.max(0.1, 1 + descontoExtra);
  const custoTotal = +(acao.preco * qtd * desconto).toFixed(2);

  if (estado.saldo < custoTotal) {
      emit('sfx:play', { sfx: sfxTerror, volume: 0.3 });
      emit('yumi:react', {tag: 'ERRO', msg: t('Faltam almas para o pacto.', 'Not enough souls for the pact.', 'Faltan almas para el pacto.', '灵魂不足，无法缔结契约。'), corClass: 'tag-down'});
      return;
  }

  const qtyAtual = estado.carteira[ticker] || 0;
  const pmAtual = estado.precoMedio[ticker] || 0;
  const novoPM = ((qtyAtual * pmAtual) + (qtd * acao.preco)) / (qtyAtual + qtd);

  estado.saldo -= custoTotal;
  estado.saldo = +estado.saldo.toFixed(2);
  estado.carteira[ticker] += qtd;
  estado.precoMedio[ticker] = novoPM;
  cobrarRitual(true);
  acao.qtdDesejada = 1;
  estado.operacoesRealizadasRun = (estado.operacoesRealizadasRun || 0) + 1; // Missão de Reencarnação do Peixe

  // --- MUDANÇA 4: Impacto do Jogador ---
  const impacto = qtd / acao.supplyTotal;
  estado.calorJogador[ticker] = (estado.calorJogador[ticker] || 0) + impacto;
  if (sinergiaCaronte < 10) acao.disponivel -= qtd;

  const valorOperacao = qtd * acao.preco;
  registrarTeseDeMercado(acao, valorOperacao, estado);

  emit('news:add', { tag: t('INVOCAÇÃO', 'SUMMONING', 'INVOCACIÓN', '召唤'), msg: t(`${qtd}x ${ticker} vinculada @ $${acao.preco.toFixed(2)}`, `${qtd}x ${ticker} bound @ $${acao.preco.toFixed(2)}`, `${qtd}x ${ticker} vinculada @ $${acao.preco.toFixed(2)}`, `已绑定 ${qtd}x ${ticker} @ $${acao.preco.toFixed(2)}`), corClass: 'tag-up' });
  emit('yumi:react', { tag: t('INVOCAÇÃO', 'SUMMONING', 'INVOCACIÓN', '召唤'), msg: WAIFU_FALAS.compra[window.getAlinhamentoYumi()][Math.floor(Math.random()*3)], corClass: 'tag-up' });

  if (estado.tutorialInicial.ativo && !estado.tutorialInicial.concluidas.comprouPrimeiraEntidade) {
    estado.tutorialInicial.concluidas.comprouPrimeiraEntidade = true;
    estado.tutorialInicial.etapa = 1;
    emit('tutorial:next_step');
  }
}

// `qtdForcada` (opcional) permite chamar vender() sem depender do <input>
// da tela — usado por venderTudo() abaixo, que precisa vender a posição
// INTEIRA de várias entidades de uma vez, não o que estiver digitado (ou
// não) em cada campinho individual.
export function vender(ticker, qtdForcada) {
  const estado = getEstado();
  emit('sfx:play', { sfx: sfxClick });
  if (!podeRealizarRitual()) return emit('news:add', { tag: t('ERRO', 'ERROR', 'ERROR', '错误'), msg: t('Seu corpo astral não suporta mais invocações por hoje!', 'Your astral body cannot handle more summons today!', '¡Tu cuerpo astral no soporta más invocaciones por hoy!', '你的星界之躯今天无法承受更多召唤了！'), corClass: 'tag-down' });

  const acao = estado.acoes.find(a => a.ticker === ticker);
  if (acao.suspensa) {
    if (estado.personagem === 'mosca') emit('news:add', { tag: t('MOSCA', 'FLY', 'MOSCA', '苍蝇'), msg: t('Sem Apego: Entidade dizimada banida para o vazio.', 'No Attachment: Decimated entity banished to the void.', 'Sin Apego: Entidad diezmada desterrada al vacío.', '无所执着：被摧毁的实体已被逐入虚空。'), corClass: 'tag-warn' });
    else return emit('news:add', { tag: t('LIMBO', 'LIMBO', 'LIMBO', '灵薄狱'), msg: t('O Limbo acorrentou o ativo. O banimento foi negado pelo plano astral.', 'Limbo has chained the asset. The banishment was denied by the astral plane.', 'El Limbo encadenó el activo. El destierro fue denegado por el plano astral.', '灵薄狱锁住了这个资产。星界拒绝了此次驱逐。'), corClass: 'tag-down' });
  }

  const qtd = qtdForcada !== undefined
    ? Math.max(1, Math.floor(qtdForcada))
    : Math.max(1, parseInt(document.getElementById(`qtd-${ticker}`).value) || 1);
  if (estado.carteira[ticker] < qtd) return emit('news:add', { tag: t('ERRO', 'ERROR', 'ERROR', '错误'), msg: t('Sua alma não tem controle desta entidade para bani-la.', 'Your soul does not have control of this entity to banish it.', 'Tu alma no tiene control de esta entidad para desterrarla.', '你的灵魂尚未掌控这个实体，无法将其驱逐。'), corClass: 'tag-down' });

  let preco = acao.preco;

  let sinergiaSangue = estado.contagemSinergias?.['pacto_sangue'] || 0;
  if (sinergiaSangue >= 6 && acao.segurado) preco *= 1.15;
  else if (ticker === 'LSL' && estado.upgrades.includes('insider')) preco *= 1.15;

  let sinergiaCaronte = estado.contagemSinergias?.['sindicato_caronte'] || 0;
  if (sinergiaCaronte >= 3) preco *= 1.03; // Tier 1 "Rotas Clandestinas": desvio passivo menor
  if (sinergiaCaronte >= 6) { preco *= 1.10; emit('news:add', { tag: t('DESVIO', 'DIVERSION', 'DESVÍO', '转移'), msg: t('Desvio de Carga (Sindicato): +10% no valor da venda!', 'Cargo Diversion (Syndicate): +10% on sale value!', '¡Desvío de Carga (Sindicato): +10% en el valor de venta!', '货物转移（辛迪加）：卖出价值+10%！'), corClass: 'tag-up' }); }
  preco *= (1 + getSomaModificador(estado, 'bonus_venda'));
  if (estado.bonusDrift.cebolaRoxa) preco *= 1.15; // Cebola Roxa Amaldiçoada (Alinhamento Oposto)
  preco = +preco.toFixed(2);

  const pm = estado.precoMedio[ticker] || 0;
  const plPct = pm > 0 ? ((preco - pm) / pm) * 100 : 0;

  if (estado.upgrades.includes('clausula_dupla') && plPct > 20) {
    emit('karma:add', 5);
    emit('news:add', { tag: t('KARMA', 'KARMA', 'KARMA', '业力'), msg: t(`Cláusula de Sangue: Lucro alto rendeu +5 Karma!`, `Blood Clause: High profit yielded +5 Karma!`, `Cláusula de Sangre: ¡Una ganancia alta rindió +5 Karma!`, `血契条款：高额利润带来+5业力！`), corClass: 'tag-sys' });
  }

  if (preco < pm && estado.upgrades.includes('selo_lucro') && !estado.usouSeloLucro && estado.saldo >= 15) {
    estado.saldo -= 15;
    estado.usouSeloLucro = true;
    const perdaTotal = (pm - preco) * qtd;
    const compensacao = perdaTotal / 2;
    estado.saldo += compensacao;
    emit('news:add', { tag: t('SELO', 'SEAL', 'SELLO', '封印'), msg: t(`Seguro de Perda ativado! O abismo cobriu 50% do prejuízo ($${compensacao.toFixed(2)}) por $15.`, `Loss Insurance activated! The abyss covered 50% of the loss ($${compensacao.toFixed(2)}) for $15.`, `¡Seguro de Pérdida activado! El abismo cubrió el 50% de la pérdida ($${compensacao.toFixed(2)}) por $15.`, `亏损保险已激活！深渊以$15的代价承担了50%的损失（$${compensacao.toFixed(2)}）。`), corClass: 'tag-warn' });
  }

  if (estado.upgrades.includes('terceiro_olho') && acao.intelAnjo) {
    const dist = TABELAS_ESTADO[acao.tipo] || TABELAS_ESTADO.media;
    const contagem = {};
    dist.forEach(s => contagem[s] = (contagem[s] || 0) + 1);
    const maxFreq = Math.max(...Object.values(contagem));
    const maiores = Object.keys(contagem).filter(k => contagem[k] === maxFreq);

    if (maiores.includes(acao.estadoMercado)) {
      preco *= 1.10;
      preco = +preco.toFixed(2);
      emit('news:add', { tag: t('PREVISÃO EXATA', 'EXACT PREDICTION', 'PREDICCIÓN EXACTA', '精确预测'), msg: t('+10% de lucro por seguir o Anjo', '+10% profit for following the Angel', '+10% de ganancia por seguir al Ángel', '因追随天使而获得+10%利润'), corClass: 'tag-up' });
    }
  }

  estado.saldo += preco * qtd;
  estado.saldo = +estado.saldo.toFixed(2);
  estado.carteira[ticker] -= qtd;
  cobrarRitual(false);
  acao.qtdDesejada = 1;
  estado.operacoesRealizadasRun = (estado.operacoesRealizadasRun || 0) + 1; // Missão de Reencarnação do Peixe

  // --- MUDANÇA 4: Impacto do Jogador ---
  const impacto = qtd / acao.supplyTotal;
  estado.calorJogador[ticker] = (estado.calorJogador[ticker] || 0) - impacto;
  acao.disponivel += qtd;

  if (estado.carteira[ticker] === 0) estado.precoMedio[ticker] = 0;

  emit('sfx:play', { sfx: sfxLucro });
  emit('news:add', { tag: t('BANIMENTO', 'BANISHMENT', 'DESTIERRO', '驱逐'), msg: t(`${qtd}x ${ticker} banida @ $${preco.toFixed(2)}`, `${qtd}x ${ticker} banished @ $${preco.toFixed(2)}`, `${qtd}x ${ticker} desterrada @ $${preco.toFixed(2)}`, `已驱逐 ${qtd}x ${ticker} @ $${preco.toFixed(2)}`), corClass: 'tag-sys' });

  const isLucro = preco >= pm;
  const alinhamento = window.getAlinhamentoYumi();
  const falas = isLucro ? WAIFU_FALAS.venda_lucro[alinhamento] : WAIFU_FALAS.venda_preju[alinhamento];
  emit('yumi:react', {tag: 'BANIMENTO', msg: falas[Math.floor(Math.random()*3)], corClass: isLucro ? 'tag-up' : 'tag-down'});
}

// Botão de pânico: bane a posição INTEIRA de toda entidade que o jogador
// possua (reaproveita vender() ticker por ticker, então preço/sinergias/
// Yumi/etc. continuam exatamente iguais a vender manualmente — só poupa o
// trabalho de digitar a quantidade e clicar em cada card). Entidades presas
// no Limbo ficam de fora (a Mosca já é uma exceção dentro do próprio
// vender()). Para assim que os Rituais acabarem, com um aviso do quanto
// sobrou pra vender — não deixa a fila de erros repetidos poluir o log.
export function venderTudo() {
  const estado = getEstado();
  const alvos = estado.acoes.filter(a => (estado.carteira[a.ticker] || 0) > 0 && (!a.suspensa || estado.personagem === 'mosca'));

  if (alvos.length === 0) {
    emit('news:add', { tag: t('LIQUIDAÇÃO TOTAL', 'FULL LIQUIDATION', 'LIQUIDACIÓN TOTAL', '全部清算'), msg: t('Não há nada pra banir — sua carteira já está vazia.', 'Nothing to banish — your portfolio is already empty.', 'No hay nada que desterrar — tu cartera ya está vacía.', '没有什么可以驱逐的——你的持仓已经空了。'), corClass: 'tag-warn' });
    return;
  }

  let vendidos = 0;
  for (const a of alvos) {
    if (!podeRealizarRitual()) break;
    vender(a.ticker, estado.carteira[a.ticker]);
    vendidos++;
  }

  if (vendidos === alvos.length) {
    emit('news:add', { tag: t('LIQUIDAÇÃO TOTAL', 'FULL LIQUIDATION', 'LIQUIDACIÓN TOTAL', '全部清算'), msg: t(`Carteira inteira banida: ${vendidos} entidade(s).`, `Entire portfolio banished: ${vendidos} entity(ies).`, `Cartera entera desterrada: ${vendidos} entidad(es).`, `整个持仓已驱逐：共${vendidos}个实体。`), corClass: 'tag-sys' });
  } else {
    emit('news:add', { tag: t('RITUAIS ESGOTADOS', 'RITUALS DEPLETED', 'RITUALES AGOTADOS', '仪式耗尽'), msg: t(`Banidas ${vendidos} de ${alvos.length} posições antes de acabarem os Rituais de Permuta.`, `Banished ${vendidos} of ${alvos.length} positions before running out of Exchange Rituals.`, `Desterradas ${vendidos} de ${alvos.length} posiciones antes de quedarte sin Rituales de Permuta.`, `在交易仪式耗尽前，已驱逐${alvos.length}个仓位中的${vendidos}个。`), corClass: 'tag-warn' });
  }
}

export function toggleSeguro(ticker) {
  const estado = getEstado();
  emit('sfx:play', { sfx: sfxClick });
  const acao = estado.acoes.find(a => a.ticker === ticker);
  if (!acao || acao.suspensa) return;
  acao.segurado = !acao.segurado;

  if (acao.segurado) { //NOSONAR
    emit('news:add', { tag: t('SELO', 'SEAL', 'SELLO', '封印'), msg: t(`Selo de Retenção ativado em ${ticker}. Dízimo de proteção será cobrado.`, `Retention Seal activated on ${ticker}. Protection tithe will be charged.`, `Sello de Retención activado en ${ticker}. Se cobrará un diezmo de protección.`, `已在${ticker}上激活留置封印。将收取保护性什一税。`), corClass: 'tag-warn' });
    emit('yumi:react', {tag: 'SELO', msg: t('Melhor reter do que ser roubado pelos deuses fiscais.', 'Better to retain than to be robbed by the fiscal gods.', 'Mejor retener que ser robado por los dioses fiscales.', '与其被税务之神掠夺，不如自己留置。'), corClass: 'tag-warn'});
  } else {
    emit('news:add', { tag: t('SELO', 'SEAL', 'SELLO', '封印'), msg: t(`Proteção removida de ${ticker}.`, `Protection removed from ${ticker}.`, `Protección removida de ${ticker}.`, `已移除${ticker}的保护。`), corClass: 'tag-sys' });
  }
}
