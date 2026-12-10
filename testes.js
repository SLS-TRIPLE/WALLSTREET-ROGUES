// ================================================
// testes.js
// Suíte de testes dos MÓDULOS PUROS do jogo. Abre testes.html no navegador.
//
// Roda no navegador de propósito: este projeto não tem build, não tem npm e a
// máquina de desenvolvimento não tem Node. Um test runner que exigisse
// qualquer um dos três seria um teste que nunca é executado — e teste que não
// roda não protege nada. Aqui basta abrir um arquivo.
//
// Cobre só o que é determinístico e puro: sem DOM, sem localStorage, sem
// Math.random (exceto onde ele é injetado/controlado). As funções escolhidas
// são as que sustentam dinheiro, progressão e julgamento — onde um erro é
// silencioso e caro.
//
// Duas seções são REGRESSÃO de bugs reais já encontrados neste projeto e
// estão marcadas como tal: elas existem pra impedir que voltem.
// ================================================
import { RANKS_CICLO, AFETO_TIERS_YUMI, getTierAfeto, upgradesData, personagensData, PEDIDOS_YUMI, REVELACOES_YUMI, CONFIANCA_YUMI_INICIAL, TITULOS_CONFIG, LANGUAGES, acoesData, COR_MAP, CURVA_META } from './data.js';
import { getSomaModificador, calcularTravados, calcularPatrimonio, getGoodMultiplier, getEvilMultiplier, getRankCiclo, getMinValTituloAjustado, getRendimentoTituloAjustado } from './selectors.js';
import { getAlinhamentoJogador, addKarma, patrimonioJogador } from './progressao.js';
import { maturarTitulos } from './titulos.js';
import { processarJulgamentoCiclo } from './julgamento.js';
import { estaPresente, LIMIAR_PRESENCA_MS } from './presenca.js';

// ---------- micro-framework ----------
const resultados = [];
let grupoAtual = '';

function grupo(nome) { grupoAtual = nome; }

function teste(nome, fn) {
  try {
    fn();
    resultados.push({ grupo: grupoAtual, nome, ok: true });
  } catch (err) {
    resultados.push({ grupo: grupoAtual, nome, ok: false, erro: err.message });
  }
}

function igual(obtido, esperado, contexto = '') {
  const a = JSON.stringify(obtido);
  const b = JSON.stringify(esperado);
  if (a !== b) throw new Error(`${contexto ? contexto + ': ' : ''}esperado ${b}, obtido ${a}`);
}

function perto(obtido, esperado, tolerancia = 0.001, contexto = '') {
  if (Math.abs(obtido - esperado) > tolerancia) {
    throw new Error(`${contexto ? contexto + ': ' : ''}esperado ~${esperado}, obtido ${obtido}`);
  }
}

function verdade(cond, contexto = 'condição falsa') {
  if (!cond) throw new Error(contexto);
}

// Estado mínimo de run. Só os campos que as funções sob teste leem — montar o
// estado inteiro aqui faria o teste quebrar toda vez que um campo novo
// entrasse no jogo, por motivo nenhum.
function estadoBase(extra = {}) {
  return {
    saldo: 250, karma: 0, quinzena: 1, dia: 1, diasPorCiclo: 10,
    upgrades: [], titulos: [], acoes: [], carteira: {},
    contagemSinergias: {}, bonusSinergias: {},
    personagem: 'humano', penalidadeDrift: {}, bonusDrift: {},
    ...extra,
  };
}

// ================================================
// REGRESSÃO — busca de tier em array ordenado
// Bug real já encontrado neste projeto: `array.find(x => valor >= x.req)` num
// array em ordem CRESCENTE devolve sempre o PRIMEIRO item (o pior tier), não
// o melhor aplicável. Estes testes falham se alguém reintroduzir o padrão.
// ================================================
grupo('Regressão: busca de tier');

teste('getRankCiclo devolve o MELHOR rank aplicável, não o primeiro', () => {
  igual(getRankCiclo(100).letra, 'SSS', 'desempenho 100%');
  igual(getRankCiclo(60).letra, 'SS', 'desempenho 60%');
  igual(getRankCiclo(40).letra, 'S', 'desempenho 40%');
  igual(getRankCiclo(25).letra, 'A', 'desempenho 25%');
  igual(getRankCiclo(0).letra, 'F', 'desempenho 0%');
});

teste('getRankCiclo trata os limites exatos de cada faixa', () => {
  igual(getRankCiclo(2.99).letra, 'E', 'logo abaixo de D');
  igual(getRankCiclo(3).letra, 'D', 'exatamente no mínimo de D');
  igual(getRankCiclo(14.99).letra, 'C', 'logo abaixo de B');
  igual(getRankCiclo(15).letra, 'B', 'exatamente no mínimo de B');
});

teste('getRankCiclo nunca devolve undefined, nem em entrada inválida', () => {
  verdade(getRankCiclo(undefined)?.letra, 'undefined');
  verdade(getRankCiclo(null)?.letra, 'null');
  verdade(getRankCiclo(-50)?.letra, 'negativo');
});

teste('getTierAfeto devolve o MELHOR tier, não o primeiro', () => {
  igual(getTierAfeto(0).bonusConfianca, 0, 'afeto 0');
  igual(getTierAfeto(19).bonusConfianca, 0, 'afeto 19');
  igual(getTierAfeto(20).bonusConfianca, 5, 'afeto 20 (limite)');
  igual(getTierAfeto(99).bonusConfianca, 10, 'afeto 99');
  igual(getTierAfeto(100).bonusConfianca, 15, 'afeto 100 (limite)');
  igual(getTierAfeto(9999).bonusConfianca, 25, 'afeto altíssimo');
});

teste('getTierAfeto sobrevive a entrada ausente/inválida', () => {
  igual(getTierAfeto(undefined).bonusConfianca, 0);
  igual(getTierAfeto(null).bonusConfianca, 0);
});

teste('bônus de Afeto nunca leva a Confiança inicial ao limiar do Veto (85)', () => {
  const maior = Math.max(...AFETO_TIERS_YUMI.map(t => t.bonusConfianca));
  verdade(CONFIANCA_YUMI_INICIAL + maior < 85,
    `Confiança inicial máxima ${CONFIANCA_YUMI_INICIAL + maior} deveria ficar abaixo de 85 — o Veto tem que ser conquistado na run`);
});

// ================================================
// Integridade dos dados — protege as tabelas que o motor lê por índice/id
// ================================================
grupo('Integridade das tabelas de dados');

teste('RANKS_CICLO está em ordem crescente de `min`', () => {
  for (let i = 1; i < RANKS_CICLO.length; i++) {
    verdade(RANKS_CICLO[i].min > RANKS_CICLO[i - 1].min,
      `RANKS_CICLO[${i}] (${RANKS_CICLO[i].letra}) quebra a ordem crescente`);
  }
});

teste('AFETO_TIERS_YUMI crescente em `min` e em `bonusConfianca`', () => {
  for (let i = 1; i < AFETO_TIERS_YUMI.length; i++) {
    verdade(AFETO_TIERS_YUMI[i].min > AFETO_TIERS_YUMI[i - 1].min, `min fora de ordem no índice ${i}`);
    verdade(AFETO_TIERS_YUMI[i].bonusConfianca >= AFETO_TIERS_YUMI[i - 1].bonusConfianca, `bônus fora de ordem no índice ${i}`);
  }
});

teste('REVELACOES_YUMI crescente em confiancaMin e alcançável', () => {
  for (let i = 1; i < REVELACOES_YUMI.length; i++) {
    verdade(REVELACOES_YUMI[i].confiancaMin > REVELACOES_YUMI[i - 1].confiancaMin,
      `confiancaMin fora de ordem no índice ${i} — verificarRevelacaoYumi solta o primeiro pendente, então a ordem do array É a ordem da narrativa`);
  }
  REVELACOES_YUMI.forEach(r => verdade(r.confiancaMin <= 100, `${r.id} exige Confiança acima do máximo possível`));
});

// REGRESSÃO de bug que chegou a rodar: a BCR usava `var(--blood)`, que não
// existia no COR_MAP. O canvas recebia a string crua, virava 'var(--blood)55'
// e o addColorStop derrubava a sparkline com SyntaxError a cada render.
// Este teste falha no instante em que alguém usar uma cor não mapeada.
teste('toda cor de entidade existe no COR_MAP (canvas não aceita var(--x))', () => {
  const naoMapeadas = [...new Set(acoesData.map(a => a.cor))].filter(c => !COR_MAP[c]);
  igual(naoMapeadas, [], 'cores sem tradução para hex');
});

teste('todo valor do COR_MAP é hex de 6 dígitos', () => {
  // O sufixo de alfa ('55') concatenado nos gradientes só é válido sobre
  // hex6 — um hex3 ou um 'rgb(...)' aqui produziria cor inválida.
  Object.entries(COR_MAP).forEach(([chave, valor]) => {
    verdade(/^#[0-9a-fA-F]{6}$/.test(valor), `COR_MAP['${chave}'] = '${valor}' não é hex de 6 dígitos`);
  });
});

teste('ids únicos nas tabelas indexadas por id', () => {
  const checar = (lista, nome) => {
    const ids = lista.map(x => x.id);
    igual(ids.length, new Set(ids).size, `${nome} tem id duplicado`);
  };
  checar(upgradesData, 'upgradesData');
  checar(PEDIDOS_YUMI, 'PEDIDOS_YUMI');
  checar(REVELACOES_YUMI, 'REVELACOES_YUMI');
  checar(TITULOS_CONFIG, 'TITULOS_CONFIG');
});

teste('todo pacto com `mods` declara valores numéricos', () => {
  upgradesData.filter(u => u.mods).forEach(u => {
    Object.entries(u.mods).forEach(([k, v]) => {
      verdade(typeof v === 'number' && Number.isFinite(v), `pacto '${u.id}' tem mod '${k}' não numérico: ${v}`);
    });
  });
});

teste('toda alma jogável tem nome, desc, ícone e lore', () => {
  Object.values(personagensData).forEach(p => {
    verdade(p.nome, `alma '${p.id}' sem nome`);
    verdade(p.desc, `alma '${p.id}' sem desc`);
    verdade(p.icone, `alma '${p.id}' sem ícone`);
    verdade(p.lore, `alma '${p.id}' sem lore (o dossiê da Câmara de Reencarnação fica vazio)`);
  });
});

teste('t() cobre os 4 idiomas nas tabelas novas', () => {
  // `t()` já resolveu para uma string no idioma ativo, então o que dá pra
  // checar aqui é que não sobrou nenhuma string vazia/ausente.
  verdade(LANGUAGES.length === 4, 'LANGUAGES deveria ter 4 idiomas');
  REVELACOES_YUMI.forEach(r => {
    verdade(typeof r.titulo === 'string' && r.titulo.length > 0, `revelação '${r.id}' sem título`);
    verdade(typeof r.texto === 'string' && r.texto.length > 0, `revelação '${r.id}' sem texto`);
  });
});

// ================================================
// selectors.js — dinheiro e multiplicadores
// ================================================
grupo('selectors: patrimônio e modificadores');

teste('getSomaModificador soma os pactos possuídos e ignora o resto', () => {
  const comMod = upgradesData.find(u => u.mods && Object.keys(u.mods).length > 0);
  verdade(comMod, 'nenhum pacto com mods encontrado — dado inesperado');
  const [tipo, valor] = Object.entries(comMod.mods)[0];
  igual(getSomaModificador(estadoBase({ upgrades: [comMod.id] }), tipo), valor, 'com o pacto');
  igual(getSomaModificador(estadoBase(), tipo), 0, 'sem o pacto');
});

teste('getSomaModificador é seguro com estado ausente/malformado', () => {
  igual(getSomaModificador(null, 'desconto_compra'), 0);
  igual(getSomaModificador({}, 'desconto_compra'), 0);
  igual(getSomaModificador(estadoBase({ upgrades: ['pacto_que_nao_existe'] }), 'desconto_compra'), 0);
});

teste('calcularPatrimonio soma saldo + carteira + travados', () => {
  const estado = estadoBase({
    saldo: 100,
    acoes: [{ ticker: 'DMP', preco: 10 }, { ticker: 'LSL', preco: 5 }],
    carteira: { DMP: 3, LSL: 2 },
  });
  igual(calcularPatrimonio(estado), 140, '100 + 30 + 10');
});

teste('calcularPatrimonio ignora entidade sem posição', () => {
  const estado = estadoBase({ saldo: 50, acoes: [{ ticker: 'DMP', preco: 10 }], carteira: {} });
  igual(calcularPatrimonio(estado), 50);
});

teste('calcularTravados não propaga NaN quando faltam campos de ciclo', () => {
  const estado = estadoBase({
    quinzena: undefined, dia: undefined,
    titulos: [{ tipo: 'LDP', valorInvestido: 100, cicloCompra: 1, cicloResgate: 2, rendimento: 0.1 }],
  });
  const t = calcularTravados(estado);
  verdade(Number.isFinite(t), `travados virou ${t} — NaN aqui contamina o patrimônio inteiro`);
  igual(t, 100, 'sem dados de ciclo, conta só o valor investido');
});

teste('calcularTravados cresce com a maturidade e não passa do rendimento total', () => {
  const titulo = { tipo: 'LDP', valorInvestido: 100, cicloCompra: 1, cicloResgate: 2, rendimento: 0.10 };
  const inicio = calcularTravados(estadoBase({ quinzena: 1, dia: 1, titulos: [titulo] }));
  const meio = calcularTravados(estadoBase({ quinzena: 2, dia: 1, titulos: [titulo] }));
  const fim = calcularTravados(estadoBase({ quinzena: 5, dia: 10, titulos: [titulo] }));
  verdade(inicio <= meio && meio <= fim, 'maturidade deveria ser monotônica');
  perto(fim, 110, 0.01, 'travado no teto = principal + rendimento cheio');
});

teste('multiplicadores de Karma são neutros em 0 e opostos nos extremos', () => {
  perto(getGoodMultiplier(estadoBase({ karma: 0 })), 1.0, 0.001, 'good em karma 0');
  perto(getEvilMultiplier(estadoBase({ karma: 0 })), 1.0, 0.001, 'evil em karma 0');
  verdade(getGoodMultiplier(estadoBase({ karma: 100 })) > 1, 'karma alto deveria elevar o multiplicador bom');
  verdade(getEvilMultiplier(estadoBase({ karma: 100 })) < 1, 'karma alto deveria reduzir o multiplicador maligno');
  verdade(getEvilMultiplier(estadoBase({ karma: -100 })) > 1, 'karma baixo deveria elevar o multiplicador maligno');
});

teste('sinergia titulos_eternos ajusta mínimo e rendimento nos limiares certos', () => {
  igual(getMinValTituloAjustado(estadoBase(), 100), 100, 'sem sinergia');
  igual(getMinValTituloAjustado(estadoBase({ contagemSinergias: { titulos_eternos: 3 } }), 100), 80, 'tier 1 (req 3): -20%');
  perto(getRendimentoTituloAjustado(estadoBase(), 0.5), 0.5, 0.0001, 'sem sinergia');
  perto(getRendimentoTituloAjustado(estadoBase({ contagemSinergias: { titulos_eternos: 6 } }), 0.5), 0.55, 0.0001, 'tier 2 (req 6): +10%');
});

teste('valor mínimo de título nunca cai abaixo de 1', () => {
  igual(getMinValTituloAjustado(estadoBase({ contagemSinergias: { titulos_eternos: 99 } }), 1), 1);
});

// ================================================
// progressao.js — karma e alinhamento (compartilhado com o multiplayer)
// ================================================
grupo('progressao: karma e alinhamento');

teste('getAlinhamentoJogador respeita os limiares ±50', () => {
  igual(getAlinhamentoJogador({ karma: 0 }), 'normal');
  igual(getAlinhamentoJogador({ karma: 49 }), 'normal', 'logo abaixo de anjo');
  igual(getAlinhamentoJogador({ karma: 50 }), 'anjo', 'exatamente no limiar');
  igual(getAlinhamentoJogador({ karma: -49 }), 'normal', 'logo acima de demônio');
  igual(getAlinhamentoJogador({ karma: -50 }), 'demonio', 'exatamente no limiar');
});

teste('getAlinhamentoJogador não quebra com karma ausente', () => {
  igual(getAlinhamentoJogador({}), 'normal');
});

// `upgrades: []` é obrigatório aqui: addKarma lê `jogador.upgrades.includes`
// sem guarda (progressao.js:65), então um jogador de teste sem esse campo
// estoura TypeError — falha por API, não por regra de negócio.
teste('addKarma mantém o karma dentro de -100..100', () => {
  const j1 = { karma: 90, upgrades: [] }; addKarma(j1, 50);
  igual(j1.karma, 100, 'teto');
  const j2 = { karma: -90, upgrades: [] }; addKarma(j2, -50);
  igual(j2.karma, -100, 'piso padrão');
});

teste('pacto caderno_citacoes eleva o piso do karma para -40', () => {
  const j = { karma: -30, upgrades: ['caderno_citacoes'] };
  addKarma(j, -100);
  igual(j.karma, -40, 'piso com o pacto');
});

teste('patrimonioJogador soma saldo e posições da sala', () => {
  const sala = { acoes: [{ ticker: 'DMP', preco: 10 }], diasPorCiclo: 10, quinzena: 1, dia: 1 };
  const jogador = { saldo: 100, carteira: { DMP: 5 }, titulos: [] };
  igual(patrimonioJogador(jogador, sala), 150);
});

// ================================================
// titulos.js — maturação (mexe em dinheiro e na Meta)
// ================================================
grupo('titulos: maturação');

// Mesma observação do addKarma: maturarTitulos lê `jogador.upgrades.includes`
// sem guarda (titulos.js:55) assim que um título vence.
const jogadorComTitulo = (cicloResgate) => ({
  saldo: 0, meta: 500, upgrades: [],
  titulos: [{ tipo: 'LDP', valorInvestido: 100, cicloCompra: 1, cicloResgate, rendimento: 0.10 }],
});

teste('maturarTitulos não resgata antes do ciclo de resgate', () => {
  const jogador = jogadorComTitulo(3);
  maturarTitulos(jogador, 2);
  igual(jogador.titulos.length, 1, 'título deveria continuar travado');
  igual(jogador.saldo, 0, 'nada deveria ter sido creditado');
});

teste('maturarTitulos resgata no ciclo exato, credita e abate a Meta', () => {
  const jogador = jogadorComTitulo(3);
  const eventos = maturarTitulos(jogador, 3);
  igual(jogador.titulos.length, 0, 'título deveria ter sido resgatado');
  perto(jogador.saldo, 110, 0.01, 'principal + 10% de rendimento');
  igual(jogador.meta, 390, 'Meta abatida pelo valor maturado (500 - 110)');
  verdade(eventos.some(e => e.codigo === 'titulo_abatimento'), 'deveria emitir evento de abatimento');
});

teste('maturarTitulos resgata também quando o ciclo já passou', () => {
  const jogador = jogadorComTitulo(3);
  maturarTitulos(jogador, 7);
  igual(jogador.titulos.length, 0, 'título vencido há ciclos não pode ficar preso');
});

teste('maturarTitulos com lista vazia é inofensivo', () => {
  const jogador = { saldo: 10, titulos: [], meta: 100, upgrades: [] };
  maturarTitulos(jogador, 5);
  igual(jogador.saldo, 10);
});

// ================================================
// REGRESSÃO — Títulos inflando a nota do ciclo
// Bug real relatado em partida: metaBase 330, Títulos abateram a Meta pra
// ~225, patrimônio 360 foi lido como "60% acima da Meta" (Rank SS) e a Meta
// seguinte saltou pra 660. O abatimento deve ajudar a SOBREVIVER, nunca a
// inflar a NOTA — porque a nota é a média do sorteio que faz a próxima Meta
// crescer, e ela cresce em cima da metaBase cheia.
// ================================================
grupo('Regressão: Títulos não inflam a nota');

function jogadorEmJulgamento(metaBase, metaAbatida) {
  return {
    saldo: 0, carteira: {}, titulos: [], upgrades: [], karma: 0,
    contagemSinergias: {}, bonusSinergias: {}, historicoRanksRun: [],
    opsBase: 5, opsRestantes: 5,
    metaBase, meta: metaAbatida,
  };
}

teste('desempenho mede contra a Meta pedida, não contra a Meta abatida', () => {
  // O caso exato do relato: pediram 330, Títulos abateram pra 225, fechou 360.
  const j = jogadorEmJulgamento(330, 225);
  const r = processarJulgamentoCiclo(j, 360, 1);
  perto(r.desempenhoPct, 9.09, 0.1, 'deveria ser ~9% (360 sobre 330), não 60% (360 sobre 225)');
  igual(r.rank.letra, 'C', 'Rank correspondente a ~9% acima da Meta');
});

teste('Meta abatida a quase zero não explode a nota nem a Meta seguinte', () => {
  // Antes da correção este era o pior caso: meta abatida perto de zero fazia
  // o desempenho explodir, a média travar no teto e a Meta DOBRAR todo ciclo.
  const j = jogadorEmJulgamento(330, 1);
  const r = processarJulgamentoCiclo(j, 360, 1);
  verdade(r.desempenhoPct < 100, `desempenho ${r.desempenhoPct}% — meta abatida não pode explodir a nota`);
  verdade(j.metaBase <= Math.round(360 * (1 + CURVA_META.MAX / 100)),
    `metaBase virou ${j.metaBase} — o abatimento não pode inflar a Meta seguinte`);
});

// ================================================
// CURVA_META — a Meta ancora no patrimônio, não na Meta anterior
// ================================================
grupo('Curva da Meta: âncora no patrimônio');

teste('a Meta nova é uma % do PATRIMÔNIO, não da Meta anterior', () => {
  // Mesma Meta anterior, patrimônios diferentes: as Metas novas têm que
  // separar. No modelo antigo (base = Meta anterior) as duas sairiam iguais.
  const pobre = jogadorEmJulgamento(330, 330);
  const rico = jogadorEmJulgamento(330, 330);
  processarJulgamentoCiclo(pobre, 340, 1);
  processarJulgamentoCiclo(rico, 900, 1);
  verdade(rico.metaBase > pobre.metaBase * 1.5,
    `patrimônio 900 gerou Meta ${rico.metaBase} e patrimônio 340 gerou ${pobre.metaBase} — deveriam ser proporcionais ao patrimônio`);
});

teste('o crescimento fica sempre dentro da faixa de CURVA_META', () => {
  // 200 sorteios: o Box-Muller tem cauda infinita, o clamp é que garante a
  // faixa. Um teto furado aqui é uma Meta impossível na mão do jogador.
  for (let i = 0; i < 200; i++) {
    const j = jogadorEmJulgamento(100, 100);
    const r = processarJulgamentoCiclo(j, 1000, 1);
    verdade(r.crescimentoReal >= CURVA_META.MIN && r.crescimentoReal <= CURVA_META.MAX,
      `crescimento ${r.crescimentoReal} fora de [${CURVA_META.MIN}, ${CURVA_META.MAX}]`);
    verdade(j.metaBase <= Math.round(1000 * (1 + CURVA_META.MAX / 100)),
      `metaBase ${j.metaBase} acima do teto para patrimônio 1000`);
  }
});

teste('um ciclo excelente não vira Meta impossível', () => {
  // O caso que motivou a mudança: terminar MUITO acima da Meta não pode
  // gerar uma cobrança que exija dobrar o patrimônio no ciclo seguinte.
  const j = jogadorEmJulgamento(330, 330);
  processarJulgamentoCiclo(j, 660, 1); // desempenho 100%
  const crescimentoExigido = ((j.metaBase - 660) / 660) * 100;
  verdade(crescimentoExigido <= CURVA_META.MAX,
    `exigiria crescer ${crescimentoExigido.toFixed(1)}% sobre o patrimônio — acima do teto de ${CURVA_META.MAX}%`);
});

teste('a Meta nunca encolhe abaixo da anterior', () => {
  // Piso temático: os Credores não baixam pedágio. Patrimônio bem abaixo da
  // Meta anterior (possível quando Títulos abatem a cobrança) não pode fazer
  // a pressão da run evaporar.
  const j = jogadorEmJulgamento(1000, 200);
  processarJulgamentoCiclo(j, 250, 1);
  verdade(j.metaBase >= 1000, `metaBase caiu para ${j.metaBase}, abaixo da Meta anterior de 1000`);
});

teste('a Meta sempre cresce ao menos o mínimo quando o patrimônio acompanha', () => {
  const j = jogadorEmJulgamento(330, 330);
  processarJulgamentoCiclo(j, 330, 1);
  verdade(j.metaBase >= Math.round(330 * (1 + CURVA_META.MIN / 100)),
    `metaBase ${j.metaBase} abaixo do crescimento mínimo de ${CURVA_META.MIN}%`);
});

teste('CURVA_META é internamente coerente', () => {
  verdade(CURVA_META.MIN < CURVA_META.MEDIA, 'a média precisa ficar acima do piso');
  verdade(CURVA_META.MEDIA < CURVA_META.MAX, 'a média precisa ficar abaixo do teto');
  verdade(CURVA_META.DESVIO > 0, 'sem desvio não há variação');
  // Com média 18 e desvio 8, o teto precisa estar a pelo menos ~2 desvios,
  // senão metade dos sorteios bate no clamp e a curva vira constante.
  verdade(CURVA_META.MAX - CURVA_META.MEDIA >= CURVA_META.DESVIO * 2,
    'teto perto demais da média — o sorteio viraria constante no clamp');
});

// ================================================
// presenca.js — determinístico porque `agora` é injetado
// ================================================
grupo('presenca (multiplayer online)');

teste('estaPresente usa o limiar com `agora` injetado', () => {
  const agora = 1_000_000;
  verdade(estaPresente({ ultimaAtividade: agora }, agora), 'atividade agora deveria contar como presente');
  verdade(estaPresente({ ultimaAtividade: agora - (LIMIAR_PRESENCA_MS - 1) }, agora), 'logo dentro do limiar');
  verdade(!estaPresente({ ultimaAtividade: agora - (LIMIAR_PRESENCA_MS + 1) }, agora), 'logo fora do limiar deveria ser ausente');
});

// ================================================
// execução + relatório
// ================================================
export function rodarTestes() {
  const alvo = document.getElementById('resultados');
  const passaram = resultados.filter(r => r.ok).length;
  const falharam = resultados.filter(r => !r.ok);

  const resumo = document.getElementById('resumo');
  resumo.className = falharam.length === 0 ? 'ok' : 'falha';
  resumo.textContent = falharam.length === 0
    ? `✔ ${passaram} testes passaram`
    : `✖ ${falharam.length} de ${resultados.length} falharam`;

  let grupoImpresso = '';
  alvo.innerHTML = resultados.map(r => {
    let cabecalho = '';
    if (r.grupo !== grupoImpresso) { grupoImpresso = r.grupo; cabecalho = `<h2>${r.grupo}</h2>`; }
    const linha = r.ok
      ? `<div class="t ok">✔ ${r.nome}</div>`
      : `<div class="t falha">✖ ${r.nome}<div class="erro">${r.erro}</div></div>`;
    return cabecalho + linha;
  }).join('');

  return { passaram, falharam: falharam.length };
}
