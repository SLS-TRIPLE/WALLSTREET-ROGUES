import {
  t, LANG, acoesData, padroesMercado, upgradesData,
  noticiasPositivas, noticiasNegativas, motivosSuspensao, tradersPoolData, TITULOS_CONFIG, interacoesYumi, sinergiasData, personagensData, WAIFU_FALAS, ESTADOS_MERCADO, TABELAS_ESTADO, TAGS, SINDICATO_CRIMES, MILAGRES_DATA, QUIRKS, driftData,
  RECORDES_PADRAO, CONQUISTAS_DATA, RANKS_CICLO, FINAIS_VITORIA, FINAIS_DERROTA, getFaixaKarmaFinal,
  CASA_YUMI_PADRAO, CASA_YUMI_ITENS, MIMOS_YUMI, CONFIANCA_YUMI_INICIAL, PEDIDOS_YUMI, QUIRKS_YUMI, getTierAfeto, REVELACOES_YUMI, CURVA_META
} from './data.js';
import { getEstado, setEstado, getAppState, setAppState } from './state.js';
import { loadJson, saveJson, removeSave } from './storage.js';
import { migrarEstado } from './migrations.js';
import { on, emit } from './events.js';
import { calcularPatrimonio, calcularTravados, getGoodMultiplier, getEvilMultiplier, getSomaModificador, getMinValTituloAjustado, getRendimentoTituloAjustado, getRankCiclo } from './selectors.js';
import {
  tocar, sfxClick, sfxLucro, sfxTerror, sfxVitoria,
  atualizarVolume, getAudioState, setAudioAtivo, pauseBGM,
  tocarMusicaMenu, tocarMusicaGameplay, tocarMusicaTensao, iniciarAudioSeNecessario
} from './audio.js';
import {
  escolherEstado, atualizarPrecos, atualizarQtd, setarMax, comprar, vender, venderTudo, toggleSeguro
} from './market.js';
import {
  renderizar, renderizarKarma, abrirLoja, fecharLoja, fecharOverlays,
  abrirSelecaoAlma, abrirEspiao, fecharEspiao, atualizarPainelEspiao,
  abrirIntel, atualizarSliderDemonio, fecharIntel, abrirTitulos, fecharTitulos, 
  atualizarProjecaoTitulo, abrirTelefone, fecharTelefone, abrirDetalhes, abrirIntroNarrativa, 
  fecharDetalhes, selecionarAlma, fecharSelecaoAlma, tocarAnimacoesPosRender,
  aplicarIdiomaNaInterface, fecharSindicato, abrirSindicato, setupYumiHelpListeners,
  abrirRecordes, abrirConquistas, mostrarRankCiclo, abrirCasaYumi, mostrarPedidoYumi, mostrarRevelacaoYumi
} from './ui.js';
import { enviarResultado, leaderboardConfigurado } from './leaderboard.js';
import { iniciarPreload } from './preloader.js';

// ==============================================
// GLOBAL ERROR HANDLING
// ==============================================
function mostrarErroFatal(err) {
  const box = document.getElementById('fatalErrorBox');
  if (!box) return;
  box.classList.remove('hidden');
  // A maioria dos erros de render agora fica isolada por seção (ver safeSection
  // em ui.js) e nunca chega até aqui; se algo realmente inesperado escapou, o
  // jogo por baixo geralmente continua íntegro, então oferecemos um jeito de
  // fechar o aviso e continuar em vez de travar a tela pro resto da sessão.
  box.innerHTML = '';
  const msg = document.createElement('div');
  msg.textContent = t('O abismo tropeçou no próprio código. Veja o console (F12).', "The abyss tripped over its own code. Check the console (F12).", "El abismo tropezó con su propio código. Revisa la consola (F12).");
  const btn = document.createElement('button');
  btn.textContent = t('✖ IGNORAR E CONTINUAR', '✖ DISMISS AND CONTINUE', '✖ IGNORAR Y CONTINUAR');
  btn.style.cssText = 'margin-top:16px; font-family:var(--font-pixel); font-size:11px; padding:10px 16px; cursor:pointer; background:rgba(255,255,255,0.15); border:1px solid white; color:white; border-radius:4px;';
  btn.onclick = () => box.classList.add('hidden');
  box.appendChild(msg);
  box.appendChild(btn);
}
window.addEventListener('error', (event) => {
  console.error('Erro global não capturado:', event.error);
  mostrarErroFatal(event.error);
});
window.addEventListener('unhandledrejection', (event) => {
  console.error('Promise rejeitada não capturada:', event.reason);
  mostrarErroFatal(event.reason);
});

let estado = getEstado(); // Inicializa a variável local

export function getAlinhamentoYumi() {
  if (!estado || estado.karma === undefined) return 'normal';
  if (estado.karma >= 50) return 'anjo';
  if (estado.karma <= -50) return 'demonio';
  return 'normal';
}

// ==============================================
// STORE GLOBAL / META ESTADO
// ==============================================
const initialAppState = {
  meta: { 
    desbloqueados: ['humano'],
    introVista: false,
    tutorialConcluido: false,
    modoInicial: null, // "guiado" ou "cru"
  },
  personagemSelecionado: 'humano',
  cheats: { dinheiro: false, energia: false, tudo: false, runCorrompida: false },
  config: { candlesticks: false, lang: 'pt', reduzirMovimento: false },
  setPersonagem: function(id) { this.personagemSelecionado = id; },
  salvarMeta: function() { saveJson('meta', this.meta); },
  carregarMeta: function() {
    const m = loadJson('meta', {});
    this.meta = { ...this.meta, ...m };
    if(!this.meta.desbloqueados.includes('humano')) this.meta.desbloqueados.push('humano');
  },
  salvarConfig: function() { saveJson('config', this.config); },
  carregarConfig: function() { this.config = { ...this.config, ...loadJson('config', {}) }; }
};

setAppState(initialAppState);
getAppState().carregarMeta();
getAppState().carregarConfig();
document.body.classList.toggle('reduced-motion', !!getAppState().config.reduzirMovimento);

// ==============================================
// CONSTANTES GLOBAIS
// ==============================================
let bloqueioFimDeCiclo = false;
let newsInterval = null;

// ==============================================
// MOTOR PRINCIPAL DO JOGO
// ==============================================

let renderScheduled = false;
let isRendering = false;
export function scheduleRender() {
  if (!renderScheduled && !isRendering) {
    renderScheduled = true;
    requestAnimationFrame(() => {
      isRendering = true;
      // renderizar() já isola cada seção internamente (safeSection); este
      // try/catch é só a última rede de segurança para o que sobrar (ex.:
      // tocarAnimacoesPosRender), pra nunca deixar isRendering/renderScheduled
      // travados em true por causa de uma exceção não tratada.
      try {
        renderizar();
        tocarAnimacoesPosRender();
      } catch (err) {
        console.error('Erro durante o render:', err);
      } finally {
        isRendering = false;
        renderScheduled = false;
      }
    });
  }
}

const reativos = new WeakSet();

export function criarEstadoReativo(obj) {
  // Evita re-encapsular objetos que já são Proxies (corrige o bug do array.shift)
  if (typeof obj !== 'object' || obj === null || reativos.has(obj)) return obj;
  for (let key in obj) obj[key] = criarEstadoReativo(obj[key]);
  const proxy = new Proxy(obj, {
    set(target, prop, value) {
      const proxiedValue = criarEstadoReativo(value);
      Reflect.set(target, prop, proxiedValue);
      scheduleRender();
      return true;
    }
  });
  reativos.add(proxy);
  reativos.add(obj);
  return proxy;
}

// export let estado = {}; // Removido, agora gerenciado por core/state.js

function reiniciarJogo() {
  bloqueioFimDeCiclo = false;
  const btnA = document.getElementById('btnAvancar');
  if (btnA) {
    btnA.disabled = false;
    btnA.style.opacity = '1';
    btnA.style.cursor = 'pointer';
  }
  // Zera o estado global ANTES de pré-computar o pool: escolherEstado() consulta
  // getEstado().quinzena/dia para a proteção de novato, e sem isso uma nova run
  // (após Game Over) herdaria o quinzena/dia da run anterior em vez de assumir
  // corretamente que está começando do zero (Q1, dia 1).
  setEstado(null);

  // Embaralha as ações disponíveis para fator Roguelike
  const pool = JSON.parse(JSON.stringify(acoesData)).sort(() => 0.5 - Math.random());
    pool.forEach(a => {
    a.preco = a.precoBase; 
    a.historico = [a.precoBase]; 
    a.precoInicioQuinzena = a.precoBase;
    a.proximoEstado = escolherEstado(a); // Pré-computa o próximo para viabilizar a Intel do Insider
    a.estadoMercado = 'lateral'; 
    a.diasNoEstado = 0; 
    a.ativa = false; 
    a.suspensa = false;
    a.suspensaPorPunicao = false;
    a.segurado = false;
    a.motivoSuspensao = ''; 
    a.dividendoPct = 0; 
    a.diasSuspensa = 0;
    a.galinhaTurno = false; 
    a.qtdDesejada = 1;
    a.supplyTotal = Math.floor(10 * (500 / a.precoBase));
    a.disponivel = a.supplyTotal;
    a.intelAnjo = null;
    a.intelDemonio = null;
    a.estadoInstancia = 0;
    a.teseMercado = {
      direcao: null,
      estadoInstancia: null,
      usada: false,
      chance: 0.25,
      origem: null
    };
  });
  
  pool.slice(0, 6).forEach(a => a.ativa = true);
  const carteira = {}; 
  const precoMedio = {}; 
  pool.forEach(a => { carteira[a.ticker] = 0; precoMedio[a.ticker] = 0; });

  // Embaralha a pool de bots para o fator Roguelike
  let tradersEmbaralhados = JSON.parse(JSON.stringify(tradersPoolData)).sort(() => 0.5 - Math.random());

  const novoEstado = criarEstadoReativo({
    saldo: 250, 
    quinzena: 1, 
    dia: 1, 
    diasPorCiclo: 10,
    opsRestantes: 5,
    opsBase: 5, 
    metaBase: 300,
    meta: 300,
    carteira, 
    precoMedio,
    upgrades: [], 
    acoes: pool, 
    titulos: [],
    dividendosAcum: 0,
    noticiasDiaAtual: [],
    tradersAtivos: [],
    tradersFila: tradersEmbaralhados,
    volumeTraders: {},
    rendimentosTraders: [],
    tradersEmJulgamento: [],
    karma: 0,
    contagemSinergias: {},
    bonusSinergias: {}, // Pontos de sinergia "fantasma" concedidos por Rank de Ciclo (não vêm de pactos)
    usouSeloLucro: false,
    usouRitualExtra: false,
    usouMilagreGarantido: false,
    desempenhoUltimoCiclo: 0, // % que o Peso da Alma passou da Meta no último julgamento
    rankUltimoCiclo: null,
    melhorRankRun: null, // Melhor Rank de Ciclo (letra) já alcançado nesta run
    historicoRanksRun: [], // [{quinzena, letra, desempenhoPct}] de cada ciclo batido — alimenta o resumo final da run
    // Rastreio p/ Missões de Reencarnação (condicoesMissaoAlma):
    crimesContratadosRun: 0,
    operacoesRealizadasRun: 0,
    maiorSequenciaQuedaRun: 0,
    saldoMinimoRun: 250,
    suplicasFeitasRun: 0,
    sofreuAuditoriaRun: false,
    ciclosSemSuspensaoSeguidos: 0,
    missaoBambuQuebrada: false,
    // Rastreio interno do Bambu (mecânica, não missão — ver avancarQuinzena):
    ciclosCrescimentoBambu: 0,
    bambuCrescimentoBloqueado: false,
    crashesAnotados: 0,
    diasQueda: 0,
    calorJogador: {},
    // Confiança da Yumi (0-100, reseta a cada Nova Vida — ver PEDIDOS_YUMI em
    // data.js e sortearPedidoYumi/avaliarPedidoYumiAtual/interagirComYumi
    // abaixo). Não recomeça no neutro puro: o Afeto acumulado na Casa da Yumi
    // (permanente, entre runs) adianta parte do caminho via o bônus do tier
    // — é o que faz os mimos comprados com Favores valerem dentro da partida.
    // saldoMinimoCiclo alimenta o pedido 'nao_quase_quebrar'; é reiniciado a
    // cada novo ciclo (avancarQuinzena), diferente de saldoMinimoRun (acima),
    // que é da run inteira.
    confiancaYumi: Math.min(100, CONFIANCA_YUMI_INICIAL + getTierAfeto(carregarCasaYumi().afeto).bonusConfianca),
    pedidoYumi: null,
    saldoMinimoCiclo: 250,
    ultimoHumorForcado: null,
    // Empréstimo de emergência (verificarEmprestimoYumi) e Veto de desastre
    // (atualizarPrecos em simulacao.js + consultarDemonio) — ambos "uma vez
    // por ciclo", resetados em sortearPedidoYumi() a cada novo ciclo.
    emprestimoYumiUsadoCiclo: false,
    emprestimoYumiRecusadoCiclo: false,
    vetoYumiDisponivelCiclo: true,
    // Quirk pessoal da Yumi, sorteada 1x por run (ver QUIRKS_YUMI em
    // data.js) — preenchida logo abaixo, depois que `estado` já existe.
    quirkYumi: null,
    yumiMauHumorDias: 0, // só usado pela quirk 'rancorosa' — ver ajustarConfiancaYumi
    patrimonioOntem: 250,
    personagem: getAppState().personagemSelecionado,
    usouNoveVidas: false,
    // Flags de Drift Cármico (resetadas a cada ciclo).
    usouRonronarQuinzena: false,
    driftAtivoId: null,
    bonusDrift: {
      crimeGratisPombo: false,
      ronronarExtraGato: false,
      descontoPactoPeixe: false,
      crimeSuspeitaReduzidaMosca: true,
      oracaoBonusMosca: false,
      memoriaElefantePeixe: false,
      sorteDobradaLeprechaun: false,
      trapacaLeprechaunAtiva: false,
      cebolaRoxa: false,
      protecaoAncestralForte: false,
      poderBrutoSabugueiro: false,
      crescimentoDobradoBambu: false,
    },
    penalidadeDrift: {
      olharFrioCapivara: false,
      alvoDoAbismoMosca: false,
      atencaoIndesejadaMosca: false,
      memoriaTraicoeiraPeixe: false,
      visaoTunelPeixe: false,
      penasSujasPombo: false,
      asasCortadasPombo: false,
      carapacaMoleBarata: false,
      carapacaRachadaBarata: false,
      azarConcentradoGato: false,
      bolaDePelosGato: false,
      azarLeprechaun: false,
      semProtecaoSabugueiro: false,
      brotoMurchoBambu: false,
    },
    sinergiasDesbloqueadasHoje: [],
    diasQuedaPat: 0,
    patOntem: 250,
    cheatsAtivos: { ...getAppState().cheats },
    suspeita: 0,
    crimeCometidoHoje: false,
    primeiraVezSindicato: true,
    protecoesVIP: [], // Ações protegidas pela Fuga VIP
    embargos: {}, // Ações sob embargo logístico
    chuvaMana: 0,
    secaMana: 0,
    historicoPatrimonio: [],
    quirkRollCustoPct: 0.05,
    tutorialInicial: {
      ativo: false,
      etapa: 0,
      diasSemCompra: 0,
      concluidas: {
        comprouPrimeiraEntidade: false,
        avancouPrimeiraRotacao: false,
        chegouPertoDaMeta: false,
        viuFerramentasAvancadas: false,
      }
    }
  });

  setEstado(novoEstado);
  estado = getEstado(); // Atualiza a variável local

  if (estado.personagem === 'capivara') {
    novoEstado.saldo = 350; // 1.4x o saldo padrão ($250), mesma proporção de antes
    novoEstado.opsBase = 6;
    novoEstado.opsRestantes = 6;
  } else if (estado.personagem === 'mosca') {
    novoEstado.diasPorCiclo = 7;
    if (!novoEstado.upgrades.includes('hft')) novoEstado.upgrades.push('hft');
    novoEstado.opsRestantes += 3;
  } else if (estado.personagem === 'peixe') {
    novoEstado.acoes.forEach(a => { a.precoBase = +(a.precoBase * 0.75).toFixed(2); a.preco = a.precoBase; a.historico = [a.precoBase]; });
    novoEstado.metaBase = Math.round(novoEstado.metaBase * 1.2);
    novoEstado.meta = novoEstado.metaBase;
  } else if (estado.personagem === 'pombo') {
    const ativas = novoEstado.acoes.filter(a => a.ativa);
    if (ativas.length > 0) {
      const acaoPombo = ativas[Math.floor(Math.random() * ativas.length)];
      acaoPombo.estadoMercado = 'micro_bull';
      acaoPombo.estadoInstancia++;
    }
  } else if (estado.personagem === 'sabugueiro') {
    // A Proteção Ancestral cobra um preço: o Pedágio pede um tributo maior.
    novoEstado.metaBase = Math.round(novoEstado.metaBase * 1.1);
    novoEstado.meta = novoEstado.metaBase;
  } else if (estado.personagem === 'bambu') {
    // Broto novo: começa fraco (abaixo do padrão de $250), mas cresce a
    // cada ciclo sobrevivido (ver avancarQuinzena).
    novoEstado.saldo = 150;
    novoEstado.opsBase = Math.max(1, novoEstado.opsBase - 1);
    novoEstado.opsRestantes = novoEstado.opsBase;
  }
  // Após os ajustes de saldo inicial por personagem acima (capivara $700,
  // bambu $150 etc.) — sem isso, "patrimônio de ontem" ficaria com o valor
  // literal do objeto base (pensado pro Mortal Comum) e o primeiro dia de
  // qualquer outro personagem seria lido como uma "queda" falsa.
  novoEstado.saldoMinimoRun = novoEstado.saldo;
  novoEstado.saldoMinimoCiclo = novoEstado.saldo;
  novoEstado.patrimonioOntem = novoEstado.saldo;
  novoEstado.patOntem = novoEstado.saldo;

  // Injeta os 5 primeiros traders na partida — mesma fórmula (meta * 1.1)
  // usada pros traders substitutos que entram depois, pra não ficar um
  // número mágico dessincronizado da Meta inicial se ela for reajustada de novo.
  for (let i = 0; i < 5 && novoEstado.tradersFila.length > 0; i++) {
    let trader = novoEstado.tradersFila.shift(); // Remove da fila
    trader.saldo = saldoInicialTrader(trader, novoEstado); // Adiciona o saldo
    trader.carteira = {};                    // Inicializa a carteira vazia
    novoEstado.tradersAtivos.push(trader);       // Coloca em jogo
  }

  if (!getAppState().meta.tutorialConcluido) {
    novoEstado.tutorialInicial.ativo = true;
  }

  // Tutorial-specific market setup
  if (novoEstado.tutorialInicial.ativo && novoEstado.quinzena === 1) {
    const ativas = novoEstado.acoes.filter(a => a.ativa);
    if (ativas.length >= 3) {
      const indices = Array.from(Array(ativas.length).keys()).sort(() => 0.5 - Math.random());
      
      ativas[indices[0]].estadoMercado = ESTADOS_MERCADO.MICRO_BULL;
      ativas[indices[1]].estadoMercado = ESTADOS_MERCADO.MICRO_BEAR;
      ativas[indices[2]].estadoMercado = ESTADOS_MERCADO.LATERAL;
      
      // Re-roll next state to avoid weird immediate transitions
      ativas[indices[0]].proximoEstado = escolherEstado(ativas[indices[0]]);
      ativas[indices[1]].proximoEstado = escolherEstado(ativas[indices[1]]);
      ativas[indices[2]].proximoEstado = escolherEstado(ativas[indices[2]]);
    }
  }

  aplicarIdiomaNaInterface();
  fecharOverlays();
  // Cobre tanto o início normal de uma run (vindo de confirmarReencarnacao)
  // quanto o retorno de Game Over/Vitória (que pausam a trilha pra dar
  // espaço ao efeito de derrota/à fanfarra) — sem isso, a música ficava
  // muda pelo resto da sessão depois do primeiro Game Over.
  tocarMusicaGameplay();
  document.getElementById('newsLog').innerHTML = '';
  if (window.filtroLogAtual) window.filtrarLog(null);
  adicionarNoticia(t('SISTEMA', 'SYSTEM', 'SISTEMA'), t('Os Credores destrancaram o Purgatório. Não vire uma lesma inútil, sobreviva.', 'The Creditors unlocked Purgatory. Do not become a useless slug, survive.', 'Los Acreedores desbloquearon el Purgatorio. No te vuelvas una babosa inútil, sobrevive.'), TAGS.SYS);
  novoEstado.historicoPatrimonio.push(calcularPatrimonio(novoEstado));

  if (estado.tutorialInicial.ativo) {
    checarEtapaTutorial();
  } else {
    const charData = personagensData[getAppState().personagemSelecionado];
    processarReacaoWaifu({tag: t('REENCARNAÇÃO', 'REINCARNATION', 'REENCARNACIÓN'), msg: charData.falaYumi, corClass: 'tag-cyan'});
  }

  // Personalidade da Yumi pra esta run (ver QUIRKS_YUMI em data.js) — fixa
  // do início ao fim, não muda com Karma/Pactos, mesmo espírito dos QUIRKS
  // de mercado (dá variedade de run pra run sem precisar de conteúdo novo
  // a cada vez).
  const idsQuirkYumi = Object.keys(QUIRKS_YUMI);
  const quirkSorteada = idsQuirkYumi[Math.floor(Math.random() * idsQuirkYumi.length)];
  estado.quirkYumi = quirkSorteada;
  adicionarNoticia(t('PERSONALIDADE', 'PERSONALITY', 'PERSONALIDAD'), t(`Hoje a Yumi está: ${QUIRKS_YUMI[quirkSorteada].nome} — ${QUIRKS_YUMI[quirkSorteada].desc}`, `Today Yumi is: ${QUIRKS_YUMI[quirkSorteada].nome} — ${QUIRKS_YUMI[quirkSorteada].desc}`, `Hoy Yumi está: ${QUIRKS_YUMI[quirkSorteada].nome} — ${QUIRKS_YUMI[quirkSorteada].desc}`), 'tag-lavender');

  // Avisa que a relação construída na Casa adiantou o começo — sem isso o
  // bônus de Confiança do Afeto seria invisível (o número já nasce somado na
  // sidebar, e ninguém ia ligar uma coisa na outra).
  const tierAfeto = getTierAfeto(carregarCasaYumi().afeto);
  if (tierAfeto.bonusConfianca > 0) {
    adicionarNoticia(
      t('CASA DA YUMI', "YUMI'S HOUSE", 'CASA DE YUMI', 'YUMI的家'),
      t(
        `Vocês têm história ("${tierAfeto.titulo}"): a Yumi começa esta run com +${tierAfeto.bonusConfianca} de Confiança em você.`,
        `You two have history ("${tierAfeto.titulo}"): Yumi starts this run with +${tierAfeto.bonusConfianca} Trust in you.`,
        `Ustedes tienen historia ("${tierAfeto.titulo}"): Yumi empieza esta partida con +${tierAfeto.bonusConfianca} de Confianza en ti.`,
        `你们有交情了（"${tierAfeto.titulo}"）：Yumi在这局开局时对你的信任+${tierAfeto.bonusConfianca}。`
      ),
      'tag-pink'
    );
  }

  sortearPedidoYumi(); // Primeiro Pedido da Run — ver PEDIDOS_YUMI em data.js

  scheduleRender();
}

export function checarEtapaTutorial() {
  if (!estado.tutorialInicial.ativo) return;

  const { etapa, concluidas } = estado.tutorialInicial;

  // Remove previous highlights
  window.removerDestaques();

  switch (etapa) {
    case 0: // Initial state, waiting for first purchase
      window.adicionarDestaque('#stockGrid');
      window.adicionarDestaque('.btn-buy');
      processarReacaoWaifu({ tag: 'TUTORIAL', msg: t('Chefe, respira. Você só precisa fazer uma coisa agora: escolha uma entidade e invoque um vínculo.', 'Boss, breathe. You just need to do one thing now: choose an entity and summon a bond.', 'Jefe, respira. Solo necesitas hacer una cosa ahora: elige una entidad e invoca un vínculo.'), corClass: 'tag-cyan' });

      // Check for "stuck" player
      if (!concluidas.comprouPrimeiraEntidade) {
        estado.tutorialInicial.diasSemCompra++;
      }
      if (estado.tutorialInicial.diasSemCompra >= 2) {
        processarReacaoWaifu({ tag: 'TUTORIAL', msg: t('Você vai assistir o mercado como decoração? Compre uma entidade para começar a sofrer corretamente.', 'Are you going to watch the market as decoration? Buy an entity to start suffering correctly.', '¿Vas a mirar el mercado como decoración? Compra una entidad para empezar a sufrir correctamente.'), corClass: 'tag-warn' });
        estado.tutorialInicial.diasSemCompra = 0; // Reset to avoid spamming
      }
      break;

    case 1: // Waiting for first day advance
      if (concluidas.comprouPrimeiraEntidade) {
        window.adicionarDestaque('#btnAvancar');
        processarReacaoWaifu({ tag: 'TUTORIAL', msg: t('Pronto. Agora você tem algo para perder. É assim que o mercado cria vínculo emocional.', 'Done. Now you have something to lose. That\'s how the market creates an emotional bond.', 'Listo. Ahora tienes algo que perder. Así es como el mercado crea un vínculo emocional.'), corClass: 'tag-cyan' });
      }
      break;

    case 2: // Waiting for player to see price changes
      if (concluidas.avancouPrimeiraRotacao) {
        window.adicionarDestaque('.stock-price');
        window.adicionarDestaque('#tickerBar');
        window.adicionarDestaque('#newsLog');
        processarReacaoWaifu({ tag: 'TUTORIAL', msg: t('Viu? O preço se moveu. Observe: uma entidade sobe, outra cai, outra fica estável. Esse é o mercado fingindo que tem lógica.', 'See? The price moved. Observe: one entity goes up, one goes down, one stays flat. That\'s the market pretending it has logic.', '¿Viste? El precio se movió. Observa: una entidad sube, otra baja, otra se mantiene estable. Eso es el mercado fingiendo que tiene lógica.'), corClass: 'tag-cyan' });
        // Move to next stage automatically after showing this
        estado.tutorialInicial.etapa++;
        setTimeout(() => window.removerDestaques(), 5000); // Remove highlights after a while
      }
      break;

    case 3: // Mid-game check for goal
      const pat = calcularPatrimonio(estado);
      if (!concluidas.chegouPertoDaMeta && pat >= estado.meta * 0.8) {
        window.adicionarDestaque('#cardPatrimonio');
        window.adicionarDestaque('#cardMeta');
        window.adicionarDestaque('.btn-sell');
        processarReacaoWaifu({ tag: 'TUTORIAL', msg: t('Seu Peso da Alma está perto do Pedágio. Talvez vender algo antes de virar estatística seja uma ideia.', 'Your Soul Weight is close to the Toll. Maybe selling something before becoming a statistic is a good idea.', 'Tu Peso del Alma está cerca del Peaje. Quizás vender algo antes de convertirte en estadística sea buena idea.'), corClass: 'tag-warn' });
        concluidas.chegouPertoDaMeta = true;
        estado.tutorialInicial.etapa++;
        setTimeout(() => window.removerDestaques(), 5000);
      }
      break;

    case 4: // Apresenta as ferramentas avançadas (Intel, Sindicato, Títulos, Súplica)
      if (!concluidas.viuFerramentasAvancadas) {
        window.adicionarDestaque('#btnAbrirIntel');
        window.adicionarDestaque('#btnAbrirTitulos');
        window.adicionarDestaque('#btnSindicatoSidebar');
        window.adicionarDestaque('#btnAbrirTelefone');
        processarReacaoWaifu({ tag: 'TUTORIAL', msg: t('Quando estiver confiante, explore o resto do painel: a Clarividência prevê o mercado, os Pactos de Dízimo rendem juros, o Sindicato manipula tudo sujo, e a Súplica Divina pede milagres. Use com sabedoria — ou não, eu não ligo.', 'Once you feel confident, explore the rest of the panel: Clairvoyance predicts the market, Tithe Pacts earn interest, the Syndicate manipulates everything dirty, and Divine Supplication asks for miracles. Use them wisely — or don\'t, I don\'t care.'), corClass: 'tag-cyan' });
        concluidas.viuFerramentasAvancadas = true;
        setTimeout(() => window.removerDestaques(), 6000);
      }
      break;
  }
}

function validarEstado(estado) {
  const erros = [];
  if (!estado) erros.push('Estado inexistente');
  if (typeof estado.saldo !== 'number') erros.push('Saldo inválido');
  if (!Array.isArray(estado.acoes)) erros.push('Ações inválidas');
  if (!estado.carteira || typeof estado.carteira !== 'object') erros.push('Carteira inválida');

  estado.acoes?.forEach(a => {
    if (!a.ticker) erros.push('Ação sem ticker');
    if (typeof a.preco !== 'number') erros.push(`${a.ticker} sem preço válido`);
    if (!Array.isArray(a.historico)) erros.push(`${a.ticker} sem histórico`);
  });
  return erros;
}

function calcularSinergias() {
  const contagemAnterior = { ...(estado.contagemSinergias || {}) };
  estado.contagemSinergias = {};
  estado.sinergiasDesbloqueadasHoje = [];

  if (!estado.upgrades) return;

  estado.upgrades.forEach(upgradeId => {
    const upgradeInfo = upgradesData.find(u => u.id === upgradeId);
    if (upgradeInfo && upgradeInfo.sinergias) {
      upgradeInfo.sinergias.forEach(sinergiaTag => {
        const contagemAtual = (estado.contagemSinergias[sinergiaTag] || 0) + 1;
        estado.contagemSinergias[sinergiaTag] = contagemAtual;

        const dadosSinergia = sinergiasData[sinergiaTag];
        // `.tiers` fica em ordem CRESCENTE de req (3, 6, 10) — sem inverter
        // antes do `.find()`, ele sempre para no primeiro tier (o mais
        // baixo) assim que a contagem bate 3, e NUNCA retorna o tier 6/10
        // mesmo com contagem 10. Isso fazia o "flash" de tier desbloqueado
        // nunca disparar pros tiers 2 e 3 (só o 1). Mesmo padrão já usado em
        // ui.js/multiplayer.js pro tier ATIVO exibido (esse já reversa).
        const tiersDesc = [...dadosSinergia.tiers].reverse();
        const tierAnterior = tiersDesc.find(tier => (contagemAnterior[sinergiaTag] || 0) >= tier.req);
        const tierAtual = tiersDesc.find(tier => contagemAtual >= tier.req);
        if (tierAtual && (!tierAnterior || tierAtual.req > tierAnterior.req)) {
          estado.sinergiasDesbloqueadasHoje.push(sinergiaTag);
        }
      });
    }
  });

  // Pontos de sinergia "fantasma" concedidos por Rank de Ciclo (não vêm de
  // pactos possuídos, então são somados por fora do loop acima).
  if (estado.bonusSinergias) {
    Object.entries(estado.bonusSinergias).forEach(([sinergiaTag, bonus]) => {
      if (!bonus || !sinergiasData[sinergiaTag]) return;
      const contagemAtual = (estado.contagemSinergias[sinergiaTag] || 0) + bonus;
      estado.contagemSinergias[sinergiaTag] = contagemAtual;

      const dadosSinergia = sinergiasData[sinergiaTag];
      const tiersDescBonus = [...dadosSinergia.tiers].reverse();
      const tierAnterior = tiersDescBonus.find(tier => (contagemAnterior[sinergiaTag] || 0) >= tier.req);
      const tierAtual = tiersDescBonus.find(tier => contagemAtual >= tier.req);
      if (tierAtual && (!tierAnterior || tierAtual.req > tierAnterior.req) && !estado.sinergiasDesbloqueadasHoje.includes(sinergiaTag)) {
        estado.sinergiasDesbloqueadasHoje.push(sinergiaTag);
      }
    });
  }
}

// ==============================================
// SISTEMA DA WAIFU E NOTÍCIAS
// ==============================================
export function adicionarNoticia(tag, msg, corClass = '') {
  const log = document.getElementById('newsLog');
  if (!log) return;

  const entrada = document.createElement('div');
  entrada.className = 'news-entry new';
  entrada.dataset.tag = tag;
  
  if (window.filtroLogAtual && window.filtroLogAtual !== tag) {
    entrada.style.display = 'none';
  }
  
  entrada.innerHTML = `<span class="tag ${corClass}" onclick="filtrarLog('${tag}')">[${tag}]</span> ${msg}`;
  log.prepend(entrada);
  
  setTimeout(() => entrada.classList.remove('new'), 1000);
  while (log.children.length > 60) log.removeChild(log.lastChild);
  
  if (estado && Array.isArray(estado.noticiasDiaAtual)) {
    // Salva na memória do dia para a Waifu analisar depois
    estado.noticiasDiaAtual.push({tag, msg, corClass});
  }
}

window.filtroLogAtual = null;
window.filtrarLog = function(tag) {
  window.filtroLogAtual = (window.filtroLogAtual === tag) ? null : tag;
  const log = document.getElementById('newsLog');
  if (!log) return;
  const entries = log.getElementsByClassName('news-entry');
  for(let entry of entries) {
    if (!window.filtroLogAtual || entry.dataset.tag === window.filtroLogAtual) {
      entry.style.display = '';
    } else {
      entry.style.display = 'none';
    }
  }
  let indicator = document.getElementById('logFilterIndicator');
  if (!indicator) {
    indicator = document.createElement('div');
    indicator.id = 'logFilterIndicator';
    indicator.style = 'font-size: 10px; color: var(--text-dim); margin-bottom: 8px; cursor: pointer; border-bottom: 1px dashed var(--border); padding-bottom: 4px; font-family: var(--font-pixel);';
    indicator.onclick = () => window.filtrarLog(null);
    log.parentNode.insertBefore(indicator, log);
  }
  indicator.style.display = window.filtroLogAtual ? 'block' : 'none';
  indicator.innerHTML = window.filtroLogAtual ? `Filtro: <span style="color:var(--yellow)">[${window.filtroLogAtual}]</span> <span style="color:var(--blood-light); float:right;">✖ LIMPAR</span>` : '';
}

export function processarReacaoWaifu(noticiaForcada = null) {
  const img = document.getElementById('waifuImg');
  const msgBox = document.getElementById('waifuMessage'); if (!msgBox) return;

  const pat = calcularPatrimonio(estado);  
  let limitePanico = (estado.personagem === 'barata' && !estado.penalidadeDrift.carapacaMoleBarata) ? 0.4 : 0.6;
  // Quirk 'paranoica' (ver QUIRKS_YUMI em data.js): ela puxa o gatilho de
  // pânico pra mais cedo — te avisa (cara assustada, trilha de tensão) com
  // mais folga antes do fim do ciclo.
  if (estado.quirkYumi === 'paranoica') limitePanico += 0.1;
  const emPanico = (pat < estado.meta * limitePanico && estado.dia > 5);
  const quaseMeta = (pat >= estado.meta * 0.8 && pat < estado.meta);
  document.body.classList.toggle('scared', emPanico);
  // Troca a trilha de fundo pra variante de tensão enquanto durar o pânico
  // (troca de volta sozinha quando o patrimônio se recupera). `trocarFaixa`
  // (dentro de tocarMusica*) já é um no-op se já estiver na faixa certa.
  (emPanico ? tocarMusicaTensao : tocarMusicaGameplay)();

  // 1. Determina o Alinhamento Moral (Prefixo da Imagem)
  const alinhamento = getAlinhamentoYumi();
  let prefixo = alinhamento + '_';

  if (emPanico && !img.src.includes('corrompida')) tocar(sfxTerror, 0.45);

  // 2. Emoção Base do Dia
  let emocao = emPanico ? 'triste' : 'feliz';
  if (estado.acoes.some(a => a.estadoMercado === 'lateral' && a.diasNoEstado >= 3)) emocao = 'cansada';

  // 3. Resposta Imediata a Ações do Jogador
  if (noticiaForcada) {
    msgBox.innerHTML = `<span class="tag ${noticiaForcada.corClass}">[${noticiaForcada.tag}]</span> ${noticiaForcada.msg}`;
    // Nome local diferente de propósito — "t" já é a função de tradução
    // importada no topo do arquivo; reusar o nome aqui escondia a função
    // dentro deste bloco (e quebrava silenciosamente qualquer t(...) que
    // alguém tentasse chamar depois, incluindo os que este bloco precisa
    // pra comparar a tag no idioma certo).
    const tagAtual = noticiaForcada.tag;
    // Guardado pra interagirComYumi() ler depois: humor residual da última
    // reação forçada, com efeito de verdade (custo/qualidade da próxima
    // interação), não só cosmético como o resto desta função.
    estado.ultimoHumorForcado = { tag: tagAtual, corClass: noticiaForcada.corClass };

    if ([t('ERRO', 'ERROR', 'ERROR'), t('PUNIÇÃO', 'PUNISHMENT', 'CASTIGO'), t('MULTA', 'FINE', 'MULTA')].includes(tagAtual)) emocao = 'brava';
    else if ([t('RITUAL', 'RITUAL', 'RITUAL'), t('PACTO', 'PACT', 'PACTO'), t('MIMO', 'GIFT', 'MIMO'), t('DICA', 'HINT', 'PISTA'), t('INTEL', 'INTEL', 'INTEL'), t('SELO', 'SEAL', 'SELLO'), t('AQUISIÇÃO', 'ACQUISITION', 'ADQUISICIÓN'), t('TÍTULO', 'BOND', 'PACTO')].includes(tagAtual)) emocao = 'piscadinha';
    else if (['BLUNDER', t('TRAIÇÃO', 'BETRAYAL', 'TRAICIÓN'), t('LIMBO', 'LIMBO', 'LIMBO'), t('SELO QUEBRADO', 'SEAL BROKEN', 'SELLO ROTO')].includes(tagAtual)) emocao = 'triste';
    else if (tagAtual === t('BANIMENTO', 'BANISHMENT', 'DESTIERRO') && noticiaForcada.corClass === 'tag-up') emocao = 'gananciosa';
    else if (tagAtual === t('BANIMENTO', 'BANISHMENT', 'DESTIERRO') && noticiaForcada.corClass === 'tag-down') emocao = 'brava';
    else if (tagAtual === t('ADEUS', 'FAREWELL', 'ADIÓS') || tagAtual === t('MORTE', 'DEATH', 'MUERTE')) emocao = 'corrompida';

    if (emocao === 'corrompida') prefixo = 'normal_'; // O Vazio não tem alinhamento
    img.src = `Imagens/YUMI/${prefixo}${emocao}.jpg`;
    return;
  }

  if (emocao === 'corrompida') prefixo = 'normal_';
  img.src = `Imagens/YUMI/${prefixo}${emocao}.jpg`;

  // 4. Texto Diário
  let msgDiaria = '';
  if (emPanico) msgDiaria = WAIFU_FALAS.abaixo_60_dia5[alinhamento][Math.floor(Math.random()*3)];
  else if (quaseMeta) msgDiaria = WAIFU_FALAS.meta_quase[alinhamento][Math.floor(Math.random()*3)];
  else if (estado.acoes.some(a => ['panico', 'mega_dump'].includes(a.estadoMercado))) msgDiaria = WAIFU_FALAS.panico_matinal[alinhamento][Math.floor(Math.random()*3)];
  else msgDiaria = WAIFU_FALAS.calmo[alinhamento][Math.floor(Math.random()*3)];
  
  msgBox.textContent = msgDiaria;
}

// Ajusta a Confiança da Yumi (0-100, ver CONFIANCA_YUMI_INICIAL em data.js).
// Só ela mexe nesse número — nunca mutar estado.confiancaYumi direto em
// outro lugar, pra manter o clamp garantido num único ponto.
function ajustarConfiancaYumi(delta) {
  const antes = estado.confiancaYumi ?? CONFIANCA_YUMI_INICIAL;
  estado.confiancaYumi = Math.max(0, Math.min(100, antes + delta));
  // Delta real após o clamp (ex.: +10 num 95 só rende +5) — é isso que
  // deve aparecer no feedback flutuante, não o delta bruto pedido.
  const deltaReal = estado.confiancaYumi - antes;
  if (deltaReal !== 0) {
    if (!estado.confiancaFeedbackTurno) estado.confiancaFeedbackTurno = [];
    estado.confiancaFeedbackTurno.push(deltaReal);
  }
  // Quirk 'rancorosa' (ver QUIRKS_YUMI em data.js): toda queda de Confiança
  // também a deixa de mau humor por alguns dias (ver interagirComYumi e o
  // decaimento diário em avancarDia) — perder a confiança dela demora mais
  // pra "esfriar" do que só o número em si sugere.
  if (delta < 0 && estado.quirkYumi === 'rancorosa') {
    estado.yumiMauHumorDias = Math.max(estado.yumiMauHumorDias || 0, 3);
  }
}

// Rede de segurança ligada à Confiança: se o saldo zerou, ela pode cobrir a
// conta — uma vez por ciclo, só em Confiança alta (≥60), e não é de graça
// (Suspeita sobe, Confiança cai um pouco: ela não é um banco, e emprestar
// toda hora desgasta a relação em vez de fortalecer). Chamada no topo de
// avancarDia(), então o jogador nunca fica um dia inteiro travado com
// $0 sem conseguir agir.
function verificarEmprestimoYumi() {
  if (estado.saldo > 0) return;
  if (estado.emprestimoYumiUsadoCiclo) return;

  const confianca = estado.confiancaYumi ?? CONFIANCA_YUMI_INICIAL;
  if (confianca < 60) {
    // Recusa explícita, mas só uma vez por ciclo — senão vira spam de
    // notícia todo dia em que o saldo continuar em $0.
    if (estado.emprestimoYumiRecusadoCiclo) return;
    estado.emprestimoYumiRecusadoCiclo = true;
    const msg = t('Zerou de novo? Eu ajudaria, mas ainda não confio o suficiente em você pra isso.', "Broke again? I'd help, but I don't trust you enough for that yet.", '¿Otra vez en cero? Te ayudaría, pero aún no confío lo suficiente en ti para eso.');
    adicionarNoticia(t('YUMI', 'YUMI', 'YUMI'), msg, 'tag-down');
    processarReacaoWaifu({ tag: t('YUMI', 'YUMI', 'YUMI'), msg, corClass: 'tag-down' });
    return;
  }

  const emprestimo = Math.max(10, Math.round(estado.metaBase * 0.08));
  estado.saldo = +(estado.saldo + emprestimo).toFixed(2);
  estado.emprestimoYumiUsadoCiclo = true;
  estado.suspeita = Math.max(0, Math.min(100, (estado.suspeita || 0) + 8));
  ajustarConfiancaYumi(-5);
  adicionarNoticia(t('EMPRÉSTIMO DA YUMI', "YUMI'S LOAN", 'PRÉSTAMO DE YUMI'), t(`Ela cobriu sua conta com $${emprestimo} do próprio caixa, extra-oficialmente. +8% Suspeita.`, `She covered your tab with $${emprestimo} from her own pocket, off the books. +8% Suspicion.`, `Ella cubrió tu cuenta con $${emprestimo} de su propio bolsillo, extraoficialmente. +8% Sospecha.`), 'tag-warn');
  processarReacaoWaifu({ tag: t('EMPRÉSTIMO', 'LOAN', 'PRÉSTAMO'), msg: t('Não conta pros Credores. E não vire hábito.', "Don't tell the Creditors. And don't make this a habit.", 'No se lo cuentes a los Acreedores. Y que no se vuelva costumbre.'), corClass: 'tag-warn' });
}

// Solta o próximo fragmento da backstory da Yumi quando a Confiança da run
// alcança o limiar dele (ver REVELACOES_YUMI em data.js). Chamada uma vez
// por rotação, no fim de avancarDia.
//
// Regras que fazem isso funcionar como gotejamento em vez de despejo:
//  - No MÁXIMO um fragmento por rotação. Quem chega com Afeto alto começa a
//    run com Confiança já acima de vários limiares (ver getTierAfeto); sem
//    esse limite, três revelações cairiam juntas no primeiro dia e o arco
//    perderia todo o ritmo.
//  - O progresso é PERMANENTE (casaYumi.revelacoes), não da run: cada
//    fragmento é ouvido uma única vez na história inteira do jogador. Uma
//    run nova continua de onde a anterior parou, nunca recomeça do zero.
//  - Nada durante o tutorial — o jogador ainda está aprendendo o que é um
//    Ritual, não é hora de revelação de personagem.
function verificarRevelacaoYumi() {
  if (estado.tutorialInicial.ativo) return;

  const casa = carregarCasaYumi();
  const confianca = estado.confiancaYumi ?? CONFIANCA_YUMI_INICIAL;
  // REVELACOES_YUMI está em ordem crescente de confiancaMin, então o
  // primeiro pendente elegível é sempre o próximo da narrativa.
  const proxima = REVELACOES_YUMI.find(r => !casa.revelacoes.includes(r.id) && confianca >= r.confiancaMin);
  if (!proxima) return;

  casa.revelacoes.push(proxima.id);
  saveJson('casaYumi', casa);

  adicionarNoticia(t('CONFISSÃO', 'CONFESSION', 'CONFESIÓN', '坦白'), `${proxima.titulo} — ${proxima.texto}`, 'tag-pink');
  mostrarRevelacaoYumi(proxima);
}

// Fecha o Pedido da Run atual (se houver) comparando o delta dos contadores
// de run já existentes (crimesContratadosRun etc.) contra o snapshot tirado
// quando o pedido foi dado — nenhum contador novo de progresso precisou ser
// criado. Chamada no topo de avancarQuinzena(), sempre, mesmo na vitória
// (o último pedido do ciclo 10 ainda merece fechamento).
// Retorna `true` se o cumprimento do pedido concede +1 Ritual — quem chama
// (avancarQuinzena) precisa aplicar esse +1 DEPOIS do reset de opsRestantes
// do novo ciclo (estado.opsRestantes = estado.opsBase + bonusOps mais
// abaixo), senão o reset simplesmente apaga o bônus concedido aqui.
function avaliarPedidoYumiAtual() {
  const pedido = estado.pedidoYumi;
  if (!pedido) return false;
  const def = PEDIDOS_YUMI.find(p => p.id === pedido.id);
  estado.pedidoYumi = null;
  if (!def) return false;

  const deltaCrimes = (estado.crimesContratadosRun || 0) - pedido.snapshot.crimesContratadosRun;
  const deltaOperacoes = (estado.operacoesRealizadasRun || 0) - pedido.snapshot.operacoesRealizadasRun;
  const deltaSuplicas = (estado.suplicasFeitasRun || 0) - pedido.snapshot.suplicasFeitasRun;

  let cumprido = false;
  switch (def.id) {
    case 'sem_crime': cumprido = deltaCrimes === 0; break;
    case 'seja_ativo': cumprido = deltaOperacoes >= 3; break;
    case 'sem_ajuda_externa': cumprido = deltaCrimes === 0 && deltaSuplicas === 0; break;
    case 'nao_quase_quebrar': cumprido = (estado.saldoMinimoCiclo ?? estado.saldo) >= estado.metaBase * 0.05; break;
    default: return false;
  }

  ajustarConfiancaYumi(cumprido ? def.recompensaConfianca : -def.penalidadeConfianca);

  let concedeRitualExtra = false;
  if (cumprido) {
    if (def.id === 'sem_crime') estado.suspeita = Math.max(0, (estado.suspeita || 0) - 15);
    if (def.id === 'seja_ativo' || def.id === 'sem_ajuda_externa') concedeRitualExtra = true;
    adicionarNoticia(t('PEDIDO CUMPRIDO', 'REQUEST FULFILLED', 'PEDIDO CUMPLIDO'), def.textoSucesso, 'tag-mint');
    processarReacaoWaifu({ tag: t('PEDIDO', 'REQUEST', 'PEDIDO'), msg: def.textoSucesso, corClass: 'tag-mint' });
  } else {
    adicionarNoticia(t('PEDIDO IGNORADO', 'REQUEST IGNORED', 'PEDIDO IGNORADO'), def.textoFalha, 'tag-down');
    processarReacaoWaifu({ tag: t('PEDIDO', 'REQUEST', 'PEDIDO'), msg: def.textoFalha, corClass: 'tag-down' });
  }
  return concedeRitualExtra;
}

// Sorteia o Pedido da Run do ciclo que está começando. Chamada em
// reiniciarJogo() (ciclo 1) e no fim de avancarQuinzena() (ciclos seguintes,
// só quando a run continua — não faz sentido dar um pedido novo na Vitória).
function sortearPedidoYumi() {
  const escolhido = PEDIDOS_YUMI[Math.floor(Math.random() * PEDIDOS_YUMI.length)];
  estado.pedidoYumi = {
    id: escolhido.id,
    snapshot: {
      crimesContratadosRun: estado.crimesContratadosRun || 0,
      operacoesRealizadasRun: estado.operacoesRealizadasRun || 0,
      suplicasFeitasRun: estado.suplicasFeitasRun || 0,
    },
  };
  estado.saldoMinimoCiclo = estado.saldo;
  // Reseta os "uma vez por ciclo" da Yumi junto com o próprio Pedido —
  // sempre andam junto com a virada de ciclo.
  estado.emprestimoYumiUsadoCiclo = false;
  estado.emprestimoYumiRecusadoCiclo = false;
  estado.vetoYumiDisponivelCiclo = true;
  adicionarNoticia(t('PEDIDO DA YUMI', "YUMI'S REQUEST", 'PEDIDO DE YUMI'), escolhido.texto, 'tag-cyan');
  processarReacaoWaifu({ tag: t('PEDIDO', 'REQUEST', 'PEDIDO'), msg: escolhido.texto, corClass: 'tag-cyan' });
  // Card de destaque (ver mostrarPedidoYumi em ui.js) — só fora do tutorial
  // guiado, pra não empilhar mais um overlay em cima dos passos dele.
  if (!estado.tutorialInicial.ativo) mostrarPedidoYumi(escolhido);
}

// Monta uma "dica real" (mesma leitura de mercado de avaliarIntencoesTrader),
// com a qualidade escalando pela Confiança + quirk atual (ver QUIRKS_YUMI em
// data.js). Extraída pra função própria pra ser compartilhada entre o clique
// manual (interagirComYumi) e o gatilho passivo da quirk 'sortuda' (ver
// avancarDia) — sem isso, a lógica de sabotagem/upgrade existiria duplicada
// em dois lugares, com risco de uma cópia desatualizar em relação à outra
// (mesmo problema que avaliarIntencoesTrader já resolveu pros traders).
// Retorna `null` se nenhum trader ativo tem uma intenção válida agora.
function gerarDicaRealYumi() {
  const confianca = estado.confiancaYumi ?? CONFIANCA_YUMI_INICIAL;
  const ativas = estado.acoes.filter(a => a.ativa && !a.suspensa);
  let tradersValidos = [];

  estado.tradersAtivos.forEach(trader => {
    let intencoes = [];
    let { possiveisCompras, possiveisVendas, tickersNaCarteira } = avaliarIntencoesTrader(trader, ativas);

    if (possiveisVendas.length === 0 && tickersNaCarteira.length > 0 && trader.perfil !== 'do_contra') {
      possiveisVendas = ativas.filter(a => tickersNaCarteira.includes(a.ticker));
    }
    if (possiveisCompras.length === 0) {
      possiveisCompras = ativas;
    }

    possiveisCompras.forEach(acao => {
      if (trader.saldo >= acao.preco) intencoes.push({ ticker: acao.ticker, acao: t('COMPRAR', 'BUY', 'COMPRAR') });
    });
    possiveisVendas.forEach(acao => {
      if ((trader.carteira[acao.ticker] || 0) > 0) intencoes.push({ ticker: acao.ticker, acao: t('VENDER', 'SELL', 'VENDER') });
    });

    if (intencoes.length > 0) tradersValidos.push({ trader: trader, intencoes: intencoes });
  });

  if (tradersValidos.length === 0) return null;

  const sorteado = tradersValidos[Math.floor(Math.random() * tradersValidos.length)];
  const intent = sorteado.intencoes[Math.floor(Math.random() * sorteado.intencoes.length)];
  const acaoAlvo = ativas.find(a => a.ticker === intent.ticker);
  const acaoNome = acaoAlvo.nome;

  const templates = [ //NOSONAR
    t(`Chefe, espiei a mesa do(a) [NOME] e vi que ele tá de olho em [NOME_ACAO] ([TICKER]). Acho que ele vai [ACAO]!`, `Boss, I spied on [NOME]'s table and saw they're eyeing [NOME_ACAO] ([TICKER]). I think they're going to [ACAO]!`, `Jefe, espié la mesa de [NOME] y vi que tiene el ojo puesto en [NOME_ACAO] ([TICKER]). ¡Creo que va a [ACAO]!`),
    t(`Dei uma olhada nos papéis do(a) [NOME]. Acredite se quiser, o próximo alvo dele para [ACAO] é [NOME_ACAO] ([TICKER]).`, `I took a look at [NOME]'s papers. Believe it or not, their next target for [ACAO] is [NOME_ACAO] ([TICKER]).`, `Le eché un vistazo a los papeles de [NOME]. Créelo o no, su próximo objetivo para [ACAO] es [NOME_ACAO] ([TICKER]).`),
    t(`Ouvi [NOME] murmurando sobre [NOME_ACAO]. Tudo indica uma tentativa de [ACAO] pesada na próxima rotação.`, `I heard [NOME] muttering about [NOME_ACAO]. Everything points to a heavy [ACAO] attempt next rotation.`, `Escuché a [NOME] murmurando sobre [NOME_ACAO]. Todo indica un intento de [ACAO] fuerte en la próxima rotación.`),
    t(`Fica de olho em [NOME]. A postura dele grita que vai [ACAO] a entidade [TICKER] logo, logo.`, `Keep an eye on [NOME]. Their posture screams they're going to [ACAO] the [TICKER] entity very soon.`, `Vigila a [NOME]. Su postura grita que va a [ACAO] la entidad [TICKER] muy pronto.`)
  ];

  // Em baixa Confiança (≤25) ela pode sabotar (inverte a direção sugerida —
  // mesmo risco da Traição do Demônio, só que gerado pela relação com ELA,
  // não por propina insuficiente); em alta (≥75) pode dar upgrade pra um
  // palpite quase-Insider (revela o proximoEstado de verdade).
  let chanceSabotagem = confianca <= 25 ? ((25 - confianca) / 25) * 0.5 : 0; // até 50% em Confiança 0
  let chanceUpgrade = confianca >= 75 ? ((confianca - 75) / 25) * 0.5 : 0; // até 50% em Confiança 100
  // Quirk 'calculista': amplifica os dois extremos. Quirk 'paranoica': fica
  // tímida especificamente pra recomendar COMPRAS arriscadas.
  if (estado.quirkYumi === 'calculista') { chanceSabotagem *= 1.6; chanceUpgrade *= 1.6; }
  if (estado.quirkYumi === 'paranoica' && intent.acao === t('COMPRAR', 'BUY', 'COMPRAR')) chanceUpgrade *= 0.4;
  chanceSabotagem = Math.min(0.9, chanceSabotagem);
  chanceUpgrade = Math.min(0.9, chanceUpgrade);

  const roleQualidade = Math.random();
  if (roleQualidade < chanceSabotagem) {
    const acaoInvertida = intent.acao === t('COMPRAR', 'BUY', 'COMPRAR') ? t('VENDER', 'SELL', 'VENDER') : t('COMPRAR', 'BUY', 'COMPRAR');
    return templates[Math.floor(Math.random() * templates.length)].replace('[NOME]', sorteado.trader.nome).replace('[NOME_ACAO]', acaoNome).replace('[TICKER]', intent.ticker).replace('[ACAO]', acaoInvertida); //NOSONAR
  }
  if (roleQualidade < chanceSabotagem + chanceUpgrade) {
    const estadoLabel = padroesMercado[acaoAlvo.proximoEstado]?.label || acaoAlvo.proximoEstado;
    return t(`Confiança rende juros, chefe: espiei registros que nem o Anjo vê. ${intent.ticker} deve entrar em "${estadoLabel}" em breve.`, `Trust pays interest, boss: I peeked at records even the Angel can't see. ${intent.ticker} should be entering "${estadoLabel}" soon.`, `La confianza rinde intereses, jefe: espié registros que ni el Ángel ve. ${intent.ticker} debería entrar en "${estadoLabel}" pronto.`);
  }
  return templates[Math.floor(Math.random() * templates.length)].replace('[NOME]', sorteado.trader.nome).replace('[NOME_ACAO]', acaoNome).replace('[TICKER]', intent.ticker).replace('[ACAO]', intent.acao); //NOSONAR
}

function interagirComYumi() {
  tocar(sfxClick);
  const img = document.getElementById('waifuImg');
  if (img) {
    img.classList.add('waifu-clicked');
    setTimeout(() => img.classList.remove('waifu-clicked'), 300);
  }

  const confianca = estado.confiancaYumi ?? CONFIANCA_YUMI_INICIAL;
  // Humor residual da última reação forçada — mesma detecção que já existe
  // em processarReacaoWaifu (emocao 'brava'/'gananciosa'), só que aqui com
  // efeito de verdade na interação em vez de só trocar o retrato.
  const humor = estado.ultimoHumorForcado;
  const brava = !!humor && [t('ERRO', 'ERROR', 'ERROR'), t('PUNIÇÃO', 'PUNISHMENT', 'CASTIGO'), t('MULTA', 'FINE', 'MULTA')].includes(humor.tag);
  const gananciosa = !!humor && humor.tag === t('BANIMENTO', 'BANISHMENT', 'DESTIERRO') && humor.corClass === 'tag-up';
  const cansada = estado.acoes.some(a => a.estadoMercado === 'lateral' && a.diasNoEstado >= 3);
  // Quirk 'rancorosa' (ver QUIRKS_YUMI/ajustarConfiancaYumi): mau humor
  // prolongado depois de uma queda de Confiança, decai sozinho em avancarDia.
  const emMauHumor = (estado.yumiMauHumorDias || 0) > 0;

  // Brigou com ela recentemente (ou ela é rancorosa e ainda não esfriou)?
  // Sai mais caro. Está de bom humor? Colabora mais.
  const custoRitual = (brava || emMauHumor) ? 2 : 1;
  let gastaRitual = true;
  if (estado.personagem === 'gato' && (!estado.usouRonronarQuinzena || estado.bonusDrift.ronronarExtraGato)) {
    gastaRitual = false;
    if (estado.usouRonronarQuinzena) { estado.bonusDrift.ronronarExtraGato = false; }
    estado.usouRonronarQuinzena = true;
    adicionarNoticia(t('GATO', 'CAT', 'GATO'), t('Ronronou e conseguiu uma dica de graça.', 'Purred and got a free hint.', 'Ronroneó y consiguió una pista gratis.'), 'tag-cyan');
  } else if (confianca > 70 && Math.random() < (confianca - 70) / 60) {
    // Confiança alta (>70): chance crescente (até 50% em 100) de ela te
    // atender sem cobrar ritual nenhum — a versão "mecânica" de confiar na
    // corretora, não só ganhar uma frase mais gentil.
    gastaRitual = false;
  }
  if (gastaRitual) {
    if (estado.opsRestantes < custoRitual) {
      const msgFalta = (brava || emMauHumor)
        ? t('Depois do que você aprontou, isso vai custar MAIS rituais. E ainda faltam.', "After what you just pulled, this costs MORE rituals. And you're still short.", 'Después de lo que hiciste, esto va a costar MÁS rituales. Y todavía te faltan.')
        : t('Faltam rituais de permuta para chamar minha atenção!', 'Not enough exchange rituals to get my attention!', '¡Faltan rituales de permuta para llamar mi atención!');
      return processarReacaoWaifu({ tag: t('ERRO', 'ERROR', 'ERROR'), msg: msgFalta, corClass: 'tag-down' });
    }
    estado.opsRestantes -= custoRitual;
  }
  renderizar(); // Atualiza a contagem na tela

  // Confiança (0-100, começa em 50) rege a qualidade da interação — Karma já
  // mede "bom vs. mau"; isto mede "trata bem a corretora ou só usa ela". Num
  // mercado neutro e Confiança neutra, as chances ficam iguais às de antes
  // (40% insulto / 30% lore / 30% dica); os extremos é que mudam de verdade.
  let chanceDicaReal = 0.30 + (confianca - 50) / 100 * 0.7;
  if (cansada) chanceDicaReal -= 0.10;
  if (gananciosa) chanceDicaReal += 0.05;
  if (brava) chanceDicaReal -= 0.05;
  if (emMauHumor) chanceDicaReal -= 0.08;
  chanceDicaReal = Math.max(0.05, Math.min(0.70, chanceDicaReal));

  let fracaoInsultoDoResto = 0.30 + (50 - confianca) / 100 * 0.6 + (brava ? 0.15 : 0) + (emMauHumor ? 0.15 : 0);
  fracaoInsultoDoResto = Math.max(0.10, Math.min(0.90, fracaoInsultoDoResto));

  const limiteInsulto = (1 - chanceDicaReal) * fracaoInsultoDoResto;
  const limiteLore = 1 - chanceDicaReal;

  const r = Math.random();
  const alinhamento = getAlinhamentoYumi();
  if (r < limiteInsulto) {
    const msg = interacoesYumi.insultos[alinhamento][Math.floor(Math.random() * interacoesYumi.insultos[alinhamento].length)];
    processarReacaoWaifu({ tag: 'YUMI', msg: msg, corClass: 'tag-pink' });
  } else if (r < limiteLore) {
    const msg = interacoesYumi.lore[alinhamento][Math.floor(Math.random() * interacoesYumi.lore[alinhamento].length)];
    processarReacaoWaifu({ tag: 'LORE', msg: msg, corClass: 'tag-lavender' });
  } else {
    const msg = gerarDicaRealYumi();
    if (msg) {
      processarReacaoWaifu({ tag: t('DICA', 'HINT', 'PISTA'), msg: msg, corClass: 'tag-cyan' });
    } else {
      const msgLore = interacoesYumi.lore[alinhamento][Math.floor(Math.random() * interacoesYumi.lore[alinhamento].length)];
      processarReacaoWaifu({ tag: 'LORE', msg: msgLore, corClass: 'tag-lavender' });
    }
  }
}

// ==============================================
// INTERAÇÕES COM O MERCADO
// ==============================================

// ==============================================
// SISTEMA DE TRADERS (BOTS)
// ==============================================

// Saldo com que um trader entra/reentra na mesa. O perfil 'institucional'
// recebe capital de verdade (2.2x a Meta, contra 1.1x dos demais) em vez de
// só um multiplicador cosmético no volume reportado — assim o "tubarão" tem
// peso real nas operações, não só na notícia que ele gera.
function saldoInicialTrader(trader, estadoRef) {
  return estadoRef.meta * (trader.perfil === 'institucional' ? 2.2 : 1.1);
}

// Calcula, pro perfil de um trader e o estado atual do mercado, quais ativos
// ele consideraria comprar ou vender. Extraído pra cá pra ser a ÚNICA fonte
// dessa lógica — antes ela existia duplicada (uma cópia em processarTraders,
// pra execução real, e outra na dica da Yumi, só pro texto), com risco de
// uma copiar desatualizar em relação à outra.
function avaliarIntencoesTrader(trader, ativas) {
  const variacao = (a) => a.historico.length > 1 ? a.preco - a.historico[a.historico.length - 2] : 0;
  const tickersNaCarteira = Object.keys(trader.carteira).filter(t => trader.carteira[t] > 0);
  let possiveisCompras = [];
  let possiveisVendas = [];

  if (trader.perfil === 'tecnico') {
    // Ordenados por força do movimento (maior alta primeiro / maior queda
    // primeiro) — combinado com escolherComVies() em processarTraders(), o
    // "técnico" passa a perseguir de verdade o ativo com o momentum mais
    // forte, em vez de pegar QUALQUER ativo em alta/baixa ao acaso.
    possiveisCompras = ativas.filter(a => variacao(a) > 0).sort((a, b) => variacao(b) - variacao(a));
    possiveisVendas = ativas.filter(a => variacao(a) < 0 && tickersNaCarteira.includes(a.ticker)).sort((a, b) => variacao(a) - variacao(b));
  } else if (trader.perfil === 'medroso') {
    possiveisCompras = ativas.filter(a => a.tipo === 'baixa' || a.estadoMercado === 'lateral');
    // Vende o pior desempenho da carteira primeiro — pânico de verdade foge
    // da maior sangria, não de uma posição qualquer que caiu um pouco.
    possiveisVendas = ativas.filter(a => variacao(a) < 0 && tickersNaCarteira.includes(a.ticker)).sort((a, b) => variacao(a) - variacao(b));
  } else if (trader.perfil === 'agressivo' || trader.perfil === 'emocionado') {
    // Persegue o pump mais forte entre os candidatos "hypados", não um
    // aleatório — é isso que faz o FOMO parecer FOMO de verdade.
    possiveisCompras = ativas.filter(a => ['hype', 'mega_pump', 'galinha', 'micro_bull'].includes(a.estadoMercado)).sort((a, b) => variacao(b) - variacao(a));
  } else if (trader.perfil === 'hft') {
    let ordenadas = [...ativas].sort((a, b) => a.preco - b.preco);
    if (ordenadas.length > 0) possiveisCompras = [ordenadas[0]];
  } else if (trader.perfil === 'institucional') {
    let ordenadasC = [...ativas].sort((a, b) => b.disponivel - a.disponivel);
    if (ordenadasC.length > 0) possiveisCompras = [ordenadasC[0]];
    let naCarteira = ativas.filter(a => tickersNaCarteira.includes(a.ticker));
    let ordenadasV = naCarteira.sort((a, b) => (trader.carteira[b.ticker] * b.preco) - (trader.carteira[a.ticker] * a.preco));
    if (ordenadasV.length > 0) possiveisVendas = [ordenadasV[0]];
  } else if (trader.perfil === 'do_contra') {
    let ordenadasC = [...ativas].sort((a, b) => variacao(a) - variacao(b));
    if (ordenadasC.length > 0 && variacao(ordenadasC[0]) < 0) possiveisCompras = [ordenadasC[0]];
    let naCarteira = ativas.filter(a => tickersNaCarteira.includes(a.ticker));
    let ordenadasV = naCarteira.sort((a, b) => variacao(b) - variacao(a));
    if (ordenadasV.length > 0 && variacao(ordenadasV[0]) > 0) possiveisVendas = [ordenadasV[0]];
  } else if (trader.perfil === 'insider') {
    possiveisCompras = ativas.filter(a => ['micro_bull', 'hype', 'mega_pump'].includes(a.proximoEstado));
    let naCarteira = ativas.filter(a => tickersNaCarteira.includes(a.ticker));
    possiveisVendas = naCarteira.filter(a => ['panico', 'mega_dump', 'correcao'].includes(a.proximoEstado));
  }

  return { possiveisCompras, possiveisVendas, tickersNaCarteira };
}

// Escolhe um candidato de uma lista já ordenada da mais forte pra mais fraca
// (ver avaliarIntencoesTrader) dando preferência ao topo, sem tornar o
// resultado 100% determinístico. Math.random() ao quadrado empurra o sorteio
// pra perto de 0 (o topo) na maioria das vezes, mas ainda deixa entradas mais
// fracas serem escolhidas de vez em quando — é isso que faz o "técnico"
// perseguir de verdade o ativo com mais momentum em vez de pegar qualquer um
// que bateu no filtro, sem virar 100% previsível.
function escolherComVies(lista) {
  if (!lista || lista.length === 0) return null;
  const idx = Math.floor(lista.length * Math.random() * Math.random());
  return lista[Math.min(idx, lista.length - 1)];
}

function processarTraders() {
  const ativas = estado.acoes.filter(a => a.ativa && !a.suspensa);
  if (ativas.length === 0) return;

  // "Clima" do mercado hoje — 1 cálculo pro dia inteiro, não por trader.
  // Antes, os perfis emocionais (agressivo/emocionado/medroso) decidiam
  // comprar/vender num cara-ou-coroa FIXO (ex.: medroso sempre 70% de chance
  // de vender, mesmo num mercado calmo ou em alta franca) — o que é
  // literalmente a definição de "trader burro": pânico que ignora se há algo
  // para ter pânico. Agora a moeda é viesada pelas condições reais do dia,
  // mantendo o mesmo viés de personalidade num mercado neutro (ninguém virou
  // racional), mas reagindo de verdade nos extremos.
  const numHypeLike = ativas.filter(a => ['hype', 'mega_pump', 'galinha', 'micro_bull'].includes(a.estadoMercado)).length;
  const numPanicoLike = ativas.filter(a => ['panico', 'mega_dump', 'correcao'].includes(a.estadoMercado)).length;
  const fracaoHype = numHypeLike / ativas.length;
  const fracaoPanico = numPanicoLike / ativas.length;

  // Rodamos o loop de trás para frente para poder remover itens do array sem quebrar o índice
  for (let i = estado.tradersAtivos.length - 1; i >= 0; i--) {
    let trader = estado.tradersAtivos[i];

    // Define quantas operações o trader tentará fazer hoje. Subiu de 1-2 pra
    // 2-3 (não-HFT): com só 5 traders ativos por vez, 1-2 operações cada
    // rendia pouquíssimo volume real no dia — a Mesa dos Condenados mal
    // aparecia no preço. Mais operações por trader é mais barato (e menos
    // arriscado) que aumentar o número de traders ativos, que mexeria em
    // julgamento/espionagem/UI.
    let numOperacoes = trader.perfil === 'hft' ? (Math.floor(Math.random() * 3) + 3) : (Math.floor(Math.random() * 2) + 2);

    for (let op = 0; op < numOperacoes; op++) {
      let tickersNaCarteira = Object.keys(trader.carteira).filter(t => trader.carteira[t] > 0);
      
      let pctOrcamento = 0.1; // Fração do caixa investida por operação
      let despejaTudo = false;
      let acao = Math.random() > 0.5 ? 'compra' : 'venda'; // Default: só vale pra quem não lê o mercado (emocionais/hft)

      // Leitura de mercado, a MESMA usada na dica da Yumi (avaliarIntencoesTrader).
      // Perfis "informados" (tecnico/do_contra/insider/institucional) decidem a
      // DIREÇÃO da operação a partir dela — antes a direção vinha de cara-ou-coroa
      // e só o ALVO respeitava o perfil, então um trader "esperto" podia vender na
      // mão errada (ou contra a própria tese) só porque a moeda mandou vender.
      const intencoes = avaliarIntencoesTrader(trader, ativas);

      switch (trader.perfil) {
        case 'agressivo': {
          // Base 70% compra (igual antes) num mercado neutro, subindo até 95%
          // quando o mercado está hypado (FOMO de verdade) e caindo até 15%
          // num mercado em pânico (o agressivo também entra em parafuso).
          const chanceCompra = Math.max(0.15, Math.min(0.95, 0.70 + fracaoHype * 0.25 - fracaoPanico * 0.55));
          acao = Math.random() < chanceCompra ? 'compra' : 'venda';
          pctOrcamento = 0.4;
          break;
        }
        case 'emocionado': {
          const chanceCompra = Math.max(0.15, Math.min(0.95, 0.70 + fracaoHype * 0.25 - fracaoPanico * 0.55));
          acao = Math.random() < chanceCompra ? 'compra' : 'venda';
          pctOrcamento = 0.5;
          despejaTudo = true;
          break;
        }
        case 'medroso': {
          // Base 70% venda (igual antes) num mercado neutro, subindo até 95%
          // em pânico generalizado e caindo até 15% quando está tudo hypado
          // — mesmo o medroso relaxa quando não há absolutamente nada pra temer.
          const chanceVenda = Math.max(0.15, Math.min(0.95, 0.70 + fracaoPanico * 0.25 - fracaoHype * 0.55));
          acao = Math.random() < chanceVenda ? 'venda' : 'compra';
          pctOrcamento = 0.1;
          despejaTudo = true; // No pânico, vende a posição inteira de uma vez
          break;
        }
        case 'institucional': {
          pctOrcamento = 0.25;
          // Whale de verdade: acumula enquanto tem caixa livre e realiza lucro
          // (vende a maior posição) conforme fica concentrado em ativos, em vez
          // de decidir a direção no cara-ou-coroa como qualquer outro perfil.
          let patTrader = trader.saldo;
          for (let tk in trader.carteira) {
            if (trader.carteira[tk] > 0) {
              const ao = ativas.find(a => a.ticker === tk);
              if (ao) patTrader += trader.carteira[tk] * ao.preco;
            }
          }
          const fracaoInvestida = patTrader > 0 ? 1 - (trader.saldo / patTrader) : 0;
          acao = Math.random() < fracaoInvestida ? 'venda' : 'compra';
          break;
        }
        case 'do_contra':
          pctOrcamento = 0.2;
          despejaTudo = true;
          if (intencoes.possiveisVendas.length > 0) acao = 'venda';
          else if (intencoes.possiveisCompras.length > 0) acao = 'compra';
          break;
        case 'insider':
          pctOrcamento = 0.3;
          despejaTudo = true;
          if (intencoes.possiveisVendas.length > 0) acao = 'venda';
          else if (intencoes.possiveisCompras.length > 0) acao = 'compra';
          break;
        case 'hft':
          pctOrcamento = 0.05;
          break;
        case 'tecnico':
          pctOrcamento = 0.15;
          if (intencoes.possiveisVendas.length > 0) acao = 'venda';
          else if (intencoes.possiveisCompras.length > 0) acao = 'compra';
          break;
      }

      // Se decidir vender mas não tiver ações, altera para compra
      if (acao === 'venda' && tickersNaCarteira.length === 0) {
        acao = 'compra';
      }

      let acaoRnd;
      let copiou = false;
      let chanceCopiar = estado.karma > 0 ? (estado.karma / 200) : 0; // Até 50% de chance

      // Efeito Manada: Copia as ações do jogador se ele for "Santo"
      if (trader.perfil !== 'do_contra' && Math.random() < chanceCopiar) {
        let acoesJogador = Object.keys(estado.carteira).filter(t => estado.carteira[t] > 0);
        let ativasJogador = ativas.filter(a => acoesJogador.includes(a.ticker));
        if (ativasJogador.length > 0) {
            acaoRnd = ativasJogador[Math.floor(Math.random() * ativasJogador.length)];
            acao = 'compra'; // Força a compra para gerar pump
            copiou = true;
        }
      }

      if (!copiou) {
        // Escolhe o alvo dentre os candidatos do próprio perfil (mesma leitura
        // usada acima pra decidir a direção). institucional/hft/do_contra/insider
        // já trazem o "melhor" candidato como único item da lista; tecnico/
        // medroso/agressivo/emocionado trazem várias opções ORDENADAS da mais
        // forte pra mais fraca (ver avaliarIntencoesTrader) — escolherComVies
        // dá preferência ao topo dessa lista, então esses perfis perseguem de
        // verdade o pump/queda mais forte em vez de pegar qualquer candidato
        // que bateu no filtro ao acaso.
        const candidatos = acao === 'compra' ? intencoes.possiveisCompras : intencoes.possiveisVendas;
        acaoRnd = escolherComVies(candidatos);

        // Fallback genérico se a lógica acima não selecionou nada ou se é venda padrão.
        // do_contra/insider ficam de fora: pra eles, "vender sem sinal" contradiria
        // a própria tese/informação privilegiada — melhor não agir do que agir errado.
        if (!acaoRnd) {
          if (acao === 'venda' && tickersNaCarteira.length > 0 && !['do_contra', 'insider'].includes(trader.perfil)) {
            let tickerRnd = tickersNaCarteira[Math.floor(Math.random() * tickersNaCarteira.length)];
            acaoRnd = ativas.find(a => a.ticker === tickerRnd);
          }
          if (!acaoRnd) {
            acao = 'compra';
            acaoRnd = ativas[Math.floor(Math.random() * ativas.length)];
          }
        }
      }

      let ticker = acaoRnd.ticker;
      let preco = acaoRnd.preco;

      let qtd = 0;
      
      if (acao === 'compra') {
        let orcamentoOp = trader.saldo * pctOrcamento;
        qtd = Math.floor(orcamentoOp / preco);
        // Se o orçamento for baixo mas ele tiver dinheiro para comprar 1 ação inteira, garanta no mínimo 1.
        if (qtd === 0 && trader.saldo >= preco) qtd = 1;
        qtd = Math.min(qtd, acaoRnd.disponivel);
      } else if (acao === 'venda') {
        let qtdPosse = trader.carteira[ticker] || 0;
        if (despejaTudo) {
          qtd = qtdPosse;
        } else {
          qtd = Math.ceil(qtdPosse * (pctOrcamento * 2));
          if (qtd > qtdPosse) qtd = qtdPosse;
        }
      }

      if (qtd > 0) {
        if (!estado.volumeTraders) estado.volumeTraders = {};
        
        // Institucionais geram impacto fantasma exagerado, movimentando os preços do mercado
        let volumeEfetivo = qtd;
        if (trader.perfil === 'institucional') {
          volumeEfetivo = qtd * 5;
          // Limiar relativo ao supply da própria entidade (5%), não mais um
          // número fixo de 40 vasos — 40 é trivial pra uma ação barata (supply
          // alto) e praticamente inatingível pra uma cara (supply baixo), então
          // o "rumor" ou nunca disparava ou disparava sempre, dependendo só do
          // preço da entidade sorteada, não do tamanho real da jogada.
          if (qtd >= acaoRnd.supplyTotal * 0.05 && Math.random() < 0.2) { //NOSONAR
            adicionarNoticia(t('RUMOR INSTITUCIONAL', 'INSTITUTIONAL RUMOR', 'RUMOR INSTITUCIONAL'), t(`Um player gigante está operando volumes massivos em ${ticker}!`, `A giant player is trading massive volumes in ${ticker}!`, `¡Un jugador gigante está operando volúmenes masivos en ${ticker}!`), 'tag-warn');
            processarReacaoWaifu({tag: t('RUMOR', 'RUMOR', 'RUMOR'), msg: t(`Chefe, os tubarões institucionais estão engolindo ${ticker}. Cuidado com o tsunami!`, `Boss, the institutional sharks are swallowing ${ticker}. Beware the tsunami!`, `Jefe, los tiburones institucionales se están tragando ${ticker}. ¡Cuidado con el tsunami!`), corClass: 'tag-warn'});
          }
        }

        if (acao === 'compra' && trader.saldo >= (preco * qtd)) {
          trader.saldo -= (preco * qtd);
          trader.carteira[ticker] = (trader.carteira[ticker] || 0) + qtd;
          estado.volumeTraders[ticker] = (estado.volumeTraders[ticker] || 0) + volumeEfetivo;
          acaoRnd.disponivel -= qtd;
          if (estado.upgrades.includes('taxa_escoamento') && (estado.carteira[ticker] || 0) > 0) { estado.saldo += 1; estado.dividendosAcum += 1; }
        } else if (acao === 'venda' && (trader.carteira[ticker] || 0) >= qtd) {
          trader.saldo += (preco * qtd);
          trader.carteira[ticker] -= qtd;
          estado.volumeTraders[ticker] = (estado.volumeTraders[ticker] || 0) - volumeEfetivo;
          acaoRnd.disponivel += qtd;
        }
      }
    }

    // 3. Calcula Patrimônio e avalia quebra
    let patrimonio = trader.saldo;
    for (let t in trader.carteira) {
      const objAcao = estado.acoes.find(a => a.ticker === t);
      if (objAcao) patrimonio += trader.carteira[t] * objAcao.preco;
    }

    // 4. Quebra (< 50) e entrada de novo Trader
    if (patrimonio < 50) {
      estado.tradersAtivos.splice(i, 1);
      adicionarNoticia(t('CONDENAÇÃO', 'CONDEMNATION', 'CONDENA'), t(`[${trader.nome}] desintegrou: "${trader.eliminacao}"`, `[${trader.nome}] was eliminated: "${trader.eliminacao}"`, `[${trader.nome}] se desintegró: "${trader.eliminacao}"`), 'tag-down');

      if (estado.tradersFila.length > 0) {
        let novoTrader = estado.tradersFila.shift();
        novoTrader.saldo = saldoInicialTrader(novoTrader, estado);
        novoTrader.carteira = {};
        estado.tradersAtivos.push(novoTrader);
        adicionarNoticia(t('MERCADO', 'MARKET', 'MERCADO'), t(`[${novoTrader.nome}] entrou: "${novoTrader.desculpa}"`, `[${novoTrader.nome}] joined: "${novoTrader.desculpa}"`, `[${novoTrader.nome}] entró: "${novoTrader.desculpa}"`), 'tag-sys');
      }
    }
  }

  // Aviso de "matilha": quando o volume líquido gerado pelos traders hoje
  // numa entidade é grande o bastante pra realmente estar pesando no preço
  // (ver o teto próprio deles em simulacao.js), o jogador merece SABER disso,
  // não só sentir o preço mudar sem entender por quê. Sem isso, o efeito dos
  // traders ficava invisível — só aparecia disfarçado de "ruído" no gráfico.
  if (estado.volumeTraders) {
    estado.acoes.forEach(acao => {
      const vol = estado.volumeTraders[acao.ticker] || 0;
      if (acao.supplyTotal <= 0 || Math.abs(vol) < acao.supplyTotal * 0.15) return;
      if (vol > 0) {
        adicionarNoticia(t('MATILHA', 'PACK', 'MANADA'), t(`A Mesa dos Condenados está comprando ${acao.ticker} em peso hoje.`, `The Table of the Condemned is buying ${acao.ticker} heavily today.`, `La Mesa de los Condenados está comprando ${acao.ticker} en masa hoy.`), 'tag-warn');
      } else {
        adicionarNoticia(t('MATILHA', 'PACK', 'MANADA'), t(`A Mesa dos Condenados está descartando ${acao.ticker} em peso hoje.`, `The Table of the Condemned is dumping ${acao.ticker} heavily today.`, `La Mesa de los Condenados está descartando ${acao.ticker} en masa hoy.`), 'tag-down');
      }
    });
  }
}

function avancarDia() {
  if (estado.tutorialInicial.ativo && !estado.tutorialInicial.concluidas.avancouPrimeiraRotacao) {
    estado.tutorialInicial.concluidas.avancouPrimeiraRotacao = true;
    estado.tutorialInicial.etapa = 2;
    // The check will happen at the end of the function
  }

  if (bloqueioFimDeCiclo) return;
  tocar(sfxClick);

  // Zera a fila do feedback flutuante de Confiança ANTES de qualquer coisa
  // que possa mexer na Confiança nesta rotação (o empréstimo logo abaixo é
  // o primeiro) — diferente de dividendosTurno, que só é preenchido bem
  // mais pra frente (simulacao.js) e por isso pode ser zerado lá no meio.
  estado.confiancaFeedbackTurno = [];

  verificarEmprestimoYumi();

  // Quirk 'rancorosa' (ver QUIRKS_YUMI/ajustarConfiancaYumi): o mau humor
  // decai sozinho, 1 dia por rotação.
  if (estado.yumiMauHumorDias > 0) estado.yumiMauHumorDias--;

  // Quirk 'sortuda': chance diária de soltar uma dica de graça, sem custar
  // ritual nem exigir clique — reaproveita a mesma lógica/qualidade de
  // gerarDicaRealYumi() usada no clique manual.
  if (estado.quirkYumi === 'sortuda' && Math.random() < 0.12) {
    const msgSortuda = gerarDicaRealYumi();
    if (msgSortuda) {
      adicionarNoticia(t('DICA GRÁTIS', 'FREE HINT', 'PISTA GRATIS'), msgSortuda, 'tag-cyan');
      processarReacaoWaifu({ tag: t('DICA', 'HINT', 'PISTA'), msg: msgSortuda, corClass: 'tag-cyan' });
    }
  }

  // Avisos de Suspeita //NOSONAR
  if (estado.suspeita > 50 && estado.suspeita < 70) adicionarNoticia(t('SINDICATO', 'SYNDICATE', 'SINDICATO'), t('Sua atividade suspeita está atraindo olhares. Os Fiscais estão de olho.', 'Your suspicious activity is attracting attention. The Inspectors are watching.', 'Tu actividad sospechosa está atrayendo miradas. Los Fiscales te vigilan.'), 'tag-warn');
  if (estado.suspeita >= 70 && estado.suspeita < 90) adicionarNoticia(t('SINDICATO', 'SYNDICATE', 'SINDICATO'), t('ALERTA: Risco elevado de Auditoria Divina no próximo dia!', 'ALERT: High risk of Divine Audit in the next day!', '¡ALERTA: Alto riesgo de Auditoría Divina al día siguiente!'), 'tag-blood');
  if (estado.suspeita >= 90) adicionarNoticia(t('SINDICATO', 'SYNDICATE', 'SINDICATO'), t('PERIGO IMINENTE: A Auditoria Divina é quase certa. Lave seus rastros ou prepare-se para o confisco.', 'IMMINENT DANGER: Divine Audit is almost certain. Wash your tracks or prepare for confiscation.', 'PELIGRO INMINENTE: La Auditoría Divina es casi segura. Limpia tus rastros o prepárate para la confiscación.'), 'tag-blood');

  // === EVENTOS DE "CALOR" DO SINDICATO ===
  if (estado.suspeita > 20 && Math.random() < (estado.suspeita / 400)) { // Chance aumenta com a suspeita
    const eventosCalor = [
      { id: 'extorsao', minSusp: 20, exec: () => { const ext = getCustoDinamico(0.05); if(estado.saldo > ext) { estado.saldo -= ext; adicionarNoticia(t('EXTORSÃO', 'EXTORTION', 'EXTORSIÓN'), t(`Um capanga do Sindicato exigiu um tributo de $${ext.toFixed(2)}.`, `A Syndicate henchman demanded a tribute of $${ext.toFixed(2)}.`, `Un matón del Sindicato exigió un tributo de $${ext.toFixed(2)}.`), 'tag-blood'); } } },
      { id: 'sabotagem', minSusp: 40, exec: () => { estado.opsRestantes = Math.max(0, estado.opsRestantes - 1); adicionarNoticia(t('SABOTAGEM', 'SABOTAGE', 'SABOTAJE'), t(`Seu terminal foi sabotado. -1 Ritual hoje.`, `Your terminal was sabotaged. -1 Ritual today.`, `Tu terminal fue saboteada. -1 Ritual hoy.`), 'tag-blood'); } },
      { id: 'vazamento', minSusp: 60, exec: () => { let maiorAcao = null, maiorValor = 0; estado.acoes.forEach(a => { const v = (estado.carteira[a.ticker]||0) * a.preco; if(v > maiorValor){ maiorValor = v; maiorAcao = a; } }); if(maiorAcao) { maiorAcao.preco *= 0.95; adicionarNoticia(t('VAZAMENTO', 'LEAK', 'FILTRACIÓN'), t(`Dados sobre ${maiorAcao.ticker} vazaram, causando uma queda.`, `Data about ${maiorAcao.ticker} leaked, causing a drop.`, `Se filtraron datos sobre ${maiorAcao.ticker}, causando una caída.`), 'tag-blood'); } } },
      { id: 'congelamento', minSusp: 80, exec: () => { const congelado = estado.saldo * 0.1; estado.saldo -= congelado; setTimeout(() => { estado.saldo += congelado; adicionarNoticia(t('SINDICATO', 'SYNDICATE', 'SINDICATO'), t(`Fundos de $${congelado.toFixed(2)} foram descongelados.`, `Funds of $${congelado.toFixed(2)} have been unfrozen.`, `Se descongelaron fondos de $${congelado.toFixed(2)}.`), 'tag-sys'); scheduleRender(); }, 1000); adicionarNoticia(t('CONGELAMENTO', 'FREEZE', 'CONGELAMIENTO'), t(`Fiscais congelaram $${congelado.toFixed(2)} do seu saldo por um dia.`, `Inspectors froze $${congelado.toFixed(2)} of your balance for one day.`, `Los Fiscales congelaron $${congelado.toFixed(2)} de tu saldo por un día.`), 'tag-blood'); } }
    ];
    const eventosPossiveis = eventosCalor.filter(e => estado.suspeita >= e.minSusp);
    if (eventosPossiveis.length > 0) {
      tocar(sfxTerror, 0.45);
      const evento = eventosPossiveis[Math.floor(Math.random() * eventosPossiveis.length)];
      evento.exec();
      processarReacaoWaifu({tag: t('SINDICATO', 'SYNDICATE', 'SINDICATO'), msg: t('Chefe, eles sabem! O Sindicato está farejando nosso rastro!', 'Boss, they know! The Syndicate is on our trail!', '¡Jefe, ellos saben! ¡El Sindicato está olfateando nuestro rastro!'), corClass: 'tag-blood'});
    }
  }
  // =======================================

  // 1. Decaimento de Suspeita (com bônus/penalidades do Drift)
  if (!estado.crimeCometidoHoje && estado.suspeita > 0 && !estado.penalidadeDrift.penasSujasPombo) {
    const taxaDecaimento = estado.personagem === 'barata' && estado.karma >= -100 && estado.karma <= -10 ? 0.8 : 0.9;
    estado.suspeita = Math.floor(estado.suspeita * taxaDecaimento);
  }
  estado.crimeCometidoHoje = false; // Reseta para o novo dia

  // 2. Auditoria Divina (Se Suspeita >= 100%)
  if (estado.suspeita >= 100) {
    estado.suspeita = 0;
    estado.sofreuAuditoriaRun = true; // Missão de Reencarnação da Cebola (checada ao fim da run)
    let maiorAcao = null;
    let maiorValor = 0;
    estado.acoes.forEach(a => {
      const valorTotal = (estado.carteira[a.ticker] || 0) * a.preco;
      if (valorTotal > maiorValor) { maiorValor = valorTotal; maiorAcao = a.ticker; }
    });

    // Cebola: "ninguém revista uma cebola chorando" — multa reduzida pela metade.
    const multaPct = estado.personagem === 'cebola' ? 0.15 : 0.3;
    const multa = estado.saldo * multaPct; // Confisca 30% do caixa (15% pra Cebola)
    estado.saldo = Math.max(0, estado.saldo - multa);
    
    if (maiorAcao) {
      estado.carteira[maiorAcao] = 0;
      estado.precoMedio[maiorAcao] = 0;
      adicionarNoticia(t('AUDITORIA', 'AUDIT', 'AUDITORÍA'), t(`Fiscais confiscaram seus ${maiorAcao} e $${Math.round(multa)} em multas!`, `Inspectors confiscated your ${maiorAcao} and $${Math.round(multa)} in fines!`, `¡Los Fiscales confiscaron tus ${maiorAcao} y $${Math.round(multa)} en multas!`), 'tag-down');
      tocar(sfxTerror, 0.45);
    }
  }

  const patAtualInicial = calcularPatrimonio(estado);
  if (patAtualInicial < estado.patOntem) estado.diasQuedaPat++; else estado.diasQuedaPat = 0;
  estado.patOntem = patAtualInicial;

  // Rastreio p/ Missões de Reencarnação (ver condicoesMissaoAlma) — captura
  // o pior momento da run em dois eixos, independente do personagem atual,
  // pra permitir desbloquear um personagem jogando com outro.
  estado.maiorSequenciaQuedaRun = Math.max(estado.maiorSequenciaQuedaRun || 0, estado.diasQuedaPat);
  estado.saldoMinimoRun = Math.min(estado.saldoMinimoRun ?? estado.saldo, estado.saldo);
  // Mesma ideia, mas só do ciclo atual — alimenta o Pedido da Yumi
  // 'nao_quase_quebrar' (ver PEDIDOS_YUMI em data.js); é reiniciado a cada
  // ciclo novo em sortearPedidoYumi().
  estado.saldoMinimoCiclo = Math.min(estado.saldoMinimoCiclo ?? estado.saldo, estado.saldo);

  if (estado.personagem === 'pombo' && estado.diasQuedaPat >= 3 && !estado.penalidadeDrift.asasCortadasPombo) {
    estado.opsRestantes++; estado.diasQuedaPat = 0;
    adicionarNoticia(t('POMBO', 'PIGEON', 'PALOMA'), t('Resiliência de Calçada: +1 Ritual por sobreviver na miséria.', 'Sidewalk Resilience: +1 Ritual for surviving in misery.', 'Resiliencia de Acera: +1 Ritual por sobrevivir en la miseria.'), 'tag-mint');
  }
  if (estado.personagem === 'mosca') {
    const ativas = estado.acoes.filter(a => a.ativa && !a.suspensa);
    if (ativas.length > 0) {
      const vitima = ativas[Math.floor(Math.random() * ativas.length)];
      vitima.estadoMercado = Math.random() > 0.5 ? 'mega_pump' : 'mega_dump';
      vitima.diasNoEstado = 0;
      vitima.estadoInstancia++;
      adicionarNoticia(t('MOSCA', 'FLY', 'MOSCA'), t(`Caos Total: ${vitima.ticker} sofreu mutação genética!`, `Total Chaos: ${vitima.ticker} suffered a genetic mutation!`, `Caos Total: ¡${vitima.ticker} sufrió una mutación genética!`), 'tag-warn');
    }
  }
  if (estado.personagem === 'peixe' && estado.acoes.some(a => ['panico', 'mega_dump'].includes(a.estadoMercado))) {
    estado.opsRestantes++;
  }

  if (estado.saldo === 0 && estado.upgrades.includes('script_otimizacao')) { estado.saldo += 35; adicionarNoticia(t('OTIMIZAÇÃO', 'OPTIMIZATION', 'OPTIMIZACIÓN'), t('Alocação perfeita! +$35 almas.', 'Perfect allocation! +$35 souls.', '¡Asignación perfecta! +$35 almas.'), 'tag-mint'); }
  estado.noticiasDiaAtual = [];
  estado.dividendosTurno = [];
  if (estado.bonusDrift.memoriaElefantePeixe) {
    estado.bonusDrift.memoriaElefantePeixe = false; // Efeito dura apenas 1 dia extra, desativa no próximo
  } else if (!estado.upgrades.includes('memoria_vacuo')) {
    estado.acoes.forEach(a => { a.intelAnjo = null; a.intelDemonio = null; });
  }

  // --- ATAQUE DO SINDICATO RIVAL ---
  // Verifica se o jogador tem grande concentração de capital em uma única entidade
  let maiorAcaoJogador = null;
  let maiorValorPosicao = 0;
  let valorTotalCarteira = 0;
  
  for (let t in estado.carteira) {
    if (estado.carteira[t] > 0) {
      const acaoObj = estado.acoes.find(a => a.ticker === t);
      if (acaoObj && acaoObj.ativa && !acaoObj.suspensa) {
        const valorPos = estado.carteira[t] * acaoObj.preco;
        valorTotalCarteira += valorPos;
        if (valorPos > maiorValorPosicao) {
          maiorValorPosicao = valorPos;
          maiorAcaoJogador = acaoObj;
        }
      }
    }
  }

  // Se uma posição representa mais de 40% de todo o capital investido
  if (maiorAcaoJogador && valorTotalCarteira > 0 && (maiorValorPosicao / valorTotalCarteira) > 0.40) {
    const custoAtaque = getCustoDinamico(0.05); // 5% da meta, igual ao jogador
    
    // Define os perfis que podem atacar baseado no Karma
    let perfisOdio = ['do_contra', 'insider']; // Maliciosos naturais
    if (estado.karma >= 20) {
      perfisOdio.push('agressivo', 'emocionado'); // Odiadores da luz
    } else if (estado.karma <= -20) {
      perfisOdio.push('tecnico', 'institucional', 'medroso', 'hft'); // Justiceiros implacáveis
    }

    const possiveisAtacantes = estado.tradersAtivos.filter(t => 
      perfisOdio.includes(t.perfil) && 
      t.saldo >= custoAtaque &&
      !['panico', 'mega_dump', 'correcao'].includes(maiorAcaoJogador.proximoEstado)
    );

    // Chance base 10% + até 30% adicional baseado na extremidade do Carma (Máximo 40%)
    let chanceAtaque = 0.10 + (Math.abs(estado.karma) / 100) * 0.30;

    if (possiveisAtacantes.length > 0 && Math.random() < chanceAtaque) {
      const atacante = possiveisAtacantes[Math.floor(Math.random() * possiveisAtacantes.length)];
      atacante.saldo -= custoAtaque;
      maiorAcaoJogador.proximoEstado = 'panico'; // Marca o desastre para a próxima mudança de estado
      
      tocar(sfxTerror, 0.45); //NOSONAR
      adicionarNoticia(t('SINDICATO RIVAL', 'RIVAL SYNDICATE', 'SINDICATO RIVAL'), t(`[${atacante.nome}] pagou o Sindicato para arruinar ${maiorAcaoJogador.ticker}!`, `[${atacante.nome}] paid the Syndicate to ruin ${maiorAcaoJogador.ticker}!`, `¡[${atacante.nome}] pagó al Sindicato para arruinar ${maiorAcaoJogador.ticker}!`), 'tag-blood');
      
      const alinhamento = getAlinhamentoYumi();
      const falasAtaque = WAIFU_FALAS.ataque_rival[alinhamento];
      let msgAtaque = falasAtaque[Math.floor(Math.random() * falasAtaque.length)];
      msgAtaque = msgAtaque.replace('[NOME]', atacante.nome).replace('[TICKER]', maiorAcaoJogador.ticker);
      
      processarReacaoWaifu({tag: t('ATAQUE RIVAL', 'RIVAL ATTACK', 'ATAQUE RIVAL'), msg: msgAtaque, corClass: 'tag-blood'});
    }
  }

  let sinergiaCaos = estado.contagemSinergias?.['caos_algo'] || 0;
  estado.manterCalor = (sinergiaCaos >= 6 && estado.opsRestantes === 0); // Tier "Feedback Loop"
  // Traders operam ANTES do cálculo de preço do dia: atualizarPrecos() lê
  // estado.volumeTraders e zera em seguida (ver simulacao.js), então se os
  // bots operassem DEPOIS (como antes), o volume gerado hoje só afetaria o
  // preço de amanhã — o mercado nunca reagia ao que os traders acabaram de
  // fazer, e a movimentação deles passava batida pro jogador.
  processarTraders();
  atualizarPrecos();

  estado.acoes.forEach(a => {
    // Processa Embargo Logístico
    if (estado.embargos[a.ticker] && estado.embargos[a.ticker] > 0) {
      a.preco = +(a.preco * 1.15).toFixed(2);
      estado.embargos[a.ticker]--;
      adicionarNoticia(t('EMBARGO', 'EMBARGO', 'EMBARGO'), t(`Escassez em ${a.ticker} forçou o preço a subir!`, `Scarcity in ${a.ticker} forced the price up!`, `¡La escasez en ${a.ticker} forzó el precio al alza!`), 'tag-up');
    }

    // Processa Fuga VIP (Se a ação for cair drasticamente)
    if (estado.protecoesVIP.includes(a.ticker) && ['correcao', 'panico', 'mega_dump'].includes(a.proximoEstado)) {
      if (estado.carteira[a.ticker] > 0) {
        const lucroSalvo = estado.carteira[a.ticker] * a.preco;
        estado.saldo += lucroSalvo;
        estado.saldo = +estado.saldo.toFixed(2);
        estado.carteira[a.ticker] = 0;
        estado.precoMedio[a.ticker] = 0;
        adicionarNoticia(t('FUGA VIP', 'VIP ESCAPE', 'FUGA VIP'), t(`O Sindicato liquidou ${a.ticker} antes do colapso, salvando $${lucroSalvo.toFixed(2)}!`, `The Syndicate liquidated ${a.ticker} before the collapse, saving $${lucroSalvo.toFixed(2)}!`, `¡El Sindicato liquidó ${a.ticker} antes del colapso, salvando $${lucroSalvo.toFixed(2)}!`), 'tag-sys');
      }
      // Remove a proteção após usar
      estado.protecoesVIP = estado.protecoesVIP.filter(ticker => ticker !== a.ticker);
    }
  });

  const patAtual = calcularPatrimonio(estado);
  if (patAtual < estado.patrimonioOntem) { estado.diasQueda++; } else { estado.diasQueda = 0; }
  estado.patrimonioOntem = patAtual;

  // Rendimentos das carteiras assumidas
  if (estado.rendimentosTraders && estado.rendimentosTraders.length > 0) {
    let divTotal = 0;
    estado.rendimentosTraders.forEach(rt => {
      let valorCarteira = 0;
      for (let t in rt.carteira) {
        const objAcao = estado.acoes.find(a => a.ticker === t);
        if (objAcao) valorCarteira += rt.carteira[t] * objAcao.preco;
      }
          divTotal += valorCarteira * (rt.taxaRendimento || 0.03); 
    });
    if (divTotal > 0) {
      estado.saldo += divTotal;
      estado.saldo = +estado.saldo.toFixed(2);
      estado.dividendosAcum += divTotal;
          adicionarNoticia(t('ESPÓLIOS', 'SPOILS', 'BOTÍN'), t(`Seus pactos assimilados renderam $${divTotal.toFixed(2)} hoje.`, `Your assimilated pacts yielded $${divTotal.toFixed(2)} today.`, `Tus pactos asimilados rindieron $${divTotal.toFixed(2)} hoy.`), 'tag-up');
    }
  }

  // Cobrança dos Seguros Anti-Suspensão
  estado.acoes.forEach(a => {
    if (a.segurado) {
      if (a.seguroDivino) return;
      const qtd = estado.carteira[a.ticker] || 0;
      if (qtd > 0) {
        let taxaBase = a.tipo === 'baixa' ? 0.005 : a.tipo === 'media' ? 0.01 : 0.02;
        let modDia = estado.dia <= 3 ? 0.5 : estado.dia <= 6 ? 1.0 : estado.dia <= 9 ? 1.5 : 2.5;
        let premio = (qtd * a.preco) * taxaBase * modDia;
        if (estado.upgrades.includes('dividendos_plus')) premio *= 0.7; // Redução de 30%
        premio = Math.max(0, premio * (1 + getSomaModificador(estado, 'premio_seguro_reducao')));
        
        if (estado.saldo >= premio) {
          estado.saldo -= premio;
          estado.saldo = +estado.saldo.toFixed(2);
        } else {
          a.segurado = false;
          adicionarNoticia(t('SELO QUEBRADO', 'SEAL BROKEN', 'SELLO ROTO'), t(`Selo de ${a.ticker} rompeu por falta de almas!`, `${a.ticker}'s seal broke due to lack of souls!`, `¡El sello de ${a.ticker} se rompió por falta de almas!`), 'tag-down');
        }
      }
    }
  });
  
  if (!estado.historicoPatrimonio) estado.historicoPatrimonio = [estado.patrimonioOntem];
  estado.historicoPatrimonio.push(calcularPatrimonio(estado));
  if (estado.historicoPatrimonio.length > 50) estado.historicoPatrimonio.shift();

  if (estado.dia < estado.diasPorCiclo) {
    estado.dia++;
    let bonusOps = estado.upgrades.includes('hft') ? (sinergiaCaos >= 3 ? 5 : 3) : 0; // Usa a variável 'sinergiaCaos' já declarada no escopo da função
    bonusOps += getSomaModificador(estado, 'rituais_bonus_dia');
    estado.opsRestantes = estado.opsBase + bonusOps;
    if (estado.upgrades.includes('script_econometrico')) {
      const temPrejuizo = estado.acoes.some(a => estado.carteira[a.ticker] > 0 && a.preco < (estado.precoMedio[a.ticker] || 0));
      if (!temPrejuizo) estado.opsRestantes++;
    }

    // Aplica os passivos dos Títulos no novo dia
    let sinergiaTitulosDia = estado.contagemSinergias?.['titulos_eternos'] || 0;
    (estado.titulos || []).forEach(titulo => {
       if (titulo.tipo === 'BDT') estado.opsRestantes++;
       if (titulo.tipo === 'CTE' && sinergiaTitulosDia < 10) estado.opsRestantes = Math.max(0, estado.opsRestantes - 1);
    });

    // Leprechaun: "Pote de Ouro" — chance diária de achar dinheiro extra.
    if (estado.personagem === 'leprechaun') {
      const chancePote = estado.penalidadeDrift.azarLeprechaun ? 0 : (estado.bonusDrift.trapacaLeprechaunAtiva ? 0 : (estado.bonusDrift.sorteDobradaLeprechaun ? 0.30 : 0.15));
      if (chancePote > 0 && Math.random() < chancePote) {
        const pote = Math.round(estado.metaBase * 0.04);
        estado.saldo += pote;
        adicionarNoticia(t('LEPRECHAUN', 'LEPRECHAUN', 'DUENDE'), t(`Pote de ouro encontrado ao pé do arco-íris! +$${pote}`, `Pot of gold found at the end of the rainbow! +$${pote}`, `¡Olla de oro encontrada al pie del arcoíris! +$${pote}`), 'tag-mint');
      } else if (estado.penalidadeDrift.azarLeprechaun && Math.random() < 0.15) {
        const perda = Math.round(estado.metaBase * 0.02);
        estado.saldo = Math.max(0, estado.saldo - perda);
        adicionarNoticia(t('AZAR', 'BAD LUCK', 'MALA SUERTE'), t(`Um gnomo rival roubou parte do seu pote! -$${perda}`, `A rival gnome stole part of your pot! -$${perda}`, `¡Un gnomo rival robó parte de tu olla! -$${perda}`), 'tag-down');
      }
    }

    processarReacaoWaifu();
    // Só no ramo de dia NORMAL: no fim de ciclo (else abaixo) o card de Rank
    // já toma a tela, e empilhar uma confissão dela por cima atropelaria os
    // dois momentos.
    verificarRevelacaoYumi();
    if (estado.tutorialInicial.ativo) checarEtapaTutorial();
    autoSalvar(false);
  } else {
    bloqueioFimDeCiclo = true;
    const btnA = document.getElementById('btnAvancar');
    if (btnA) {
      btnA.disabled = true;
      btnA.textContent = t('⚖️ PROCESSANDO...', '⚖️ PROCESSING...', '⚖️ PROCESANDO...');
      btnA.style.opacity = '0.5';
      btnA.style.cursor = 'wait';
    }
    // Processa a maturidade dos títulos e o abatimento no Dia do Julgamento
    let resgatesTitulos = [];
    estado.titulos = (estado.titulos || []).filter(titulo => {
      if (titulo.cicloResgate <= estado.quinzena) {
        let valorMaturado = titulo.valorInvestido * (1 + titulo.rendimento);
        valorMaturado *= (1 + getSomaModificador(estado, 'bonus_dizimo_titulo_maturado'));
        estado.saldo += valorMaturado;
        estado.saldo = +estado.saldo.toFixed(2);

        if (estado.upgrades.includes('clausula_de_resgate') && Math.random() < 0.25) {
          const bonusOculto = +(titulo.valorInvestido * 0.5).toFixed(2);
          estado.saldo = +(estado.saldo + bonusOculto).toFixed(2);
          adicionarNoticia(t('CLÁUSULA OCULTA', 'HIDDEN CLAUSE', 'CLÁUSULA OCULTA'), t(`Letras miúdas pagaram: +$${bonusOculto.toFixed(2)} de bônus em ${titulo.tipo}.`, `Fine print paid off: +$${bonusOculto.toFixed(2)} bonus on ${titulo.tipo}.`, `La letra pequeña pagó: +$${bonusOculto.toFixed(2)} de bono en ${titulo.tipo}.`), 'tag-mint');
        }

        if (titulo.tipo === 'TDA') {
          const disponiveis = upgradesData.filter(u => !estado.upgrades.includes(u.id));
          if (disponiveis.length > 0) {
            const up = disponiveis[Math.floor(Math.random() * disponiveis.length)];
            estado.upgrades.push(up.id);
            calcularSinergias(); //NOSONAR
            adicionarNoticia(t('MILAGRE FINAL', 'FINAL MIRACLE', 'MILAGRO FINAL'), t(`TDA concedeu o pacto ${up.nome}!`, `TDA granted the pact ${up.nome}!`, `¡TDA otorgó el pacto ${up.nome}!`), 'tag-mint');
          }
        }

        estado.meta = Math.max(0, Math.round(estado.meta - valorMaturado));

        resgatesTitulos.push(`$${valorMaturado.toFixed(2)} (${titulo.tipo})`);
        return false;
      }
      return true;
    });
    if (resgatesTitulos.length > 0) {
      adicionarNoticia(t('ABATIMENTO CÁRMICO', 'KARMIC DEDUCTION', 'DEDUCCIÓN KÁRMICA'), t(`Títulos retornaram capital e reduziram a dívida do Pedágio em: ${resgatesTitulos.join(', ')}`, `Pacts returned capital and reduced the Toll debt by: ${resgatesTitulos.join(', ')}`, `Los pactos devolvieron capital y redujeron la deuda del Peaje en: ${resgatesTitulos.join(', ')}`), 'tag-up');
    }

    let patrimonioCheck = calcularPatrimonio(estado);
    if (estado.personagem === 'barata' && patrimonioCheck < estado.meta && !estado.penalidadeDrift.carapacaRachadaBarata) {
      let resgate = 0;
      estado.titulos = estado.titulos.filter(t => { resgate += t.valorInvestido; return false; });
      if (resgate > 0) {
        estado.saldo += resgate;
        patrimonioCheck = calcularPatrimonio(estado);
        adicionarNoticia(t('BARATA', 'ROACH', 'CUCARACHA'), t(`Exoesqueleto: Títulos liquidados à força ($${resgate}) para evitar a morte!`, `Exoskeleton: Pacts forcibly liquidated ($${resgate}) to avoid death!`, `¡Exoesqueleto: Pactos liquidados a la fuerza ($${resgate}) para evitar la muerte!`), 'tag-warn');
      }
    } else if (estado.personagem === 'barata' && patrimonioCheck < estado.meta && estado.penalidadeDrift.carapacaRachadaBarata && Math.random() > 0.5) {
      adicionarNoticia(t('CARAPAÇA RACHADA', 'CRACKED SHELL', 'CAPARAZÓN AGRIETADO'), t('Sua carapaça falhou! O sacrifício de títulos não funcionou.', 'Your carapace failed! The pact sacrifice did not work.', '¡Tu caparazón falló! El sacrificio de pactos no funcionó.'), 'tag-down');
    }

    if (patrimonioCheck >= estado.meta) {
      adicionarNoticia(t('SOBREVIVÊNCIA', 'SURVIVAL', 'SUPERVIVENCIA'), t(`Pedágio quitado. Os Credores engolem seus $${patrimonioCheck.toFixed(2)} com um sorriso.`, `Toll paid. The Creditors swallow your $${patrimonioCheck.toFixed(2)} with a smile.`, `Peaje pagado. Los Acreedores se tragan tus $${patrimonioCheck.toFixed(2)} con una sonrisa.`), 'tag-up'); //NOSONAR
      processarReacaoWaifu({tag: t('SALVAÇÃO', 'SALVATION', 'SALVACIÓN'), msg: WAIFU_FALAS.meta_cumprida[getAlinhamentoYumi()][Math.floor(Math.random()*3)], corClass: 'tag-mint'});

      const barFill = document.getElementById('metaBar');
      if (barFill) barFill.classList.add('blink-meta');
      setTimeout(() => { if (barFill) barFill.classList.remove('blink-meta'); }, 1500);

      // O card de Rank (mostrarRankCiclo) só avança pro julgamento dos
      // traders quando o jogador clicar em CONTINUAR — sem isso a tela
      // mudaria antes de dar tempo de ler a nota do ciclo.
      //
      // O Rank é medido contra `metaBase` (a Meta que o ciclo pediu), NÃO
      // contra `estado.meta`, que os Títulos podem ter abatido logo acima.
      // A checagem de sobrevivência ali em cima continua usando a meta
      // abatida de propósito — abater é exatamente o benefício de investir em
      // Título. Mas deixar o abatimento entrar também na NOTA criava um
      // castigo invertido: a meta menor inflava o desempenho, o desempenho
      // vira a média do sorteio de crescimento da próxima Meta
      // (avancarQuinzena), e essa cresce em cima da metaBase CHEIA. Resultado
      // real relatado: metaBase 330 abatida pra ~225, patrimônio 360 virava
      // "60% acima da Meta" (Rank SS) e a Meta seguinte saltava pra 660 — ou
      // seja, usar bem os Títulos punia o jogador. No caso extremo (meta
      // abatida perto de zero) o desempenho explodia, a média travava no teto
      // de 100% e a Meta dobrava garantido, todo ciclo.
      processarRankDeCiclo(patrimonioCheck, estado.metaBase || estado.meta, () => verificarTradersFimCiclo());
    } else {
      if (estado.personagem === 'gato' && !estado.usouNoveVidas && !estado.penalidadeDrift.bolaDePelosGato) {
        estado.usouNoveVidas = true;
        // Antes do perdão: desempenho real fica registrado como F (0%).
        // Mesma referência do caso de sobrevivência acima — `metaBase`.
        processarRankDeCiclo(patrimonioCheck, estado.metaBase || estado.meta, () => {
          estado.meta = patrimonioCheck; // Perdoa a meta restante
          adicionarNoticia(t('GATO', 'CAT', 'GATO'), t('Nove Vidas: Você ia morrer, mas caiu de pé. A dívida de hoje foi perdoada.', 'Nine Lives: You were going to die, but you landed on your feet. Today\'s debt is forgiven.', 'Nueve Vidas: Ibas a morir, pero caíste de pie. La deuda de hoy fue perdonada.'), 'tag-mint');
          processarReacaoWaifu();
          verificarTradersFimCiclo();
        });
      } else { // Falhou em bater a meta e não tem mais salvação
        adicionarNoticia(t('MORTE', 'DEATH', 'MUERTE'), t(`Faltaram $${(estado.meta - patrimonioCheck).toFixed(2)} de peso. As correntes se prendem aos seus tornozelos.`, `Missing $${(estado.meta - patrimonioCheck).toFixed(2)} of weight. The chains bind to your ankles.`, `Faltaron $${(estado.meta - patrimonioCheck).toFixed(2)} de peso. Las cadenas se aferran a tus tobillos.`), 'tag-down');
        processarReacaoWaifu();
        mostrarGameOver(patrimonioCheck);
      }
    }

    // End tutorial after first cycle
    if (estado.tutorialInicial.ativo) {
      estado.tutorialInicial.ativo = false;
      getAppState().meta.tutorialConcluido = true;
      getAppState().salvarMeta();
    }
  }
}

export function addKarma(val) {
  // Robô: sem alma, sem culpa nem orgulho. O Karma fica travado em 0 pra
  // sempre — imune a bônus E a penalidades cármicas (getGoodMultiplier e
  // getEvilMultiplier já retornam 1.0 exato em k=0, sem precisar de checagem extra ali).
  if (estado.personagem === 'robo') return;
  const minKarma = estado.upgrades.includes('caderno_citacoes') ? -40 : -100;
  // Pactos de Equilíbrio Cármico podem amplificar ganhos positivos de Karma
  // (não afeta perdas — só bonifica a virtude, não amortece o pecado).
  const valAjustado = val > 0 ? val * (1 + getSomaModificador(estado, 'karma_ganho_bonus')) : val;
  estado.karma = Math.max(minKarma, Math.min(100, (estado.karma || 0) + valAjustado));
}

// ==============================================
// ECONOMIA DINÂMICA E CRIME
// ==============================================
export function getCustoDinamico(percentual) {
  // Ex: 0.05 retorna 5% da metaBase atual
  return Math.max(1, Math.round(estado.metaBase * percentual));
}

export function getSuspeitaDinamica(suspeitaOriginal, consumirBonus = false) {
  if (suspeitaOriginal <= 0) return suspeitaOriginal; // Não mexe em ações de "Lavagem"
  
  let multiplicador = 1;
  if (estado.bonusDrift.crimeSuspeitaReduzidaMosca) {
    multiplicador *= 0.5;
    if (consumirBonus) {
      estado.bonusDrift.crimeSuspeitaReduzidaMosca = false; // Bônus de uso único por ciclo
    }
  }
  if (estado.bonusDrift.trapacaLeprechaunAtiva) multiplicador *= 0.5; // Duende Trapaceiro (Alinhamento Oposto)

  if (estado.karma < 0) {
    // Máximo de 50% de desconto na suspeita se o Carma for -100
    const desconto = Math.min(0.5, Math.abs(estado.karma) / 200);
    multiplicador *= (1 - desconto);
  }
  multiplicador *= (1 + getSomaModificador(estado, 'suspeita_crime_reducao'));
  return Math.max(0, Math.round(suspeitaOriginal * multiplicador));
}

export function contratarCrime(idCrime, ticker) {
  const crime = SINDICATO_CRIMES.find(c => c.id === idCrime);
  if (!crime) return;
  
  let custoReal = getCustoDinamico(crime.custoPct);
  custoReal /= getEvilMultiplier(estado); // Karma negativo barateia crimes, Karma positivo encarece.
  custoReal = Math.max(0, custoReal * (1 + getSomaModificador(estado, 'custo_crime_reducao')));
  if (estado.bonusDrift.crimeGratisPombo && crime.id === 'ataque_dump') {
    custoReal = 0;
    estado.bonusDrift.crimeGratisPombo = false; // Bônus de uso único
  } else {
    if (estado.personagem === 'capivara' && estado.karma < -30 && (crime.id === 'ataque_pump' || crime.id === 'ataque_dump')) custoReal *= 0.5;
    // Unicórnio Corrompido (Alinhamento Oposto): a pureza vira crueldade calculista.
    if (estado.personagem === 'unicornio' && estado.karma < -30) custoReal *= 0.5;
    if (estado.penalidadeDrift.alvoDoAbismoMosca) custoReal *= 1.5;
  }

  if (estado.saldo < custoReal && custoReal > 0) {
    adicionarNoticia(t('SINDICATO', 'SYNDICATE', 'SINDICATO'), t('Fundos insuficientes para este serviço.', 'Insufficient funds for this service.', 'Fondos insuficientes para este servicio.'), 'tag-down');
    return;
  }

  const suspeitaReal = getSuspeitaDinamica(crime.suspeitaBase, true);

  // Execução
  estado.saldo -= custoReal;
  estado.saldo = +estado.saldo.toFixed(2);
  if (custoReal > 0) estado.suspeita = Math.max(0, (estado.suspeita || 0) + suspeitaReal);
  estado.crimeCometidoHoje = true;
  estado.crimesContratadosRun = (estado.crimesContratadosRun || 0) + 1; // Missão de Reencarnação da Capivara
  if (estado.primeiraVezSindicato) {
    processarReacaoWaifu({tag: t('SINDICATO', 'SYNDICATE', 'SINDICATO'), msg: t('Chefe... você está mexendo com gente perigosa. Gosto de ver.', "Boss... you're messing with dangerous people. I like it.", 'Jefe... estás metiéndote con gente peligrosa. Me gusta.'), corClass: 'tag-blood'});
    estado.primeiraVezSindicato = false;
  }
  
  const acao = estado.acoes.find(a => a.ticker === ticker);
  
  switch(idCrime) {
    case 'ataque_pump': if (acao) acao.proximoEstado = 'hype'; break;
    case 'ataque_dump': if (acao) acao.proximoEstado = 'panico'; break;
    case 'fuga_vip': if (ticker && !estado.protecoesVIP.includes(ticker)) estado.protecoesVIP.push(ticker); break;
    case 'lavagem': /* A matemática da suspeita já reduziu o valor */ break;
    case 'fraude_eco': if (acao) acao.precoBase = +(acao.precoBase * 1.20).toFixed(2); break;
    case 'embargo': if (ticker) estado.embargos[ticker] = 3; break;
    case 'bode': 
      estado.suspeita = 0; 
      if (estado.tradersAtivos.length > 0) {
        const indexRnd = Math.floor(Math.random() * estado.tradersAtivos.length);
        const traderBanido = estado.tradersAtivos.splice(indexRnd, 1)[0];
        adicionarNoticia(t('BODE EXPIATÓRIO', 'SCAPEGOAT', 'CHIVO EXPIATORIO'), t(`A culpa caiu sobre ${traderBanido.nome}! Ele foi levado pelos Fiscais.`, `The blame fell on ${traderBanido.nome}! They were taken by the Inspectors.`, `¡La culpa cayó sobre ${traderBanido.nome}! Se lo llevaron los Fiscales.`), 'tag-blood');
      } else {
        adicionarNoticia(t('BODE EXPIATÓRIO', 'SCAPEGOAT', 'CHIVO EXPIATORIO'), t('A propina limpou o seu nome, mas não havia concorrência para incriminar.', 'The bribe cleared your name, but there was no competitor to incriminate.', 'El soborno limpió tu nombre, pero no había competencia a quien incriminar.'), 'tag-blood');
      }
      break;
  }

  tocar(sfxTerror, 0.45);
  adicionarNoticia(t('SINDICATO', 'SYNDICATE', 'SINDICATO'), t(`Serviço '${crime.nome}' executado com sucesso.`, `Service '${crime.nome}' executed successfully.`, `Servicio '${crime.nome}' ejecutado con éxito.`), 'tag-blood');
  if (window.fecharSindicato) window.fecharSindicato();
  window.fecharDetalhes();
  scheduleRender();
}

export function rerollQuirk(ticker) {
  tocar(sfxClick);
  const acao = estado.acoes.find(a => a.ticker === ticker);
  if (!acao) return;

  let custo = getCustoDinamico(estado.quirkRollCustoPct || 0.05);
  if (estado.penalidadeDrift.visaoTunelPeixe) {
    custo *= 3;
  }
  custo = Math.max(1, custo * (1 + getSomaModificador(estado, 'custo_reroll_reducao')));
  let sinergiaSombrio = estado.contagemSinergias?.['mercado_sombrio'] || 0;
  if (sinergiaSombrio >= 3) custo *= 0.90; // Tier "Contato na Prateleira"
  custo = Math.round(custo);

  if (estado.saldo < custo) {
    adicionarNoticia(t('ERRO', 'ERROR', 'ERROR'), t('Almas insuficientes para re-rolar a quirk.', 'Insufficient souls to re-roll the quirk.', 'Almas insuficientes para rehacer el quirk.'), 'tag-down');
    return;
  }

  estado.saldo -= custo;
  estado.saldo = +estado.saldo.toFixed(2);

  const todasQuirks = Object.keys(QUIRKS);
  let novaQuirk = acao.quirk;
  // Impede que caia a mesma quirk
  while (novaQuirk === acao.quirk) {
    novaQuirk = todasQuirks[Math.floor(Math.random() * todasQuirks.length)];
  }

  const quirkAntigaNome = QUIRKS[acao.quirk]?.nome || t('Nenhuma', 'None', 'Ninguna');
  acao.quirk = novaQuirk;
  const quirkNovaNome = QUIRKS[novaQuirk].nome;

  estado.quirkRollCustoPct = (estado.quirkRollCustoPct || 0.05) + 0.01;
  adicionarNoticia(t('ANÁLISE', 'ANALYSIS', 'ANÁLISIS'), t(`A quirk de ${ticker} mudou de ${quirkAntigaNome} para ${quirkNovaNome}.`, `${ticker}'s quirk changed from ${quirkAntigaNome} to ${quirkNovaNome}.`, `El quirk de ${ticker} cambió de ${quirkAntigaNome} a ${quirkNovaNome}.`), 'tag-sys');
  
  abrirDetalhes(ticker); // Atualiza o modal instantaneamente
  scheduleRender();
}

function encerrarCiclo() {
  if (estado.rendimentosTraders) {
    estado.rendimentosTraders = estado.rendimentosTraders.filter(rt => {
      rt.ciclosRestantes--;
      return rt.ciclosRestantes > 0;
    });
  }

  if (estado.upgrades.includes('pacto_eterno')) {
    let ganhouKarma = false;
    estado.acoes.filter(a => a.suspensa).forEach(a => {
      if ((estado.carteira[a.ticker] || 0) > 0 && !a.segurado) {
        addKarma(8);
        ganhouKarma = true;
      }
    });
    if (ganhouKarma) { //NOSONAR
      adicionarNoticia(t('KARMA', 'KARMA', 'KARMA'), t('Fidelidade ao Limbo reconhecida! Devoção rendeu Karma positivo.', 'Fidelity to Limbo recognized! Devotion yielded positive Karma.', '¡Fidelidad al Limbo reconocida! La devoción rindió Karma positivo.'), 'tag-sys');
    }
  }

  estado.acoes.forEach(a => { 
      const varPct = a.preco - a.precoInicioQuinzena > 0 ? (0.01 + Math.random()*0.02) : -(0.01 + Math.random()*0.02); 
      a.precoBase = Math.max(1, +(a.precoBase * (1 + varPct)).toFixed(2)); 
      a.precoInicioQuinzena = a.preco; 
      a.galinhaTurno = false; 
  });
  
  estado.acoes.filter(a => a.suspensa).forEach(a => { 
    a.suspensa = false; 
    a.suspensaPorPunicao = false; 
    a.segurado = false; 
    a.dividendoPct = 0; 
    a.diasSuspensa = 0;
  });
  
  const ativas = estado.acoes.filter(a => a.ativa);
  let selecionadasParaSuspensao = [];
  let suaCarteiraFoiAtingida = false; // Rastreio p/ Missão do Sabugueiro (streak abaixo)
  for (let i = 0; i < (Math.random() < 0.4 ? 2 : 1); i++) {
    const candidatas = ativas.filter(a => !a.suspensa && !selecionadasParaSuspensao.includes(a.ticker));
    if(candidatas.length === 0) break;

    let s = candidatas[Math.floor(Math.random()*candidatas.length)];
    // Sabugueiro: "Proteção Ancestral" — se o alvo sorteado é uma entidade
    // que você possui, há uma chance de o Sabugueiro desviar a maldição pra
    // outra candidata (a Casa do Sabugueiro protege quem mora sob ele).
    if (estado.personagem === 'sabugueiro' && (estado.carteira[s.ticker] || 0) > 0 && candidatas.length > 1) {
      const chanceProtecao = estado.penalidadeDrift.semProtecaoSabugueiro ? 0 : (estado.bonusDrift.protecaoAncestralForte ? 0.7 : 0.4);
      if (Math.random() < chanceProtecao) {
        const outras = candidatas.filter(a => a.ticker !== s.ticker);
        s = outras[Math.floor(Math.random() * outras.length)];
      }
    }
    selecionadasParaSuspensao.push(s.ticker);
    const motivos = motivosSuspensao[s.ticker] || ['Deus ex machina.'];

    if (s.segurado && !s.suspensaPorPunicao) {
      const recompensa = (estado.carteira[s.ticker] || 0) * s.preco;
      if (recompensa > 0) {
        estado.saldo += recompensa;
        estado.saldo = +estado.saldo.toFixed(2);
        estado.carteira[s.ticker] = 0;
        estado.precoMedio[s.ticker] = 0;
        adicionarNoticia(t('RESGATE', 'RESCUE', 'RESCATE'), t(`Seguro cobriu ${s.ticker}: $${recompensa.toFixed(2)} salvos!`, `Insurance covered ${s.ticker}: $${recompensa.toFixed(2)} saved!`, `¡El seguro cubrió ${s.ticker}: $${recompensa.toFixed(2)} salvados!`), 'tag-up');
      }
      s.segurado = false;
      // A ação continua operável no mercado (não vai pro limbo) mas a carteira do cara zerou c/ o resgate
    } else {
      s.suspensa = true;
      s.ativa = false;
      s.motivoSuspensao = motivos[Math.floor(Math.random() * motivos.length)];
      s.dividendoPct = +(0.015 + Math.random()*0.045).toFixed(4); // Triplicado para facilitar
      // Unicórnio "cura" e Cebola "chora lucrando": dízimo de suspensas maior.
      if (estado.personagem === 'unicornio' && estado.karma >= -30) s.dividendoPct *= 1.5;
      if (estado.personagem === 'cebola' && (estado.carteira[s.ticker] || 0) > 0) s.dividendoPct *= 1.8;
      if ((estado.carteira[s.ticker] || 0) > 0) suaCarteiraFoiAtingida = true;
    }

    const inativas = estado.acoes.filter(a => !a.ativa && !a.suspensa);
    if (inativas.length > 0) { let sinergiaCulto = estado.contagemSinergias?.['culto_mortos'] || 0; if (sinergiaCulto >= 6) { inativas.sort((a, b) => ((estado.carteira[b.ticker] || 0) * b.preco) - ((estado.carteira[a.ticker] || 0) * a.preco)); inativas[0].ativa = true; if ((estado.carteira[inativas[0].ticker] || 0) > 0) adicionarNoticia(t('RESSURREIÇÃO', 'RESURRECTION', 'RESURRECCIÓN'), t(inativas[0].ticker + ' forçada a voltar pelo Culto.', inativas[0].ticker + ' forced back by the Cult.', inativas[0].ticker + ' forzada a volver por el Culto.'), 'tag-lavender'); } else { inativas[Math.floor(Math.random() * inativas.length)].ativa = true; } }
  }

  // Rastreio p/ Missão de Reencarnação do Sabugueiro: quantos ciclos SEGUIDOS
  // nenhuma entidade da sua própria carteira foi suspensa (independe de qual
  // personagem você está jogando agora — só precisa acontecer alguma vez).
  estado.ciclosSemSuspensaoSeguidos = suaCarteiraFoiAtingida ? 0 : (estado.ciclosSemSuspensaoSeguidos || 0) + 1;

  const val = estado.acoes.filter(a => a.ativa && !a.suspensa); 
  while(val.length < 6) { 
      const i = estado.acoes.find(a => !a.ativa && !a.suspensa); 
      if(!i) break; 
      i.ativa = true; 
      val.push(i); 
  }

  if (estado.upgrades.includes('confissao_invertida') && estado.karma !== 0) {
    const payout = Math.abs(estado.karma) * 2;
    estado.saldo += payout;
    estado.saldo = +estado.saldo.toFixed(2);
    estado.karma = 0;
    adicionarNoticia(t('CONFISSÃO', 'CONFESSION', 'CONFESIÓN'), t('Pecados convertidos em $' + payout.toFixed(2), 'Sins converted into $' + payout.toFixed(2), 'Pecados convertidos en $' + payout.toFixed(2)), 'tag-warn');
  }
  abrirLoja();
}

export function avancarQuinzena() {
  bloqueioFimDeCiclo = false;
  const btnA = document.getElementById('btnAvancar');
  if (btnA) {
    btnA.disabled = false;
    btnA.style.opacity = '1';
    btnA.style.cursor = 'pointer';
  }
  tocar(sfxClick);

  // Fecha o Pedido do ciclo que acabou de terminar ANTES de checar vitória —
  // mesmo o pedido do último ciclo (10) merece um veredito, mesmo que a run
  // esteja acabando de qualquer jeito. O +1 Ritual (quando concedido) só é
  // aplicado mais abaixo, DEPOIS do reset de opsRestantes do novo ciclo.
  const pedidoConcedeuRitual = avaliarPedidoYumiAtual();

  if (estado.quinzena >= 10) {
    const patFinal = calcularPatrimonio(estado);
    const { novasAlmas } = atualizarRecordesEConquistas(patFinal, true);
    const resumoEl = document.getElementById('resumoRunVitoria');
    if (resumoEl) resumoEl.innerHTML = construirResumoRun(patFinal, true, novasAlmas);
    pauseBGM();
    tocar(sfxVitoria, 0.7);
    return document.getElementById('overlayVitoria').classList.remove('hidden');
  }
  estado.quinzena++;
  estado.dia = 1;
  sortearPedidoYumi(); // Novo Pedido pro ciclo que está começando
  if (!estado.metaBase) estado.metaBase = estado.meta;

  // Curva de dificuldade ANCORADA NO PATRIMÔNIO (ver CURVA_META em data.js
  // pro "porquê" completo). A Meta nova é "supere em ~18% o que você tem",
  // sorteado numa distribuição normal em torno dessa média — e não mais a
  // Meta anterior multiplicada pelo seu desempenho.
  //
  // A âncora é o patrimônio do JULGAMENTO (guardado em processarRankDeCiclo),
  // não o de agora: a Loja roda entre os dois momentos e pode ter dado
  // dinheiro ao jogador. O `??` cobre saves antigos, que não têm o campo.
  const patrimonioAncora = estado.patrimonioJulgamento ?? calcularPatrimonio(estado);
  // Box-Muller: a forma padrão de tirar um sorteio de distribuição normal a
  // partir de dois sorteios uniformes (Math.random() só sorteia uniforme).
  const u1 = Math.max(1e-9, Math.random()); // nunca exatamente 0 (log(0) quebraria a conta)
  const u2 = Math.random();
  const normalPadrao = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  const crescimentoReal = Math.min(CURVA_META.MAX, Math.max(CURVA_META.MIN, CURVA_META.MEDIA + normalPadrao * CURVA_META.DESVIO));

  // O piso na Meta anterior existe por tema e por segurança: os Credores não
  // baixam pedágio. Sem ele, um ciclo encerrado com patrimônio abaixo da Meta
  // (possível quando os Títulos abatem a cobrança) faria a Meta ENCOLHER, e a
  // pressão da run evaporaria justamente quando ela deveria apertar.
  const metaAncorada = Math.round(patrimonioAncora * (1 + crescimentoReal / 100));
  estado.metaBase = Math.max(estado.metaBase, metaAncorada);
  let sinergiaKarma = estado.contagemSinergias?.['karma_eq'] || 0;
  if (sinergiaKarma >= 10 && Math.abs(estado.karma) >= 70) {
    estado.metaBase = Math.round(estado.metaBase * 0.9); //NOSONAR
    adicionarNoticia(t('AVATAR DIVINO', 'DIVINE AVATAR', 'AVATAR DIVINO'), t('Seu extremismo cármico intimidou os Credores. Meta da quinzena reduzida em 10%!', 'Your karmic extremism intimidated the Creditors. Biweekly goal reduced by 10%!', '¡Tu extremismo kármico intimidó a los Acreedores. Meta quincenal reducida en 10%!'), 'tag-mint');
  }
  const reducaoMeta = Math.max(0, Math.min(0.5, getSomaModificador(estado, 'meta_reducao_pct')));
  if (reducaoMeta > 0) estado.metaBase = Math.round(estado.metaBase * (1 - reducaoMeta));
  estado.meta = estado.metaBase;
  estado.dividendosAcum = 0; 
  let sinergiaCaos = estado.contagemSinergias?.['caos_algo'] || 0;
  let bonusOps = estado.upgrades.includes('hft') ? (sinergiaCaos >= 3 ? 5 : 3) : 0;
  bonusOps += getSomaModificador(estado, 'rituais_bonus_dia');
  estado.opsRestantes = estado.opsBase + bonusOps;
  
  // Aplica os passivos dos Títulos no novo ciclo
  let sinergiaTitulosCiclo = estado.contagemSinergias?.['titulos_eternos'] || 0;
  (estado.titulos || []).forEach(titulo => {
     if (titulo.tipo === 'BDT') estado.opsRestantes++;
     if (titulo.tipo === 'CTE' && sinergiaTitulosCiclo < 10) estado.opsRestantes = Math.max(0, estado.opsRestantes - 1); // Imune com o Tier "Imunidade da Dívida Eterna"
  });
  if (pedidoConcedeuRitual) estado.opsRestantes++; // Recompensa do Pedido da Yumi cumprido (ver avaliarPedidoYumiAtual)
  estado.usouSeloLucro = false;
  estado.usouRitualExtra = false;
  estado.usouMilagreGarantido = false;
  adicionarNoticia(t('NOVO CICLO', 'NEW CYCLE', 'NUEVO CICLO'), t(`O ciclo virou (Meta cresceu ${crescimentoReal.toFixed(1)}%, Rank ${estado.rankUltimoCiclo || '?'}). As paredes apertam. Traga um pedágio de $${estado.meta} ou renasça.`, `The cycle has turned (Goal grew ${crescimentoReal.toFixed(1)}%, Rank ${estado.rankUltimoCiclo || '?'}). The walls are closing in. Bring a toll of $${estado.meta} or be reborn.`, `El ciclo cambió (la Meta creció ${crescimentoReal.toFixed(1)}%, Rango ${estado.rankUltimoCiclo || '?'}). Las paredes se cierran. Trae un peaje de $${estado.meta} o renace.`), 'tag-warn');
  
  estado.usouRonronarQuinzena = false; // Reset da habilidade do Gato
  // === DRIFT CÁRMICO (V2.0) ===
  // Reset de flags do ciclo anterior
  estado.driftAtivoId = null;
  estado.bonusDrift = { crimeGratisPombo: false, ronronarExtraGato: false, descontoPactoPeixe: false, crimeSuspeitaReduzidaMosca: true, oracaoBonusMosca: false, memoriaElefantePeixe: false, sorteDobradaLeprechaun: false, trapacaLeprechaunAtiva: false, cebolaRoxa: false, protecaoAncestralForte: false, poderBrutoSabugueiro: false, crescimentoDobradoBambu: false };
  estado.penalidadeDrift = { olharFrioCapivara: false, alvoDoAbismoMosca: false, atencaoIndesejadaMosca: false, memoriaTraicoeiraPeixe: false, visaoTunelPeixe: false, penasSujasPombo: false, asasCortadasPombo: false, carapacaMoleBarata: false, carapacaRachadaBarata: false, azarConcentradoGato: false, bolaDePelosGato: false, azarLeprechaun: false, semProtecaoSabugueiro: false, brotoMurchoBambu: false };

  const charData = personagensData[estado.personagem];
  if (charData && charData.id !== 'humano') {
    const k = estado.karma;
    const id = estado.personagem;
    const drifts = driftData[id];
    let driftAplicado = false;

    // 1. Checa Alinhamento Oposto (Alto Risco, Alta Recompensa)
    if ((id === 'capivara' && k < -30) || (id === 'mosca' && k > 20) || (id === 'peixe' && (k > 70 || k < -70)) || (id === 'pombo' && k < -50) || (id === 'barata' && k > 40) || (id === 'gato' && k < -80) ||
        (id === 'leprechaun' && (k > 65 || k < -65)) || (id === 'unicornio' && k < -30) || (id === 'cebola' && (k > 60 || k < -60)) || (id === 'sabugueiro' && (k > 85 || k < -85)) || (id === 'bambu' && (k > 60 || k < -60))) {
      driftAplicado = true;
      estado.driftAtivoId = drifts.oposto.id;
      adicionarNoticia(t('ALINHAMENTO OPOSTO', 'OPPOSITE ALIGNMENT', 'ALINEACIÓN OPUESTA'), `${drifts.oposto.nome}: ${drifts.oposto.desc}`, 'tag-blood');
      if (id === 'capivara') { estado.penalidadeDrift.olharFrioCapivara = true; }
      if (id === 'mosca') { estado.bonusDrift.oracaoBonusMosca = true; estado.penalidadeDrift.alvoDoAbismoMosca = true; }
      if (id === 'peixe') { estado.bonusDrift.memoriaElefantePeixe = true; estado.penalidadeDrift.visaoTunelPeixe = true; }
      if (id === 'pombo') { estado.bonusDrift.crimeGratisPombo = true; estado.penalidadeDrift.penasSujasPombo = true; }
      if (id === 'barata') { estado.opsBase++; estado.penalidadeDrift.carapacaMoleBarata = true; } //NOSONAR
      if (id === 'gato') { const pactosDisponiveis = upgradesData.filter(u => !estado.upgrades.includes(u.id)); if (pactosDisponiveis.length > 0) { const pactoRoubado = pactosDisponiveis[Math.floor(Math.random() * pactosDisponiveis.length)]; estado.upgrades.push(pactoRoubado.id); adicionarNoticia(t('PATA DO LADRÃO', 'THIEFS PAW', 'PATA DEL LADRÓN'), t(`Roubou o pacto [${pactoRoubado.nome}]! Mas a chance de falha em Súplicas aumentou.`, `Stole the pact [${pactoRoubado.nome}]! But the chance of failure in Supplications increased.`, `¡Robó el pacto [${pactoRoubado.nome}]! Pero la probabilidad de fallo en Súplicas aumentó.`), 'tag-blood'); } estado.penalidadeDrift.azarConcentradoGato = true; }
      // Leprechaun: crimes com -50% de suspeita (getSuspeitaDinamica), mas sem Pote de Ouro no ciclo.
      if (id === 'leprechaun') { estado.bonusDrift.trapacaLeprechaunAtiva = true; }
      // Unicórnio Corrompido: o desconto em crimes (-50%) já é lido direto do Karma em contratarCrime — nada a marcar aqui.
      // Cebola Roxa Amaldiçoada: vendas +15% no ciclo (vender() em market.js), mas -1 Ritual Máximo.
      if (id === 'cebola') { estado.bonusDrift.cebolaRoxa = true; estado.opsBase = Math.max(1, estado.opsBase - 1); }
      // Sabugueiro Desperta: uma Súplica com sucesso garantido, mas a Proteção Ancestral se desliga no ciclo.
      if (id === 'sabugueiro') { estado.bonusDrift.poderBrutoSabugueiro = true; estado.penalidadeDrift.semProtecaoSabugueiro = true; }
      // Broto Selvagem: salto grande e imediato, mas o crescimento gradual do Bambu para pra sempre.
      if (id === 'bambu') { estado.opsBase += 2; estado.bambuCrescimentoBloqueado = true; }
    }

    // 2. Checa Alinhamento Natural
    if (!driftAplicado && k >= charData.karmaMin && k <= charData.karmaMax) {
      driftAplicado = true;
      estado.driftAtivoId = drifts.natural.id;
      adicionarNoticia(t('ALINHAMENTO', 'ALIGNMENT', 'ALINEACIÓN'), `${drifts.natural.nome}: ${drifts.natural.desc}`, 'tag-mint');
      if (id === 'capivara') { const b = Math.round(estado.meta * 0.03); estado.saldo += b; }
      if (id === 'mosca') { estado.bonusDrift.crimeSuspeitaReduzidaMosca = true; }
      if (id === 'peixe') { estado.bonusDrift.descontoPactoPeixe = true; }
      if (id === 'pombo') { estado.opsRestantes++; }
      if (id === 'gato') { estado.bonusDrift.ronronarExtraGato = true; }
      if (id === 'leprechaun') { estado.bonusDrift.sorteDobradaLeprechaun = true; }
      if (id === 'unicornio') { const cura = Math.round(estado.meta * 0.04); estado.saldo += cura; }
      if (id === 'cebola') { const b = Math.round(estado.meta * 0.02); estado.saldo += b; }
      if (id === 'sabugueiro') { estado.bonusDrift.protecaoAncestralForte = true; }
      if (id === 'bambu') { estado.bonusDrift.crescimentoDobradoBambu = true; }
      if (id === 'robo') { estado.opsRestantes++; } // Sempre cai aqui: Karma travado em 0 = sempre alinhado.
    }

    // 3. Aplica Penalidade de Drift se não caiu em nenhuma das anteriores
    if (!driftAplicado) {
      estado.driftAtivoId = drifts.drift.id;
      adicionarNoticia(t('DRIFT CÁRMICO', 'KARMIC DRIFT', 'DERIVA KÁRMICA'), `${drifts.drift.nome}: ${drifts.drift.desc}`, 'tag-down');
      if (id === 'capivara') { estado.opsBase = Math.max(1, estado.opsBase - 1); }
      if (id === 'mosca') { estado.penalidadeDrift.atencaoIndesejadaMosca = true; }
      if (id === 'peixe') { estado.penalidadeDrift.memoriaTraicoeiraPeixe = true; }
      if (id === 'pombo') { estado.penalidadeDrift.asasCortadasPombo = true; }
      if (id === 'barata') { estado.penalidadeDrift.carapacaRachadaBarata = true; }
      if (id === 'gato') { estado.penalidadeDrift.bolaDePelosGato = true; }
      if (id === 'leprechaun') { estado.penalidadeDrift.azarLeprechaun = true; }
      if (id === 'unicornio') { estado.opsBase = Math.max(1, estado.opsBase - 1); }
      if (id === 'cebola') { estado.opsRestantes = Math.max(0, estado.opsRestantes - 1); }
      if (id === 'sabugueiro') { estado.penalidadeDrift.semProtecaoSabugueiro = true; }
      if (id === 'bambu') { estado.penalidadeDrift.brotoMurchoBambu = true; }
    }
  } else if (charData.id === 'humano') {
    estado.driftAtivoId = driftData.humano.natural.id;
  }

  // Bambu: cresce um pouco a cada ciclo sobrevivido (broto lento e
  // constante) — a menos que já tenha estourado num "Broto Selvagem"
  // (Alinhamento Oposto), que troca esse crescimento por um pico único.
  // Roda DEPOIS do Drift Cármico acima, pra ler o bônus/penalidade JÁ
  // sorteados pra este ciclo (não os do ciclo anterior).
  if (estado.personagem === 'bambu' && !estado.bambuCrescimentoBloqueado) {
    const passo = estado.bonusDrift.crescimentoDobradoBambu ? 2 : (estado.penalidadeDrift.brotoMurchoBambu ? 0 : 1);
    estado.ciclosCrescimentoBambu = (estado.ciclosCrescimentoBambu || 0) + passo;
    if (estado.ciclosCrescimentoBambu >= 2) {
      estado.ciclosCrescimentoBambu -= 2;
      estado.opsBase++;
      adicionarNoticia(t('BAMBU', 'BAMBOO', 'BAMBÚ'), t('Mais um nó no colmo: +1 Ritual Máximo permanente.', 'Another node on the stalk: +1 permanent Max Ritual.', 'Un nudo más en el tallo: +1 Ritual Máximo permanente.'), 'tag-mint');
    }
  }

  autoSalvar(true);
}


function verificarTradersFimCiclo() {
  estado.tradersEmJulgamento = [];
  
  // Avalia os traders de trás pra frente
  for (let i = estado.tradersAtivos.length - 1; i >= 0; i--) {
    let trader = estado.tradersAtivos[i];
    let pat = trader.saldo;
    for (let t in trader.carteira) {
      const objAcao = estado.acoes.find(a => a.ticker === t);
      if (objAcao) pat += trader.carteira[t] * objAcao.preco;
    }
    
    if (pat < estado.meta) {
      trader.patrimonioFinal = pat;
      estado.tradersEmJulgamento.push(trader);
      estado.tradersAtivos.splice(i, 1);
    }
  }
  
  if (estado.tradersEmJulgamento.length > 0) {
    exibirProximoJulgamento();
  } else {
    encerrarCiclo();
  }
}

function exibirProximoJulgamento() {
  if (!estado.tradersEmJulgamento || estado.tradersEmJulgamento.length === 0) {
    document.getElementById('overlayJulgamentoTraders').classList.add('hidden');
    encerrarCiclo();
    return;
  }
  
  const trader = estado.tradersEmJulgamento[0];
  const divida = estado.meta - trader.patrimonioFinal;
  const multGood = getGoodMultiplier(estado);
  const rendimentoDia = (3 * multGood).toFixed(1);
  
  let valorCarteira = 0;
  for (let t in trader.carteira) {
    const objAcao = estado.acoes.find(a => a.ticker === t);
    if (objAcao) valorCarteira += trader.carteira[t] * objAcao.preco;
  }
  
  const multEvil = getEvilMultiplier(estado);
  const pctCompra = 0.5 / multEvil;
  const custoCompraCarteira = valorCarteira * pctCompra;

  document.getElementById('julgTraderNome').textContent = trader.nome;
  document.getElementById('julgTraderPerfil').textContent = trader.perfil.toUpperCase();
  document.getElementById('julgTraderPat').textContent = `$${trader.patrimonioFinal.toFixed(2)}`;
  document.getElementById('julgTraderDivida').textContent = `$${divida.toFixed(2)}`;
  document.getElementById('julgTraderCarteira').textContent = `$${valorCarteira.toFixed(2)}`;

  const btnPagar = document.getElementById('btnJulgPagar');
  const btnComprar = document.getElementById('btnJulgComprar');

  const yieldValue = (valorCarteira * 0.03 * multGood).toFixed(2);
  if (estado.saldo < divida || divida <= 0) {
    btnPagar.disabled = true;
    btnPagar.innerHTML = `${t('PAGAR DÍVIDA', 'PAY DEBT', 'PAGAR DEUDA')}<br><span style="font-size:9px; color:var(--blood-light)">${t('CUSTO', 'COST', 'COSTO')}: $${divida.toFixed(2)} | ${t('ALMAS INSUFICIENTES', 'INSUFFICIENT SOULS', 'ALMAS INSUFICIENTES')}</span>`;
  } else {
    btnPagar.disabled = false;
    btnPagar.innerHTML = `${t('PAGAR DÍVIDA', 'PAY DEBT', 'PAGAR DEUDA')}<br><span style="font-size:9px">${t('CUSTO', 'COST', 'COSTO')}: <span style="color:var(--blood-light)">-$${divida.toFixed(2)}</span> | ${t('RENDA', 'INCOME', 'INGRESO')}: <span style="color:var(--mint)">~$${yieldValue}/${t('dia', 'day', 'día')} (2 ${t('ciclos', 'cycles', 'ciclos')})</span> | KARMA: <span style="color:var(--yellow)">+15</span></span>`;
  }
  btnPagar.onclick = () => processarJulgamento('pagar', divida, trader);

  let ativosArr = [];
  for (let t in trader.carteira) {
    if (trader.carteira[t] > 0) {
      const objAcao = estado.acoes.find(a => a.ticker === t);
      const precoTotal = trader.carteira[t] * (objAcao ? objAcao.preco : 0);
      ativosArr.push(`${trader.carteira[t]}x ${t} ($${precoTotal.toFixed(2)})`); //NOSONAR
    }
  }
  let ativosStr = ativosArr.join(' + ');
  if (!ativosStr) ativosStr = t('Nenhum ativo', 'No assets', 'Ningún activo');

  if (estado.saldo < custoCompraCarteira || valorCarteira <= 0) {
    btnComprar.disabled = true;
    btnComprar.innerHTML = `${t('COMPRAR CARTEIRA', 'BUY PORTFOLIO', 'COMPRAR CARTERA')} ${(pctCompra*100).toFixed(0)}%<br><span style="font-size:9px; color:var(--blood-light)">${t('CUSTO', 'COST', 'COSTO')}: $${custoCompraCarteira.toFixed(2)} | ${t('INVIÁVEL/SEM FUNDOS', 'UNAVAILABLE/NO FUNDS', 'INVIABLE/SIN FONDOS')}</span>`;
  } else {
    btnComprar.disabled = false;
    btnComprar.innerHTML = `${t('COMPRAR CARTEIRA', 'BUY PORTFOLIO', 'COMPRAR CARTERA')} ${(pctCompra*100).toFixed(0)}%<br><span style="font-size:9px">${t('CUSTO', 'COST', 'COSTO')}: <span style="color:var(--blood-light)">-$${custoCompraCarteira.toFixed(2)}</span> | ${t('ATIVOS', 'ASSETS', 'ACTIVOS')}: <span style="color:var(--mint)">${ativosStr}</span> | KARMA: <span style="color:var(--yellow)">-15</span></span>`;
  }
  btnComprar.onclick = () => processarJulgamento('comprar', custoCompraCarteira, trader);

  const btnJulgIgnorar = document.getElementById('btnJulgIgnorar');
  btnJulgIgnorar.innerHTML = `${t('JOGAR NO VAZIO (IGNORAR)', 'THROW INTO THE VOID (IGNORE)', 'ARROJAR AL VACÍO (IGNORAR)')}<br><span style="font-size:9px">${t('CUSTO', 'COST', 'COSTO')}: $0 | KARMA: <span style="color:var(--yellow)">0</span> | <span style="color:var(--text-muted)">${t('Retorna ao vácuo', 'Returns to vacuum', 'Vuelve al vacío')}</span></span>`;
  btnJulgIgnorar.onclick = () => processarJulgamento('ignorar', 0, trader);

  let sinergiaKarma = estado.contagemSinergias?.['karma_eq'] || 0;
  const btnAntigo = document.getElementById('btnJulgAbsolver');
  if(btnAntigo) btnAntigo.remove();
  if (sinergiaKarma >= 6 && estado.karma >= 20) {
    const btnAbsolver = document.createElement('button');
    btnAbsolver.id = 'btnJulgAbsolver';
    btnAbsolver.className = 'btn btn-spy full-btn';
    btnAbsolver.style = 'text-transform:none; padding:12px; font-size:11px; margin-top:10px; border-color: var(--mint); color: var(--mint);';    
    const karmaAbsolver = (estado.personagem === 'barata' && estado.karma > 40) ? -10 : 25;
    btnAbsolver.innerHTML = `${t('ABSOLVER (Julgamento Justo)', 'ABSOLVE (Fair Judgment)', 'ABSOLVER (Juicio Justo)')}<br><span style="font-size:9px">${t('CUSTO', 'COST', 'COSTO')}: $0 | KARMA: <span style="color:var(--mint)">+25</span> | ${t('Restaura 80% do saldo do npc', 'Restores 80% of NPC\'s balance', 'Restaura el 80% del saldo del npc')}</span>`;
    btnAbsolver.onclick = () => processarJulgamento('absolver', 0, trader);
    document.getElementById('btnJulgIgnorar').parentNode.appendChild(btnAbsolver);
  }

  document.getElementById('overlayJulgamentoTraders').classList.remove('hidden');
}

function processarJulgamento(acao, custo, trader) {
  tocar(sfxClick);
  
  if (acao === 'pagar') {
    estado.saldo -= custo;
    estado.saldo = +estado.saldo.toFixed(2);
    if (!estado.rendimentosTraders) estado.rendimentosTraders = [];
    const multGood = getGoodMultiplier(estado);
    estado.rendimentosTraders.push({
      nome: trader.nome,
      carteira: JSON.parse(JSON.stringify(trader.carteira)),
      ciclosRestantes: 2,
      taxaRendimento: 0.03 * multGood
    });
    adicionarNoticia(t('PACTO DE SANGUE', 'BLOOD PACT', 'PACTO DE SANGRE'), t(`Assumiu dívida de ${trader.nome}. Ganhos diários garantidos.`, `Assumed ${trader.nome}'s debt. Daily gains guaranteed.`, `Asumió la deuda de ${trader.nome}. Ganancias diarias garantizadas.`), 'tag-up');
    addKarma(15);
  } else if (acao === 'comprar') {
    estado.saldo -= custo;
    estado.saldo = +estado.saldo.toFixed(2);
    for (let t in trader.carteira) {
      if (trader.carteira[t] > 0) {
        const qtd = trader.carteira[t];
        const objAcao = estado.acoes.find(a => a.ticker === t);
        const precoAcao = objAcao ? objAcao.preco : 0;
        
        const qtyAtual = estado.carteira[t] || 0;
        const pmAtual = estado.precoMedio[t] || 0;
        const multEvil = getEvilMultiplier(estado);
        const pctCompra = 0.5 / multEvil;
        const precoPago = precoAcao * pctCompra;
        const novoPM = ((qtyAtual * pmAtual) + (qtd * precoPago)) / (qtyAtual + qtd);
        
        estado.carteira[t] = (estado.carteira[t] || 0) + qtd;
        estado.precoMedio[t] = novoPM;
      }
    }
    adicionarNoticia(t('AQUISIÇÃO', 'ACQUISITION', 'ADQUISICIÓN'), t(`Espólio de ${trader.nome} assimilado com sucesso.`, `${trader.nome}'s spoils successfully assimilated.`, `El botín de ${trader.nome} fue asimilado con éxito.`), 'tag-up');
    addKarma(-15);
  } else if (acao === 'absolver') {
    const restaurado = estado.meta * 0.8;
    trader.saldo = restaurado;
    trader.carteira = {};
    estado.tradersAtivos.push(trader);
    const karmaAbsolver = (estado.personagem === 'barata' && estado.karma > 40) ? -10 : 25;
    adicionarNoticia(t('ABSOLVIÇÃO', 'ABSOLUTION', 'ABSOLUCIÓN'), t(`${trader.nome} foi restaurado com $${restaurado.toFixed(2)}.`, `${trader.nome} was restored with $${restaurado.toFixed(2)}.`, `${trader.nome} fue restaurado con $${restaurado.toFixed(2)}.`), 'tag-mint');
    addKarma(karmaAbsolver);
    estado.tradersEmJulgamento.shift();
    exibirProximoJulgamento();
    return; // Evita a lógica de remoção padrão abaixo
  } else {
    adicionarNoticia(t('CONDENAÇÃO', 'CONDEMNATION', 'CONDENA'), t(`${trader.nome} foi atirado no Vazio.`, `${trader.nome} was thrown into the Void.`, `${trader.nome} fue arrojado al Vacío.`), 'tag-down');
  }

  estado.tradersEmJulgamento.shift();

  // Verifica se há substitutos na fila ANTES de devolver o trader atual para o final dela
  let temSubstituto = estado.tradersFila.length > 0;
  let novoTrader = temSubstituto ? estado.tradersFila.shift() : null;

  trader.saldo = 0; // Saldo será redefinido quando o trader voltar à mesa futuramente
  trader.carteira = {};
  estado.tradersFila.push(trader);
  
  if (novoTrader) {
    novoTrader.saldo = saldoInicialTrader(novoTrader, estado);
    novoTrader.carteira = {};
    estado.tradersAtivos.push(novoTrader);
    adicionarNoticia(t('MERCADO', 'MARKET', 'MERCADO'), t(`[${novoTrader.nome}] substituiu um fracassado na mesa.`, `[${novoTrader.nome}] replaced a failure at the table.`, `[${novoTrader.nome}] reemplazó a un fracasado en la mesa.`), 'tag-sys');
  }

  const k = estado.karma || 0;
  if (k >= 50) {
    adicionarNoticia(t('KARMA', 'KARMA', 'KARMA'), t('Os Anjos observam com aprovação. Multiplicadores benevolentes ativos.', 'The Angels watch with approval. Benevolent multipliers active.', 'Los Ángeles observan con aprobación. Multiplicadores benevolentes activos.'), 'tag-sys');
  } else if (k <= -50) {
    adicionarNoticia(t('KARMA', 'KARMA', 'KARMA'), t('O Abismo sorri. Multiplicadores sombrios potencializados.', 'The Abyss smiles. Dark multipliers enhanced.', 'El Abismo sonríe. Multiplicadores oscuros potenciados.'), 'tag-down');
  } else {
    adicionarNoticia(t('KARMA', 'KARMA', 'KARMA'), t('Karma neutro. Nem os Anjos nem o Abismo te devem favores.', 'Neutral Karma. Neither the Angels nor the Abyss owe you any favors.', 'Karma neutro. Ni los Ángeles ni el Abismo te deben favores.'), 'tag-warn');
  }

  exibirProximoJulgamento();
}

// ==============================================
// DARK WEB, RECOMPENSAS DA YUMI E UPGRADES
// ==============================================
export function executarLigacao(id) {
  const ticker = document.getElementById('telTicker').value;
  const acaoObj = estado.acoes.find(a => a.ticker === ticker);
  const milagre = MILAGRES_DATA.find(m => m.id === id);
  if (!milagre) return;

  let custo = getCustoDinamico(milagre.custoPct);
  custo /= getGoodMultiplier(estado); // Karma positivo barateia súplicas, Karma negativo encarece.
  if (estado.penalidadeDrift.atencaoIndesejadaMosca) {
    custo *= 2;
  }
  custo *= (1 + getSomaModificador(estado, 'custo_suplica'));
  let sinergiaFe = estado.contagemSinergias?.['fe_cega'] || 0;
  if (sinergiaFe >= 3) custo *= 0.90; // Tier "Primeira Comunhão"
  custo = Math.max(0, Math.round(custo));
  if (estado.bonusDrift.oracaoBonusMosca && Math.random() < 0.25) {
    custo = 0;
  }

  if (estado.saldo < custo) return adicionarNoticia(t('ERRO', 'ERROR', 'ERROR'), t('Faltam almas para o dízimo.', 'Not enough souls for the tithe.', 'Faltan almas para el diezmo.'), 'tag-down');
  if (estado.opsRestantes <= 0) return adicionarNoticia(t('ERRO', 'ERROR', 'ERROR'), t('Faltam rituais para a oração.', 'Not enough rituals for the prayer.', 'Faltan rituales para la oración.'), 'tag-down');

  window.fecharTelefone();
  tocar(sfxClick);
  estado.saldo -= custo;
  estado.opsRestantes--;
  estado.saldo = +estado.saldo.toFixed(2);
  estado.suplicasFeitasRun = (estado.suplicasFeitasRun || 0) + 1; // Missão de Reencarnação do Leprechaun

  let chance = Math.max(5, Math.min(100, milagre.baseChance + (estado.karma / 2)));
  if (estado.penalidadeDrift.azarConcentradoGato) {
    chance -= 20;
  }
  if (estado.personagem === 'leprechaun') chance += 10; // Sorte de duende
  chance += getSomaModificador(estado, 'chance_suplica_bonus');
  if (sinergiaFe >= 6) chance += 10; // Tier "Círculo de Oração"
  // Sabugueiro em Alinhamento Oposto: o Sabugueiro Desperta, sucesso garantido.
  if (estado.bonusDrift.poderBrutoSabugueiro) chance = 100;
  chance = Math.max(5, Math.min(100, chance));

  const sucesso = (Math.random() * 100) <= chance;

  if (sucesso) {
    tocar(sfxLucro);
    addKarma(5);
    if (id === 'absolvicao') { estado.suspeita = 0; adicionarNoticia(t('MILAGRE', 'MIRACLE', 'MILAGRO'), t('Sua ficha no Sindicato foi purificada.', 'Your Syndicate file has been purified.', 'Tu expediente en el Sindicato fue purificado.'), 'tag-mint'); }
    if (id === 'habeas_corpus') { if (acaoObj) { acaoObj.suspensa = false; acaoObj.suspensaPorPunicao = false; acaoObj.ativa = true; adicionarNoticia(t('MILAGRE', 'MIRACLE', 'MILAGRO'), t(`${ticker} foi liberta do Limbo!`, `${ticker} has been freed from Limbo!`, `¡${ticker} fue liberada del Limbo!`), 'tag-mint'); } }
    if (id === 'chuva_mana') { estado.chuvaMana = 3; estado.secaMana = 0; adicionarNoticia(t('MILAGRE', 'MIRACLE', 'MILAGRO'), t('Chuva de Maná ativada por 3 dias!', 'Mana Rain activated for 3 days!', '¡Lluvia de Maná activada por 3 días!'), 'tag-mint'); }
    if (id === 'escudo_eter') { if (acaoObj) { acaoObj.segurado = true; acaoObj.seguroDivino = true; adicionarNoticia(t('MILAGRE', 'MIRACLE', 'MILAGRO'), t(`${ticker} selada com o Escudo de Éter!`, `${ticker} sealed with the Aether Shield!`, `¡${ticker} sellada con el Escudo de Éter!`), 'tag-mint'); } }
    if (id === 'logistico') { if (acaoObj) { acaoObj.estadoMercado = 'recuperacao'; acaoObj.proximoEstado = 'recuperacao'; acaoObj.diasNoEstado = 0; acaoObj.estadoInstancia++; adicionarNoticia(t('SUCESSO', 'SUCCESS', 'ÉXITO'), t(`O Barqueiro desviou suprimentos para ${ticker}!`, `The Ferryman diverted supplies to ${ticker}!`, `¡El Barquero desvió suministros hacia ${ticker}!`), 'tag-mint'); } }
    if (id === 'doutora') { if (acaoObj) { acaoObj.estadoMercado = 'micro_bull'; acaoObj.proximoEstado = 'micro_bull'; acaoObj.diasNoEstado = 0; acaoObj.estadoInstancia++; adicionarNoticia(t('SUCESSO', 'SUCCESS', 'ÉXITO'), t(`A Bruxa Acadêmica hypou ${ticker}!`, `The Academic Witch hyped ${ticker}!`, `¡La Bruja Académica generó hype en ${ticker}!`), 'tag-mint'); } }
    if (id === 'marombeira') { if (acaoObj) { acaoObj.estadoMercado = 'hype'; acaoObj.proximoEstado = 'hype'; acaoObj.diasNoEstado = 0; acaoObj.estadoInstancia++; adicionarNoticia(t('SUCESSO', 'SUCCESS', 'ÉXITO'), t(`Milhões de seguidores comprando ${ticker}!`, `Millions of followers buying ${ticker}!`, `¡Millones de seguidores comprando ${ticker}!`), 'tag-mint'); } }
    if (id === 'enxadrista') { if (acaoObj) { acaoObj.estadoMercado = 'mega_pump'; acaoObj.proximoEstado = 'mega_pump'; acaoObj.diasNoEstado = 0; acaoObj.estadoInstancia++; adicionarNoticia(t('SUCESSO', 'SUCCESS', 'ÉXITO'), t(`O Oráculo previu a glória de ${ticker}!`, `The Oracle predicted the glory of ${ticker}!`, `¡El Oráculo predijo la gloria de ${ticker}!`), 'tag-mint'); } }
  } else {
    tocar(sfxTerror, 0.45);
    if (sinergiaFe >= 10) {
      adicionarNoticia(t('ASCENSÃO', 'ASCENSION', 'ASCENSIÓN'), t('Os Arcanjos perdoam sua ousadia. Nenhum Karma foi perdido nesta falha.', 'The Archangels forgive your boldness. No Karma was lost from this failure.', 'Los Arcángeles perdonan tu osadía. No se perdió Karma en este fallo.'), 'tag-mint');
    } else {
      addKarma(-10);
    }
    if (estado.upgrades.includes('milagre_garantido') && !estado.usouMilagreGarantido && custo > 0) {
      estado.usouMilagreGarantido = true;
      const reembolso = +(custo / 2).toFixed(2);
      estado.saldo = +(estado.saldo + reembolso).toFixed(2);
      adicionarNoticia(t('MILAGRE GARANTIDO', 'GUARANTEED MIRACLE', 'MILAGRO GARANTIZADO'), t(`Os Arcanjos tiveram pena e devolveram $${reembolso.toFixed(2)}.`, `The Archangels took pity and refunded $${reembolso.toFixed(2)}.`, `Los Arcángeles tuvieron piedad y devolvieron $${reembolso.toFixed(2)}.`), 'tag-mint');
    }
    if (id === 'absolvicao') { estado.suspeita = 100; adicionarNoticia(t('IRA DIVINA', 'DIVINE WRATH', 'IRA DIVINA'), t('Anjos rejeitaram você. Auditoria Imediata!', 'Angels rejected you. Immediate Audit!', '¡Los Ángeles te rechazaron. Auditoría Inmediata!'), 'tag-blood'); }
    if (id === 'habeas_corpus') { if (acaoObj) { acaoObj.estadoMercado = 'mega_dump'; acaoObj.proximoEstado = 'mega_dump'; acaoObj.diasNoEstado = 0; acaoObj.estadoInstancia++; adicionarNoticia(t('IRA DIVINA', 'DIVINE WRATH', 'IRA DIVINA'), t(`Juiz esmagou ${ticker}!`, `The judge crushed ${ticker}!`, `¡El juez aplastó ${ticker}!`), 'tag-blood'); } }
    if (id === 'chuva_mana') { estado.secaMana = 3; estado.chuvaMana = 0; adicionarNoticia(t('IRA DIVINA', 'DIVINE WRATH', 'IRA DIVINA'), t('Seca Divina! Dízimos bloqueados por 3 dias.', 'Divine Drought! Tithes blocked for 3 days.', '¡Sequía Divina! Diezmos bloqueados por 3 días.'), 'tag-blood'); }
    if (id === 'escudo_eter') { if (acaoObj) { acaoObj.estadoMercado = 'panico'; acaoObj.proximoEstado = 'panico'; acaoObj.diasNoEstado = 0; acaoObj.estadoInstancia++; adicionarNoticia(t('IRA DIVINA', 'DIVINE WRATH', 'IRA DIVINA'), t(`O Escudo ruiu e esmagou ${ticker}!`, `The Shield crumbled and crushed ${ticker}!`, `¡El Escudo se derrumbó y aplastó ${ticker}!`), 'tag-blood'); } }
    if (id === 'logistico') { if (acaoObj) { acaoObj.suspensa = true; acaoObj.suspensaPorPunicao = true; adicionarNoticia(t('FALHA', 'FAILURE', 'FALLO'), t(`O Barqueiro foi pego! ${ticker} embargada no Limbo.`, `The Ferryman was caught! ${ticker} embargoed in Limbo.`, `¡El Barquero fue atrapado! ${ticker} embargada en el Limbo.`), 'tag-blood'); } }
    if (id === 'doutora') { if (acaoObj) { addKarma(-20); acaoObj.estadoMercado = 'panico'; acaoObj.proximoEstado = 'panico'; acaoObj.diasNoEstado = 0; acaoObj.estadoInstancia++; adicionarNoticia(t('FALHA', 'FAILURE', 'FALLO'), t(`A tese da Bruxa foi refutada! Pânico e perda de Carma!`, `The Witch's thesis was refuted! Panic and Karma loss!`, `¡La tesis de la Bruja fue refutada! ¡Pánico y pérdida de Karma!`), 'tag-blood'); } }
    if (id === 'marombeira') { if (acaoObj) { acaoObj.estadoMercado = 'lateral'; acaoObj.proximoEstado = 'lateral'; acaoObj.diasNoEstado = 0; acaoObj.estadoInstancia++; adicionarNoticia(t('FALHA', 'FAILURE', 'FALLO'), t(`A Súcubo foi cancelada! ${ticker} estagnou.`, `The Succubus was canceled! ${ticker} stagnated.`, `¡La Súcubo fue cancelada! ${ticker} se estancó.`), 'tag-blood'); } }
    if (id === 'enxadrista') { if (acaoObj) { acaoObj.estadoMercado = 'mega_dump'; acaoObj.proximoEstado = 'mega_dump'; acaoObj.diasNoEstado = 0; acaoObj.estadoInstancia++; adicionarNoticia(t('FALHA', 'FAILURE', 'FALLO'), t(`A profecia inverteu para o mal em ${ticker}!`, `The prophecy inverted to evil for ${ticker}!`, `¡La profecía se invirtió hacia el mal en ${ticker}!`), 'tag-blood'); } }
  }
  scheduleRender();
}

function aplicarEfeito(acao, tipo, intensidade) { 
    acao.diasNoEstado = 0; 
    acao.estadoMercado = (intensidade === 'mega') ? (tipo === 'pump' ? 'mega_pump' : 'mega_dump') : (tipo === 'pump' ? 'hype' : 'panico'); 
    if (['hype', 'mega_pump'].includes(acao.estadoMercado)) acao.pulsoHype = true;
}

function suspenderAcaoFakeNews(suspender, motivo) {
  let sinergiaCulto = estado.contagemSinergias?.['culto_mortos'] || 0;
  if (sinergiaCulto >= 10 && (estado.carteira[suspender.ticker] || 0) > 0) { const resgate = estado.carteira[suspender.ticker] * suspender.preco; estado.saldo = +(estado.saldo + resgate).toFixed(2); estado.carteira[suspender.ticker] = 0; estado.precoMedio[suspender.ticker] = 0; adicionarNoticia(t('SENHOR DO LIMBO', 'LORD OF LIMBO', 'SEÑOR DEL LIMBO'), t('Imunidade! Resgate automático de $' + resgate.toFixed(2) + ' em ' + suspender.ticker, 'Immunity! Automatic rescue of $' + resgate.toFixed(2) + ' in ' + suspender.ticker, 'Inmunidad! Rescate automático de $' + resgate.toFixed(2) + ' en ' + suspender.ticker), 'tag-mint'); }
  suspender.suspensa = true; 
  suspender.ativa = false; 
  suspender.motivoSuspensao = motivo; 
  suspender.suspensaPorPunicao = true;
  suspender.dividendoPct = 0;
  const inativas = estado.acoes.filter(a => !a.ativa && !a.suspensa);
  if (inativas.length > 0) { 
      inativas[Math.floor(Math.random() * inativas.length)].ativa = true; 
  }
}

// === NOVO SISTEMA DE RECOMPENSAS DA YUMI ===
export function escolherPresente(id, custoOuValor) {
  tocar(sfxLucro);
  
  if (id === 'DINHEIRO') {
    estado.saldo += custoOuValor;
    estado.saldo = +estado.saldo.toFixed(2);
    processarReacaoWaifu({tag: t('MIMO', 'GIFT', 'MIMO'), msg: t('Espero que esse dinheiro ajude, chefe... não me decepcione.', "I hope this money helps, boss... don't disappoint me.", 'Espero que este dinero ayude, jefe... no me decepciones.'), corClass: 'tag-up'});
  } else {
    // Custo foi removido. Pactos são bônus de fim de ciclo.
    const up = upgradesData.find(u => u.id === id);
    estado.upgrades.push(id);
    // Missão de Reencarnação do Bambu: crescer devagar, sem Pactos, nos 3 primeiros ciclos.
    if ((estado.historicoRanksRun || []).length < 3) estado.missaoBambuQuebrada = true;
    calcularSinergias(); //NOSONAR
    adicionarNoticia(t('PACTO', 'PACT', 'PACTO'), t(`Pacto com ${up.nome} selado!`, `Pact with ${up.nome} sealed!`, `¡Pacto con ${up.nome} sellado!`), 'tag-mint');
    processarReacaoWaifu({tag: t('SANGUE', 'BLOOD', 'SANGRE'), msg: WAIFU_FALAS.upgrade[getAlinhamentoYumi()][Math.floor(Math.random()*3)], corClass: 'tag-sys'});
  }
  
  fecharLoja();
}

// ==============================================
// SISTEMA INTEL (RELATÓRIOS DO MERCADO)
// ==============================================
export function consultarAnjo() {
  tocar(sfxClick);
  const ticker = document.getElementById('intelTicker').value;
  
  const multGood = getGoodMultiplier(estado);
  const acao = estado.acoes.find(a => a.ticker === ticker);
  let custoAnjo = (estado.upgrades.includes('pupila_dil') || estado.personagem === 'gato') ? 15 : 30; //NOSONAR
  custoAnjo = Math.max(1, Math.round(custoAnjo * (1 + getSomaModificador(estado, 'custo_intel_anjo'))));
  if (estado.saldo < custoAnjo) return adicionarNoticia(t('ERRO', 'ERROR', 'ERROR'), t(`Faltam almas para invocar O Anjo ($${custoAnjo}).`, `Not enough souls to summon The Angel ($${custoAnjo}).`, `Faltan almas para invocar al Ángel ($${custoAnjo}).`), 'tag-down');

  estado.saldo -= custoAnjo;
  estado.saldo = +estado.saldo.toFixed(2);

  const dist = TABELAS_ESTADO[acao.tipo] || TABELAS_ESTADO.media;
  const contagem = {};
  dist.forEach(s => contagem[s] = (contagem[s] || 0) + 1);

  const accuracy = Math.min(100, 100 * multGood);
  const noise = 100 - accuracy;

  let probHtml = Object.entries(contagem).map(([k, v]) => { //NOSONAR
    const trueProb = (v/8*100) * (accuracy / 100);
    return `${padroesMercado[k].label}: <span style="color:var(--yellow)">${trueProb.toFixed(0)}%</span>`;
  }).join('<br>');
  const diasRestantes = (padroesMercado[acao.estadoMercado]?.duracaoMax || 3) - acao.diasNoEstado;

  if (noise > 0) probHtml += `<br>${t('Ruído Abissal (Falta de Karma):', 'Abyssal Noise (Lack of Karma):', 'Ruido Abisal (Falta de Karma):')} <span style="color:var(--blood-light)">${noise.toFixed(0)}%</span>`;
  if (multGood > 1.0) {
     probHtml += `<br><span style="color:var(--mint)">${t('+ Bênção: 1 Ritual Extra!', '+ Blessing: 1 Extra Ritual!', '+ Bendición: ¡1 Ritual Extra!')}</span>`;
     estado.opsRestantes++;
  }

  acao.intelAnjo = probHtml;

  document.getElementById('intelResultado').innerHTML = `
      <strong style="color:var(--cyan)">${t('Sussurro dos Anjos', 'Angel\'s Whisper', 'Susurro de los Ángeles')} (${ticker}):</strong><br>
      ${t('Estado Atual:', 'Current State:', 'Estado Actual:')} ${padroesMercado[acao.estadoMercado].label}<br>
      ${t('Tempo no estado:', 'Time in state:', 'Tiempo en el estado:')} ${t('Dia', 'Day', 'Día')} ${acao.diasNoEstado} (${t('Muda em ≤', 'Changes in ≤', 'Cambia en ≤')} ${diasRestantes} ${t('dias', 'days', 'días')})<br>
      <br><strong style="color:var(--mint)">${t('Probabilidades mapeadas do próximo estado:', 'Mapped probabilities of the next state:', 'Probabilidades mapeadas del próximo estado:')}</strong><br>${probHtml}
  `;
  processarReacaoWaifu({tag: t('INTEL', 'INTEL', 'INTEL'), msg: t('Números não mentem, chefe. Mas o mercado sim. Cuidado.', "Numbers don't lie, boss. But the market does. Be careful.", 'Los números no mienten, jefe. Pero el mercado sí. Cuidado.'), corClass: 'tag-cyan'});
}

export function consultarDemonio() {
  tocar(sfxClick);
  if (estado.opsRestantes <= 0) return adicionarNoticia(t('ERRO', 'ERROR', 'ERROR'), t('Faltam rituais para fazer o Suborno Abissal.', 'Not enough rituals for the Abyssal Bribe.', 'Faltan rituales para hacer el Soborno Abisal.'), 'tag-down');
  
  const multEvil = getEvilMultiplier(estado);
  const propina = parseInt(document.getElementById('demonSlider').value);
  let sinergiaOlho = estado.contagemSinergias?.['olho_abismo'] || 0;
  let custoFinal = propina;

  if (sinergiaOlho >= 10) {
    custoFinal = propina * 2;
  }
  custoFinal = Math.max(0, Math.round(custoFinal * (1 + getSomaModificador(estado, 'custo_intel_demonio'))));

  if (estado.saldo < custoFinal) return adicionarNoticia(t('ERRO', 'ERROR', 'ERROR'), t('Almas insuficientes para a propina.', 'Not enough souls for the bribe.', 'Almas insuficientes para el soborno.'), 'tag-down');

  const ticker = document.getElementById('intelTicker').value;
  const acao = estado.acoes.find(a => a.ticker === ticker);
  const qtd = estado.carteira[ticker] || 0;
  const posVal = qtd * acao.preco;
  const propinaEfetiva = propina * multEvil;
  let limiar = estado.personagem === 'peixe' ? posVal * 0.30 : posVal * 0.15;
  limiar *= Math.max(0, 1 - getSomaModificador(estado, 'chance_traicao_reducao'));

  estado.saldo -= custoFinal;
  estado.saldo = +estado.saldo.toFixed(2);
  estado.opsRestantes--;
  addKarma(-10);

  let chanceTraicao = propinaEfetiva < limiar && posVal > 0;
  if (estado.penalidadeDrift.memoriaTraicoeiraPeixe) {
    chanceTraicao = (propinaEfetiva < limiar || Math.random() < 0.2) && posVal > 0;
  }

  // Veto da Yumi: mesmo veto único por ciclo do Pânico/Mega Dump (ver
  // atualizarPrecos em simulacao.js) — em Confiança muito alta (≥85), ela
  // pode interceptar a Traição do Demônio antes que aconteça. 50% de chance,
  // não garantido, e consome o veto do ciclo inteiro (só um dos dois pode
  // disparar, o que acontecer primeiro).
  let vetoUsadoAgora = false;
  if (chanceTraicao && sinergiaOlho < 10 && estado.vetoYumiDisponivelCiclo && (estado.confiancaYumi ?? CONFIANCA_YUMI_INICIAL) >= 85 && Math.random() < 0.5) {
    estado.vetoYumiDisponivelCiclo = false;
    chanceTraicao = false;
    vetoUsadoAgora = true;
  }

  if (vetoUsadoAgora) {
    adicionarNoticia(t('YUMI', 'YUMI', 'YUMI'), t(`Ela interceptou a traição antes que custasse ${ticker}. Não espere isso de novo tão cedo.`, `She intercepted the betrayal before it could cost you ${ticker}. Don't expect that again soon.`, `Ella interceptó la traición antes de que te costara ${ticker}. No esperes que pase de nuevo tan pronto.`), 'tag-mint');
    processarReacaoWaifu({ tag: t('SALVA', 'SAVE', 'SALVADA'), msg: t('Cobrei uma dívida antiga pra segurar isso. Aproveite.', 'I called in an old favor to hold this back. Enjoy it.', 'Cobré un favor antiguo para detener esto. Disfrútalo.'), corClass: 'tag-mint' });
  } else if (sinergiaOlho >= 10 || chanceTraicao === false) {
      adicionarNoticia(t('CLARIVIDÊNCIA', 'CLAIRVOYANCE', 'CLARIVIDENCIA'), t(`Clarividência Total: o Demônio não ousa trair, mas o custo dobrou ($${custoFinal}).`, `Total Clairvoyance: the Demon dares not betray, but the cost has doubled ($${custoFinal}).`, `Clarividencia Total: el Demonio no se atreve a traicionar, pero el costo se duplicó ($${custoFinal}).`), 'tag-sys');
  }

  // Reusa `chanceTraicao` (não re-deriva a condição bruta) — ela já embute o
  // ajuste de Memória Traiçoeira do Peixe E o veto da Yumi acima. Antes, esta
  // linha recalculava `propinaEfetiva < limiar` do zero, então o ajuste da
  // Memória Traiçoeira (que só existia em `chanceTraicao`) nunca chegava a
  // valer pra Traição de verdade, só pra escolha da mensagem.
  if (sinergiaOlho < 10 && chanceTraicao) {
      acao.estadoMercado = 'mega_dump';
      acao.proximoEstado = 'mega_dump';
      acao.diasNoEstado = 0;
      acao.estadoInstancia++;
      acao.intelDemonio = t("TRAIÇÃO: O insider vazou seus dados e o mercado despencou.", "BETRAYAL: The insider leaked your data and the market crashed.", "TRAICIÓN: El insider filtró tus datos y el mercado se desplomó.");
      document.getElementById('intelResultado').innerHTML = `<span style="color:var(--blood); font-size:14px;">${t(`💀 TRAIÇÃO! Propina insuficiente ($${propina}). O insider se ofendeu, vazou seus dados de ${ticker} e o mercado despencou instantaneamente!`, `💀 BETRAYAL! Insufficient bribe ($${propina}). The insider was offended, leaked your ${ticker} data, and the market crashed instantly!`, `💀 ¡TRAICIÓN! Soborno insuficiente ($${propina}). El insider se ofendió, filtró tus datos de ${ticker} y el mercado se desplomó al instante!`)}</span>`;
      adicionarNoticia(t('TRAIÇÃO', 'BETRAYAL', 'TRAICIÓN'), t(`Insider manipulou contra você em ${ticker}!`, `Insider manipulated against you on ${ticker}!`, `¡El insider manipuló en tu contra en ${ticker}!`), 'tag-down');
      processarReacaoWaifu({tag: 'BLUNDER', msg: t('Miserável... Ele nos traiu! O mercado tá sangrando!', 'Wretched... He betrayed us! The market is bleeding!', 'Miserable... ¡Nos traicionó! ¡El mercado está sangrando!'), corClass: 'tag-down'});
  } else {
      const px = acao.proximoEstado;
      const posStates = ['micro_bull', 'hype', 'recuperacao', 'galinha', 'mega_pump'];
      const isPos = posStates.includes(px);
      let info = ''; //NOSONAR

      if (propina <= 40) {
          info = isPos ? t('POSITIVA ▲', 'POSITIVE ▲', 'POSITIVA ▲') : (px === 'lateral' ? t('NEUTRA ─', 'NEUTRAL ─', 'NEUTRA ─') : t('NEGATIVA ▼', 'NEGATIVE ▼', 'NEGATIVA ▼'));
          info = t(`O clima no conselho mudou. A tendência pesada para o próximo ciclo será <strong style="color:var(--yellow)">${info}</strong>.`, `The mood in the council has changed. The heavy trend for the next cycle will be <strong style="color:var(--yellow)">${info}</strong>.`, `El ánimo en el consejo cambió. La tendencia dominante para el próximo ciclo será <strong style="color:var(--yellow)">${info}</strong>.`);
      } else if (propina <= 100) {
          info = t(`Ouvi diretamente na sala de reuniões. O estado exato será impulsionado para: <strong style="color:var(--yellow)">${padroesMercado[px].label}</strong>.`, `I heard it directly in the boardroom. The exact state will be pushed to: <strong style="color:var(--yellow)">${padroesMercado[px].label}</strong>.`, `Lo escuché directamente en la sala de juntas. El estado exacto será impulsado a: <strong style="color:var(--yellow)">${padroesMercado[px].label}</strong>.`);
      } else {
          const dur = padroesMercado[px].duracaoMax;
          info = t(`Tenho os documentos completos. O mercado entrará em <strong style="color:var(--yellow)">${padroesMercado[px].label}</strong> e a diretoria vai segurar isso por <strong style="color:var(--pink)">${dur} dias</strong>.`, `I have the complete documents. The market will enter <strong style="color:var(--yellow)">${padroesMercado[px].label}</strong> and the board will hold it for <strong style="color:var(--pink)">${dur} days</strong>.`, `Tengo los documentos completos. El mercado entrará en <strong style="color:var(--yellow)">${padroesMercado[px].label}</strong> y la directiva lo sostendrá por <strong style="color:var(--pink)">${dur} días</strong>.`);
      }
      acao.intelDemonio = info;

      document.getElementById('intelResultado').innerHTML = `<strong style="color:var(--pink)">${t('Informação Privilegiada', 'Privileged Information', 'Información Privilegiada')} (${ticker}):</strong><br><br>${info}`;
      processarReacaoWaifu({tag: t('INTEL', 'INTEL', 'INTEL'), msg: t('Informação é poder puro. Use com crueldade.', 'Information is pure power. Use it cruelly.', 'La información es poder puro. Úsala con crueldad.'), corClass: 'tag-sys'});
  }
}

// ==============================================
// SISTEMA DE TÍTULOS (RENDA FIXA)
// ==============================================
export function comprarTitulo(id, minVal, rendimento, ciclos) {
  tocar(sfxClick);
  const multGood = getGoodMultiplier(estado);
  const rendimentoEfetivo = getRendimentoTituloAjustado(estado, rendimento * multGood);
  const minValEfetivo = getMinValTituloAjustado(estado, minVal);
  const valFace = parseInt(document.getElementById(`inputTit_${id}`).value);
  if (!valFace || valFace < minValEfetivo) return adicionarNoticia(t('ERRO', 'ERROR', 'ERROR'), t(`Valor mínimo para o pacto é $${minValEfetivo}.`, `Minimum value for the pact is $${minValEfetivo}.`, `El valor mínimo para el pacto es $${minValEfetivo}.`), 'tag-down');
  if (estado.saldo < valFace) return adicionarNoticia(t('ERRO', 'ERROR', 'ERROR'), t('Caixa insuficiente para o título.', 'Insufficient cash for the pact.', 'Efectivo insuficiente para el pacto.'), 'tag-down');
  
  estado.saldo -= valFace;
  estado.saldo = +estado.saldo.toFixed(2);
  if(!estado.titulos) estado.titulos = [];
  
  estado.titulos.push({
    tipo: id,
    valorInvestido: valFace, 
    cicloCompra: estado.quinzena, // 'ciclos' is the duration in cycles
    cicloResgate: estado.quinzena + ciclos,
    rendimento: rendimentoEfetivo
  });
  
  addKarma(10);
  adicionarNoticia(t('TÍTULO', 'BOND', 'PACTO'), t(`Contrato: R$${valFace} alocado em ${id}. Retorna/abate +${(rendimentoEfetivo*100).toFixed(1)}%.`, `Contract: $${valFace} allocated in ${id}. Returns/deducts +${(rendimentoEfetivo*100).toFixed(1)}%.`, `Contrato: $${valFace} asignado en ${id}. Retorna/deduce +${(rendimentoEfetivo*100).toFixed(1)}%.`), 'tag-up');
  processarReacaoWaifu({tag: t('TÍTULO', 'BOND', 'PACTO'), msg: t('Dinheiro seguro no limbo. Ele volta maior... se estivermos vivos.', "Money safe in limbo. It comes back bigger... if we're still alive.", 'Dinero seguro en el limbo. Vuelve más grande... si seguimos vivos.'), corClass: 'tag-lavender'});
  fecharTitulos();
}

// ==============================================
// RANK DE CICLO E META DINÂMICA
// ==============================================
// Chamada assim que um ciclo é dado como sobrevivido (Pedágio quitado, com
// ou sem perdão do Gato). Calcula quanto % o Peso da Alma passou da Meta,
// concede as recompensas do Rank correspondente (dinheiro, pactos grátis,
// pontos de sinergia bônus) e guarda o desempenho pra alimentar o teto de
// crescimento da Meta do próximo ciclo em avancarQuinzena().
//
// `aoContinuar` é chamado quando o jogador fecha o card visual do Rank
// (ui.js#mostrarRankCiclo) clicando em CONTINUAR — é isso que dispara o
// próximo passo do ciclo (julgamento de traders ou loja), no lugar do
// setTimeout fixo que existia antes de o card existir.
function processarRankDeCiclo(patrimonioFinal, metaFinal, aoContinuar) {
  const desempenhoPct = metaFinal > 0 ? Math.max(0, ((patrimonioFinal - metaFinal) / metaFinal) * 100) : 0;
  const rank = getRankCiclo(desempenhoPct);

  estado.desempenhoUltimoCiclo = desempenhoPct;
  // Âncora da próxima Meta (ver CURVA_META em data.js e avancarQuinzena).
  // Guardado AQUI, no instante do julgamento, e não lido lá na frente: entre
  // este ponto e o cálculo da Meta o jogador ainda passa pela Loja, e o
  // "Caixa Dois da Yumi" pode encher o bolso dele. Ancorar no valor pós-Loja
  // faria o presente da Yumi inflar a própria cobrança — o prêmio se anularia
  // sozinho. Também alinha com o multiplayer, que ancora no mesmo momento.
  estado.patrimonioJulgamento = patrimonioFinal;
  estado.rankUltimoCiclo = rank.letra;
  estado.historicoRanksRun.push({ quinzena: estado.quinzena, letra: rank.letra, desempenhoPct });
  const indiceAtual = RANKS_CICLO.findIndex(r => r.letra === rank.letra);
  const indiceMelhor = RANKS_CICLO.findIndex(r => r.letra === estado.melhorRankRun);
  if (indiceAtual > indiceMelhor) estado.melhorRankRun = rank.letra;

  const recompensas = [];

  // Reforça o alinhamento que o jogador já está seguindo, em vez de dar
  // dinheiro — recompensa de Rank alto não deve inflar patrimônio (isso
  // criava um ciclo: Rank alto -> mais dinheiro -> facilita passar a
  // PRÓXIMA Meta por ainda mais -> primeiros ciclos ficavam fáceis demais).
  if (rank.karmaBonus > 0) {
    const direcao = estado.karma > 0 ? 1 : estado.karma < 0 ? -1 : 0;
    if (direcao !== 0) {
      addKarma(direcao * rank.karmaBonus);
      recompensas.push(t(`${direcao > 0 ? '+' : '-'}${rank.karmaBonus} Karma`, `${direcao > 0 ? '+' : '-'}${rank.karmaBonus} Karma`, `${direcao > 0 ? '+' : '-'}${rank.karmaBonus} Karma`));
    }
  }

  if (rank.upgradesGratis > 0) {
    for (let i = 0; i < rank.upgradesGratis; i++) {
      const disponiveis = upgradesData.filter(u => !estado.upgrades.includes(u.id));
      if (disponiveis.length === 0) break;
      const up = disponiveis[Math.floor(Math.random() * disponiveis.length)];
      estado.upgrades.push(up.id);
      recompensas.push(t(`Pacto grátis: ${up.nome}`, `Free Pact: ${up.nome}`, `Pacto gratis: ${up.nome}`));
    }
    calcularSinergias(); //NOSONAR
  }

  if (rank.bonusSinergia > 0) {
    const tagsPossuidas = Object.entries(estado.contagemSinergias || {}).filter(([, qtd]) => qtd > 0);
    if (tagsPossuidas.length > 0) {
      tagsPossuidas.sort((a, b) => b[1] - a[1]);
      const tagAlvo = tagsPossuidas[0][0];
      estado.bonusSinergias[tagAlvo] = (estado.bonusSinergias[tagAlvo] || 0) + rank.bonusSinergia;
      calcularSinergias(); //NOSONAR
      const nomeSinergia = sinergiasData[tagAlvo]?.nome || tagAlvo;
      recompensas.push(t(`+${rank.bonusSinergia} pontos de ${nomeSinergia}`, `+${rank.bonusSinergia} ${nomeSinergia} points`, `+${rank.bonusSinergia} puntos de ${nomeSinergia}`));
    }
  }

  // Prévia da próxima Meta. Agora mostra o VALOR estimado, não uma % — desde
  // que a curva passou a ancorar no patrimônio (CURVA_META em data.js), a
  // porcentagem sozinha não diz nada ao jogador: ele precisa saber contra
  // qual número vai competir. É estimativa porque o sorteio ainda varia em
  // torno da média (e as reduções de Karma/pactos entram depois).
  const metaPrevista = Math.round(patrimonioFinal * (1 + CURVA_META.MEDIA / 100));
  const msgRecompensas = recompensas.length > 0 ? recompensas.join(' · ') : t('Nenhuma recompensa extra desta vez.', 'No extra reward this time.', 'Ninguna recompensa extra esta vez.', '这次没有额外奖励。');
  adicionarNoticia(
    `RANK ${rank.letra}`,
    t(
      `${rank.desc} Você passou ${desempenhoPct.toFixed(1)}% da Meta. ${msgRecompensas} (próxima Meta deve girar perto de $${metaPrevista})`,
      `${rank.desc} You exceeded the Goal by ${desempenhoPct.toFixed(1)}%. ${msgRecompensas} (next Goal should land near $${metaPrevista})`,
      `${rank.desc} Superaste la Meta en ${desempenhoPct.toFixed(1)}%. ${msgRecompensas} (la próxima Meta debería rondar los $${metaPrevista})`,
      `${rank.desc} 你超出目标 ${desempenhoPct.toFixed(1)}%。${msgRecompensas}（下个周期的目标大约在 $${metaPrevista}）`
    ),
    'tag-mint'
  );

  aoContinuarRankCiclo = aoContinuar || null;
  mostrarRankCiclo(rank, desempenhoPct, recompensas, metaPrevista);
}

// Guarda o "próximo passo" do ciclo enquanto o card de Rank está na tela —
// só existe entre processarRankDeCiclo() e o clique em CONTINUAR.
let aoContinuarRankCiclo = null;

// Nome usado no Ranking Global (item 3). Pergunta uma única vez (via
// prompt nativo, sem exigir nenhuma tela nova) e guarda em appState.meta,
// que já é persistido pelo salvarMeta() existente.
function getNomeJogador() {
  const meta = getAppState().meta;
  if (!meta.nomeJogador) {
    let escolhido = '';
    try {
      escolhido = prompt(t('Como os Credores devem te chamar no Ranking Global? (deixe em branco pra ficar anônimo)', 'What should the Creditors call you on the Global Ranking? (leave blank to stay anonymous)', '¿Cómo deben llamarte los Acreedores en el Ranking Global? (deja en blanco para quedar anónimo)')) || '';
    } catch { /* ambiente sem prompt() disponível — segue anônimo */ }
    meta.nomeJogador = escolhido.trim().slice(0, 30) || t('Condenado Anônimo', 'Anonymous Condemned', 'Condenado Anónimo');
    getAppState().salvarMeta();
  }
  return meta.nomeJogador;
}

// Condições das Missões de Reencarnação: o que desbloqueia cada personagem
// (fora o Mortal Comum, já disponível de cara). Cada uma empurra o jogador
// pra um jeito de jogar diferente do "padrão seguro" — não é sorte de Karma
// na hora da morte como era antes, é um objetivo concreto perseguível em
// qualquer run, com ou sem esse personagem selecionado. Os contadores que
// elas leem (crimesContratadosRun, operacoesRealizadasRun,
// maiorSequenciaQuedaRun, saldoMinimoRun) são zerados a cada Nova Vida e
// acumulados ao longo da run em reiniciarJogo/contratarCrime/comprar/vender/
// avancarDia; historicoRanksRun já existe desde o card de Rank de ciclo.
const condicoesMissaoAlma = {
  // Capivara: o prêmio do Caminho da Conformidade (extra/Lore.docx §4) —
  // "sobreviveu pagando auditorias, operando sem subornos e aceitando o
  // sofrimento das margens baixas". Obediência com resistência, sem exigir
  // Karma alto: o brilho moral é o território do Unicórnio, aqui o que
  // conta é aguentar o tédio sem recorrer ao Sindicato uma única vez.
  // (Antes exigia contratar 3 crimes, o oposto exato do que a bíblia diz
  // que a capivara significa.)
  capivara: (estado) => (estado.crimesContratadosRun || 0) === 0 && (estado.historicoRanksRun || []).length >= 5,
  // Mosca do Vazio: comprometer-se de verdade com o Karma sombrio.
  mosca: (estado) => (estado.karma || 0) <= -60,
  // Peixe Dourado: memória de 3 segundos = comércio compulsivo, não cauteloso.
  peixe: (estado) => (estado.operacoesRealizadasRun || 0) >= 25,
  // Pombo de Praça: resiliência de calçada, aguentar uma queda de verdade.
  pombo: (estado) => (estado.maiorSequenciaQuedaRun || 0) >= 3,
  // Barata Nuclear: sobreviver quase falido, no fio da navalha financeiro.
  barata: (estado) => (estado.saldoMinimoRun ?? Infinity) < 20,
  // Gato Preto: sorte por um triz — bater o Pedágio com Rank F, 2 vezes.
  gato: (estado) => (estado.historicoRanksRun || []).filter(h => h.letra === 'F').length >= 2,
  // Leprechaun: aposte na sorte — recorra a Súplicas Divinas de verdade, e bastante.
  leprechaun: (estado) => (estado.suplicasFeitasRun || 0) >= 8,
  // Unicórnio: pureza de verdade — Karma bem alto, sem sujar as mãos no Sindicato.
  unicornio: (estado) => (estado.karma || 0) >= 70 && (estado.crimesContratadosRun || 0) === 0,
  // Cebola: chore, mas sobreviva — leve uma Auditoria (Suspeita a 100%) e continue de pé.
  cebola: (estado) => estado.sofreuAuditoriaRun === true,
  // Sabugueiro: proteção que se prove — 5 ciclos seguidos sem nenhuma suspensão na carteira.
  sabugueiro: (estado) => (estado.ciclosSemSuspensaoSeguidos || 0) >= 5,
  // Bambu: paciência — sobreviva aos 3 primeiros ciclos sem nunca escolher um Pacto na Loja.
  bambu: (estado) => !estado.missaoBambuQuebrada && (estado.historicoRanksRun || []).length >= 3,
  // Robô: equilíbrio mecânico — termine a run com Karma praticamente neutro.
  robo: (estado) => Math.abs(estado.karma || 0) <= 5,
};

// Checa as Missões de Reencarnação acima e desbloqueia quem já mereceu.
// Retorna a lista de personagens recém-desbloqueados nesta chamada (usada
// pelas telas de fim de run pra exibir "NOVA REENCARNAÇÃO").
function processarMissoesDeAlma() {
  const appState = getAppState();
  const novasAlmas = [];
  Object.keys(condicoesMissaoAlma).forEach(id => {
    if (!appState.meta.desbloqueados.includes(id) && condicoesMissaoAlma[id](estado)) {
      appState.meta.desbloqueados.push(id);
      novasAlmas.push(personagensData[id]);
    }
  });
  if (novasAlmas.length > 0) appState.salvarMeta();
  novasAlmas.forEach(p => {
    adicionarNoticia(t('REENCARNAÇÃO', 'REINCARNATION', 'REENCARNACIÓN'), t(`✨ Nova reencarnação desbloqueada: ${p.icone} ${p.nome}`, `✨ New reincarnation unlocked: ${p.icone} ${p.nome}`, `✨ Nueva reencarnación desbloqueada: ${p.icone} ${p.nome}`), 'tag-lavender');
  });
  return novasAlmas;
}

// Atualiza os recordes/conquistas persistentes (chave 'recordes', separada
// do save da run) com o resultado desta run, e checa as Missões de
// Reencarnação (desbloqueio de personagem). `pat` é o Peso da Alma final e
// `venceu` indica se as 10 quinzenas foram completadas. Roda tanto no
// Game Over quanto na Vitória — diferente do sistema antigo, que só
// desbloqueava personagem na morte.
function atualizarRecordesEConquistas(pat, venceu) {
  if (!estado) return { novasAlmas: [] };
  // Trapaças desativam recordes/conquistas/missões nesta run (já avisado no menu de trapaças).
  if (estado.cheatsAtivos?.runCorrompida) return { novasAlmas: [] };

  const novasAlmas = processarMissoesDeAlma();

  const r = { ...RECORDES_PADRAO, ...loadJson('recordes', {}) };
  r.conquistas = { ...(r.conquistas || {}) };

  r.partidasJogadas++;
  if (venceu) r.vitorias++;
  r.melhorPatrimonio = Math.max(r.melhorPatrimonio || 0, pat);
  r.maisCiclosSobrevividos = Math.max(r.maisCiclosSobrevividos || 0, venceu ? estado.quinzena : estado.quinzena - 1);
  r.karmaMaisAlto = Math.max(r.karmaMaisAlto || 0, estado.karma || 0);
  r.karmaMaisBaixo = Math.min(r.karmaMaisBaixo || 0, estado.karma || 0);
  if (estado.melhorRankRun) {
    const indiceRun = RANKS_CICLO.findIndex(x => x.letra === estado.melhorRankRun);
    const indiceRecorde = RANKS_CICLO.findIndex(x => x.letra === r.melhorRankGeral);
    if (indiceRun > indiceRecorde) r.melhorRankGeral = estado.melhorRankRun;
  }

  const totalAlmas = Object.keys(personagensData).length;
  const condicoes = {
    primeiro_pacto: () => r.partidasJogadas >= 1,
    sobrevivente: () => r.maisCiclosSobrevividos >= 5,
    veterano: () => r.maisCiclosSobrevividos >= 8,
    lenda_das_trevas: () => venceu,
    primeiro_milhar: () => pat >= 1000,
    magnata_abismo: () => pat >= 5000,
    avatar_luz: () => (estado.karma || 0) >= 90,
    filho_abismo: () => (estado.karma || 0) <= -90,
    colecionador_pactos: () => (estado.upgrades || []).length >= 8,
    colecionador_almas: () => (getAppState().meta.desbloqueados || []).length >= totalAlmas,
  };

  const novasConquistas = [];
  CONQUISTAS_DATA.forEach(c => {
    if (!r.conquistas[c.id] && condicoes[c.id]?.()) {
      r.conquistas[c.id] = true;
      novasConquistas.push(c);
    }
  });

  saveJson('recordes', r);
  novasConquistas.forEach(c => {
    adicionarNoticia(t('CONQUISTA', 'ACHIEVEMENT', 'LOGRO'), t(`🏆 Conquista desbloqueada: ${c.nome}`, `🏆 Achievement unlocked: ${c.nome}`, `🏆 Logro desbloqueado: ${c.nome}`), 'tag-mint');
  });

  concederFavoresCasaYumi();

  // Ranking Global (item 3) — só pra quem TERMINOU o jogo (10 quinzenas
  // sobrevividas), não qualquer run encerrada. Um Game Over no Ciclo 2 não
  // deveria poder competir por posição no ranking dos que venceram de
  // verdade. Continua opcional: se leaderboardConfig.js não foi preenchido,
  // nem perguntamos o nome (getNomeJogador() usa prompt(), não faz sentido
  // incomodar quem nunca vai usar essa tela).
  if (venceu && leaderboardConfigurado()) {
    enviarResultado({
      nome: getNomeJogador(),
      patrimonio: pat,
      rank: estado.melhorRankRun,
      quinzena: estado.quinzena,
      personagem: estado.personagem,
    });
  }

  return { novasAlmas };
}

// ==============================================
// A CASA DA YUMI (progressão meta entre runs — Favores, itens permanentes,
// mimos consumíveis). Ver CASA_YUMI_PADRAO/CASA_YUMI_ITENS/MIMOS_YUMI em
// data.js pro catálogo e o "porquê" da moeda separada de Almas Livres.
// ==============================================

// SEMPRE usar isto pra ler o estado da Casa, nunca `{...CASA_YUMI_PADRAO,
// ...loadJson(...)}` direto: CASA_YUMI_PADRAO é uma constante de módulo, e
// `itensComprados`/`mimosDados` nela são um array/objeto — um spread raso
// copia a REFERÊNCIA, não o conteúdo. Se `loadJson` cair no fallback `{}`
// (primeira vez, ou uma falha de gravação), qualquer `.push`/mutação
// subsequente mutaria o próprio CASA_YUMI_PADRAO em memória pro resto da
// sessão. Clonar cada campo aninhado aqui elimina esse risco de vez.
export function carregarCasaYumi() {
  const salvo = loadJson('casaYumi', {});
  return {
    moedas: salvo.moedas ?? CASA_YUMI_PADRAO.moedas,
    afeto: salvo.afeto ?? CASA_YUMI_PADRAO.afeto,
    itensComprados: [...(salvo.itensComprados || CASA_YUMI_PADRAO.itensComprados)],
    mimosDados: { ...(salvo.mimosDados || CASA_YUMI_PADRAO.mimosDados) },
    revelacoes: [...(salvo.revelacoes || CASA_YUMI_PADRAO.revelacoes)],
  };
}

// Favores só são concedidos aqui, chamada de dentro de
// atualizarRecordesEConquistas (mesmo guard de `runCorrompida`, mesmo
// choque único de "a run terminou" pra vitória E Game Over). Ciclos já
// batidos antes de uma morte continuam valendo — não é "tudo ou nada".
function concederFavoresCasaYumi() {
  const historico = estado.historicoRanksRun || [];
  const favoresGanhos = historico.reduce((soma, h) => {
    const rank = RANKS_CICLO.find(x => x.letra === h.letra);
    return soma + (rank?.moedasCasa || 0);
  }, 0);
  if (favoresGanhos <= 0) return;

  const casa = carregarCasaYumi();
  casa.moedas += favoresGanhos;
  saveJson('casaYumi', casa);
  adicionarNoticia(t('CASA DA YUMI', "YUMI'S HOUSE", 'CASA DE YUMI'), t(`+${favoresGanhos} Favores pra Casa da Yumi (ciclos batidos nesta run).`, `+${favoresGanhos} Favors for Yumi's House (cycles cleared this run).`, `+${favoresGanhos} Favores para la Casa de Yumi (ciclos superados en esta partida).`), 'tag-pink');
}

// Compra única e permanente — sem efeito de jogo, só passa a aparecer na
// Casa pra sempre.
export function comprarItemCasaYumi(id) {
  const item = CASA_YUMI_ITENS.find(i => i.id === id);
  if (!item) return { erro: t('Item desconhecido.', 'Unknown item.', 'Artículo desconocido.') };

  const casa = carregarCasaYumi();
  if (casa.itensComprados.includes(id)) return { erro: t('Você já tem esse item.', 'You already own this item.', 'Ya tienes este artículo.') };
  if (casa.moedas < item.custo) return { erro: t('Favores insuficientes.', 'Not enough Favors.', 'Favores insuficientes.') };

  casa.moedas -= item.custo;
  casa.itensComprados.push(id);
  saveJson('casaYumi', casa);
  tocar(sfxLucro);
  return { ok: true, casa };
}
window.comprarItemCasaYumi = comprarItemCasaYumi;

// Presente consumível — pode repetir quantas vezes o jogador pagar. Nunca
// aparece na Casa depois (diferente dos itens permanentes); só soma Afeto
// e devolve a fala de reação (ui.js mostra como se fosse a própria Yumi
// respondendo, sem precisar do resto do motor de diálogo pra isso).
export function darMimoYumi(id) {
  const mimo = MIMOS_YUMI.find(m => m.id === id);
  if (!mimo) return { erro: t('Mimo desconhecido.', 'Unknown gift.', 'Mimo desconocido.') };

  const casa = carregarCasaYumi();
  if (casa.moedas < mimo.custo) return { erro: t('Favores insuficientes.', 'Not enough Favors.', 'Favores insuficientes.') };

  casa.moedas -= mimo.custo;
  casa.afeto += mimo.afeto;
  casa.mimosDados[id] = (casa.mimosDados[id] || 0) + 1;
  saveJson('casaYumi', casa);
  tocar(sfxLucro);
  return { ok: true, casa, reacao: mimo.reacao };
}
window.darMimoYumi = darMimoYumi;

// ==============================================
// RESUMO FINAL DA RUN (feedback de encerramento)
// ==============================================
// Usado tanto no Game Over quanto na Vitória. O "feedback" narrativo é
// calibrado pelo RANK MÉDIO de todos os ciclos batidos (historicoRanksRun),
// não só o melhor pico isolado — assim uma run consistente é lida como
// melhor do que uma run que teve um SSS de sorte e o resto em F.
function construirResumoRun(pat, venceu, novasAlmas = []) {
  const historico = estado.historicoRanksRun || [];
  const ciclosBatidos = historico.length;

  let indiceMedio = 0;
  if (ciclosBatidos > 0) {
    const somaIndices = historico.reduce((soma, h) => {
      const i = RANKS_CICLO.findIndex(r => r.letra === h.letra);
      return soma + Math.max(0, i);
    }, 0);
    indiceMedio = Math.round(somaIndices / ciclosBatidos);
  }
  const rankMedio = RANKS_CICLO[Math.min(indiceMedio, RANKS_CICLO.length - 1)];
  const rankMelhor = RANKS_CICLO.find(r => r.letra === estado.melhorRankRun) || RANKS_CICLO[0];

  const FEEDBACK_TIERS = [
    { max: 1, msg: t('Você sobreviveu no fio da navalha do início ao fim. Nem os Credores gastaram tinta anotando seu nome.', 'You survived on a knife\'s edge from start to finish. The Creditors didn\'t even bother writing your name down.', 'Sobreviviste al filo de la navaja de principio a fin. Los Acreedores ni gastaron tinta anotando tu nombre.') },
    { max: 3, msg: t('Desempenho mediano. Ninguém vai contar histórias sobre você, mas também ninguém vai rir.', 'Middling performance. No one will tell stories about you, but no one will laugh either.', 'Desempeño mediocre. Nadie contará historias sobre ti, pero tampoco nadie se reirá.') },
    { max: 5, msg: t('Sólido. Você começou a incomodar os outros operadores do Mercado das Almas.', 'Solid. You started bothering the other operators in the Soul Market.', 'Sólido. Empezaste a incomodar a los otros operadores del Mercado de las Almas.') },
    { max: 7, msg: t('Excelente. O abismo comenta sobre você nos corredores do Purgatório.', 'Excellent. The abyss talks about you in the corridors of Purgatory.', 'Excelente. El abismo habla de ti en los pasillos del Purgatorio.') },
    { max: Infinity, msg: t('Lendário. Isso deveria ser ilegal em pelo menos três planos de existência.', 'Legendary. This should be illegal in at least three planes of existence.', 'Legendario. Esto debería ser ilegal en al menos tres planos de existencia.') },
  ];
  const feedback = (FEEDBACK_TIERS.find(f => indiceMedio <= f.max) || FEEDBACK_TIERS[0]).msg;

  const linhaResultado = venceu
    ? t('Você pagou os dez Pedágios e saiu vivo. Raro.', 'You paid all ten Tolls and walked out alive. Rare.', 'Pagaste los diez Peajes y saliste con vida. Algo raro.')
    : t(`Parou no Ciclo ${estado.quinzena} de 10.`, `Stopped at Cycle ${estado.quinzena} of 10.`, `Te detuviste en el Ciclo ${estado.quinzena} de 10.`);

  const linhasRank = ciclosBatidos > 0 ? `
      <div class="portfolio-row"><span class="label font-pixel">${t('Melhor Rank de Ciclo', 'Best Cycle Rank', 'Mejor Rango de Ciclo')}</span><span class="value" style="color:${rankMelhor.cor}">${rankMelhor.letra}</span></div>
      <div class="portfolio-row"><span class="label font-pixel">${t('Rank Médio da Run', 'Run Average Rank', 'Rango Promedio de la Partida')}</span><span class="value" style="color:${rankMedio.cor}">${rankMedio.letra}</span></div>` : '';

  const blocoNovasAlmas = novasAlmas.length > 0 ? `
    <div class="resumo-almas">
      ${novasAlmas.map(p => `<div class="item">✨ ${t('NOVA REENCARNAÇÃO', 'NEW REINCARNATION', 'NUEVA REENCARNACIÓN')}: ${p.icone} ${p.nome}</div>`).join('')}
    </div>` : '';

  // Final narrativo (Vitória E Game Over): o Karma final decide o destino
  // da reencarnação — não o personagem escolhido, nem se a run terminou
  // bem ou mal (ver extra/Lore.docx §4, FINAIS_VITORIA/FINAIS_DERROTA em
  // data.js — mesmos destinos finais nos dois casos, só muda o tom de
  // "graduou" pra "foi forçado"). O desempenho médio de Rank na run
  // escolhe o "sabor" (dominou até cair vs. nunca teve fôlego), e o
  // personagem atual entra só como uma linha de assinatura.
  const tabelaFinal = venceu ? FINAIS_VITORIA : FINAIS_DERROTA;
  const faixa = getFaixaKarmaFinal(estado.karma);
  const final = tabelaFinal[faixa];
  const dominou = indiceMedio >= 5; // Rank médio A (índice 5) ou melhor
  const texto = dominou ? final.dominou : final.raspou;
  const personagem = personagensData[estado.personagem];
  const nomePersonagem = personagem ? `${personagem.icone} ${personagem.nome}` : t('Alma Anônima', 'Anonymous Soul', 'Alma Anónima');
  const blocoFinalNarrativo = `
    <div class="final-narrativo${venceu ? '' : ' derrota'}">
      <div class="final-narrativo-titulo font-pixel">${final.titulo}</div>
      <p class="final-narrativo-texto">${texto}</p>
      <p class="final-narrativo-assinatura">— ${nomePersonagem}, ${t('Karma final', 'Final Karma', 'Karma final')} ${estado.karma > 0 ? '+' : ''}${estado.karma || 0}</p>
    </div>`;

  return `${blocoFinalNarrativo}
    <div class="resumo-run">
      <p class="resumo-feedback">${linhaResultado} ${feedback}</p>
      <div class="portfolio-row"><span class="label font-pixel">${t('Ciclos Batidos', 'Cycles Cleared', 'Ciclos Superados')}</span><span class="value">${ciclosBatidos} / 10</span></div>
      <div class="portfolio-row"><span class="label font-pixel">${t('Peso da Alma Final', 'Final Soul Weight', 'Peso del Alma Final')}</span><span class="value" style="color:var(--cyan)">$${pat.toFixed(2)}</span></div>${linhasRank}
      <div class="portfolio-row"><span class="label font-pixel">${t('Karma Final', 'Final Karma', 'Karma Final')}</span><span class="value" style="color:${(estado.karma || 0) >= 0 ? 'var(--mint)' : 'var(--blood-light)'}">${(estado.karma || 0) > 0 ? '+' : ''}${estado.karma || 0}</span></div>
    </div>${blocoNovasAlmas}
  `;
}

function mostrarGameOver(pat) {
    tocar(sfxTerror, 0.7);
    pauseBGM();
    document.getElementById('gameOverMsg').textContent = t(`Massa Espiritual Bruta: $${pat.toFixed(2)}. O Pedágio exigia $${estado.meta}.`, `Raw Spiritual Mass: $${pat.toFixed(2)}. The Toll required $${estado.meta}.`, `Masa Espiritual Bruta: $${pat.toFixed(2)}. El Peaje exigía $${estado.meta}.`);

    // Missões de Reencarnação (desbloqueio de personagem) e Conquistas rodam
    // juntas aqui dentro — inclusive na Vitória (ver avancarQuinzena), o que
    // corrige o antigo desbloqueio que só existia no Game Over.
    const { novasAlmas } = atualizarRecordesEConquistas(pat, false);

    const resumoEl = document.getElementById('resumoRunGameOver');
    if (resumoEl) resumoEl.innerHTML = construirResumoRun(pat, false, novasAlmas);

    document.getElementById('overlayGameOver').classList.remove('hidden');
    processarReacaoWaifu({tag: t('ADEUS', 'FAREWELL', 'ADIÓS'), msg: WAIFU_FALAS.game_over[getAlinhamentoYumi()][Math.floor(Math.random()*3)], corClass: 'tag-down'});
}

window.comprar = comprar;
window.vender = vender;
window.venderTudo = venderTudo;
window.setarMax = setarMax;
window.atualizarQtd = atualizarQtd;
window.calcularSinergias = calcularSinergias;
window.getAlinhamentoYumi = getAlinhamentoYumi;
window.fecharTelefone = fecharTelefone; 
window.executarLigacao = executarLigacao; 
window.escolherPresente = escolherPresente; // O método comprarUpgrade foi alterado para escolherPresente
window.reiniciarJogo = reiniciarJogo;
window.abrirEspiao = abrirEspiao;
window.fecharEspiao = fecharEspiao;
window.atualizarPainelEspiao = atualizarPainelEspiao;
window.toggleSeguro = toggleSeguro;
window.interagirComYumi = interagirComYumi;
window.abrirIntel = abrirIntel;
window.consultarAnjo = consultarAnjo;
window.consultarDemonio = consultarDemonio;
window.fecharIntel = fecharIntel;
window.atualizarSliderDemonio = atualizarSliderDemonio;
window.abrirTitulos = abrirTitulos;
window.fecharTitulos = fecharTitulos;
window.verificarTradersFimCiclo = verificarTradersFimCiclo;
window.exibirProximoJulgamento = exibirProximoJulgamento;
window.processarJulgamento = processarJulgamento;
window.continuarAposRankCiclo = function() {
  tocar(sfxClick);
  document.getElementById('overlayRankCiclo')?.classList.add('hidden');
  const cb = aoContinuarRankCiclo;
  aoContinuarRankCiclo = null;
  if (cb) cb();
};
window.abrirGlossario = function() { document.getElementById('overlayGlossario').classList.remove('hidden'); tocar(sfxClick); };
window.fecharGlossario = function() { document.getElementById('overlayGlossario').classList.add('hidden'); tocar(sfxClick); };
window.abrirRecordes = abrirRecordes;
window.fecharRecordes = function() { document.getElementById('overlayRecordes').classList.add('hidden'); tocar(sfxClick); };
window.abrirConquistas = abrirConquistas;
window.fecharConquistas = function() { document.getElementById('overlayConquistas').classList.add('hidden'); tocar(sfxClick); };
window.abrirCasaYumi = abrirCasaYumi;
window.fecharCasaYumi = function() { document.getElementById('overlayCasaYumi').classList.add('hidden'); tocar(sfxClick); };

window.atualizarBrilho = function(val) { document.documentElement.style.setProperty('--app-brightness', val / 100); };
window.atualizarVolume = atualizarVolume;
window.toggleCRT = function(checked) { const crt = document.getElementById('crtOverlay'); if(crt) crt.style.display = checked ? 'block' : 'none'; };
window.toggleCandlesticks = function(checked) { getAppState().config.candlesticks = checked; getAppState().salvarConfig(); };
window.toggleReduzirMovimento = function(checked) {
  getAppState().config.reduzirMovimento = checked;
  getAppState().salvarConfig();
  document.body.classList.toggle('reduced-motion', checked);
};
window.abrirPause = function() { tocar(sfxClick); document.getElementById('overlayPause').classList.remove('hidden'); };
window.fecharPause = function() { tocar(sfxClick); document.getElementById('overlayPause').classList.add('hidden'); };
// "Configurações" é aberto de dois lugares: do menu principal (btnConfig,
// antes de qualquer jogo existir) e do menu de Pausa (mid-game). Só faz
// sentido reabrir overlayPause ao fechar se foi ELE quem estava visível
// antes — senão (veio do menu principal) fecharOpcoes() reabria o menu de
// Pausa por cima do menu principal, mesmo sem partida em andamento.
let opcoesAbertasViaPause = false;
window.abrirOpcoes = function() {
  tocar(sfxClick);
  const overlayPauseEl = document.getElementById('overlayPause');
  opcoesAbertasViaPause = !overlayPauseEl.classList.contains('hidden');
  overlayPauseEl.classList.add('hidden');
  document.getElementById('overlayOpcoes').classList.remove('hidden');
  const cb = document.getElementById('toggleCandlesticks'); if(cb) cb.checked = getAppState().config.candlesticks;
  const cbMov = document.getElementById('toggleReduzirMovimento'); if(cbMov) cbMov.checked = !!getAppState().config.reduzirMovimento;
  const nomeInput = document.getElementById('nomeJogadorInput'); if(nomeInput) nomeInput.value = getAppState().meta.nomeJogador || '';
};
// Deixa o jogador escolher/trocar a qualquer momento o nome usado no Ranking
// Global (item 3) — antes só dava pra definir via prompt() nativo, uma única
// vez, na hora de enviar o primeiro resultado (getNomeJogador, mais abaixo).
// Guarda a mesma chave (meta.nomeJogador) que aquele fluxo já usa, então os
// dois continuam compatíveis entre si.
window.atualizarNomeJogador = function(valor) {
  getAppState().meta.nomeJogador = String(valor || '').trim().slice(0, 30);
  getAppState().salvarMeta();
};
window.fecharOpcoes = function() {
  tocar(sfxClick);
  document.getElementById('overlayOpcoes').classList.add('hidden');
  if (opcoesAbertasViaPause) document.getElementById('overlayPause').classList.remove('hidden');
};
window.salvarJogoMenu = function() { salvarJogo(); window.fecharPause(); };
window.sairJogoMenu = function() { sairJogo(); window.fecharPause(); };
window.abrirIntroNarrativa = abrirIntroNarrativa;
window.abrirCheats = function() { tocar(sfxClick); document.getElementById('overlayCheats').classList.remove('hidden'); document.getElementById('cheatDinheiro').checked = getAppState().cheats.dinheiro; document.getElementById('cheatEnergia').checked = getAppState().cheats.energia; document.getElementById('cheatDesbloqueio').checked = getAppState().cheats.tudo; };
window.fecharCheats = function() { tocar(sfxClick); document.getElementById('overlayCheats').classList.add('hidden'); };
window.toggleCheat = function(tipo, status) { const appState = getAppState(); appState.cheats.dinheiro = document.getElementById('cheatDinheiro').checked; appState.cheats.energia = document.getElementById('cheatEnergia').checked; appState.cheats.tudo = document.getElementById('cheatDesbloqueio').checked; if (status) { appState.cheats.runCorrompida = true; if(estado && estado.cheatsAtivos) estado.cheatsAtivos.runCorrompida = true; adicionarNoticia(t('TRAPAÇA', 'CHEAT', 'TRAMPA'), t('Protocolo corrompido! Conquistas bloqueadas.', 'Protocol corrupted! Achievements locked.', '¡Protocolo corrompido! Logros bloqueados.'), 'tag-down'); } };
window.atualizarProjecaoTitulo = atualizarProjecaoTitulo;
window.mudarIdioma = function(lang) {
  getAppState().config.lang = lang;
  getAppState().salvarConfig();
  location.reload();
};
window.abrirDetalhes = abrirDetalhes;
window.fecharDetalhes = fecharDetalhes;
window.rerollQuirk = rerollQuirk;
window.toggleTutorial = function(checked) {
  getAppState().meta.tutorialConcluido = !checked;
  getAppState().salvarMeta();
  adicionarNoticia(t('SISTEMA', 'SYSTEM', 'SISTEMA'), checked ? t('Tutorial reativado para a próxima run.', 'Tutorial re-enabled for the next run.', 'Tutorial reactivado para la próxima partida.') : t('Tutorial desativado.', 'Tutorial disabled.', 'Tutorial desactivado.'), 'tag-sys');
};
window.contratarCrime = contratarCrime;

// ==============================================
// INICIALIZAÇÃO E MENU PRINCIPAL
// ==============================================
window.abrirSelecaoAlma = abrirSelecaoAlma;
window.selecionarAlma = selecionarAlma;
window.fecharSelecaoAlma = fecharSelecaoAlma;
window.confirmarReencarnacao = confirmarReencarnacao;
window.comprarTitulo = comprarTitulo;

export function confirmarReencarnacao() {
  document.getElementById('overlaySelecaoAlma').classList.add('hidden');
  document.getElementById('app').style.display = 'flex';
  if (!getAudioState().audioAtivo) window.atualizarVolume(30);
  reiniciarJogo();
  if (newsInterval) clearInterval(newsInterval);
  newsInterval = setInterval(window.atualizarTickerNoticias, 4000);
  setupYumiHelpListeners();
}

function carregarJogo() {
  const saveMemory = loadJson('save');
  
  if (!saveMemory) { //NOSONAR
    alert(t('Nenhum pacto anterior encontrado nas profundezas. Inicie um Novo Pacto.', 'No previous pact found in the depths. Start a New Pact.', 'No se encontró ningún pacto anterior en las profundidades. Inicia un Nuevo Pacto.'));
    return;
  }

  try {
    const estadoMigrado = migrarEstado(saveMemory);
    const erros = validarEstado(estadoMigrado);
    if (erros.length > 0) {
      console.warn('Save inválido:', erros);
      alert(t('Seu save foi corrompido. O abismo fez uma auditoria e o descartou.', 'Your save was corrupted. The abyss audited and discarded it.', 'Tu partida guardada se corrompió. El abismo hizo una auditoría y la descartó.'));
      removeSave('save');
      return;
    }

    const estadoReativo = criarEstadoReativo(estadoMigrado);
    setEstado(estadoReativo);
    estado = getEstado();

    if (!estado.contagemSinergias) estado.contagemSinergias = {};
    calcularSinergias();

    aplicarIdiomaNaInterface();
    // Troca de tela
    document.getElementById('mainMenu').style.display = 'none';
    document.getElementById('app').style.display = 'flex';
    
    if (!getAudioState().audioAtivo && getAudioState().volumeMestre > 0) setAudioAtivo(true);
    tocarMusicaGameplay();

    fecharOverlays();
    document.getElementById('newsLog').innerHTML = ''; // Limpa o terminal
    if (window.filtroLogAtual) window.filtrarLog(null);
    emit('news:add', { tag: t('SISTEMA', 'SYSTEM', 'SISTEMA'), msg: t('Os cristais da memória responderam. Seu sofrimento retorna exatamente de onde parou.', 'The memory crystals responded. Your suffering resumes exactly where it left off.', 'Los cristales de la memoria respondieron. Tu sufrimiento continúa exactamente donde lo dejaste.'), corClass: TAGS.SYS });
    
    if (newsInterval) clearInterval(newsInterval);
    newsInterval = setInterval(window.atualizarTickerNoticias, 4000);

    processarReacaoWaifu(); // Atualiza a emoção da Waifu
    scheduleRender(); // Monta os cards com os valores carregados
    setupYumiHelpListeners();
  } catch (e) {
    alert(t('Seus registros foram corrompidos por entidades desconhecidas.', 'Your records have been corrupted by unknown entities.', 'Tus registros fueron corrompidos por entidades desconocidas.'));
  }
}

window.carregarJogo = carregarJogo;
window.emDesenvolvimento = emDesenvolvimento;

function sairJogo() {
  tocar(sfxClick);
  document.getElementById('app').style.display = 'none';
  document.getElementById('mainMenu').style.display = 'flex';
  if (newsInterval) clearInterval(newsInterval);
  tocarMusicaMenu();
}

// Núcleo compartilhado do salvamento manual e do autosave. `silencioso: true`
// evita poluir o log de notícias a cada save automático.
function persistirEstado(silencioso = false) {
  if (!estado) return false;
  try {
    if (validarEstado(estado).length === 0) {
      saveJson('save', estado);
      if (!silencioso) emit('news:add', { tag: t('SISTEMA', 'SYSTEM', 'SISTEMA'), msg: t('Sua miséria foi encrustada na pedra do abismo com sucesso.', 'Your misery has been successfully etched into the stone of the abyss.', 'Tu miseria fue grabada con éxito en la piedra del abismo.'), corClass: 'tag-sys' });
      return true;
    }
    if (!silencioso) emit('news:add', { tag: t('ERRO', 'ERROR', 'ERROR'), msg: t('Estado do jogo inválido. Salvamento abortado para evitar corrupção.', 'Invalid game state. Save aborted to prevent corruption.', 'Estado del juego inválido. Guardado abortado para evitar corrupción.'), corClass: 'tag-down' });
    return false;
  } catch (e) {
    if (!silencioso) emit('news:add', { tag: t('ERRO', 'ERROR', 'ERROR'), msg: t('Os anjos apagaram os registros! O selo de memória falhou miseravelmente.', 'The angels erased the records! The memory seal failed miserably.', '¡Los ángeles borraron los registros! El sello de memoria falló miserablemente.'), corClass: 'tag-down' });
    console.error('Falha ao salvar:', e);
    return false;
  }
}

function salvarJogo() {
  tocar(sfxClick);
  persistirEstado(false);
}

// Autosave: silencioso a cada rotação, com um aviso discreto só na virada de
// ciclo (mais raro, então não satura o log de notícias do dia a dia).
function autoSalvar(avisar = false) {
  const ok = persistirEstado(true);
  if (ok && avisar) {
    emit('news:add', { tag: 'AUTOSAVE', msg: t('💾 Progresso salvo automaticamente.', '💾 Progress auto-saved.', '💾 Progreso guardado automáticamente.'), corClass: 'tag-sys' });
  }
}

// ==============================================
// EXPORTAR / IMPORTAR SAVE (backup local em arquivo)
// ==============================================
function exportarSave() {
  tocar(sfxClick);
  if (estado) persistirEstado(true); // sincroniza o save antes de exportar
  const dados = loadJson('save');
  if (!dados) {
    emit('news:add', { tag: t('ERRO', 'ERROR', 'ERROR'), msg: t('Nada para exportar ainda. Salve o jogo primeiro.', 'Nothing to export yet. Save the game first.', 'Nada que exportar todavía. Guarda el juego primero.'), corClass: 'tag-down' });
    return;
  }
  try {
    const blob = new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wallstreet-rogues-save-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    emit('news:add', { tag: t('SISTEMA', 'SYSTEM', 'SISTEMA'), msg: t('Memória exportada para um arquivo local.', 'Memory exported to a local file.', 'Memoria exportada a un archivo local.'), corClass: 'tag-sys' });
  } catch (err) {
    console.error('Falha ao exportar save:', err);
    emit('news:add', { tag: t('ERRO', 'ERROR', 'ERROR'), msg: t('Não foi possível exportar a memória.', 'Could not export the memory.', 'No se pudo exportar la memoria.'), corClass: 'tag-down' });
  }
}

function importarSaveArquivo(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const dados = JSON.parse(e.target.result);
      const migrado = migrarEstado(dados);
      const erros = validarEstado(migrado);
      if (erros.length > 0) {
        alert(t('Arquivo de save inválido ou corrompido.', 'Invalid or corrupted save file.', 'Archivo de partida guardada inválido o corrompido.'));
        return;
      }
      saveJson('save', migrado);
      alert(t('Memória importada com sucesso! Use "CARREGAR JOGO" para continuar.', 'Memory imported successfully! Use "LOAD GAME" to continue.', '¡Memoria importada con éxito! Usa "CARGAR PARTIDA" para continuar.'));
    } catch (err) {
      console.error('Falha ao importar save:', err);
      alert(t('Não foi possível ler esse arquivo como um save válido.', 'Could not read this file as a valid save.', 'No se pudo leer este archivo como una partida guardada válida.'));
    }
  };
  reader.readAsText(file);
}
window.exportarSave = exportarSave;

function emDesenvolvimento() {
  alert(t('Os demônios ainda estão construindo essa funcionalidade...', 'The demons are still building this feature...', 'Los demonios todavía están construyendo esta función...'));
}

function setupEventListeners() {
  // Listeners de Jogo
  on('news:add', (payload) => adicionarNoticia(payload.tag, payload.msg, payload.corClass));
  on('yumi:react', (payload) => processarReacaoWaifu(payload));
  on('sfx:play', (payload) => tocar(payload.sfx, payload.volume));
  on('karma:add', addKarma);
  on('tutorial:next_step', checarEtapaTutorial);

  // Listeners de UI (DOM)
  const addClickListener = (id, handler) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', handler);
  };

  // Navegadores bloqueiam play() de áudio sem um gesto real do jogador —
  // este listener liga a música do menu no primeiro clique em QUALQUER
  // botão dentro de #mainMenu. `capture: true` faz ele disparar ANTES do
  // clique chegar no botão em si (fase de captura acontece antes da fase
  // "no alvo"), então mesmo clicar direto em "CARREGAR JOGO" já liga o
  // áudio a tempo — carregarJogo() troca pra faixa de gameplay logo depois.
  const mainMenuEl = document.getElementById('mainMenu');
  if (mainMenuEl) {
    mainMenuEl.addEventListener('click', iniciarAudioSeNecessario, { capture: true, once: true });
  }

  // Menu Principal
  addClickListener('btnIniciar', () => abrirIntroNarrativa());
  addClickListener('btnCarregar', carregarJogo);
  addClickListener('btnGlossario', window.abrirGlossario);
  addClickListener('btnConfig', window.abrirOpcoes);
  addClickListener('btnRecordes', () => abrirRecordes());
  addClickListener('btnConquistas', () => abrirConquistas());
  addClickListener('btnCasaYumi', () => abrirCasaYumi());
  // Botões de idioma (#langButtonsMenu / #langButtonsOpcoes) são desenhados
  // dinamicamente por renderizarBotoesIdioma() (ui.js), a partir de
  // LANGUAGES (data.js), já com seu próprio onclick — nada pra ligar aqui.

  // Interface Principal
  addClickListener('btnAvancar', avancarDia);
  addClickListener('btnAbrirTelefone', () => abrirTelefone());
  addClickListener('btnEspionarTraders', () => abrirEspiao());
  addClickListener('btnAbrirIntel', () => abrirIntel());
  addClickListener('btnAbrirTitulos', () => abrirTitulos());
  addClickListener('btnSindicatoSidebar', () => window.abrirSindicato());
  addClickListener('btnVenderTudo', () => window.venderTudo());
  addClickListener('waifuImg', () => window.interagirComYumi());

  // Importar save de arquivo (input file escondido, disparado por um botão)
  const inputImportar = document.getElementById('inputImportarSave');
  if (inputImportar) {
    inputImportar.addEventListener('change', (e) => {
      const file = e.target.files[0];
      importarSaveArquivo(file);
      e.target.value = ''; // Permite selecionar o mesmo arquivo de novo depois
    });
  }
}

// ==============================================
// INICIALIZAÇÃO
// ==============================================
setupEventListeners();
aplicarIdiomaNaInterface(); // Traduz o menu principal ao carregar
iniciarPreload();           // Só então some a tela de carregamento (ver preloader.js)
