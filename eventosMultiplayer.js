// ================================================
// eventosMultiplayer.js
// Tradutor de eventos multiplayer — o SERVIDOR (server/sala.js e
// supabase/functions/_shared/sala-online-logica.js) nunca manda texto
// pronto pro log da sala ou pros resultados de ação: ele manda um par
// {codigo, params} language-neutro, porque não tem como saber em que
// idioma cada jogador conectado está (e numa sala compartilhada, podem ser
// idiomas DIFERENTES ao mesmo tempo). Este módulo roda só no navegador de
// cada jogador e monta a frase final usando o `t()` local — que já reflete
// o idioma daquele jogador específico.
//
// Reaproveita os catálogos que o cliente já importa de data.js
// (upgradesData, SINDICATO_CRIMES, MILAGRES_DATA, TITULOS_CONFIG,
// padroesMercado) pra resolver nomes — esses catálogos já são bilíngues
// via t(), então só precisamos das FRASES-MODELO em volta deles aqui.
// ================================================
import { t, upgradesData, sinergiasData, SINDICATO_CRIMES, MILAGRES_DATA, TITULOS_CONFIG, padroesMercado, acoesData } from './data.js';
import { escapeHtml } from './sanitize.js';

function nomeUpgrade(id) {
  return upgradesData.find((u) => u.id === id)?.nome || id;
}
function nomeCrime(id) {
  return SINDICATO_CRIMES.find((c) => c.id === id)?.nome || id;
}
function nomeMilagre(id) {
  return MILAGRES_DATA.find((m) => m.id === id)?.nome || id;
}
function nomeTitulo(id) {
  return TITULOS_CONFIG.find((c) => c.id === id)?.nome || id;
}
function nomeSinergia(tag) {
  return sinergiasData[tag]?.nome || tag;
}
function nomeEntidade(ticker) {
  return acoesData.find((a) => a.ticker === ticker)?.nome || ticker;
}

// Cada entrada devolve {tag, msg} já no idioma do jogador atual. `p` é o
// `params` que veio do servidor.
const EVENTOS = {
  sistema_sala_criada: () => ({ tag: t('SISTEMA', 'SYSTEM', 'SISTEMA', '系统'), msg: t('Sala criada. O Mercado das Almas está aberto.', 'Room created. The Soul Market is open.', 'Sala creada. El Mercado de las Almas está abierto.', '房间已创建。灵魂市场已开放。') }),
  sistema_entrou: (p) => ({ tag: t('SISTEMA', 'SYSTEM', 'SISTEMA', '系统'), msg: t(`${p.nome} entrou na sala.`, `${p.nome} joined the room.`, `${p.nome} entró a la sala.`, `${p.nome} 进入了房间。`) }),
  sistema_saiu: (p) => ({ tag: t('SISTEMA', 'SYSTEM', 'SISTEMA', '系统'), msg: t(`${p.nome} saiu da sala.`, `${p.nome} left the room.`, `${p.nome} salió de la sala.`, `${p.nome} 离开了房间。`) }),
  sistema_novo_host: (p) => ({ tag: t('SISTEMA', 'SYSTEM', 'SISTEMA', '系统'), msg: t(`${p.nome} agora é o host.`, `${p.nome} is now the host.`, `${p.nome} ahora es el host.`, `${p.nome} 现在是房主。`) }),
  sistema_pronto: (p) => ({ tag: t('SISTEMA', 'SYSTEM', 'SISTEMA', '系统'), msg: t(`${p.nome} está pronto.`, `${p.nome} is ready.`, `${p.nome} está listo.`, `${p.nome} 已准备好。`) }),
  sistema_aguardando: (p) => ({ tag: t('SISTEMA', 'SYSTEM', 'SISTEMA', '系统'), msg: t(`${p.nome} está aguardando.`, `${p.nome} is waiting.`, `${p.nome} está esperando.`, `${p.nome} 正在等待。`) }),

  invocacao: (p) => ({ tag: t('INVOCAÇÃO', 'SUMMONING', 'INVOCACIÓN', '召唤'), msg: t(`${p.nome} invocou ${p.qtd}x ${p.ticker} @ $${p.preco.toFixed(2)}`, `${p.nome} summoned ${p.qtd}x ${p.ticker} @ $${p.preco.toFixed(2)}`, `${p.nome} invocó ${p.qtd}x ${p.ticker} @ $${p.preco.toFixed(2)}`, `${p.nome} 召唤了 ${p.qtd}x ${p.ticker} @ $${p.preco.toFixed(2)}`) }),
  banimento: (p) => ({ tag: t('BANIMENTO', 'BANISHMENT', 'DESTIERRO', '驱逐'), msg: t(`${p.nome} baniu ${p.qtd}x ${p.ticker} @ $${p.preco.toFixed(2)}`, `${p.nome} banished ${p.qtd}x ${p.ticker} @ $${p.preco.toFixed(2)}`, `${p.nome} desterró ${p.qtd}x ${p.ticker} @ $${p.preco.toFixed(2)}`, `${p.nome} 驱逐了 ${p.qtd}x ${p.ticker} @ $${p.preco.toFixed(2)}`) }),
  mercado_flutuou: (p) => ({ tag: p.ticker, msg: t(`${nomeEntidade(p.ticker)} flutuou no mercado.`, `${nomeEntidade(p.ticker)} shifted in the market.`, `${nomeEntidade(p.ticker)} fluctuó en el mercado.`, `${nomeEntidade(p.ticker)} 在市场中波动了。`) }),

  rotacao: (p) => ({ tag: t('ROTAÇÃO', 'ROTATION', 'ROTACIÓN', '轮转'), msg: t(`A rotação ${p.dia} começou.`, `Rotation ${p.dia} has begun.`, `La rotación ${p.dia} comenzó.`, `第${p.dia}轮开始了。`) }),
  julgamento_inicio: (p) => ({ tag: t('JULGAMENTO', 'JUDGMENT', 'JUICIO', '审判'), msg: t(`O Ciclo ${p.quinzena} começou. Os Credores fizeram as contas.`, `Cycle ${p.quinzena} has begun. The Creditors did the math.`, `El Ciclo ${p.quinzena} comenzó. Los Acreedores hicieron las cuentas.`, `第${p.quinzena}周期开始了。债主们已经算好账了。`) }),

  titulo_alocado: (p) => ({ tag: t('TÍTULO', 'BOND', 'BONO', '债券'), msg: t(`${p.nome} alocou $${p.valorFace} em ${nomeTitulo(p.tipoId)}.`, `${p.nome} allocated $${p.valorFace} to ${nomeTitulo(p.tipoId)}.`, `${p.nome} asignó $${p.valorFace} a ${nomeTitulo(p.tipoId)}.`, `${p.nome} 将$${p.valorFace}投入了${nomeTitulo(p.tipoId)}。`) }),
  titulo_clausula_oculta: (p) => ({ tag: t('CLÁUSULA OCULTA', 'HIDDEN CLAUSE', 'CLÁUSULA OCULTA', '隐藏条款'), msg: t(`${p.nome}: letras miúdas pagaram +$${p.bonus.toFixed(2)} de bônus em ${nomeTitulo(p.tipoTitulo)}.`, `${p.nome}: fine print paid off +$${p.bonus.toFixed(2)} bonus on ${nomeTitulo(p.tipoTitulo)}.`, `${p.nome}: la letra pequeña pagó +$${p.bonus.toFixed(2)} de bono en ${nomeTitulo(p.tipoTitulo)}.`, `${p.nome}：细则条款带来了+$${p.bonus.toFixed(2)}的${nomeTitulo(p.tipoTitulo)}额外收益。`) }),
  titulo_milagre_final: (p) => ({ tag: t('MILAGRE FINAL', 'FINAL MIRACLE', 'MILAGRO FINAL', '最终奇迹'), msg: t(`${p.nome}: título concedeu o pacto ${nomeUpgrade(p.upgradeId)}!`, `${p.nome}: bond granted the pact ${nomeUpgrade(p.upgradeId)}!`, `${p.nome}: ¡el bono concedió el pacto ${nomeUpgrade(p.upgradeId)}!`, `${p.nome}：债券授予了契约${nomeUpgrade(p.upgradeId)}！`) }),
  titulo_abatimento: (p) => ({ tag: t('ABATIMENTO CÁRMICO', 'KARMIC DEDUCTION', 'DEDUCCIÓN KÁRMICA', '业力扣减'), msg: t(`${p.nome}: $${p.valor.toFixed(2)} (${nomeTitulo(p.tipoTitulo)}) abateu a Meta.`, `${p.nome}: $${p.valor.toFixed(2)} (${nomeTitulo(p.tipoTitulo)}) reduced the Goal.`, `${p.nome}: $${p.valor.toFixed(2)} (${nomeTitulo(p.tipoTitulo)}) redujo la Meta.`, `${p.nome}：$${p.valor.toFixed(2)}（${nomeTitulo(p.tipoTitulo)}）抵扣了目标。`) }),

  pacto_escolhido_dinheiro: (p) => ({ tag: t('PACTO', 'PACT', 'PACTO', '契约'), msg: t(`${p.nome} escolheu dinheiro.`, `${p.nome} chose cash.`, `${p.nome} eligió dinero.`, `${p.nome} 选择了现金。`) }),
  pacto_escolhido_upgrade: (p) => ({ tag: t('PACTO', 'PACT', 'PACTO', '契约'), msg: t(`${p.nome} escolheu o pacto ${nomeUpgrade(p.upgradeId)}.`, `${p.nome} chose the pact ${nomeUpgrade(p.upgradeId)}.`, `${p.nome} eligió el pacto ${nomeUpgrade(p.upgradeId)}.`, `${p.nome} 选择了契约${nomeUpgrade(p.upgradeId)}。`) }),

  rank_batido: (p) => {
    const pedacos = [];
    if (p.karmaGanho) pedacos.push(t(`${p.karmaGanho > 0 ? '+' : ''}${p.karmaGanho} Karma`, `${p.karmaGanho > 0 ? '+' : ''}${p.karmaGanho} Karma`, `${p.karmaGanho > 0 ? '+' : ''}${p.karmaGanho} Karma`, `${p.karmaGanho > 0 ? '+' : ''}${p.karmaGanho} 业力`));
    (p.pactosGratisIds || []).forEach((id) => pedacos.push(t(`Pacto grátis: ${nomeUpgrade(id)}`, `Free Pact: ${nomeUpgrade(id)}`, `Pacto gratis: ${nomeUpgrade(id)}`, `免费契约：${nomeUpgrade(id)}`)));
    if (p.sinergiaBonusTag) pedacos.push(t(`+${p.sinergiaBonusPontos} pontos de ${nomeSinergia(p.sinergiaBonusTag)}`, `+${p.sinergiaBonusPontos} ${nomeSinergia(p.sinergiaBonusTag)} points`, `+${p.sinergiaBonusPontos} puntos de ${nomeSinergia(p.sinergiaBonusTag)}`, `+${p.sinergiaBonusPontos} ${nomeSinergia(p.sinergiaBonusTag)}点`));
    const recompensasTexto = pedacos.length > 0 ? pedacos.join(' · ') : t('Sem recompensa extra.', 'No extra reward.', 'Sin recompensa extra.', '没有额外奖励。');
    return { tag: `${t('RANK', 'RANK', 'RANK', '等级')} ${p.rankLetra}`, msg: t(`${p.nome} bateu a Meta (+${p.desempenhoPct.toFixed(1)}%). ${recompensasTexto}`, `${p.nome} beat the Goal (+${p.desempenhoPct.toFixed(1)}%). ${recompensasTexto}`, `${p.nome} superó la Meta (+${p.desempenhoPct.toFixed(1)}%). ${recompensasTexto}`, `${p.nome} 达成了目标（+${p.desempenhoPct.toFixed(1)}%）。${recompensasTexto}`) };
  },
  morte_eliminado: (p) => ({ tag: t('MORTE', 'DEATH', 'MUERTE', '死亡'), msg: t(`${p.nome} não bateu a Meta ($${p.meta}) e foi eliminado com $${p.patrimonio.toFixed(2)}.`, `${p.nome} missed the Goal ($${p.meta}) and was eliminated with $${p.patrimonio.toFixed(2)}.`, `${p.nome} no alcanzó la Meta ($${p.meta}) y fue eliminado con $${p.patrimonio.toFixed(2)}.`, `${p.nome} 未能达成目标（$${p.meta}），以$${p.patrimonio.toFixed(2)}的资产被淘汰。`) }),

  crime_executado: (p) => ({ tag: t('SINDICATO', 'SYNDICATE', 'SINDICATO', '辛迪加'), msg: t(`${p.nome}: serviço '${nomeCrime(p.crimeId)}' executado.`, `${p.nome}: service '${nomeCrime(p.crimeId)}' executed.`, `${p.nome}: servicio '${nomeCrime(p.crimeId)}' ejecutado.`, `${p.nome}：服务"${nomeCrime(p.crimeId)}"已执行。`) }),
  crime_fuga_vip_sucesso: (p) => ({ tag: t('FUGA VIP', 'VIP ESCAPE', 'FUGA VIP', 'VIP逃脱'), msg: t(`${p.nome}: posição em ${p.ticker} liquidada a tempo por $${p.total.toFixed(2)}.`, `${p.nome}: position in ${p.ticker} liquidated in time for $${p.total.toFixed(2)}.`, `${p.nome}: posición en ${p.ticker} liquidada a tiempo por $${p.total.toFixed(2)}.`, `${p.nome}：在${p.ticker}的仓位及时以$${p.total.toFixed(2)}清算。`) }),
  crime_fuga_vip_vazio: (p) => ({ tag: t('FUGA VIP', 'VIP ESCAPE', 'FUGA VIP', 'VIP逃脱'), msg: t(`${p.nome} contratou Fuga VIP, mas não tinha posição pra proteger.`, `${p.nome} hired VIP Escape, but had no position to protect.`, `${p.nome} contrató Fuga VIP, pero no tenía posición que proteger.`, `${p.nome} 雇用了VIP逃脱，但没有需要保护的仓位。`) }),
  crime_bode: (p) => ({ tag: t('BODE EXPIATÓRIO', 'SCAPEGOAT', 'CHIVO EXPIATORIO', '替罪羊'), msg: t(`${p.nome}: a propina limpou seu nome.`, `${p.nome}: the bribe cleared their name.`, `${p.nome}: el soborno limpió su nombre.`, `${p.nome}：贿赂洗清了他的名声。`) }),

  milagre_fe_perdao: (p) => ({ tag: t('ASCENSÃO', 'ASCENSION', 'ASCENSIÓN', '飞升'), msg: t(`${p.nome}: os Arcanjos perdoaram a ousadia — nenhum Karma foi perdido.`, `${p.nome}: the Archangels forgave the boldness — no Karma was lost.`, `${p.nome}: los Arcángeles perdonaron el atrevimiento — no se perdió Karma.`, `${p.nome}：大天使们原谅了这份放肆——没有损失业力。`) }),
  milagre_garantido_refund: (p) => ({ tag: t('MILAGRE GARANTIDO', 'GUARANTEED MIRACLE', 'MILAGRO GARANTIZADO', '保证奇迹'), msg: t(`${p.nome}: Milagre Garantido devolveu $${p.valor.toFixed(2)}.`, `${p.nome}: Guaranteed Miracle refunded $${p.valor.toFixed(2)}.`, `${p.nome}: el Milagro Garantizado devolvió $${p.valor.toFixed(2)}.`, `${p.nome}：保证奇迹返还了$${p.valor.toFixed(2)}。`) }),

  demonio_traicao: (p) => ({ tag: t('TRAIÇÃO', 'BETRAYAL', 'TRAICIÓN', '背叛'), msg: t(`${p.nome}: TRAIÇÃO! Propina insuficiente ($${p.propina}). O insider vazou os dados de ${p.ticker} e o mercado despencou.`, `${p.nome}: BETRAYAL! Insufficient bribe ($${p.propina}). The insider leaked ${p.ticker}'s data and the market crashed.`, `${p.nome}: ¡TRAICIÓN! Soborno insuficiente ($${p.propina}). El infiltrado filtró los datos de ${p.ticker} y el mercado se desplomó.`, `${p.nome}：背叛！贿赂不足（$${p.propina}）。内线泄露了${p.ticker}的数据，市场崩盘了。`) }),
};

// Um evento de sucesso/falha de milagre por entidade portável (ver
// suplicas.js:MILAGRES_PORTAVEIS) — gerado em vez de escrito à mão porque
// a frase segue o mesmo molde pros 5, só troca o "ator" e o efeito.
const MILAGRE_SUCESSO_TXT = {
  absolvicao: () => t('sua ficha no Sindicato foi purificada', 'their Syndicate file was purified', 'su ficha en el Sindicato fue purificada', '他在辛迪加的档案被净化了'),
  logistico: (ticker) => t(`o Barqueiro desviou suprimentos pra ${ticker}`, `the Ferryman diverted supplies to ${ticker}`, `el Barquero desvió suministros hacia ${ticker}`, `摆渡人将补给转移给了${ticker}`),
  doutora: (ticker) => t(`a Bruxa Acadêmica hypou ${ticker}`, `the Academic Witch hyped ${ticker}`, `la Bruja Académica hizo hype de ${ticker}`, `学院女巫为${ticker}炒热了话题`),
  marombeira: (ticker) => t(`milhões de seguidores compraram ${ticker}`, `millions of followers bought ${ticker}`, `millones de seguidores compraron ${ticker}`, `数百万粉丝买入了${ticker}`),
  enxadrista: (ticker) => t(`o Oráculo previu a glória de ${ticker}`, `the Oracle predicted the glory of ${ticker}`, `el Oráculo predijo la gloria de ${ticker}`, `神谕者预言了${ticker}的辉煌`),
};
const MILAGRE_FALHA_TXT = {
  absolvicao: () => t('os Anjos rejeitaram — Auditoria Imediata!', 'the Angels rejected — Immediate Audit!', 'los Ángeles rechazaron — ¡Auditoría Inmediata!', '天使们拒绝了——立即审计！'),
  logistico: (ticker) => t(`o Barqueiro foi pego! ${ticker} em colapso`, `the Ferryman was caught! ${ticker} is collapsing`, `¡el Barquero fue atrapado! ${ticker} colapsando`, `摆渡人被抓了！${ticker}正在崩溃`),
  doutora: (ticker) => t(`a tese foi refutada! Pânico em ${ticker} e perda de Karma`, `the thesis was refuted! Panic in ${ticker} and Karma lost`, `¡la tesis fue refutada! Pánico en ${ticker} y pérdida de Karma`, `论点被推翻了！${ticker}陷入恐慌并损失业力`),
  marombeira: (ticker) => t(`a Súcubo foi cancelada! ${ticker} estagnou`, `the Succubus was canceled! ${ticker} stagnated`, `¡la Súcubo fue cancelada! ${ticker} se estancó`, `魅魔被封杀了！${ticker}陷入停滞`),
  enxadrista: (ticker) => t(`a profecia se inverteu contra ${ticker}`, `the prophecy backfired against ${ticker}`, `la profecía se volvió en contra de ${ticker}`, `预言反噬了${ticker}`),
};
Object.keys(MILAGRE_SUCESSO_TXT).forEach((id) => {
  EVENTOS[`milagre_sucesso_${id}`] = (p) => ({ tag: t('MILAGRE', 'MIRACLE', 'MILAGRO', '奇迹'), msg: t(`${p.nome}: ${nomeMilagre(id)} — ${MILAGRE_SUCESSO_TXT[id](p.ticker)}!`, `${p.nome}: ${nomeMilagre(id)} — ${MILAGRE_SUCESSO_TXT[id](p.ticker)}!`, `${p.nome}: ${nomeMilagre(id)} — ¡${MILAGRE_SUCESSO_TXT[id](p.ticker)}!`, `${p.nome}：${nomeMilagre(id)}——${MILAGRE_SUCESSO_TXT[id](p.ticker)}！`) });
  EVENTOS[`milagre_falha_${id}`] = (p) => ({ tag: t('IRA DIVINA', 'DIVINE WRATH', 'IRA DIVINA', '神怒'), msg: t(`${p.nome}: ${nomeMilagre(id)} falhou — ${MILAGRE_FALHA_TXT[id](p.ticker)}!`, `${p.nome}: ${nomeMilagre(id)} failed — ${MILAGRE_FALHA_TXT[id](p.ticker)}!`, `${p.nome}: ${nomeMilagre(id)} falló — ¡${MILAGRE_FALHA_TXT[id](p.ticker)}!`, `${p.nome}：${nomeMilagre(id)}失败了——${MILAGRE_FALHA_TXT[id](p.ticker)}！`) });
});

// Traduz um evento de log/resultado {codigo, params} pro idioma do jogador
// atual. Retorna {tag, msg} — se o código não for reconhecido, cai num
// fallback visível (não deveria acontecer, mas não quebra a tela se um dia
// servidor e cliente saírem de sincronia).
export function traduzirEvento(codigo, params = {}) {
  const gerador = EVENTOS[codigo];
  if (!gerador) return { tag: '?', msg: codigo };
  // `params.nome` é o único texto livre neste módulo (o nome que o próprio
  // jogador digitou ao entrar na sala) — os `msg` gerados aqui viram
  // innerHTML em multiplayer.js, então sem escapar aqui um nome tipo
  // `<img src=x onerror=...>` executaria no navegador de todo mundo na sala.
  const paramsSeguros = params.nome !== undefined ? { ...params, nome: escapeHtml(params.nome) } : params;
  return gerador(paramsSeguros);
}

// Resultado DIRETO de uma ação (contratarCrime/executarLigacao) devolvido só
// pra quem clicou — sem `nome` no `params` (esse dado só existe na versão
// registrada no log da sala, com `nome` acrescentado por sala.js/
// sala-online-logica.js). Mensagem em 2ª pessoa implícita, sem sujeito.
const RESULTADOS_DIRETOS = {
  crime_executado: (p) => t(`Serviço '${nomeCrime(p.crimeId)}' executado.`, `Service '${nomeCrime(p.crimeId)}' executed.`, `Servicio '${nomeCrime(p.crimeId)}' ejecutado.`, `服务"${nomeCrime(p.crimeId)}"已执行。`),
  crime_fuga_vip_sucesso: (p) => t(`Posição em ${p.ticker} liquidada a tempo por $${p.total.toFixed(2)}.`, `Position in ${p.ticker} liquidated in time for $${p.total.toFixed(2)}.`, `Posición en ${p.ticker} liquidada a tiempo por $${p.total.toFixed(2)}.`, `${p.ticker}的仓位已及时以$${p.total.toFixed(2)}清算。`),
  crime_fuga_vip_vazio: () => t('Fuga VIP contratada, mas você não tinha posição pra proteger.', 'VIP Escape hired, but you had no position to protect.', 'Fuga VIP contratada, pero no tenías posición que proteger.', '已雇用VIP逃脱，但你没有需要保护的仓位。'),
  crime_bode: () => t('A propina limpou seu nome.', 'The bribe cleared your name.', 'El soborno limpió tu nombre.', '贿赂洗清了你的名声。'),
  milagre_fe_perdao: () => t('Os Arcanjos perdoaram a ousadia — nenhum Karma foi perdido.', 'The Archangels forgave the boldness — no Karma was lost.', 'Los Arcángeles perdonaron el atrevimiento — no se perdió Karma.', '大天使们原谅了这份放肆——没有损失业力。'),
  milagre_garantido_refund: (p) => t(`Milagre Garantido devolveu $${p.valor.toFixed(2)}.`, `Guaranteed Miracle refunded $${p.valor.toFixed(2)}.`, `El Milagro Garantizado devolvió $${p.valor.toFixed(2)}.`, `保证奇迹返还了$${p.valor.toFixed(2)}。`),
};
Object.keys(MILAGRE_SUCESSO_TXT).forEach((id) => {
  RESULTADOS_DIRETOS[`milagre_sucesso_${id}`] = (p) => t(`${nomeMilagre(id)} — ${MILAGRE_SUCESSO_TXT[id](p.ticker)}!`, `${nomeMilagre(id)} — ${MILAGRE_SUCESSO_TXT[id](p.ticker)}!`, `${nomeMilagre(id)} — ¡${MILAGRE_SUCESSO_TXT[id](p.ticker)}!`, `${nomeMilagre(id)}——${MILAGRE_SUCESSO_TXT[id](p.ticker)}！`);
  RESULTADOS_DIRETOS[`milagre_falha_${id}`] = (p) => t(`${nomeMilagre(id)} falhou — ${MILAGRE_FALHA_TXT[id](p.ticker)}!`, `${nomeMilagre(id)} failed — ${MILAGRE_FALHA_TXT[id](p.ticker)}!`, `${nomeMilagre(id)} falló — ¡${MILAGRE_FALHA_TXT[id](p.ticker)}!`, `${nomeMilagre(id)}失败了——${MILAGRE_FALHA_TXT[id](p.ticker)}！`);
});

// Traduz o resultado direto (`{codigo, params}`) de contratarCrime/
// executarLigacao pro texto mostrado no modal de quem clicou.
export function traduzirResultadoDireto(codigo, params = {}) {
  const gerador = RESULTADOS_DIRETOS[codigo];
  return gerador ? gerador(params) : codigo;
}

// Mensagens de INTEL do Demônio (consultarDemonio) — não passam pelo log
// da sala (são privadas de quem perguntou), mas seguem o mesmo molde
// {codigo, params}.
export function traduzirInfoDemonio(codigo, params = {}, clarividenciaTotal = false) {
  let info;
  if (codigo === 'demonio_traicao') {
    return t(`TRAIÇÃO! Propina insuficiente ($${params.propina}). O insider vazou os dados de ${params.ticker} e o mercado despencou.`, `BETRAYAL! Insufficient bribe ($${params.propina}). The insider leaked ${params.ticker}'s data and the market crashed.`, `¡TRAICIÓN! Soborno insuficiente ($${params.propina}). El infiltrado filtró los datos de ${params.ticker} y el mercado se desplomó.`, `背叛！贿赂不足（$${params.propina}）。内线泄露了${params.ticker}的数据，市场崩盘了。`);
  } else if (codigo === 'demonio_info_vaga') {
    const direcaoTxto = {
      positiva: t('POSITIVA ▲', 'POSITIVE ▲', 'POSITIVA ▲', '正面 ▲'),
      neutra: t('NEUTRA ─', 'NEUTRAL ─', 'NEUTRA ─', '中性 ─'),
      negativa: t('NEGATIVA ▼', 'NEGATIVE ▼', 'NEGATIVA ▼', '负面 ▼'),
    }[params.direcao];
    info = t(`O clima no conselho mudou. A tendência pesada pro próximo ciclo será ${direcaoTxto}.`, `The mood in the boardroom shifted. The heavy trend for the next cycle will be ${direcaoTxto}.`, `El ambiente en la junta cambió. La tendencia fuerte para el próximo ciclo será ${direcaoTxto}.`, `董事会的气氛变了。下个周期的主要趋势将是${direcaoTxto}。`);
  } else if (codigo === 'demonio_info_exata') {
    const estadoLabel = padroesMercado[params.estado]?.label || params.estado;
    info = t(`Ouvi direto na sala de reuniões. O estado exato será: ${estadoLabel}.`, `I heard it straight from the boardroom. The exact state will be: ${estadoLabel}.`, `Lo escuché directo en la sala de juntas. El estado exacto será: ${estadoLabel}.`, `我直接从会议室听来的。确切状态将会是：${estadoLabel}。`);
  } else if (codigo === 'demonio_info_completa') {
    const estadoLabel = padroesMercado[params.estado]?.label || params.estado;
    info = t(`Tenho os documentos completos. O mercado entrará em ${estadoLabel} e a diretoria vai segurar isso por ${params.dias} dias.`, `I have the full documents. The market will enter ${estadoLabel} and the board will hold it for ${params.dias} days.`, `Tengo los documentos completos. El mercado entrará en ${estadoLabel} y la directiva lo sostendrá por ${params.dias} días.`, `我拿到了完整的文件。市场将进入${estadoLabel}，董事会会把这个消息压${params.dias}天。`);
  } else {
    return codigo;
  }
  return clarividenciaTotal ? `${info} ${t('(Clarividência Total: custo dobrado, mas o Demônio não ousa trair.)', '(Total Clairvoyance: cost doubled, but the Demon dares not betray.)', '(Clarividencia Total: costo duplicado, pero el Demonio no se atreve a traicionar.)', '（完全洞察：花费翻倍，但恶魔不敢背叛。）')}` : info;
}

// Erros — o servidor devolve {erro: 'codigo', erroParams?} em vez de
// prosa; aqui viram a frase final no idioma do jogador.
const ERROS = {
  nao_esta_na_sala: () => t('Você não está nesta sala.', "You're not in this room.", 'No estás en esta sala.', '你不在这个房间里。'),
  eliminado_apenas_observa: () => t('Você foi eliminado — só pode observar a sala.', 'You have been eliminated — you can only watch the room.', 'Fuiste eliminado — solo puedes observar la sala.', '你已被淘汰——只能旁观房间。'),
  entidade_desconhecida: () => t('Entidade desconhecida.', 'Unknown entity.', 'Entidad desconocida.', '未知实体。'),
  vasos_insuficientes: () => t('Vasos físicos insuficientes na prateleira.', 'Not enough physical vessels on the shelf.', 'Vasos físicos insuficientes en el estante.', '货架上的实体容器不足。'),
  almas_insuficientes: () => t('Almas insuficientes.', 'Insufficient souls.', 'Almas insuficientes.', '灵魂不足。'),
  nao_possui_quantidade: () => t('Você não possui essa quantidade pra banir.', "You don't own that quantity to banish.", 'No posees esa cantidad para desterrar.', '你没有这么多数量可以驱逐。'),
  sala_cheia: () => t('Sala cheia (máximo 6 jogadores).', 'Room full (maximum 6 players).', 'Sala llena (máximo 6 jugadores).', '房间已满（最多6名玩家）。'),
  crime_desconhecido: () => t('Crime desconhecido.', 'Unknown crime.', 'Crimen desconocido.', '未知罪行。'),
  escolha_entidade_alvo: () => t('Escolha uma entidade alvo.', 'Choose a target entity.', 'Elige una entidad objetivo.', '请选择一个目标实体。'),
  fundos_insuficientes: () => t('Fundos insuficientes para este serviço.', 'Insufficient funds for this service.', 'Fondos insuficientes para este servicio.', '资金不足，无法使用此服务。'),
  milagre_indisponivel: () => t('Milagre indisponível.', 'Miracle unavailable.', 'Milagro no disponible.', '奇迹不可用。'),
  faltam_almas_dizimo: () => t('Faltam almas para o dízimo.', 'Not enough souls for the tithe.', 'Faltan almas para el diezmo.', '灵魂不足以支付什一税。'),
  faltam_rituais_oracao: () => t('Faltam rituais para a oração.', 'Not enough rituals for the prayer.', 'Faltan rituales para la oración.', '仪式次数不足以祈祷。'),
  faltam_rituais_suborno: () => t('Faltam rituais para o Suborno Abissal.', 'Not enough rituals for the Abyssal Bribe.', 'Faltan rituales para el Soborno Abisal.', '仪式次数不足以进行深渊贿赂。'),
  almas_insuficientes_propina: () => t('Almas insuficientes para a propina.', 'Insufficient souls for the bribe.', 'Almas insuficientes para el soborno.', '灵魂不足以支付贿赂。'),
  titulo_desconhecido: () => t('Título desconhecido.', 'Unknown bond.', 'Bono desconocido.', '未知债券。'),
  valor_minimo_titulo: (p) => t(`Valor mínimo para o pacto é $${p.minValEfetivo}.`, `Minimum value for the pact is $${p.minValEfetivo}.`, `El valor mínimo para el pacto es $${p.minValEfetivo}.`, `契约的最低金额为$${p.minValEfetivo}。`),
  caixa_insuficiente_titulo: () => t('Caixa insuficiente para o título.', 'Insufficient cash for the bond.', 'Efectivo insuficiente para el bono.', '现金不足以购买债券。'),
  faltam_almas_anjo: (p) => t(`Faltam almas para invocar O Anjo ($${p.custo}).`, `Not enough souls to summon The Angel ($${p.custo}).`, `Faltan almas para invocar al Ángel ($${p.custo}).`, `灵魂不足以召唤天使（$${p.custo}）。`),
  nenhuma_oferta_pendente: () => t('Nenhuma oferta de pacto pendente.', 'No pending pact offer.', 'No hay oferta de pacto pendiente.', '没有待处理的契约提议。'),
  opcao_fora_da_oferta: () => t('Essa opção não estava na oferta.', 'That option was not in the offer.', 'Esa opción no estaba en la oferta.', '该选项不在提议范围内。'),
  pacto_invalido: () => t('Pacto inválido ou já possuído.', 'Invalid or already-owned pact.', 'Pacto inválido o ya poseído.', '契约无效或已拥有。'),

  // Infraestrutura (Sala Online) — falhas de rede/banco, não de jogo. Ver
  // supabase/functions/sala-acao/index.ts.
  corpo_invalido: () => t('Corpo da requisição inválido.', 'Invalid request body.', 'Cuerpo de la solicitud inválido.', '请求内容无效。'),
  sem_tipo_acao: () => t('Requisição sem tipo de ação.', 'Request missing an action type.', 'Solicitud sin tipo de acción.', '请求缺少操作类型。'),
  falha_criar_sala: () => t('Não foi possível criar/entrar na sala.', 'Could not create/join the room.', 'No se pudo crear/entrar a la sala.', '无法创建/加入房间。'),
  sala_ou_jogador_ausente: () => t('Sala ou jogador ausente.', 'Missing room or player.', 'Sala o jugador ausente.', '缺少房间或玩家信息。'),
  sala_nao_encontrada: () => t('Sala não encontrada.', 'Room not found.', 'Sala no encontrada.', '未找到房间。'),
  acao_desconhecida: () => t('Ação desconhecida.', 'Unknown action.', 'Acción desconocida.', '未知操作。'),
  falha_fechar_sala: () => t('Não foi possível fechar a sala.', 'Could not close the room.', 'No se pudo cerrar la sala.', '无法关闭房间。'),
  falha_salvar_acao: () => t('Não foi possível salvar a ação.', 'Could not save the action.', 'No se pudo guardar la acción.', '无法保存操作。'),
  erro_interno_servidor: () => t('Erro interno no servidor.', 'Internal server error.', 'Error interno del servidor.', '服务器内部错误。'),
};

export function traduzirErro(codigo, params) {
  const gerador = ERROS[codigo];
  return gerador ? gerador(params) : codigo;
}
