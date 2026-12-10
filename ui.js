import { t, LANG, LANGUAGES, upgradesData, padroesMercado, sinergiasData, TITULOS_CONFIG, personagensData, SINDICATO_CRIMES, MILAGRES_DATA, QUIRKS, driftData, noticiasPositivas, noticiasNegativas, RECORDES_PADRAO, CONQUISTAS_DATA, RANKS_CICLO, SPRITES_ENTIDADES, SPRITES_PERSONAGENS, SPRITE_CREDOR, CASA_YUMI_ITENS, MIMOS_YUMI, CURVA_META, AFETO_TIERS_YUMI, getTierAfeto, CONFIANCA_YUMI_INICIAL, PEDIDOS_YUMI, QUIRKS_YUMI, REVELACOES_YUMI, COR_MAP } from './data.js';
import { tocar, sfxClick, sfxLucro, sfxTerror, getAudioState, atualizarVolume } from './audio.js';
import { getEstado, getAppState } from './state.js';
import { loadJson } from './storage.js';
import { emit } from './events.js';
import { calcularPatrimonio, getGoodMultiplier, getEvilMultiplier, calcularTravados, getMinValTituloAjustado, getRendimentoTituloAjustado, getSomaModificador } from './selectors.js';
import { avancarQuinzena, getCustoDinamico, getSuspeitaDinamica, contratarCrime, executarLigacao, escolherPresente, comprarTitulo, rerollQuirk, confirmarReencarnacao, checarEtapaTutorial, comprarItemCasaYumi, darMimoYumi, carregarCasaYumi, getAlinhamentoYumi } from './engine.js';

// Helper function to create elements more declaratively
function createElement(tag, options = {}, childrenArg = []) {
    const { id, classes, style, text, html, children: childrenOpt, listeners, ...attrs } = options; //NOSONAR
    const el = document.createElement(tag);
    if (id) el.id = id;
    if (classes) el.classList.add(...classes.split(' ').filter(c => c));
    if (style) Object.assign(el.style, style);
    if (text !== undefined) el.textContent = text;
    if (html !== undefined) el.innerHTML = html; // Use sparingly for mixed content
    
    const allChildren = [...(childrenOpt || []), ...childrenArg];
    if (allChildren.length > 0) {
        allChildren.forEach(child => child && el.appendChild(child));
    }
    if (listeners) Object.entries(listeners).forEach(([event, listener]) => el.addEventListener(event, listener));
    if (attrs) Object.entries(attrs).forEach(([key, value]) => el.setAttribute(key, value));
    return el;
}

export function byId(id) {
  const el = document.getElementById(id);
  if (!el) {
    console.warn(`Elemento #${id} não encontrado`);
    return null;
  }
  return el;
}

export function requireId(id) {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Elemento obrigatório #${id} não encontrado`);
  }
  return el;
}

export function aplicarIdiomaNaInterface() {
  const setTexto = (id, texto) => { const el = byId(id); if (el) el.textContent = texto; };

  document.documentElement.lang = { pt: 'pt-BR', zh: 'zh-CN' }[LANG] || LANG;
  document.title = t('WALLSTREET ROGUES ✞ Mercado das Almas', 'WALLSTREET ROGUES ✞ Soul Market', 'WALLSTREET ROGUES ✞ Mercado de las Almas', 'WALLSTREET ROGUES ✞ 灵魂市场');

  // Menu Principal
  setTexto('btnCarregar', t('💾 CARREGAR JOGO', '💾 LOAD GAME', '💾 CARGAR PARTIDA', '💾 读取游戏'));
  setTexto('btnGlossario', t('📖 GLOSSÁRIO', '📖 GLOSSARY', '📖 GLOSARIO', '📖 术语表'));
  setTexto('btnConfig', t('⚙️ CONFIGURAÇÕES', '⚙️ SETTINGS', '⚙️ CONFIGURACIÓN', '⚙️ 设置'));
  setTexto('btnRecordes', t('📊 RECORDES', '📊 RECORDS', '📊 RÉCORDS', '📊 纪录'));
  setTexto('btnConquistas', t('🏆 CONQUISTAS', '🏆 ACHIEVEMENTS', '🏆 LOGROS', '🏆 成就'));

  // Interface do Jogo
  setTexto('tickerBar', t('▶ VAZIO ABERTO ◀', '▶ VOID OPEN ◀', '▶ VACÍO ABIERTO ◀'));
  setTexto('btnAbrirTelefone', t('👼 SÚPLICA DIVINA', '👼 DIVINE SUPPLICATION', '👼 SÚPLICA DIVINA'));
  setTexto('btnEspionarTraders', t('👁️ SONDAR CONDENADOS', '👁️ PROBE CONDEMNED', '👁️ SONDEAR CONDENADOS'));
  setTexto('btnAbrirIntel', t('🔮 CLARIVIDÊNCIA (INTEL)', '🔮 CLAIRVOYANCE (INTEL)', '🔮 CLARIVIDENCIA (INTEL)'));
  setTexto('btnAbrirTitulos', t('📜 PACTOS DE DÍZIMO GARANTIDO', '📜 GUARANTEED TITHE PACTS', '📜 PACTOS DE DIEZMO GARANTIZADO'));
  setTexto('btnSindicatoSidebar', t('🕸️ ACESSAR SINDICATO', '🕸️ ACCESS SYNDICATE', '🕸️ ACCEDER AL SINDICATO'));

  const labels = document.querySelectorAll('.stat-label');
  if (labels.length >= 7) {
    labels[0].innerHTML = t('🩸 Almas Livres', '🩸 Free Souls', '🩸 Almas Libres');
    labels[1].innerHTML = t('💀 Peso da Alma', '💀 Soul Weight', '💀 Peso del Alma');
    labels[2].innerHTML = t('🎯 Pedágio do Ceifador', '🎯 Reaper\'s Toll', '🎯 Peaje del Segador');
    labels[3].innerHTML = t('🕯️ Rotação / Julgamento', '🕯️ Rotation / Judgment', '🕯️ Rotación / Juicio');
    labels[4].innerHTML = t('⚡ Rituais de Permuta', '⚡ Exchange Rituals', '⚡ Rituales de Permuta');
    labels[5].innerHTML = t('🌑 Ciclo de Cobrança', '🌑 Billing Cycle', '🌑 Ciclo de Cobro');
    labels[6].innerHTML = t('⚖️ Carma', '⚖️ Karma', '⚖️ Karma');
  }
  
  // Resto da interface estática (index.html): cada elemento carrega sua
  // própria tradução via atributo data-i18n-<idioma>-* no HTML, em vez de
  // casar por trecho de texto (frágil — ex.: "ECOS DA SALA" do multiplayer
  // batendo num "includes('ecos')" genérico e virando "ecos do abismo" por
  // engano). Não roda em pt-BR — o texto original do HTML já está certo.
  //
  // Extensível de propósito: um idioma novo (ver LANGUAGES em data.js) só
  // precisa espelhar os atributos data-i18n-en-* como data-i18n-<code>-* no
  // HTML — nenhum código novo aqui. Elemento sem o atributo do idioma ativo
  // cai pro inglês (mesma lógica de fallback de t()); só fica em português
  // quem não tem nem um nem outro ainda.
  if (LANG !== 'pt') {
    const traduzirAtributo = (sufixo, aplicar) => {
      const atributoAtivo = `data-i18n-${LANG}${sufixo}`;
      const atributoFallback = `data-i18n-en${sufixo}`;
      document.querySelectorAll(`[${atributoAtivo}],[${atributoFallback}]`).forEach(el => {
        const valor = el.getAttribute(atributoAtivo) ?? el.getAttribute(atributoFallback);
        if (valor !== null) aplicar(el, valor);
      });
    };
    traduzirAtributo('', (el, v) => { el.textContent = v; });
    traduzirAtributo('-html', (el, v) => { el.innerHTML = v; });
    traduzirAtributo('-title', (el, v) => { el.title = v; });
    traduzirAtributo('-placeholder', (el, v) => { el.placeholder = v; });
    traduzirAtributo('-arialabel', (el, v) => { el.setAttribute('aria-label', v); });
    traduzirAtributo('-datatext', (el, v) => { el.setAttribute('data-text', v); });
  }

  renderizarBotoesIdioma();
}

// Botões de troca de idioma (menu principal + modal de Configurações): lidos
// de LANGUAGES (data.js) em vez de hardcoded no HTML, então adicionar um
// idioma novo em LANGUAGES já basta pra ele aparecer aqui — sem editar
// index.html. Os containers (#langButtonsMenu / #langButtonsOpcoes) ficam
// vazios no HTML; esta função é quem os preenche.
function renderizarBotoesIdioma() {
  ['langButtonsMenu', 'langButtonsOpcoes'].forEach(containerId => {
    const container = byId(containerId);
    if (!container) return;
    container.innerHTML = '';
    LANGUAGES.forEach(idioma => {
      const btn = document.createElement('button');
      btn.className = containerId === 'langButtonsMenu' ? 'btn-menu' : 'btn btn-shop full-btn';
      btn.style.flex = '1';
      if (idioma.code === LANG) btn.style.outline = '2px solid var(--cyan)';
      btn.textContent = containerId === 'langButtonsMenu'
        ? `${idioma.flag} ${idioma.code.toUpperCase()}`
        : `${idioma.flag} ${idioma.label.toUpperCase()}`;
      btn.onclick = () => window.mudarIdioma(idioma.code);
      container.appendChild(btn);
    });
  });
}

const COR_PADRAO = '#ffb3d9'; // último recurso: melhor uma cor errada que um throw
const cacheCorResolvida = new Map();

// Devolve SEMPRE um hex de 6 dígitos — é isso que permite os call sites
// concatenarem '55' pra ganhar alfa sem risco de produzir string inválida.
// Lê a variável do CSS em tempo de execução, então uma cor nova em data.js
// passa a funcionar sozinha, sem ninguém lembrar de atualizar tabela nenhuma.
export function resolverCorHex(valor) {
  if (typeof valor !== 'string' || !valor) return COR_PADRAO;
  const bruto = valor.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(bruto)) return bruto;
  if (cacheCorResolvida.has(bruto)) return cacheCorResolvida.get(bruto);

  let resolvida = COR_MAP[bruto];
  const nomeVar = /^var\(\s*(--[\w-]+)\s*\)$/.exec(bruto)?.[1];
  if (nomeVar) {
    // getComputedStyle pode devolver vazio se o CSS ainda não aplicou —
    // nesse caso o COR_MAP acima segura, e nada é cacheado errado.
    const doCss = getComputedStyle(document.documentElement).getPropertyValue(nomeVar).trim();
    if (/^#[0-9a-fA-F]{6}$/.test(doCss)) resolvida = doCss;
  }
  const final = /^#[0-9a-fA-F]{6}$/.test(resolvida || '') ? resolvida : COR_PADRAO;
  cacheCorResolvida.set(bruto, final);
  return final;
}

let yumiHelpTimeout;

const yumiHelpContent = {
    '#btnAbrirIntel': { title: t('Clarividência', 'Clairvoyance', 'Clarividencia'), text: t('Use para reduzir o chute. O Anjo é mais confiável. O Demônio é mais barato emocionalmente, mas mais perigoso, como toda péssima ideia.', 'Use to reduce guesswork. The Angel is more reliable. The Demon is emotionally cheaper, but more dangerous, like any bad idea.', 'Úsalo para reducir la adivinanza. El Ángel es más confiable. El Demonio es emocionalmente más barato, pero más peligroso, como toda mala idea.') },
    '#btnSindicatoSidebar': { title: t('Sindicato', 'Syndicate', 'Sindicato'), text: t('Manipula o mercado de forma suja. Pode salvar uma run ou chamar a Auditoria Divina para arrancar sua pele fiscal.', 'Manipulates the market dirtily. Can save a run or call the Divine Audit to rip off your fiscal skin.', 'Manipula el mercado de forma sucia. Puede salvar una partida o atraer la Auditoría Divina para arrancarte el pellejo fiscal.') },
    '#btnAbrirTitulos': { title: t('Pactos de Dízimo', 'Tithe Pacts', 'Pactos de Diezmo'), text: t('Renda fixa do abismo. Você trava Almas Livres agora para receber mais depois. Chato, porém útil.', 'Fixed income from the abyss. You lock Free Souls now to receive more later. Boring, but useful.', 'Renta fija del abismo. Bloqueas Almas Libres ahora para recibir más después. Aburrido, pero útil.') },
    '#btnAbrirTelefone': { title: t('Súplica Divina', 'Divine Supplication', 'Súplica Divina'), text: t('Pede ajuda aos Arcanjos. Quanto mais luminoso seu Carma, maior a chance de ser ouvido.', 'Asks the Archangels for help. The more luminous your Karma, the greater the chance of being heard.', 'Pide ayuda a los Arcángeles. Cuanto más luminoso tu Karma, mayor la probabilidad de ser escuchado.') },
    '#btnAvancar': { title: t('Avançar Rotação', 'Advance Rotation', 'Avanzar Rotación'), text: t('Passa um dia. Preços mudam, eventos acontecem e suas escolhas começam a cobrar juros.', 'A day passes. Prices change, events happen, and your choices start to charge interest.', 'Pasa un día. Los precios cambian, ocurren eventos y tus decisiones empiezan a cobrar intereses.') },
    '#cardMeta': { title: t('Pedágio do Ceifador', 'Reaper\'s Toll', 'Peaje del Segador'), text: t('Meta do ciclo. Se seu Peso da Alma não passar daqui até o julgamento, sua run termina de forma constrangedora.', 'Cycle goal. If your Soul Weight doesn\'t surpass this by judgment, your run ends embarrassingly.', 'Meta del ciclo. Si tu Peso del Alma no supera esto para el juicio, tu partida termina de forma vergonzosa.') },
    '#cardKarma': { title: t('Carma', 'Karma', 'Karma'), text: t('Não mede bondade. Mede alinhamento. Abismo melhora manipulação. Luz melhora proteção. Cinza melhora flexibilidade.', 'Doesn\'t measure goodness. Measures alignment. Abyss improves manipulation. Light improves protection. Gray improves flexibility.', 'No mide bondad. Mide alineación. Abismo mejora la manipulación. Luz mejora la protección. Gris mejora la flexibilidad.') },
    '#painelTraders': { title: t('Mesa dos Condenados', 'Table of the Condemned', 'Mesa de los Condenados'), text: t('Seus rivais. Eles também estão tentando sobreviver. Espione-os para entender suas estratégias ou apenas para rir da desgraça alheia.', 'Your rivals. They are also trying to survive. Spy on them to understand their strategies or just to laugh at their misfortune.', 'Tus rivales. Ellos también intentan sobrevivir. Espíalos para entender sus estrategias o solo para reírte de su desgracia.') },
    '.col-main .portfolio-wrap': { title: t('Relicário', 'Reliquary', 'Relicario'), text: t('Seu portfólio. Mostra as entidades que você possui e o valor delas. É o espelho da sua ganância (ou desespero).', 'Your portfolio. Shows the entities you own and their value. It\'s the mirror of your greed (or despair).', 'Tu cartera. Muestra las entidades que posees y su valor. Es el espejo de tu codicia (o desesperación).') },
    'comprar': { title: t('Invocar', 'Summon', 'Invocar'), text: t('Compra vínculo com uma entidade. Se a compra for relevante, pode criar uma Tese de Mercado.', 'Buys a bond with an entity. If the purchase is relevant, it can create a Market Thesis.', 'Compra un vínculo con una entidad. Si la compra es relevante, puede crear una Tesis de Mercado.') },
    'vender': { title: t('Banir', 'Banish', 'Desterrar'), text: t('Vende sua posição. Às vezes é lucro. Às vezes é admitir que você errou com estilo.', 'Sells your position. Sometimes it\'s profit. Sometimes it\'s admitting you were wrong with style.', 'Vende tu posición. A veces es ganancia. A veces es admitir que te equivocaste con estilo.') },
    'tese': { title: t('Tese de Mercado', 'Market Thesis', 'Tesis de Mercado'), text: t('Sua convicção sobre o futuro de uma entidade. Se o mercado for contra você, sua tese pode defendê-lo... ou não.', 'Your conviction about an entity\'s future. If the market goes against you, your thesis might defend you... or not.', 'Tu convicción sobre el futuro de una entidad. Si el mercado va en tu contra, tu tesis puede defenderte... o no.') }
};

const introSteps = [
  {
    title: '',
    text: t('Você morreu.<br>Infelizmente, sua dívida não.', 'You died.<br>Unfortunately, your debt did not.', 'Moriste.<br>Lamentablemente, tu deuda no.'),
    button: t('AVANÇAR', 'CONTINUE', 'CONTINUAR')
  },
  {
    title: '',
    text: t('Os Credores recusaram sua alma como pagamento.<br>Então ofereceram um contrato: sobreviva ao Mercado das Almas.', 'The Creditors refused your soul as payment.<br>So they offered a contract: survive the Soul Market.', 'Los Acreedores rechazaron tu alma como pago.<br>Así que ofrecieron un contrato: sobrevive al Mercado de las Almas.'),
    button: t('AVANÇAR', 'CONTINUE', 'CONTINUAR')
  },
  {
    title: '',
    text: t('Compre entidades instáveis, avance rotações, venda antes de ser devorado e bata o Pedágio do Ceifador antes do julgamento.', 'Buy unstable entities, advance rotations, sell before being devoured, and beat the Reaper\'s Toll before judgment.', 'Compra entidades inestables, avanza rotaciones, vende antes de ser devorado y supera el Peaje del Segador antes del juicio.'),
    button: t('AVANÇAR', 'CONTINUE', 'CONTINUAR')
  },
  {
    title: '',
    text: t('Yumi, sua corretora, vai tentar impedir que você morra de forma financeiramente constrangedora.<br>Ela falha bastante. Principalmente por sua culpa.', 'Yumi, your broker, will try to prevent you from dying in a financially embarrassing way.<br>She fails a lot. Mostly because of you.', 'Yumi, tu corredora, intentará evitar que mueras de forma financieramente vergonzosa.<br>Falla bastante. Sobre todo por tu culpa.'),
    button: t('ASSINAR COM SANGUE', 'SIGN IN BLOOD', 'FIRMAR CON SANGRE')
  }
];

const howToSurviveContent = {
  title: t('COMO SOBREVIVER AO PRIMEIRO CICLO', 'HOW TO SURVIVE THE FIRST CYCLE', 'CÓMO SOBREVIVIR AL PRIMER CICLO'),
  text: `
    <ul style="list-style: none; padding: 0;">
      <li style="margin-bottom: 8px;">${t('Compre entidades com suas <strong>Almas Livres</strong>.', 'Buy entities with your <strong>Free Souls</strong>.', 'Compra entidades con tus <strong>Almas Libres</strong>.')}</li>
      <li style="margin-bottom: 8px;">${t('Avance rotações para o mercado se mover.', 'Advance rotations for the market to move.', 'Avanza rotaciones para que el mercado se mueva.')}</li>
      <li style="margin-bottom: 8px;">${t('Venda com lucro ou segure se acreditar na sua tese.', 'Sell for a profit or hold if you believe in your thesis.', 'Vende con ganancia o mantén si crees en tu tesis.')}</li>
      <li style="margin-bottom: 8px;">${t('Seu <strong>Peso da Alma</strong> precisa superar o <strong>Pedágio do Ceifador</strong>.', 'Your <strong>Soul Weight</strong> must overcome the <strong>Reaper\'s Toll</strong>.', 'Tu <strong>Peso del Alma</strong> debe superar el <strong>Peaje del Segador</strong>.')}</li>
      <li style="margin-bottom: 8px;">${t('Use Intel, Sindicato, Títulos e Súplica quando entender o risco.', 'Use Intel, Syndicate, Pacts, and Supplication when you understand the risk.', 'Usa Intel, Sindicato, Pactos y Súplica cuando entiendas el riesgo.')}</li>
      <li style="margin-bottom: 8px;">${t('<strong>Carma</strong> não é bondade. É alinhamento de gameplay: Abismo, Cinza ou Luz.', '<strong>Karma</strong> is not goodness. It is gameplay alignment: Abyss, Gray, or Light.', '<strong>Karma</strong> no es bondad. Es alineación de juego: Abismo, Gris o Luz.')}</li>
    </ul>
  `,
  button: t('ENTRAR NO PURGATÓRIO', 'ENTER PURGATORY', 'ENTRAR AL PURGATORIO')
};

let introStep = 0;

export function abrirIntroNarrativa(force = false) {
  // If forcing review from pause menu, go straight to narrative
  if (force) { //NOSONAR
    tocar(sfxClick);
    introStep = 0;
    document.getElementById('mainMenu').style.display = 'none';
    document.getElementById('overlayIntro').classList.remove('hidden');
    renderizarEtapaIntro();
    return;
  }

  const appState = getAppState();
  // If player has already chosen a mode, go straight to character selection.
  if (appState.meta.modoInicial && appState.meta.introVista) {
    abrirSelecaoAlma();
    return;
  }
  
  // Otherwise, show the intro overlay.
  tocar(sfxClick);
  document.getElementById('mainMenu').style.display = 'none';
  document.getElementById('overlayIntro').classList.remove('hidden');

  // If no initial mode is chosen, show that screen.
  if (appState.meta.modoInicial === null) {
    renderizarEscolhaModo();
  } else { // Mode is chosen, but intro wasn't seen (e.g., reloaded page). Show narrative.
    introStep = 0;
    renderizarEtapaIntro();
  }
}

window.removerDestaques = function() {
  document.querySelectorAll('.tutorial-highlight').forEach(el => {
    el.classList.remove('tutorial-highlight');
  });
}
window.adicionarDestaque = function(selector) {
  document.querySelectorAll(selector).forEach(el => {
    el.classList.add('tutorial-highlight');
  });
}

export function mostrarAjudaYumi(anchorEl, contentKey) {
    clearTimeout(yumiHelpTimeout);
    const popover = byId('yumiHelpPopover');
    if (!popover || !anchorEl) return;

    const helpImg = byId('yumiHelpImg');
    const helpTitle = popover.querySelector('.yumi-help-title');
    const helpText = document.getElementById('yumiHelpText');
    if (!helpTitle || !helpText) return;

    const waifuImg = document.getElementById('waifuImg');

    const content = yumiHelpContent[contentKey];
    if (!content) {
        esconderAjudaYumi();
        return;
    }

    helpTitle.textContent = content.title;
    helpText.textContent = content.text;
    
    if (waifuImg && helpImg) {
        helpImg.src = waifuImg.src;
    }

    popover.classList.remove('hidden');
    
    const rect = anchorEl.getBoundingClientRect();
    const popoverRect = popover.getBoundingClientRect();
    
    let top = rect.bottom + 8;
    let left = rect.left;

    if (left + popoverRect.width > window.innerWidth - 10) {
        left = rect.right - popoverRect.width;
    }
    if (top + popoverRect.height > window.innerHeight - 10) {
        top = rect.top - popoverRect.height - 8;
    }

    popover.style.top = `${Math.max(10, top)}px`;
    popover.style.left = `${Math.max(10, left)}px`;
}

export function esconderAjudaYumi() {
    clearTimeout(yumiHelpTimeout);
    yumiHelpTimeout = setTimeout(() => {
        const popover = byId('yumiHelpPopover');
        if (popover) popover.classList.add('hidden');
    }, 150);
}

// Roda `fn` isolada de todo o resto do render: se ela quebrar, o erro fica só
// registrado no console em vez de derrubar o jogo inteiro com a tela de erro
// fatal (que antes bastava um único painel com bug pra cobrir a tela toda).
function safeSection(label, fn) {
  try {
    fn();
  } catch (err) {
    console.error(`[renderizar] Falha na seção "${label}":`, err);
  }
}

export function renderizar() {
  const estado = getEstado();
  if (!estado) return;
  if (getAppState().cheats.dinheiro) { estado.saldo = 999999; }
  const pat = calcularPatrimonio(estado);

  safeSection('status-header', () => {
    const saldoEl = requireId('saldoVal');
    const saldoAnterior = parseFloat(saldoEl.textContent.replace('$', ''));
    if (estado.saldo > saldoAnterior) saldoEl.classList.add('flash-up');
    else if (estado.saldo < saldoAnterior) saldoEl.classList.add('flash-down');
    setTimeout(() => { saldoEl.classList.remove('flash-up', 'flash-down'); }, 500);
    saldoEl.textContent = `$${estado.saldo.toFixed(2)}`;

    requireId('patrimonioVal').textContent = `$${pat.toFixed(2)}`;
    requireId('metaVal').textContent = `$${estado.meta}`;
    requireId('diaVal').textContent = `${estado.dia} / ${estado.diasPorCiclo}`;
    requireId('opsVal').textContent = estado.opsRestantes;
    requireId('semanaVal').textContent = `Q${estado.quinzena}`;
    requireId('metaBar').style.width = Math.min(100, (pat/estado.meta)*100)+'%';
    requireId('cardOps').classList.toggle('danger', estado.opsRestantes === 0);
  });

  safeSection('upgrades-bar', () => {
    const sec = byId('upgradesSection');
    const bar = byId('upgradesBar');
    if (!sec || !bar) return;
    if(estado.upgrades && estado.upgrades.length > 0){
        sec.style.display='block';
        bar.innerHTML='';
        estado.upgrades.forEach(id => {
            const u = upgradesData.find(x => x.id === id);
            if (u) bar.innerHTML += `<div class="upgrade-chip">${u.efeito}</div>`;
        });
    } else {
        sec.style.display='none';
    }
  });

  safeSection('stock-grid', () => {
    const grid = requireId('stockGrid');
    grid.innerHTML = '';
    const ativas = estado.acoes.filter(a => a.ativa && !a.suspensa);

    ativas.forEach(a => {
      // Uma entidade com dado corrompido não deve impedir as outras de aparecer.
      try {
        grid.appendChild(criarCardAcao(a));
      } catch (err) {
        console.error(`[renderizar] Falha ao criar card de ${a?.ticker}:`, err);
      }
    });

    ativas.forEach(a => setTimeout(() => desenharSparkline(a), 0));
  });

  safeSection('painel-secundario', renderPainelSecundario);
  safeSection('portfolio', () => renderPortfolio(pat));
  safeSection('traders', renderizarTraders);
  safeSection('status-efeitos', renderizarStatusEfeitos);
  setTimeout(() => safeSection('grafico-patrimonio', desenharGraficoPatrimonio), 0);
  safeSection('karma', renderizarKarma);
  safeSection('drift', renderizarDriftAtivo);

  safeSection('botao-avancar', () => {
    const btn = document.getElementById('btnAvancar');
    if (btn) btn.textContent = estado.dia < estado.diasPorCiclo ? t(`▶ SOBREVIVER ROTAÇÃO ${estado.dia + 1}`, `▶ SURVIVE ROTATION ${estado.dia + 1}`, `▶ SOBREVIVIR ROTACIÓN ${estado.dia + 1}`) : t('⚑ ENCARAR OS CREDORES', '⚑ FACE THE CREDITORS', '⚑ ENFRENTAR A LOS ACREEDORES');
  });

  safeSection('sinergias', renderizarSinergias);
}

export function criarCardAcao(a) { // Refatorado para usar createElement
  const estado = getEstado();
  const d = a.historico.length > 1 ? a.preco - a.historico[a.historico.length-2] : 0; 
  const dPct = a.historico.length > 1 ? ((d/a.historico[a.historico.length-2])*100).toFixed(2) : '0.00';
  const dir = d > 0 ? 'up' : d < 0 ? 'down' : 'flat'; 
  const seta = d > 0 ? '▲' : d < 0 ? '▼' : '─'; 
  const qtd = estado.carteira[a.ticker] || 0; 
  const sOps = estado.opsRestantes <= 0; 
  const padrao = padroesMercado[a.estadoMercado] || {label:'', min: 0, max: 0, duracaoMax: 3};

  const pMin = padrao.min || 0;
  const pMax = padrao.max || 0;
  const vMin = (pMin * 100).toFixed(1);
  const vMax = (pMax * 100).toFixed(1);
  let varColor = 'var(--lavender)';
  let varText = `↕ ${vMin}% a +${vMax}% hoje`;
  
  if (pMin >= 0) {
    varColor = 'var(--mint)';
    varText = `↑ +${vMin}% a +${vMax}% hoje`;
  } else if (pMax <= 0) {
    varColor = 'var(--blood-light)';
    varText = `↓ ${vMin}% a ${vMax}% hoje`;
  }
  const dRestantes = Math.max(0, (padrao.duracaoMax || 3) - (a.diasNoEstado || 0));

  const diaBadge = estado.personagem === 'capivara' ? 10 : 9;

  const pm = estado.precoMedio[a.ticker] || 0;
  let plStr = '0.0';
  if (qtd > 0 && pm > 0) plStr = (((a.preco - pm) / pm) * 100).toFixed(1);
  const plClass = +plStr > 0 ? 'up-text' : +plStr < 0 ? 'down-text' : 'flat-text';
  const plSign = +plStr > 0 ? '+' : '';
  
  const pmDisplay = `$${pm.toFixed(2)}`;
  const pmStyle = '';
  const acDisplay = `${plSign}${plStr}%`;
  const acClass = plClass;
  const acStyle = '';

  let taxaBase = a.tipo === 'baixa' ? 0.005 : a.tipo === 'media' ? 0.01 : 0.02;
  let modDia = estado.dia <= 3 ? 0.5 : estado.dia <= 6 ? 1.0 : estado.dia <= 9 ? 1.5 : 2.5;
  let premioDiario = (qtd * a.preco) * taxaBase * modDia;
  if (estado.upgrades.includes('dividendos_plus')) premioDiario *= 0.7;
  premioDiario = Math.max(0, premioDiario * (1 + getSomaModificador(estado, 'premio_seguro_reducao')));

  const maxVar = padroesMercado[a.estadoMercado]?.max || 0;
  const rendEst = (qtd * a.preco * maxVar).toFixed(2);
  
  let segText = '';
  if (a.segurado) {
    const ganhoMedio = (qtd * a.preco * (pMin + pMax) / 2);
    let statusSeguro = premioDiario > ganhoMedio ? `<span style="color:var(--blood-light)">${t('(PREJUÍZO ESPERADO)', '(EXPECTED LOSS)', '(PÉRDIDA ESPERADA)')}</span>` : `<span style="color:var(--mint)">${t('(LUCRO ESPERADO)', '(EXPECTED PROFIT)', '(GANANCIA ESPERADA)')}</span>`;
    segText = `<div style="font-family:var(--font-vt); font-size:14px; text-align:center; margin-bottom:6px;">🛡️ ${t('Seguro:', 'Insurance:', 'Seguro:')} <span style="color:var(--blood-light)">-$${premioDiario.toFixed(2)}/${t('dia', 'day', 'día')}</span> | ${t('Ganho médio estimado:', 'Est. avg gain:', 'Ganancia media estimada:')} <span style="color:var(--mint)">+$${ganhoMedio.toFixed(2)}/${t('dia', 'day', 'día')}</span> <br> ${statusSeguro}</div>`;
  }

  const quirkData = QUIRKS[a.quirk];
  let sinergiaOlho = estado.contagemSinergias?.['olho_abismo'] || 0;

  // --- Element Creation ---

  const card = createElement('div', {
    id: `card-${a.ticker}`,
    classes: 'stock-card',
    style: { '--pulse-color': a.cor },
  });

  if (estado.dia >= diaBadge && a.ativa && !a.suspensa) {
    card.appendChild(createElement('div', { classes: 'badge-rotacao', text: t('⚠ ROTAÇÃO AMANHÃ', '⚠ ROTATION TOMORROW', '⚠ ROTACIÓN MAÑANA') }));
  }

  // Cabeçalho compacto: só ticker+nome, do lado do preço. A descrição e o
  // resto dos detalhes ficam num bloco separado, DEPOIS da sprite (quando
  // existir) — assim a sprite ganha uma faixa larga própria em vez de
  // espremer o texto numa coluna estreita (era isso que deixava o card
  // ilegível quando a imagem entrava na mesma coluna do texto).
  const headerLeft = createElement('div', {}, [
    createElement('div', { classes: 'stock-ticker font-pixel', style: { color: a.cor }, text: a.ticker }),
    createElement('div', { classes: 'stock-name', text: a.nome }),
  ]);

  const priceBlock = createElement('div', { classes: 'stock-price-block' }, [
      createElement('div', { classes: `stock-price ${dir}`, text: `$${a.preco.toFixed(2)}` }),
      createElement('div', { classes: `stock-delta ${dir}-text font-pixel`, text: `${seta} ${Math.abs(dPct)}%` }),
      createElement('div', { classes: 'stock-base-label', text: `lastro original $${a.precoBase.toFixed(2)}` }),
  ]);

  const detailsBlock = createElement('div', { classes: 'stock-details' }, [
    createElement('div', { classes: 'stock-desc', text: a.desc }),
    quirkData && createElement('div', {
        style: { fontSize: '9px', color: 'var(--peach)', marginTop: '3px', fontStyle: 'italic' },
        title: quirkData.desc,
        text: `✦ ${quirkData.nome}: ${quirkData.desc}`
    }),
    createElement('div', { classes: 'stock-state-label', style: { color: a.cor }, text: padrao.label }),
    (sinergiaOlho >= 6) && createElement('div', { style: { fontSize: '9px', color: 'var(--cyan)', marginTop: '2px' }, text: 'Futuro Inevitável: ' + padroesMercado[a.proximoEstado].label }),
    createElement('div', { style: { fontFamily: 'var(--font-vt)', fontSize: '14px', color: varColor, marginTop: '3px' }, text: varText }),
    createElement('div', { style: { fontFamily: 'var(--font-vt)', fontSize: '14px', color: 'var(--text-muted)', opacity: '0.8', marginTop: '1px' }, text: `${t('Estado muda em:', 'State changes in:', 'El estado cambia en:')} ${dRestantes} ${t('dias', 'days', 'días')}` }),
  ]);

  card.appendChild(createElement('div', { classes: 'stock-header' }, [headerLeft, priceBlock]));
  if (SPRITES_ENTIDADES[a.ticker]) {
    card.appendChild(createElement('img', {
      classes: 'stock-sprite-banner',
      src: SPRITES_ENTIDADES[a.ticker],
      alt: a.nome,
      style: { borderColor: a.cor },
      loading: 'lazy',
    }));
  }
  card.appendChild(detailsBlock);
  card.appendChild(createElement('canvas', { id: `spark-${a.ticker}`, classes: 'sparkline' }));

  const createPortfolioRow = (label, valueEl) => createElement('div', {}, [createElement('span', { text: label }), valueEl]);
  card.appendChild(createElement('div', { classes: 'stock-portfolio-grid font-pixel' }, [
      createPortfolioRow(`${t('Vínculos:', 'Bonds:', 'Vínculos:')}`, createElement('span', { text: qtd })),
      createPortfolioRow(`${t('Lastro:', 'Backing:', 'Respaldo:')}`, createElement('span', { style: pmStyle, text: pmDisplay })),
      createPortfolioRow(`${t('Peso:', 'Weight:', 'Peso:')}`, createElement('span', { text: `$${(qtd * a.preco).toFixed(2)}` })),
      createPortfolioRow(`${t('Destino:', 'Destiny:', 'Destino:')}`, createElement('span', { classes: acClass, style: acStyle, text: acDisplay })),
  ]));

  const tese = a.teseMercado;
  const teseValida = tese && tese.estadoInstancia === a.estadoInstancia && tese.direcao === 'alta';

  if (teseValida) {
    let teseText = '';
    let teseClasses = 'tese-badge';

    if (tese.usada) {
        teseText = `📌 ${t('TESE DEFENDIDA', 'THESIS DEFENDED', 'TESIS DEFENDIDA')}`;
        teseClasses += ' usada';
    } else if (tese.movimentosRestantes > 0) {
        teseText = `📌 ${t('TESE DE ALTA', 'BULL THESIS', 'TESIS ALCISTA')} — ${tese.chance * 100}% ${t('defesa', 'defense', 'defensa')}`;
        teseClasses += ' ativa';
    } else {
        teseText = `📌 ${t('TESE EXPIRADA', 'THESIS EXPIRED', 'TESIS EXPIRADA')}`;
        teseClasses += ' expirada';
    }

    card.appendChild(createElement('div', { 
        classes: teseClasses, 
        text: teseText,
        listeners: {
            mouseenter: (e) => mostrarAjudaYumi(e.target, 'tese'),
            mouseleave: esconderAjudaYumi,
            focus: (e) => mostrarAjudaYumi(e.target, 'tese'),
            blur: esconderAjudaYumi
        }
    }));
  }

  const btnSeguro = createElement('button', {
      classes: 'btn btn-primary',
      style: { padding: '5px', fontSize: '8px', marginTop: '5px', width: '100%', borderColor: 'var(--yellow)', color: 'var(--yellow)', borderStyle: 'dashed' },
      text: a.segurado ? t('✖ ROMPER SELO', '✖ BREAK SEAL', '✖ ROMPER SELLO') : t('🛡️ SELAR ENTIDADE', '🛡️ SEAL ENTITY', '🛡️ SELLAR ENTIDAD'),
      listeners: { click: () => window.toggleSeguro(a.ticker) }
  });
  if (qtd === 0) btnSeguro.disabled = true;

  card.appendChild(createElement('div', { classes: 'insurance-block' }, [
      segText && createElement('div', { html: segText }),
      createElement('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: '8px', color: 'var(--text-muted)', fontFamily: 'var(--font-pixel)' } }, [
          createElement('span', { text: `${t('Rend. est:', 'Est. yield:', 'Rend. est:')} $${rendEst}` }),
          createElement('span', { text: `${t('Custo:', 'Cost:', 'Costo:')} $${premioDiario.toFixed(2)}` })
      ]),
      btnSeguro
  ]));

  card.appendChild(createElement('div', {
      classes: a.disponivel < a.supplyTotal * 0.1 ? 'pulseRed' : '',
      style: { fontFamily: 'var(--font-vt)', fontSize: '14px', textAlign: 'center', marginBottom: '6px', color: a.disponivel < a.supplyTotal * 0.1 ? 'var(--blood-light)' : 'var(--text-muted)' },
      text: `${t('Disponível:', 'Available:', 'Disponible:')} ${a.disponivel} / ${a.supplyTotal}`
  }));

  if (estado.upgrades.includes('memoria_vacuo') && (a.intelAnjo || a.intelDemonio)) {
    card.appendChild(createElement('div', {
        style: { fontSize: '9px', color: 'var(--text-dim)', marginBottom: '4px', padding: '4px', background: 'rgba(0,0,0,0.3)', border: '1px dashed var(--border)', borderRadius: 'var(--radius)' },
        text: `👁️ ${t('Profecia Cravada:', 'Fixed Prophecy:', 'Profecía Fijada:')} ${a.intelAnjo ? t('[Sussurros Captados]', '[Captured Whispers]', '[Susurros Captados]') : t('[Suborno Abissal]', '[Abyssal Bribe]', '[Soborno Abisal]')}`
    }));
  }

  card.appendChild(createElement('div', { classes: 'qty-controls' }, [
      createElement('span', { classes: 'qty-label font-pixel', text: `${t('Qtd:', 'Qty:', 'Cant:')}` }),
      createElement('div', { classes: 'qty-btn-group' }, [
          createElement('button', { classes: 'btn-mini', text: t('MÁX I', 'MAX S', 'MÁX C'), listeners: { click: () => window.setarMax(a.ticker, 'compra') } }),
          createElement('button', { classes: 'btn-mini', text: t('MÁX B', 'MAX B', 'MÁX V'), listeners: { click: () => window.setarMax(a.ticker, 'venda') } })
      ])
  ]));

  const inputQtd = createElement('input', {
      type: 'number', id: `qtd-${a.ticker}`, classes: 'stock-qtd-input', value: a.qtdDesejada || 1, min: '1',
      // `estado` é um Proxy reativo (criarEstadoReativo): QUALQUER atribuição
      // nele agenda um re-render completo do grid (scheduleRender), que troca
      // este <input> por um nó novo. Em 'input' isso disparava a cada tecla —
      // no meio de apagar pra digitar outro número, o campo recriava e voltava
      // pro valor antigo antes do jogador terminar de digitar. 'change' só
      // dispara ao sair do campo (blur/Enter), então digitar fica livre; nada
      // depende de qtdDesejada em tempo real (comprar/vender leem o valor do
      // próprio input na hora do clique, não este campo do estado).
      listeners: { change: (e) => window.atualizarQtd(a.ticker, e.target.value) }
  });
  const btnComprar = createElement('button', {
      classes: 'btn btn-buy', text: t('▲ INV', '▲ SUM', '▲ INV'),
      listeners: { 
          click: () => window.comprar(a.ticker),
          mouseenter: (e) => mostrarAjudaYumi(e.target, 'comprar'),
          mouseleave: esconderAjudaYumi,
          focus: (e) => mostrarAjudaYumi(e.target, 'comprar'),
          blur: esconderAjudaYumi
      }
  });
  if (sOps || estado.saldo < a.preco) btnComprar.disabled = true;
  const btnVender = createElement('button', {
      classes: 'btn btn-sell', text: t('▼ BAN', '▼ BAN', '▼ DES'),
      listeners: { 
          click: () => window.vender(a.ticker),
          mouseenter: (e) => mostrarAjudaYumi(e.target, 'vender'),
          mouseleave: esconderAjudaYumi,
          focus: (e) => mostrarAjudaYumi(e.target, 'vender'),
          blur: esconderAjudaYumi
      }
  });
  if (sOps || qtd <= 0) btnVender.disabled = true;

  card.appendChild(createElement('div', { classes: 'stock-actions' }, [inputQtd, btnComprar, btnVender]));

  card.appendChild(createElement('button', {
      classes: 'btn btn-spy full-btn',
      style: { marginTop: '6px', fontSize: '8px', padding: '6px', borderStyle: 'dashed' },
      text: t('👁️ SONDAR ENTIDADE', '👁️ PROBE ENTITY', '👁️ SONDEAR ENTIDAD'),
      listeners: { click: () => abrirDetalhes(a.ticker) }
  }));

  return card;
}

export function renderPainelSecundario() {
  const estado = getEstado();
  let p = document.getElementById('painelSecundario');
  if(!p) return;
  let h = '';
  let sinergiaOlho = estado.contagemSinergias?.['olho_abismo'] || 0;
  const susp = estado.acoes.filter(a => a.suspensa);
  
  if(susp.length > 0) { 
      h += `<div class="section-title" style="margin-top:8px">${t('👁️ aprisionados no limbo (drenando o vácuo)', '👁️ imprisoned in limbo (draining the void)', '👁️ encarceladas en el limbo (drenando el vacío)')}</div>`;
      susp.forEach(a => { 
          const qtd = estado.carteira[a.ticker] || 0; 
          const dDia = qtd > 0 ? (qtd*a.preco*a.dividendoPct).toFixed(2) : '0.00'; 
          let visaoPerifericaHtml = '';
          if (sinergiaOlho >= 3) visaoPerifericaHtml = `<div style="font-size:9px; color:${a.cor}; margin-top:2px;">${padroesMercado[a.estadoMercado].label}</div>`;
          h += `<div id="card-sec-${a.ticker}" class="card-suspensa"><div><div class="suspensa-ticker" style="color:${a.cor}">${a.ticker} 🔒</div><div class="suspensa-motivo">${a.motivoSuspensao}</div>${visaoPerifericaHtml}</div><div style="text-align:right"><div class="suspensa-preco">$${a.preco.toFixed(2)}</div><div class="suspensa-div font-pixel">${t('DRENA', 'DRAIN', 'DRENA')}: $${dDia}/${t('dia', 'day', 'día')}</div></div></div>`;
      }); 
  }
  
  const inat = estado.acoes.filter(a => !a.ativa && !a.suspensa);
  if (inat.length > 0) { 
    h += `<div class="section-title" style="margin-top:8px">${t('💤 adormecidas no limbo (dízimo reduzido)', '💤 asleep in limbo (reduced tithe)', '💤 dormidas en el limbo (diezmo reducido)')}</div>`;
    inat.forEach(a => { 
      const qtd = estado.carteira[a.ticker] || 0;
      let divDiaHtml = '';
      let cardClass = 'card-inativa';
      if (qtd > 0) {
        let divDia = (qtd * a.preco * 0.004);
        if (estado.upgrades.includes('dividendos_plus')) divDia *= 2;
        divDiaHtml = `<div style="color:var(--yellow); font-size:9px; margin-top:2px;">💤 $${divDia.toFixed(2)}/dia</div>`;
        cardClass = 'card-inativa card-inativa-com-posse';
      }
      let visaoPerifericaHtml = '';
      if (sinergiaOlho >= 3) visaoPerifericaHtml = `<div style="font-size:9px; color:${a.cor}; margin-top:2px;">${padroesMercado[a.estadoMercado].label}</div>`;
      const d = a.historico.length > 1 ? ((a.preco-a.historico[a.historico.length-2])/a.historico[a.historico.length-2]*100).toFixed(1) : '0.0'; 
      h += `<div id="card-sec-${a.ticker}" class="${cardClass}"><div><span class="inativa-name" style="color:${a.cor}">${a.ticker}</span><span class="inativa-sub">${a.nome}</span>${visaoPerifericaHtml}</div><div style="text-align:right;"><div class="inativa-preco ${d>0?'up-text':d<0?'down-text':'flat-text'}">$${a.preco.toFixed(2)} <span style="font-size:8px">${d>0?'▲':d<0?'▼':'─'}</span></div>${divDiaHtml}</div></div>`; 
    }); 
  }
  p.innerHTML = h;
}

export function renderPortfolio(pat) {
  const estado = getEstado();
  const travado = calcularTravados(estado);
  const vc = pat - estado.saldo - travado;
  const panel = byId('portfolioPanel');
  if (panel) panel.innerHTML = `<div class="portfolio-row"><span class="label font-pixel">${t('Essência Livre', 'Free Essence', 'Esencia Libre')}</span><span class="value">$${estado.saldo.toFixed(2)}</span></div><div class="portfolio-row"><span class="label font-pixel">${t('Entidades Vinculadas', 'Bound Entities', 'Entidades Vinculadas')}</span><span class="value">$${Math.max(0, vc).toFixed(2)}</span></div><div class="portfolio-row"><span class="label font-pixel">${t('Dízimo Coletado', 'Collected Tithe', 'Diezmo Recolectado')}</span><span class="value" style="color:var(--yellow)">$${(estado.dividendosAcum||0).toFixed(2)}</span></div><div class="portfolio-row"><span class="label font-pixel">${t('Pactos (Travados)', 'Pacts (Locked)', 'Pactos (Bloqueados)')}</span><span class="value" style="color:var(--lavender)">$${travado.toFixed(2)}</span></div><div class="portfolio-row" style="margin-top:6px; border-top:1px dashed var(--border); padding-top:8px;"><span class="label font-pixel" style="color:var(--cyan)">${t('Massa Espiritual Bruta', 'Raw Spiritual Mass', 'Masa Espiritual Bruta')}</span><span class="value font-pixel" style="color:var(--cyan)">$${pat.toFixed(2)}</span></div><div class="portfolio-row"><span class="label font-pixel">${t('Falta pro Pedágio', 'Missing for Toll', 'Falta para el Peaje')}</span><span class="value" style="color:${pat>=estado.meta?'var(--mint)':'var(--blood-light)'}">$${Math.max(0,estado.meta-pat).toFixed(2)}</span></div><div style="margin-top:10px; border-top:1px dashed var(--border); padding-top:8px;"><span class="label font-pixel" style="color:var(--text-muted); font-size:8px;">${t('Histórico de Massa', 'Mass History', 'Historial de Masa')}</span><canvas id="patrimonioCanvas" class="sparkline" style="height: 35px; margin-top: 5px;"></canvas></div>`;
}

// Painel compacto que resume os multiplicadores/efeitos numéricos que estão
// ativos agora, já que eles ficam espalhados (karma, drift, sinergias, seguros,
// títulos, suspeita, maná) e não existia um lugar único pra ver os números.
export function renderizarStatusEfeitos() {
  const estado = getEstado();
  const container = byId('statusEfeitos');
  if (!container || !estado) return;

  const multGood = getGoodMultiplier(estado);
  const multEvil = getEvilMultiplier(estado);
  const travado = calcularTravados(estado);
  const numTitulos = (estado.titulos || []).length;
  const numSeguros = (estado.acoes || []).filter(a => a.segurado).length;

  const linha = (label, valor, cor) => `<div class="portfolio-row"><span class="label" style="font-size:10px;">${label}</span><span class="value" style="font-size:10px; color:${cor};">${valor}</span></div>`;

  const confianca = estado.confiancaYumi ?? CONFIANCA_YUMI_INICIAL;
  const corConfianca = confianca >= 75 ? 'var(--mint)' : confianca <= 25 ? 'var(--blood-light)' : 'var(--cyan)';
  const pedido = estado.pedidoYumi ? PEDIDOS_YUMI.find(p => p.id === estado.pedidoYumi.id) : null;
  const quirkYumi = estado.quirkYumi ? QUIRKS_YUMI[estado.quirkYumi] : null;

  let html = '';
  html += linha(t('Favor Divino', 'Divine Favor', 'Favor Divino'), `+${((multGood - 1) * 100).toFixed(0)}%`, 'var(--mint)');
  html += linha(t('Favor Abissal', 'Abyssal Favor', 'Favor Abisal'), `+${((multEvil - 1) * 100).toFixed(0)}%`, 'var(--blood-light)');
  html += `<div class="portfolio-row"><span class="label" style="font-size:10px;">${t('Confiança da Yumi', "Yumi's Trust", 'Confianza de Yumi')}</span><span id="confiancaYumiValor" class="value" style="font-size:10px; color:${corConfianca};">${confianca}%</span></div>`;
  if (quirkYumi) html += linha(t('Personalidade da Yumi', "Yumi's Personality", 'Personalidad de Yumi'), quirkYumi.nome, 'var(--lavender)');
  if (pedido) html += `<div class="portfolio-row" style="align-items:flex-start;"><span class="label" style="font-size:10px; color:var(--cyan);">💬 ${t('Pedido da Yumi', "Yumi's Request", 'Pedido de Yumi')}</span><span class="value" style="font-size:9px; text-align:right; max-width:60%; color:var(--text-dim);">${pedido.texto}</span></div>`;
  if (numTitulos > 0) html += linha(t('Pactos travados', 'Locked pacts', 'Pactos bloqueados'), `${numTitulos}x ($${travado.toFixed(2)})`, 'var(--lavender)');
  if (numSeguros > 0) html += linha(t('Selos ativos', 'Active seals', 'Sellos activos'), `${numSeguros}`, 'var(--yellow)');
  if ((estado.suspeita || 0) > 0) html += linha(t('Suspeita do Sindicato', 'Syndicate Suspicion', 'Sospecha del Sindicato'), `${estado.suspeita}%`, estado.suspeita >= 70 ? 'var(--blood)' : 'var(--blood-light)');
  if (estado.chuvaMana > 0) html += linha(t('Chuva de Maná', 'Mana Rain', 'Lluvia de Maná'), `${estado.chuvaMana} ${t('dias', 'days', 'días')}`, 'var(--mint)');
  if (estado.secaMana > 0) html += linha(t('Seca Divina', 'Divine Drought', 'Sequía Divina'), `${estado.secaMana} ${t('dias', 'days', 'días')}`, 'var(--blood-light)');

  container.innerHTML = html;
}

export function renderizarTraders() {
  const estado = getEstado();
  const container = byId('listaTraders');
  if (!container) return;
  const tradersMapeados = estado.tradersAtivos.map(trader => {
    let pat = trader.saldo;
    for (let t in trader.carteira) {
      const objAcao = estado.acoes.find(a => a.ticker === t);
      if (objAcao) pat += trader.carteira[t] * objAcao.preco;
    }
    return { nome: trader.nome, patrimonio: pat };
  });
  tradersMapeados.sort((a, b) => b.patrimonio - a.patrimonio);
  let html = '';
  tradersMapeados.forEach(trader => { html += `<div class="portfolio-row"><span class="label">${trader.nome}</span><span class="value font-pixel">$${trader.patrimonio.toFixed(2)}</span></div>`; });
  container.innerHTML = html;
}

export function desenharSparkline(a) {
  const c = byId(`spark-${a.ticker}`); 
  if(!c) return; 
  const ctx = c.getContext('2d'); 
  const w = c.offsetWidth; 
  const h = c.offsetHeight; 
  c.width = w; 
  c.height = h; 
  const hist = a.historico; 
  if(hist.length < 2) return;
  
  const min = Math.min(...hist)*0.98; 
  const max = Math.max(...hist)*1.02; 
  const xS = w/(hist.length-1); 
  const yS = h/(max-min);
  
  const corHex = resolverCorHex(a.cor);
  ctx.clearRect(0,0,w,h);
  const g = ctx.createLinearGradient(0,0,0,h); 
  g.addColorStop(0, corHex + '55'); 
  g.addColorStop(1, 'transparent');
  
  ctx.beginPath(); 
  ctx.moveTo(0, h-(hist[0]-min)*yS); 
  for(let i=1; i<hist.length; i++) ctx.lineTo(i*xS, h-(hist[i]-min)*yS); 
  ctx.lineTo(w,h); ctx.lineTo(0,h); 
  ctx.closePath(); 
  ctx.fillStyle = g; ctx.fill();
  
  ctx.beginPath(); 
  ctx.moveTo(0, h-(hist[0]-min)*yS); 
  for(let i=1; i<hist.length; i++) ctx.lineTo(i*xS, h-(hist[i]-min)*yS); 
  ctx.strokeStyle = corHex; 
  ctx.lineWidth = 2; 
  ctx.stroke();
}

export function desenharGraficoPatrimonio() {
  const estado = getEstado();
  const c = byId('patrimonioCanvas');
  if(!c) return;
  const ctx = c.getContext('2d');
  const w = c.offsetWidth;
  const h = c.offsetHeight;
  c.width = w;
  c.height = h;
  const hist = estado.historicoPatrimonio || [];
  if(hist.length < 2) return;

  const meta = estado.meta;
  const min = Math.min(...hist, meta) * 0.95;
  const max = Math.max(...hist, meta) * 1.05;
  const xS = w / (hist.length - 1);
  const yS = h / (max - min);

  const corHex = resolverCorHex('var(--cyan)');
  ctx.clearRect(0,0,w,h);
  const g = ctx.createLinearGradient(0,0,0,h);
  g.addColorStop(0, corHex + '55');
  g.addColorStop(1, 'transparent');

  ctx.beginPath();
  ctx.moveTo(0, h-(hist[0]-min)*yS);
  for(let i=1; i<hist.length; i++) ctx.lineTo(i*xS, h-(hist[i]-min)*yS);
  ctx.lineTo(w,h); ctx.lineTo(0,h);
  ctx.closePath();
  ctx.fillStyle = g; ctx.fill();

  ctx.beginPath();
  ctx.moveTo(0, h-(hist[0]-min)*yS);
  for(let i=1; i<hist.length; i++) ctx.lineTo(i*xS, h-(hist[i]-min)*yS);
  ctx.strokeStyle = corHex;
  ctx.lineWidth = 2;
  ctx.stroke();

  if (meta >= min && meta <= max) {
    const metaY = h - (meta - min) * yS;
    ctx.beginPath();
    ctx.setLineDash([2, 2]);
    ctx.moveTo(0, metaY);
    ctx.lineTo(w, metaY);
    ctx.strokeStyle = resolverCorHex('var(--blood-light)');
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

export function renderizarSinergias() {
  const estado = getEstado();
  const sec = byId('synergySection');
  const track = byId('synergyTracker');
  const chaves = Object.keys(estado.contagemSinergias || {});
  if(chaves.length === 0) { if (sec) sec.style.display = 'none'; return; }
  if (sec) sec.style.display = 'block';
  let html = '';
  chaves.sort((a,b) => estado.contagemSinergias[b] - estado.contagemSinergias[a]).forEach(syn => {
    const qtd = estado.contagemSinergias[syn];
    const dados = sinergiasData[syn];
    if (!dados) return;
    let tierAtivo = null;
    let tierClass = '';
    dados.tiers.forEach((tier, index) => {
      if (qtd >= tier.req) { tierAtivo = tier; tierClass = 'syn-tier-' + (index + 1); }
    });

    // Animação de desbloqueio
    if (estado.sinergiasDesbloqueadasHoje && estado.sinergiasDesbloqueadasHoje.includes(syn)) {
        setTimeout(() => {
            const badgeEl = document.querySelector(`.syn-badge[data-syn-id="${syn}"] .syn-icon`);
            if (badgeEl) badgeEl.classList.add('pulseRed'); // Usando pulseRed como exemplo de flash
            setTimeout(() => badgeEl?.classList.remove('pulseRed'), 1500);
        }, 100);
    }

    const desc = tierAtivo ? `<span style="color:${dados.cor}">${tierAtivo.nome} (Ativo)</span>` : `${t('Faltam', 'Need', 'Faltan')} ${dados.tiers[0].req - qtd} ${t('para o Nv.1', 'for Lvl.1', 'para el Niv.1')}`;
    let tooltipHtml = `<div class="syn-tooltip">
      <strong style="color:${dados.cor}; font-family:var(--font-pixel); font-size:9px;">${dados.nome}</strong>
      <div style="font-size:10px; color:var(--text-dim); margin-top:6px; line-height:1.4;">${dados.descGeral}</div>
      <div style="margin-top:8px; border-top:1px dashed var(--border); padding-top:8px;">`;
    
    dados.tiers.forEach(tier => {
      const isAtivo = qtd >= tier.req;
      const rowClass = isAtivo ? 'syn-tier-row active' : 'syn-tier-row locked';
      const colorStyle = isAtivo ? `color: ${dados.cor}; text-shadow: 0 0 5px ${dados.cor}40;` : '';
      
      const descHtml = `<div style="font-family:var(--font-soft); font-size:9px; color:var(--text-muted); margin-top:3px; margin-bottom:8px; line-height:1.3; ${isAtivo ? 'opacity:1;' : 'opacity:0.6;'}">${tier.desc}</div>`;
      
      tooltipHtml += `<div class="${rowClass}" style="${colorStyle}"><span>${tier.req}x ${tier.nome}</span><span>${isAtivo ? t('ATIVO', 'ACTIVE', 'ACTIVO') : t('TRANCADO', 'LOCKED', 'BLOQUEADO')}</span></div>${descHtml}`;
    });
    tooltipHtml += `</div></div>`;

    html += `<div class="syn-badge ${tierClass}" data-syn-id="${syn}"><div class="syn-icon">${dados.icone}</div><div class="syn-info"><div class="syn-name" style="color:${dados.cor}">${dados.nome}</div><div class="syn-desc">${desc}</div></div><div class="syn-count">${qtd}</div>${tooltipHtml}</div>`;
  });
  if (track) track.innerHTML = html;
  if (estado.sinergiasDesbloqueadasHoje) estado.sinergiasDesbloqueadasHoje = []; // Limpa após renderizar
}

export function renderizarDriftAtivo() {
  const estado = getEstado();
  const container = byId('driftIndicator');
  if (!container || !estado.driftAtivoId) {
    if (container) container.style.display = 'none';
    return;
  }

  const charId = estado.personagem;
  const driftId = estado.driftAtivoId;
  const driftInfo = Object.values(driftData[charId] || {}).find(d => d.id === driftId);

  if (!driftInfo) { container.style.display = 'none'; return; }

  container.style.display = 'block';
  const tooltipHtml = `<div class="syn-tooltip" style="max-width: 220px; text-align:left;"><strong style="color:var(--lavender); font-family:var(--font-pixel); font-size:9px;">${driftInfo.nome}</strong><div style="font-size:10px; color:var(--text-dim); margin-top:6px; line-height:1.4;">${driftInfo.desc}</div></div>`;
  const html = `<div class="syn-badge drift-indicator" data-syn-id="drift"><div class="syn-icon">${driftInfo.icone}</div><div class="syn-info"><div class="syn-name" style="color:var(--lavender)">${t('Alinhamento Cármico', 'Karmic Alignment', 'Alineación Kármica')}</div><div class="syn-desc">${driftInfo.nome}</div></div><div class="syn-count">Q${estado.quinzena}</div>${tooltipHtml}</div>`;

  container.innerHTML = html;
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

export function renderizarKarma() {
  const estado = getEstado();
  const karma = estado.karma || 0;
  const karmaClamped = clamp(karma, -100, 100);
  const pos = ((karmaClamped + 100) / 200) * 100;

  const karmaVal = byId('karmaVal');
  const karmaStatus = byId('karmaStatus');
  const karmaMarker = byId('karmaMarker');
  const tooltip = byId('karmaTooltipText');

  if (karmaVal) {
    karmaVal.textContent = karma > 0 ? `+${karma}` : karma;
    karmaVal.style.color = karma > 0 ? 'var(--cyan)' : karma < 0 ? 'var(--blood-light)' : 'var(--text)';
  }
  if (karmaMarker) karmaMarker.style.left = `${pos}%`;

  let status = 'CINZA';
  let texto = t('Caminho Cinza: flexibilidade, adaptação e acesso equilibrado às forças do mercado.', 'Gray Path: flexibility, adaptation, and balanced access to market forces.', 'Camino Gris: flexibilidad, adaptación y acceso equilibrado a las fuerzas del mercado.');
  let statusColor = 'var(--text-muted)';

  if (karma <= -60) {
    status = t('ABISMO', 'ABYSS', 'ABISMO');
    texto = t('Caminho do Abismo: favorece Sindicato, Demônio, manipulação e lucro agressivo. Não é pior, só mais sujo.', 'Path of the Abyss: favors Syndicate, Demon, manipulation, and aggressive profit. Not worse, just dirtier.', 'Camino del Abismo: favorece Sindicato, Demonio, manipulación y ganancia agresiva. No es peor, solo más sucio.');
    statusColor = 'var(--blood)';
  } else if (karma < -15) {
    status = t('PROFANO', 'UNHOLY', 'PROFANO');
    texto = t('Caminho Profano: melhora ferramentas obscuras e jogadas oportunistas.', 'Unholy Path: improves dark tools and opportunistic plays.', 'Camino Profano: mejora herramientas oscuras y jugadas oportunistas.');
    statusColor = 'var(--blood-light)';
  } else if (karma >= 60) {
    status = t('LUZ', 'LIGHT', 'LUZ');
    texto = t('Caminho da Luz: favorece Anjo, proteção, previsão e estabilidade.', 'Path of Light: favors Angel, protection, prediction, and stability.', 'Camino de la Luz: favorece Ángel, protección, predicción y estabilidad.');
    statusColor = 'var(--mint)';
  } else if (karma > 15) {
    status = t('LUMINOSO', 'LUMINOUS', 'LUMINOSO');
    texto = t('Caminho Luminoso: melhora ferramentas de proteção e leitura do mercado.', 'Luminous Path: improves protection tools and market reading.', 'Camino Luminoso: mejora herramientas de protección y lectura del mercado.');
    statusColor = 'var(--cyan)';
  }

  if (karmaStatus) {
    karmaStatus.textContent = status;
    karmaStatus.style.color = statusColor;
    karmaStatus.style.borderColor = statusColor;
  }
  if (tooltip) {
    tooltip.textContent = texto;
  }
}

export function renderizarLoja() {
  const estado = getEstado();
  const grid = byId('shopGrid'); 
  grid.innerHTML = '';
  const disponiveis = upgradesData.filter(up => !estado.upgrades.includes(up.id));
  const embaralhados = disponiveis.sort(() => 0.5 - Math.random());
  // "Leilão Sombrio" mostra 1 opção a mais (o jogador ainda escolhe só uma).
  const tamanhoVitrine = estado.upgrades.includes('leilao_sombrio') ? 4 : 3;
  const vitrine = embaralhados.slice(0, tamanhoVitrine);
  
  vitrine.forEach(up => {
    let synIcons = '';
    if (up.sinergias) {
      synIcons = up.sinergias.map(s => sinergiasData[s]?.icone || '').join(' ');
    }
    const infoSinergia = synIcons ? `<span style="font-size:16px; filter: drop-shadow(0 0 5px rgba(255,255,255,0.3));">${synIcons}</span>` : '';
    const button = createElement('button', { classes: 'shop-item', listeners: { click: () => escolherPresente(up.id, 0) } }, [ createElement('div', { classes: 'shop-item-info' }, [ createElement('h3', { text: up.nome }), createElement('p', { text: up.desc }) ]), createElement('div', { classes: 'shop-item-price', style: { color: 'var(--mint)' }, html: `${t('GRÁTIS', 'FREE', 'GRATIS')} ${infoSinergia}` }) ]);
    grid.appendChild(button);
  });
  const valorDinheiro = +(100 * Math.pow(1.2, estado.quinzena - 1)).toFixed(2);
  const cashButton = createElement('button', { classes: 'shop-item', style: { borderColor: 'var(--mint)' }, listeners: { click: () => escolherPresente('DINHEIRO', valorDinheiro) } }, [ createElement('div', { classes: 'shop-item-info' }, [ createElement('h3', { style: { color: 'var(--mint)' }, text: t('Caixa Dois da Yumi', 'Yumi\'s Slush Fund', 'Caja Chica de Yumi') }), createElement('p', { text: t('Liquidez imediata. Raspei contas inativas de clientes mortos para te ajudar na meta.', 'Immediate liquidity. I scraped inactive accounts from dead clients to help you.', 'Liquidez inmediata. Raspé cuentas inactivas de clientes muertos para ayudarte con la meta.') }) ]), createElement('div', { classes: 'shop-item-price', style: { color: 'var(--mint)' }, text: `+$${valorDinheiro}` }) ]);
  grid.appendChild(cashButton);
}

export function tocarAnimacoesPosRender() {
  const estado = getEstado();
  if (estado.dividendosTurno && estado.dividendosTurno.length > 0) {
    estado.dividendosTurno.forEach((d, index) => { setTimeout(() => dispararAnimacaoDividendo(d.ticker, d.valor), index * 150); });
    estado.dividendosTurno = [];
  }
  // Qualquer modal aberto (Pedido da Yumi, Loja, Julgamento...) cobre a
  // barra lateral onde o número seria ancorado — .overlay é z-index 1000
  // contra os 500 do .floating-confianca. Nesse caso a fila fica guardada
  // e só é mostrada quando a tela estiver livre; quem fecha o modal chama
  // esta função de novo. Uma fila que nunca chegue a ser mostrada é
  // descartada no início da próxima rotação (avancarDia em engine.js).
  const modalAberto = document.querySelector('.overlay:not(.hidden)');
  if (!modalAberto && estado.confiancaFeedbackTurno && estado.confiancaFeedbackTurno.length > 0) {
    // Soma tudo que mexeu na Confiança desde o último render num só número —
    // um dia pode chamar ajustarConfiancaYumi() várias vezes (ex.: um evento
    // negativo seguido do decaimento diário), e mostrar cada parcela
    // separada só poluiria a tela sem agregar informação.
    const total = estado.confiancaFeedbackTurno.reduce((soma, d) => soma + d, 0);
    estado.confiancaFeedbackTurno = [];
    if (total !== 0) dispararFeedbackConfianca(total);
  }
  estado.acoes.forEach(a => {
    if (a.pulsoHype) {
      const card = document.getElementById(`card-${a.ticker}`);
      if (card) { card.classList.add('estado-alterado'); setTimeout(() => { if (card) card.classList.remove('estado-alterado'); }, 2000); }
      a.pulsoHype = false;
    }
  });
}

function dispararAnimacaoDividendo(ticker, valor) {
  const origem = byId(`card-sec-${ticker}`);
  const destino = byId('cardSaldo');
  if (!origem || !destino) return;
  const rectOrigem = origem.getBoundingClientRect();
  const rectDestino = destino.getBoundingClientRect();
  const div = document.createElement('div');
  div.textContent = `+$${valor.toFixed(2)}`;
  div.className = 'floating-dividend font-numero';
  const startX = rectOrigem.left + rectOrigem.width / 2;
  const startY = rectOrigem.top + rectOrigem.height / 2;
  const endX = rectDestino.left + rectDestino.width / 2;
  const endY = rectDestino.top + rectDestino.height / 2;
  div.style.left = `${startX}px`;
  div.style.top = `${startY}px`;
  div.style.setProperty('--dx', `${endX - startX}px`);
  div.style.setProperty('--dy', `${endY - startY}px`);
  document.body.appendChild(div);
  setTimeout(() => div.remove(), 1500);
}

// Numerozinho flutuante de "+X"/"-X" sobre a linha de Confiança da Yumi em
// #statusEfeitos, reaproveitando o keyframe `floatUp` (pop + subida + fade,
// já existente em style.css mas até então sem nenhum elemento usando-o).
// Ao contrário do Dízimo Flutuante (que viaja de um card até o saldo), este
// só sobe e desaparece no próprio lugar — não há "destino" pra Confiança.
function dispararFeedbackConfianca(delta) {
  const alvo = byId('confiancaYumiValor');
  if (!alvo) return;
  const rect = alvo.getBoundingClientRect();
  const div = document.createElement('div');
  div.textContent = `${delta > 0 ? '+' : ''}${delta}`;
  div.className = `floating-confianca font-numero ${delta > 0 ? 'up' : 'down'}`;
  div.style.left = `${rect.left + rect.width / 2}px`;
  div.style.top = `${rect.top + rect.height / 2}px`;
  // Pequena deriva lateral aleatória — sem isso `var(--dx)`/`var(--dy)`
  // ficam vazios e a etapa final do keyframe (que depende deles) não anima.
  div.style.setProperty('--dx', `${(Math.random() - 0.5) * 20}px`);
  div.style.setProperty('--dy', `${-24 - Math.random() * 10}px`);
  document.body.appendChild(div);
  setTimeout(() => div.remove(), 1600);
}

// Card de destaque pro novo Pedido da Yumi (início de cada ciclo) — até
// aqui ele só existia como uma linha de log + a fala dela no balão, fácil
// de passar batido enquanto o jogador está olhando o grid de ações. Mesmo
// tratamento visual do card de Rank de Ciclo (overlayRankCiclo), sem
// depender de nenhum "continuar" — só informa, não bloqueia nenhum fluxo.
export function mostrarPedidoYumi(pedidoDef) {
  tocar(sfxClick);
  const alinhamento = getAlinhamentoYumi();
  const img = byId('pedidoYumiImg');
  if (img) img.src = `Imagens/YUMI/${alinhamento}_piscadinha.jpg`;
  const texto = byId('pedidoYumiTexto');
  if (texto) texto.textContent = pedidoDef.texto;
  const recompensa = byId('pedidoYumiRecompensa');
  if (recompensa) {
    recompensa.innerHTML = `
      <span style="color:var(--mint)">✔ +${pedidoDef.recompensaConfianca} ${t('Confiança', 'Trust', 'Confianza', '信任')}</span>
      <span style="color:var(--blood-light)">✘ -${pedidoDef.penalidadeConfianca} ${t('Confiança', 'Trust', 'Confianza', '信任')}</span>`;
  }
  byId('overlayPedidoYumi')?.classList.remove('hidden');
}

// Fragmento da backstory da Yumi (ver REVELACOES_YUMI em data.js e
// verificarRevelacaoYumi em engine.js). Ganha modal próprio, e não só o
// balão, justamente porque o balão é o canal mais efêmero que existe aqui —
// é sobrescrito pela próxima ação e o jogador perderia a cena inteira. Como
// são 6 na HISTÓRIA TODA do jogador (não por run), interromper compensa.
export function mostrarRevelacaoYumi(revelacao) {
  const alinhamento = getAlinhamentoYumi();
  const img = byId('revelacaoYumiImg');
  if (img) img.src = `Imagens/YUMI/${alinhamento}_triste.jpg`;
  const titulo = byId('revelacaoYumiTitulo');
  if (titulo) titulo.textContent = revelacao.titulo;
  const texto = byId('revelacaoYumiTexto');
  if (texto) texto.textContent = revelacao.texto;

  const ouvidas = carregarCasaYumi().revelacoes.length;
  const prog = byId('revelacaoYumiProgresso');
  if (prog) prog.textContent = t(`${ouvidas} de ${REVELACOES_YUMI.length} · guardado na Casa da Yumi`, `${ouvidas} of ${REVELACOES_YUMI.length} · kept in Yumi's House`, `${ouvidas} de ${REVELACOES_YUMI.length} · guardado en la Casa de Yumi`, `${REVELACOES_YUMI.length}个中的第${ouvidas}个 · 已存入Yumi的家`);

  byId('overlayRevelacaoYumi')?.classList.remove('hidden');
}

window.fecharRevelacaoYumi = function () {
  tocar(sfxClick);
  byId('overlayRevelacaoYumi')?.classList.add('hidden');
  tocarAnimacoesPosRender(); // libera feedback de Confiança que ficou retido atrás do modal
};

window.fecharPedidoYumi = function () {
  tocar(sfxClick);
  byId('overlayPedidoYumi')?.classList.add('hidden');
  // Com a tela livre de novo, solta o feedback de Confiança que ficou
  // guardado (o ±Confiança da avaliação do Pedido do ciclo anterior cai
  // exatamente no mesmo instante em que este card abre).
  tocarAnimacoesPosRender();
};

export function fecharOverlays() {
  esconderAjudaYumi();
  document.querySelectorAll('.overlay:not(#overlayIntro)').forEach(el => el.classList.add('hidden'));
}

// ==============================================
// RECORDES E CONQUISTAS
// ==============================================
export function abrirRecordes() {
  tocar(sfxClick);
  const r = { ...RECORDES_PADRAO, ...loadJson('recordes', {}) };
  const rankInfo = RANKS_CICLO.find(x => x.letra === r.melhorRankGeral);
  const body = byId('recordesConteudo');
  if (body) {
    body.innerHTML = `
      <div class="portfolio-row"><span class="label font-pixel">${t('Partidas Jogadas', 'Runs Played', 'Partidas Jugadas')}</span><span class="value">${r.partidasJogadas}</span></div>
      <div class="portfolio-row"><span class="label font-pixel">${t('Vitórias', 'Wins', 'Victorias')}</span><span class="value" style="color:var(--mint)">${r.vitorias}</span></div>
      <div class="portfolio-row"><span class="label font-pixel">${t('Melhor Peso da Alma', 'Best Soul Weight', 'Mejor Peso del Alma')}</span><span class="value" style="color:var(--cyan)">$${(r.melhorPatrimonio || 0).toFixed(2)}</span></div>
      <div class="portfolio-row"><span class="label font-pixel">${t('Mais Ciclos Sobrevividos', 'Most Cycles Survived', 'Más Ciclos Sobrevividos')}</span><span class="value">${r.maisCiclosSobrevividos} / 10</span></div>
      <div class="portfolio-row"><span class="label font-pixel">${t('Melhor Rank de Ciclo', 'Best Cycle Rank', 'Mejor Rango de Ciclo')}</span><span class="value" style="color:${rankInfo?.cor || 'var(--text-muted)'}">${r.melhorRankGeral || '—'}</span></div>
      <div class="portfolio-row"><span class="label font-pixel">${t('Karma Mais Luminoso', 'Brightest Karma', 'Karma Más Luminoso')}</span><span class="value" style="color:var(--mint)">${r.karmaMaisAlto > 0 ? '+' : ''}${r.karmaMaisAlto}</span></div>
      <div class="portfolio-row"><span class="label font-pixel">${t('Karma Mais Sombrio', 'Darkest Karma', 'Karma Más Sombrío')}</span><span class="value" style="color:var(--blood-light)">${r.karmaMaisBaixo}</span></div>
    `;
  }
  byId('overlayRecordes')?.classList.remove('hidden');
}

export function abrirConquistas() {
  tocar(sfxClick);
  const r = { ...RECORDES_PADRAO, ...loadJson('recordes', {}) };
  const conquistas = r.conquistas || {};
  const grid = byId('conquistasGrid');
  if (grid) {
    grid.innerHTML = '';
    CONQUISTAS_DATA.forEach(c => {
      const desbloqueada = !!conquistas[c.id];
      const item = createElement('div', {
        classes: 'shop-item',
        style: { cursor: 'default', opacity: desbloqueada ? '1' : '0.4' },
      }, [
        createElement('div', { classes: 'shop-item-info' }, [
          createElement('h3', { style: { color: desbloqueada ? 'var(--mint)' : 'var(--text-muted)' }, text: `${c.icone} ${desbloqueada ? c.nome : '???'}` }),
          createElement('p', { text: desbloqueada ? c.desc : t('Conquista bloqueada.', 'Locked achievement.', 'Logro bloqueado.') }),
        ]),
      ]);
      grid.appendChild(item);
    });
  }
  byId('overlayConquistas')?.classList.remove('hidden');
}

// ==============================================
// A CASA DA YUMI (progressão meta entre runs — ver CASA_YUMI_PADRAO/
// CASA_YUMI_ITENS/MIMOS_YUMI em data.js e engine.js#concederFavoresCasaYumi
// pra como os Favores são ganhos). Acessível do menu principal, fora de
// qualquer run — não depende de `estado` (que pode nem existir ainda).
// ==============================================
// As sprites dos itens (Imagens/CASA/*.jpg) foram geradas com fundo preto
// "de verdade" — combinava com o padrão dos retratos de entidade/personagem,
// mas aqueles nunca ficam SOBREPOSTOS em outra imagem; os da Casa ficam
// (boiando sobre o fundo do cômodo), e JPG não tem canal alfa, então o preto
// aparecia como um quadrado sólido em vez de sumir. Em vez de gerar arte
// nova, processa a imagem uma vez no próprio navegador via canvas: qualquer
// pixel escuro o suficiente vira transparente, com uma rampa suave (não um
// corte duro) pra preservar o brilho neon da borda em vez de serrilhar.
// Resultado cacheado por caminho — só processa cada sprite uma vez.
const cacheSpritesTransparentes = new Map();
function carregarSpriteTransparente(caminho) {
  if (cacheSpritesTransparentes.has(caminho)) return cacheSpritesTransparentes.get(caminho);
  const promessa = new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const dados = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const px = dados.data;
        const LIMIAR = 20; // abaixo disso: 100% transparente (fundo preto real)
        const RAMPA = 55;  // entre LIMIAR e RAMPA: transparência gradual (evita serrilhado no brilho neon)
        for (let i = 0; i < px.length; i += 4) {
          const brilho = Math.max(px[i], px[i + 1], px[i + 2]);
          if (brilho <= LIMIAR) px[i + 3] = 0;
          else if (brilho < RAMPA) px[i + 3] = Math.round(((brilho - LIMIAR) / (RAMPA - LIMIAR)) * 255);
        }
        ctx.putImageData(dados, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(caminho); // canvas falhou (ex.: navegador exótico) — cai pro jpg original, melhor que quebrar
      }
    };
    img.onerror = () => resolve(caminho);
    img.src = caminho;
  });
  cacheSpritesTransparentes.set(caminho, promessa);
  return promessa;
}

// Delega pro helper de data.js — a busca de tier tem que existir num lugar
// só (o motor lê o mesmo tier pra definir a Confiança inicial da run).

function limparFeedbackCasaYumi() {
  const fb = byId('casaYumiFeedback');
  if (fb) fb.textContent = '';
}

function mostrarFeedbackCasaYumi(msg, isErro) {
  const fb = byId('casaYumiFeedback');
  if (!fb) return;
  fb.textContent = msg;
  fb.style.color = isErro ? 'var(--blood-light)' : 'var(--mint)';
}

export function abrirCasaYumi() {
  tocar(sfxClick);
  limparFeedbackCasaYumi();
  renderizarCasaYumi();
  byId('overlayCasaYumi')?.classList.remove('hidden');
}

function renderizarCasaYumi() {
  const casa = carregarCasaYumi();
  const itensComprados = casa.itensComprados;

  const saldoEl = byId('casaYumiSaldo');
  if (saldoEl) saldoEl.textContent = `🎗️ ${casa.moedas} ${t('Favores', 'Favors', 'Favores')}`;

  // Afeto + o que ele VALE mecanicamente (bônus de Confiança inicial de toda
  // run nova, ver getTierAfeto/AFETO_TIERS_YUMI em data.js) e quanto falta
  // pro próximo tier — sem isso o jogador não tem como saber por que gastar
  // Favores em mimos em vez de guardar tudo pros itens permanentes.
  const tier = getTierAfeto(casa.afeto);
  const proximoTier = AFETO_TIERS_YUMI.find(tt => tt.min > casa.afeto);
  const afetoEl = byId('casaYumiAfeto');
  if (afetoEl) {
    const bonusTxt = tier.bonusConfianca > 0
      ? t(`+${tier.bonusConfianca} de Confiança inicial em toda run`, `+${tier.bonusConfianca} starting Trust every run`, `+${tier.bonusConfianca} de Confianza inicial en cada partida`, `每局开局信任+${tier.bonusConfianca}`)
      : t('nenhum bônus ainda', 'no bonus yet', 'ningún bono todavía', '暂无加成');
    const faltaTxt = proximoTier
      ? ` · ${t(`faltam ${proximoTier.min - casa.afeto} pro próximo tier (+${proximoTier.bonusConfianca})`, `${proximoTier.min - casa.afeto} to next tier (+${proximoTier.bonusConfianca})`, `faltan ${proximoTier.min - casa.afeto} para el próximo tier (+${proximoTier.bonusConfianca})`, `距下一档还差${proximoTier.min - casa.afeto}（+${proximoTier.bonusConfianca}）`)}`
      : '';
    afetoEl.textContent = `💗 ${t('Afeto', 'Affection', 'Afecto')}: ${casa.afeto} — ${tier.titulo} · ${bonusTxt}${faltaTxt}`;
  }

  // Prévia da Casa: cada item comprado aparece com sua sprite real (fundo
  // preto removido via carregarSpriteTransparente) — quem ainda não tem
  // `item.sprite` cadastrado cai no emoji de CASA_YUMI_ITENS, mesmo esquema
  // de fallback de SPRITES_ENTIDADES/SPRITES_PERSONAGENS.
  const preview = byId('casaYumiPreview');
  if (preview) {
    preview.innerHTML = '';
    if (itensComprados.length === 0) {
      preview.appendChild(createElement('div', { classes: 'casa-yumi-vazia', text: t('Vazia. Nem uma cadeira. Ela não deixa barato.', 'Empty. Not even a chair. She will not let this go.', 'Vacía. Ni una silla. Ella no te lo va a perdonar tan fácil.') }));
    } else {
      itensComprados.forEach(id => {
        const item = CASA_YUMI_ITENS.find(i => i.id === id);
        if (!item) return;
        if (!item.sprite) {
          preview.appendChild(createElement('div', { classes: 'casa-yumi-sprite-emoji', title: item.nome, text: item.icone }));
          return;
        }
        // Começa com o emoji (instantâneo) pra nunca piscar o quadrado preto
        // da imagem crua — troca pra sprite com fundo removido assim que o
        // canvas terminar de processar (ver carregarSpriteTransparente acima).
        const placeholder = createElement('div', { classes: 'casa-yumi-sprite-emoji', title: item.nome, text: item.icone });
        preview.appendChild(placeholder);
        carregarSpriteTransparente(item.sprite).then((url) => {
          if (!placeholder.isConnected) return; // a Casa já foi re-renderizada/fechada nesse meio tempo
          const img = createElement('img', { classes: 'casa-yumi-sprite', src: url, alt: item.nome, title: item.nome });
          placeholder.replaceWith(img);
        });
      });
    }
  }

  const gridItens = byId('casaYumiItensGrid');
  if (gridItens) {
    gridItens.innerHTML = '';
    CASA_YUMI_ITENS.forEach(item => {
      const possuido = itensComprados.includes(item.id);
      const podeComprar = !possuido && casa.moedas >= item.custo;
      const btn = createElement('button', {
        classes: `btn ${possuido ? 'btn-cancel' : 'btn-shop'}`,
        text: possuido ? `✔ ${t('ADQUIRIDO', 'OWNED', 'ADQUIRIDO')}` : `🎗️ ${item.custo}`,
        listeners: { click: () => { //NOSONAR
          const resultado = comprarItemCasaYumi(item.id);
          if (resultado.erro) mostrarFeedbackCasaYumi(resultado.erro, true);
          else { mostrarFeedbackCasaYumi(t(`${item.nome} agora faz parte da Casa.`, `${item.nome} is now part of the House.`, `${item.nome} ahora es parte de la Casa.`), false); renderizarCasaYumi(); }
        } },
      });
      // `createElement` manda qualquer atributo extra via setAttribute, que
      // sempre CRIA o atributo (mesmo com valor `false`) — teria desabilitado
      // o botão à toa. `.disabled` como propriedade DOM direta é o jeito
      // certo de condicionar isso (mesmo padrão já usado em criarCardAcao).
      btn.disabled = possuido || !podeComprar;
      gridItens.appendChild(createElement('div', { classes: 'shop-item', style: { opacity: possuido ? '0.7' : '1' } }, [
        createElement('div', { classes: 'shop-item-info' }, [
          createElement('h3', { text: `${item.icone} ${item.nome}` }),
          createElement('p', { text: item.desc }),
        ]),
        btn,
      ]));
    });
  }

  const gridMimos = byId('casaYumiMimosGrid');
  if (gridMimos) {
    gridMimos.innerHTML = '';
    MIMOS_YUMI.forEach(mimo => {
      const vezesDado = casa.mimosDados[mimo.id] || 0;
      const podeComprar = casa.moedas >= mimo.custo;
      const btn = createElement('button', {
        classes: 'btn btn-phone',
        text: `🎗️ ${mimo.custo}`,
        listeners: { click: () => { //NOSONAR
          const resultado = darMimoYumi(mimo.id);
          if (resultado.erro) mostrarFeedbackCasaYumi(resultado.erro, true);
          else { mostrarFeedbackCasaYumi(`"${resultado.reacao}" — Yumi`, false); renderizarCasaYumi(); }
        } },
      });
      btn.disabled = !podeComprar;
      gridMimos.appendChild(createElement('div', { classes: 'shop-item' }, [
        createElement('div', { classes: 'shop-item-info' }, [
          createElement('h3', { text: `${mimo.icone} ${mimo.nome}` }),
          createElement('p', { text: mimo.desc }),
          createElement('p', { style: { fontSize: '9px', color: 'var(--pink)', marginTop: '2px' }, text: `+${mimo.afeto} ${t('Afeto', 'Affection', 'Afecto')}${vezesDado > 0 ? ` · ${t('já dado', 'given', 'ya dado')} ${vezesDado}x` : ''}` }),
        ]),
        btn,
      ]));
    });
  }

  // Arquivo das confissões: o que ela já contou fica relegível pra sempre, e
  // o que ainda não contou aparece bloqueado COM o limiar de Confiança — é o
  // que transforma "dar mimos" numa decisão com objetivo visível em vez de
  // um gasto solto. O texto nunca é mostrado antes da hora, só o título vira
  // silhueta.
  const arquivo = byId('casaYumiRevelacoes');
  if (arquivo) {
    arquivo.innerHTML = '';
    REVELACOES_YUMI.forEach((rev, i) => {
      const ouvida = casa.revelacoes.includes(rev.id);
      const linha = createElement('div', { classes: `revelacao-item${ouvida ? '' : ' bloqueada'}` }, [
        createElement('div', { classes: 'revelacao-item-titulo', text: ouvida ? `${i + 1}. ${rev.titulo}` : `${i + 1}. ???` }),
        createElement('div', {
          classes: 'revelacao-item-texto',
          text: ouvida
            ? rev.texto
            : t(`Trancado — ela fala quando a Confiança chegar a ${rev.confiancaMin}.`, `Locked — she talks once Trust reaches ${rev.confiancaMin}.`, `Bloqueado — ella habla cuando la Confianza llegue a ${rev.confiancaMin}.`, `未解锁——信任达到${rev.confiancaMin}时她才会开口。`),
        }),
      ]);
      arquivo.appendChild(linha);
    });
  }
}

// Card de revelação de Rank ao fim de cada rotação (mais visual que a linha
// de notícia que já existia — mantida no log pra quem gosta de rolar o
// histórico). A cor do rank (RANKS_CICLO) pinta a letra e a borda do modal;
// quem fecha essa tela é o próprio jogador (botão CONTINUAR), não um timer —
// engine.js#continuarAposRankCiclo dispara o próximo passo do ciclo quando isso acontece.
// `metaPrevista` é o VALOR estimado da próxima Meta, não uma porcentagem:
// desde que a curva passou a ancorar no patrimônio (CURVA_META em data.js),
// saber "cresce X%" não ajuda o jogador — ele precisa do número que vai ter
// que bater.
export function mostrarRankCiclo(rank, desempenhoPct, recompensas, metaPrevista) {
  tocar(sfxLucro);

  const letraEl = byId('rankCardLetra');
  if (letraEl) { letraEl.textContent = rank.letra; letraEl.style.color = rank.cor; }

  const modalEl = byId('rankModalCard');
  if (modalEl) modalEl.style.borderColor = rank.cor;

  const tituloEl = byId('rankCardTitulo');
  if (tituloEl) { tituloEl.textContent = `RANK ${rank.letra}`; tituloEl.style.color = rank.cor; }

  const pctEl = byId('rankCardPct');
  if (pctEl) pctEl.textContent = t(`+${desempenhoPct.toFixed(1)}% da Meta`, `+${desempenhoPct.toFixed(1)}% over Goal`, `+${desempenhoPct.toFixed(1)}% de la Meta`);

  const descEl = byId('rankCardDesc');
  if (descEl) descEl.textContent = rank.desc;

  const recEl = byId('rankCardRecompensas');
  if (recEl) {
    recEl.innerHTML = recompensas.length > 0
      ? recompensas.map(r => `<div class="item">${r}</div>`).join('')
      : `<div class="item" style="color:var(--text-muted)">${t('Nenhuma recompensa extra desta vez.', 'No extra reward this time.', 'Sin recompensa extra esta vez.')}</div>`;
  }

  const proxEl = byId('rankCardProximo');
  if (proxEl) proxEl.textContent = t(`Próxima Meta deve girar perto de $${metaPrevista} — cerca de ${CURVA_META.MEDIA}% acima do que você tem agora.`, `Next Goal should land near $${metaPrevista} — about ${CURVA_META.MEDIA}% above what you hold now.`, `La próxima Meta debería rondar los $${metaPrevista} — cerca de ${CURVA_META.MEDIA}% por encima de lo que tienes ahora.`, `下个周期的目标大约在 $${metaPrevista}——比你现在持有的高出约 ${CURVA_META.MEDIA}%。`);

  byId('overlayRankCiclo')?.classList.remove('hidden');
}

export function abrirLoja() { byId('lojaDesc').innerHTML = t(`Chefe, você sobreviveu ao Ciclo ${getEstado().quinzena}...<br>Eu desviei alguns milagres do tribunal para você. Escolha <strong>UM</strong> pacto:`, `Boss, you survived Cycle ${getEstado().quinzena}...<br>I diverted some miracles from the court for you. Choose <strong>ONE</strong> pact:`, `Jefe, sobreviviste al Ciclo ${getEstado().quinzena}...<br>Desvié algunos milagros del tribunal para ti. Elige <strong>UN</strong> pacto:`); renderizarLoja(); byId('overlayLoja').classList.remove('hidden'); }
export function fecharLoja() { document.getElementById('overlayLoja').classList.add('hidden'); avancarQuinzena(); }
export function fecharTelefone() { tocar(sfxClick); document.getElementById('overlayTelefone').classList.add('hidden'); }
export function fecharIntel() { document.getElementById('overlayIntel').classList.add('hidden'); tocar(sfxClick); }
export function fecharTitulos() { esconderAjudaYumi(); document.getElementById('overlayTitulos').classList.add('hidden'); tocar(sfxClick); }
export function fecharEspiao() { tocar(sfxClick); document.getElementById('overlayEspionar').classList.add('hidden'); }
export function fecharDetalhes() { tocar(sfxClick); document.getElementById('overlayDetalhes').classList.add('hidden'); }
export function fecharSelecaoAlma() { tocar(sfxClick); document.getElementById('overlaySelecaoAlma').classList.add('hidden'); document.getElementById('mainMenu').style.display = 'flex'; }

function renderizarEscolhaModo() {
  const contentEl = byId('introContent');
  const controlsEl = byId('introControls');
  
  contentEl.innerHTML = `<h2 style="color: var(--cyan);">${t('ESCOLHA SEU CONTRATO', 'CHOOSE YOUR CONTRACT', 'ELIGE TU CONTRATO')}</h2>`;

  controlsEl.innerHTML = `
    <div style="display: flex; gap: 20px; justify-content: center; align-items: stretch; flex-wrap: wrap;">
      <button class="btn btn-primary" style="flex: 1; min-width: 250px; padding: 20px; display: flex; flex-direction: column; text-align: left; text-transform: none;" onclick="selecionarModoInicial('guiado')">
        <strong style="font-family: var(--font-pixel); font-size: 12px; color: var(--cyan); margin-bottom: 10px;">${t('CONTRATO GUIADO', 'GUIDED CONTRACT', 'CONTRATO GUIADO')}</strong>
        <p style="font-size: 11px; margin: 0; line-height: 1.5;">${t('Yumi explica os primeiros passos, destaca decisões importantes e suaviza os primeiros dias.', 'Yumi explains the first steps, highlights important decisions, and softens the first few days.', 'Yumi explica los primeros pasos, resalta decisiones importantes y suaviza los primeros días.')}</p>
      </button>
      <button class="btn btn-sell" style="flex: 1; min-width: 250px; padding: 20px; display: flex; flex-direction: column; text-align: left; text-transform: none;" onclick="selecionarModoInicial('cru')">
        <strong style="font-family: var(--font-pixel); font-size: 12px; color: var(--blood-light); margin-bottom: 10px;">${t('CONTRATO CRU', 'RAW CONTRACT', 'CONTRATO CRUDO')}</strong>
        <p style="font-size: 11px; margin: 0; line-height: 1.5;">${t('Você entra direto no Mercado das Almas. Boa sorte, criatura arrogante.', 'You enter the Soul Market directly. Good luck, you arrogant creature.', 'Entras directo al Mercado de las Almas. Buena suerte, criatura arrogante.')}</p>
      </button>
    </div>
  `;
}

window.selecionarModoInicial = function(modo) {
  const appState = getAppState();
  tocar(sfxClick);
  appState.meta.modoInicial = modo;
  
  if (modo === 'cru') {
    // If raw mode, we consider the tutorial "completed" and intro "seen" from the start.
    appState.meta.tutorialConcluido = true;
    appState.meta.introVista = true;
    appState.salvarMeta();
    document.getElementById('overlayIntro').classList.add('hidden');
    abrirSelecaoAlma();
  } else { // modo === 'guiado'
    // If guided, we just save the choice and proceed to the narrative intro.
    appState.salvarMeta();
    introStep = 0;
    renderizarEtapaIntro();
  }
}

function renderizarEtapaIntro() {
  const contentEl = byId('introContent');
  const controlsEl = byId('introControls');
  
  if (introStep < introSteps.length) {
    const step = introSteps[introStep];
    contentEl.innerHTML = `<h2 style="color: var(--pink); margin-bottom: 20px;">${step.title}</h2><p style="font-size: 16px; line-height: 1.8;">${step.text}</p>`;
    controlsEl.innerHTML = `<button class="btn btn-primary" style="padding: 15px 30px; font-size: 14px;" onclick="avancarIntro()">${step.button}</button>`;
  } else {
    // Show "How to Survive"
    contentEl.innerHTML = `<h2 style="color: var(--cyan);">${howToSurviveContent.title}</h2><div style="text-align: left; display: inline-block; font-size: 12px; line-height: 1.7;">${howToSurviveContent.text}</div>`;
    controlsEl.innerHTML = `<button class="btn btn-primary" style="padding: 15px 30px; font-size: 14px;" onclick="finalizarIntro()">${howToSurviveContent.button}</button>`;
  }
}

window.avancarIntro = function() {
  tocar(sfxClick);
  introStep++;
  renderizarEtapaIntro();
}

window.finalizarIntro = function() {
  tocar(sfxClick);
  const appState = getAppState();
  document.getElementById('overlayIntro').classList.add('hidden');
  appState.meta.introVista = true;
  appState.salvarMeta();
  abrirSelecaoAlma(); // Now proceed to character selection
}

export function abrirTelefone() {
  esconderAjudaYumi();
  const estado = getEstado();
  emit('sfx:play', { sfx: sfxClick });
  const select = byId('telTicker'); select.innerHTML = '';
  estado.acoes.filter(a => a.ativa && !a.suspensa).forEach(a => select.innerHTML += `<option value="${a.ticker}">${a.ticker} - ${a.nome}</option>`);
  const grid = byId('contactGrid'); grid.innerHTML = '';
  
  MILAGRES_DATA.forEach(m => {
    let custo = getCustoDinamico(m.custoPct);
    custo /= getGoodMultiplier(estado);
    custo = Math.round(custo);
    const chance = Math.max(5, Math.min(100, m.baseChance + (estado.karma / 2)));
    const corChance = chance >= 50 ? 'var(--mint)' : 'var(--blood-light)';
    const btnDisabled = (estado.saldo < custo || estado.opsRestantes <= 0) ? 'opacity:0.4; cursor:not-allowed;' : '';
    
    grid.innerHTML += `
      <div class="contact-card" style="${btnDisabled}">
        <div class="contact-header">
          <span class="contact-name" style="color:var(--cyan);">${m.nome}</span>
          <span class="contact-risk" style="color:${corChance};">${chance.toFixed(0)}% Sucesso</span>
        </div>
        <div class="contact-desc" style="min-height: auto;">
          ${m.desc}<br><span class="fail-note" style="margin-top:4px; display:block;">${t('Falha:', 'Fail:', 'Fallo:')} ${m.falha}</span>
        </div>
        <button class="contact-btn" style="background:rgba(165,243,252,0.1); border-color:var(--cyan); color:var(--cyan);" onclick="executarLigacao('${m.id}')" ${(estado.saldo < custo || estado.opsRestantes <= 0) ? 'disabled' : ''}>${t('SUPLICAR', 'SUPPLICATE', 'SUPLICAR')} ($${custo.toFixed(0)})</button>
      </div>`;
  });
  byId('overlayTelefone').classList.remove('hidden');
}

export function abrirIntel() {
  esconderAjudaYumi();
  const estado = getEstado();
  emit('sfx:play', { sfx: sfxClick });
  const select = byId('intelTicker'); select.innerHTML = '';
  estado.acoes.filter(a => a.ativa && !a.suspensa).forEach(a => select.innerHTML += `<option value="${a.ticker}">${a.ticker} - ${a.nome}</option>`);
  byId('intelResultado').innerHTML = t('<em>Aguardando sacrifício financeiro para revelar verdades...</em>', '<em>Awaiting financial sacrifice to reveal truths...</em>', '<em>Esperando sacrificio financiero para revelar verdades...</em>');
  byId('overlayIntel').classList.remove('hidden');
  atualizarSliderDemonio();
}

export function atualizarSliderDemonio() {
  const estado = getEstado();
  const ticker = document.getElementById('intelTicker').value;
  const acao = estado.acoes.find(a => a.ticker === ticker);
  if (!acao) return; //NOSONAR
  const propina = parseInt(document.getElementById('demonSlider').value);
  const qtd = estado.carteira[ticker] || 0;
  const posVal = qtd * acao.preco;
  const multEvil = getEvilMultiplier(estado);
  const propinaEfetiva = propina * multEvil;
  // Mesma fórmula de consultarDemonio() (engine.js) — sem isso, o preview
  // mostrava um limiar fixo de 15% mesmo pro Peixe (que na real usa 30%) e
  // ignorava qualquer redução de 'chance_traicao_reducao', fazendo uma
  // propina parecer "segura" (verde) quando ainda resultaria em traição.
  let limiar = estado.personagem === 'peixe' ? posVal * 0.30 : posVal * 0.15;
  limiar *= Math.max(0, 1 - getSomaModificador(estado, 'chance_traicao_reducao'));
  byId('demonCalc').innerHTML = `${t('Propina:', 'Bribe:', 'Soborno:')} <strong>$${propina}</strong> (${t('Poder Efetivo:', 'Effective Power:', 'Poder Efectivo:')} x${multEvil.toFixed(2)}) | ${t('Sua posição:', 'Your position:', 'Tu posición:')} $${posVal.toFixed(2)} | ${t('Limiar seguro:', 'Safe threshold:', 'Umbral seguro:')} <span style="color:${propinaEfetiva >= limiar ? 'var(--mint)' : 'var(--blood-light)'}">$${limiar.toFixed(2)}</span>`;
}

export function abrirTitulos() {
  esconderAjudaYumi();
  emit('sfx:play', { sfx: sfxClick });
  const estado = getEstado();
  const grid = byId('titulosGrid'); grid.innerHTML = '';
  TITULOS_CONFIG.forEach(titulo => {
    const multGood = getGoodMultiplier(estado);
    const minEfetivo = getMinValTituloAjustado(estado, titulo.min);
    const rendimentoEfetivo = getRendimentoTituloAjustado(estado, titulo.rendimento * multGood);
    const minLabel = minEfetivo < titulo.min ? `<s style="opacity:0.5;">$${titulo.min}</s> $${minEfetivo}` : `$${titulo.min}`;
    grid.innerHTML += `<div class="shop-item" style="cursor:default; align-items:flex-start;" tabindex="0"><div class="shop-item-info" style="width:100%;"><h3 style="color:var(--lavender)">${titulo.nome} <span style="font-size:8px; color:var(--text-muted); float:right;">(${t('Valor Face', 'Face Value', 'Valor Nominal')} ${minLabel})</span></h3><p>${titulo.desc}</p><div style="font-size:9px; color:var(--text-dim); margin-top:4px;">${t('Eficácia Cármica', 'Karmic Efficacy:', 'Eficacia Kármica:')} ${(multGood * 100).toFixed(0)}% ${t('no rendimento', 'on yield', 'en el rendimiento')}</div><div style="display:flex; gap:10px; margin-top:8px;"><input type="number" id="inputTit_${titulo.id}" class="stock-qtd-input" style="flex:1; width:auto; font-size:12px;" value="${minEfetivo}" min="${minEfetivo}" oninput="atualizarProjecaoTitulo('${titulo.id}', ${titulo.rendimento})"><button class="btn btn-buy" onclick="comprarTitulo('${titulo.id}', ${titulo.min}, ${titulo.rendimento}, ${titulo.ciclos})" style="flex:1;">${t('CRAVAR PACTO', 'SEAL PACT', 'SELLAR PACTO')}</button></div><div id="projTit_${titulo.id}" style="font-size:9px; color:var(--mint); margin-top:6px; text-align:right;">${t('Retorno Efetivo:', 'Effective Return:', 'Retorno Efectivo:')} ${(rendimentoEfetivo*100).toFixed(1)}% | ${t('Abatimento:', 'Deduction:', 'Deducción:')} $${(minEfetivo * (1 + rendimentoEfetivo)).toFixed(2)}</div></div></div>`;
  });
  byId('overlayTitulos').classList.remove('hidden');
}

export function atualizarProjecaoTitulo(id, rendimento) {
  const estado = getEstado();
  const multGood = getGoodMultiplier(estado);
  const rendimentoEfetivo = getRendimentoTituloAjustado(estado, rendimento * multGood);
  const valFace = Math.max(0, parseInt(document.getElementById(`inputTit_${id}`).value) || 0);
  byId(`projTit_${id}`).textContent = `${t('Retorno Efetivo:', 'Effective Return:', 'Retorno Efectivo:')} ${(rendimentoEfetivo * 100).toFixed(1)}% | ${t('Abatimento:', 'Deduction:', 'Deducción:')} $${(valFace * (1 + rendimentoEfetivo)).toFixed(2)}`;
}

export function abrirEspiao() {
  esconderAjudaYumi();
  const estado = getEstado();
  emit('sfx:play', { sfx: sfxClick });
  const select = byId('selectTraderEspiao'); select.innerHTML = '';
  if (estado.tradersAtivos.length === 0) select.innerHTML = `<option value="">${t('Nenhum trader ativo', 'No active trader', 'Ningún trader activo')}</option>`;
  else estado.tradersAtivos.forEach(trader => select.innerHTML += `<option value="${trader.id}">${trader.nome}</option>`);
  atualizarPainelEspiao();
  document.getElementById('overlayEspionar').classList.remove('hidden');
}

export function atualizarPainelEspiao() {
  const estado = getEstado();
  const select = byId('selectTraderEspiao');
  const painel = byId('dadosTraderEspiao');
  if (!select.value || estado.tradersAtivos.length === 0) { painel.innerHTML = `<div style="text-align:center; color:var(--text-muted);">${t('Nenhum alvo disponível.', 'No target available.', 'Ningún objetivo disponible.')}</div>`; return; }
  const trader = estado.tradersAtivos.find(t => t.id === select.value);
  if (!trader) return;
  let pat = trader.saldo, carteiraHtml = '', temVinculos = false;
  for (let t in trader.carteira) {
    if (trader.carteira[t] > 0) {
      temVinculos = true;
      const objAcao = estado.acoes.find(a => a.ticker === t);
      const totalAcao = trader.carteira[t] * (objAcao ? objAcao.preco : 0);
      pat += totalAcao;
      carteiraHtml += `<div class="portfolio-row"><span class="label" style="color: ${objAcao ? objAcao.cor : 'inherit'}">${t}</span><span class="value font-pixel">${trader.carteira[t]}x ($${totalAcao.toFixed(2)})</span></div>`;
    }
  }
  if (!temVinculos) carteiraHtml = `<div class="portfolio-row" style="justify-content:center;"><span class="label">${t('Nenhum vínculo no momento', 'No bonds at the moment', 'Ningún vínculo por el momento')}</span></div>`;
  painel.innerHTML = `<div class="portfolio-panel"><div class="portfolio-row"><span class="label font-pixel">${t('Perfil', 'Profile', 'Perfil')}</span><span class="value" style="color:var(--yellow);">${trader.perfil.toUpperCase()}</span></div><div class="portfolio-row"><span class="label font-pixel">${t('Almas Livres', 'Free Souls', 'Almas Libres')}</span><span class="value">$${trader.saldo.toFixed(2)}</span></div><div class="portfolio-row"><span class="label font-pixel">${t('Massa Astral', 'Astral Mass', 'Masa Astral')}</span><span class="value" style="color:var(--cyan);">$${pat.toFixed(2)}</span></div><div class="section-title" style="margin-top: 10px; border-top: 1px dashed var(--border); padding-top: 8px;">${t('Vínculos no Abismo', 'Bonds in the Abyss', 'Vínculos en el Abismo')}</div>${carteiraHtml}</div>`;
}

export function abrirDetalhes(ticker) {
  esconderAjudaYumi();
  const estado = getEstado(); //NOSONAR
  tocar(sfxClick);
  const acao = estado.acoes.find(a => a.ticker === ticker);
  if (!acao) return;
  const padrao = padroesMercado[acao.estadoMercado];
  let previsaoHtml = `<div style="color:var(--text-muted); font-size:11px; font-style:italic;">${t('Futuro encoberto. Consulte a Inteligência de Mercado.', 'Hidden future. Consult Market Intelligence.', 'Futuro encubierto. Consulta la Inteligencia de Mercado.')}</div>`;
  if (acao.intelAnjo || acao.intelDemonio) {
    previsaoHtml = '';
    if (acao.intelAnjo) previsaoHtml += `<div style="margin-bottom:8px;"><strong>${t('Sussurro dos Anjos:', 'Angel\'s Whisper:', 'Susurro de los Ángeles:')}</strong><br><span style="font-size:11px;">${acao.intelAnjo}</span></div>`;
    if (acao.intelDemonio) previsaoHtml += `<div><strong>${t('Suborno Abissal:', 'Abyssal Bribe:', 'Soborno Abisal:')}</strong><br><span style="font-size:11px;">${acao.intelDemonio}</span></div>`;
  }
  const playerQtd = estado.carteira[ticker] || 0;
  let tradersHtml = '', acoesNaMesa = 0;
  estado.tradersAtivos.forEach(trader => {
    const tQtd = trader.carteira[ticker] || 0;
    if (tQtd > 0) {
      acoesNaMesa += tQtd;
      tradersHtml += `<div style="display:flex; justify-content:space-between; font-size:11px; padding:2px 0; border-bottom:1px solid rgba(255,255,255,0.05);"><span style="color:var(--yellow)">${trader.nome} (${trader.perfil})</span><span style="color:var(--cyan)">${tQtd}x</span></div>`;
    }
  });
  if (acoesNaMesa === 0) tradersHtml = `<div style="font-size:11px; color:var(--text-muted);">${t('A Mesa dos Condenados ignora esta entidade.', 'The Table ignores this entity.', 'La Mesa de los Condenados ignora esta entidad.')}</div>`;

  const quirkData = QUIRKS[acao.quirk];
  const custoReroll = getCustoDinamico(estado.quirkRollCustoPct || 0.05);
  const btnDisabled = estado.saldo < custoReroll ? 'disabled' : '';
  const quirkHtml = `
    <div style="margin-top:15px;">
      <h3 style="color:var(--peach); font-family:var(--font-pixel); font-size:10px; margin-bottom:5px;">${t('[ ANÁLISE COMPORTAMENTAL ]', '[ BEHAVIORAL ANALYSIS ]', '[ ANÁLISIS DE COMPORTAMIENTO ]')}</h3>
      <div style="background:rgba(0,0,0,0.3); padding:8px; border-radius:3px; border:1px solid var(--border); font-size:11px;">
        <strong style="color:var(--peach)">✦ ${quirkData.nome}:</strong> ${quirkData.desc}<br>
        <button class="btn btn-buy" style="background:var(--panel-alt); border-color:var(--peach); color:var(--peach); width:100%; margin-top:8px; font-size:9px; padding:8px;" onclick="rerollQuirk('${ticker}')" ${btnDisabled}>🔄 ${t('RE-ROLAR QUIRK', 'RE-ROLL QUIRK', 'REHACER QUIRK')} ($${custoReroll})</button>
      </div>
    </div>
  `;

  const d = acao.historico.length > 1 ? acao.preco - acao.historico[acao.historico.length - 2] : 0;
  const dPct = acao.historico.length > 1 ? ((d / acao.historico[acao.historico.length - 2]) * 100).toFixed(2) : '0.00';
  const dCor = d > 0 ? 'var(--mint)' : d < 0 ? 'var(--blood-light)' : 'var(--text-muted)';
  const dSeta = d > 0 ? '▲' : d < 0 ? '▼' : '─';

  const conteudo = `
    <div style="margin-bottom:10px;">
      <div style="font-family:var(--font-vt); font-size:20px; color:${acao.cor};">$${acao.preco.toFixed(2)} <span style="font-size:12px; color:${dCor};">${dSeta} ${Math.abs(dPct)}%</span></div>
      <div style="font-size:11px; color:var(--text-muted); margin-top:4px;">${acao.desc}</div>
      <div style="font-size:11px; color:var(--text-muted); margin-top:6px;">${t('Lastro original', 'Original backing', 'Respaldo original')}: $${acao.precoBase.toFixed(2)} | ${t('Estado', 'State', 'Estado')}: <span style="color:${acao.cor}">${padrao.label}</span> (${t('dia', 'day', 'día')} ${acao.diasNoEstado})</div>
      <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">${t('Sua posse', 'Your holdings', 'Tu posesión')}: ${playerQtd}x</div>
    </div>
    <canvas id="detalhesCanvas" class="sparkline" style="width:100%; height:90px; margin-bottom:12px;"></canvas>
    <div style="margin-bottom:12px;">
      <h3 style="color:var(--cyan); font-family:var(--font-pixel); font-size:10px; margin-bottom:6px;">${t('[ PREVISÃO ]', '[ FORECAST ]', '[ PRONÓSTICO ]')}</h3>
      ${previsaoHtml}
    </div>
    <div style="margin-bottom:12px;">
      <h3 style="color:var(--yellow); font-family:var(--font-pixel); font-size:10px; margin-bottom:6px;">${t('[ A MESA DOS CONDENADOS ]', '[ THE TABLE OF THE CONDEMNED ]', '[ LA MESA DE LOS CONDENADOS ]')}</h3>
      ${tradersHtml}
    </div>
    ${quirkHtml}
  `;

  byId('detalhesNome').innerHTML = `${t('👁️ SONDANDO:', '👁️ PROBING:', '👁️ SONDEANDO:')} ${acao.nome}`;
  byId('detalhesNome').style.color = acao.cor;
  byId('detalhesConteudo').innerHTML = conteudo;
  byId('overlayDetalhes').classList.remove('hidden');

  setTimeout(() => desenharGraficoDetalhes(acao), 50);
}

export function desenharGraficoDetalhes(acao) {
  const c = document.getElementById('detalhesCanvas');
  if(!c) return;
  const ctx = c.getContext('2d');
  const w = c.offsetWidth;
  const h = c.offsetHeight;
  c.width = w;
  c.height = h;
  const hist = acao.historico;
  if(hist.length < 2) return;

  const min = Math.min(...hist) * 0.95;
  const max = Math.max(...hist) * 1.05;
  
  ctx.clearRect(0, 0, w, h);

  if (getAppState().config && getAppState().config.candlesticks) {
    const numCandles = hist.length - 1;
    const candleWidth = Math.max(2, (w / numCandles) * 0.6);
    const spacing = (w / numCandles) * 0.4;
    const yS = h / (max - min);

    for(let i = 1; i < hist.length; i++) {
        const close = hist[i];
        const open = hist[i-1];
        const isBull = close >= open;
        
        const volatility = Math.abs(close - open) * 0.5;
        const high = Math.max(open, close) + volatility;
        const low = Math.min(open, close) - volatility;

        const x = (i - 1) * (candleWidth + spacing) + spacing / 2;
        const color = isBull ? '#bbf7d0' : '#fca5a5';

        // Pavio da vela (Sombra)
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x + candleWidth / 2, h - (high - min) * yS);
        ctx.lineTo(x + candleWidth / 2, h - (low - min) * yS);
        ctx.stroke();

        // Corpo da vela
        ctx.fillStyle = color;
        const bodyY = isBull ? h - (close - min) * yS : h - (open - min) * yS;
        const bodyH = Math.max(2, Math.abs(close - open) * yS);
        ctx.fillRect(x, bodyY, candleWidth, bodyH);
    }
  } else {
    const xS = w / (hist.length - 1);
    const yS = h / (max - min);
    const corHex = resolverCorHex(acao.cor);

    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, corHex + '55');
    g.addColorStop(1, 'transparent');

    ctx.beginPath();
    ctx.moveTo(0, h - (hist[0] - min) * yS);
    for(let i = 1; i < hist.length; i++) ctx.lineTo(i * xS, h - (hist[i] - min) * yS);
    ctx.lineTo(w, h); ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fillStyle = g; ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, h - (hist[0] - min) * yS);
    for(let i = 1; i < hist.length; i++) ctx.lineTo(i * xS, h - (hist[i] - min) * yS);
    ctx.strokeStyle = corHex;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

export function abrirSelecaoAlma() {
  tocar(sfxClick);
  const appState = getAppState(); //NOSONAR
  const grid = document.getElementById('gridAlmas'); grid.innerHTML = '';
  Object.values(personagensData).forEach(p => {
    const desbloqueado = appState.meta.desbloqueados.includes(p.id) || appState.cheats.tudo;
    const opacidade = desbloqueado ? '1' : '0.3';
    const cursor = desbloqueado ? 'pointer' : 'not-allowed';
    const borda = appState.personagemSelecionado === p.id ? 'var(--cyan)' : 'var(--border)';
    const nome = desbloqueado ? p.nome : t('??? Missão de Reencarnação', '??? Reincarnation Mission', '??? Misión de Reencarnación');
    const desc = desbloqueado ? p.desc : (p.missao || t('Reencarnação bloqueada.', 'Reincarnation locked.', 'Reencarnación bloqueada.'));
    // Retrato quando existe (SPRITES_PERSONAGENS em data.js); senão cai no
    // emoji de sempre — mesmo padrão de fallback de SPRITES_ENTIDADES, pra
    // quem ainda não tem arte pronta (ex.: unicornio, sabugueiro) continuar
    // funcionando exatamente como antes.
    const retrato = SPRITES_PERSONAGENS[p.id]
      ? `<img src="${SPRITES_PERSONAGENS[p.id]}" alt="${nome}" loading="lazy" style="width:100%; aspect-ratio:1; object-fit:cover; border-radius:4px; margin-bottom:6px; border:1px solid ${borda};">`
      : `<div style="font-size:30px; margin-bottom:5px;">${p.icone}</div>`;
    grid.innerHTML += `<div style="border:1px solid ${borda}; opacity:${opacidade}; cursor:${cursor}; padding:10px; border-radius:var(--radius); width:150px; background:var(--panel);" onclick="selecionarAlma('${p.id}')">${retrato}<div style="font-family:var(--font-pixel); font-size:10px; color:var(--pink); margin-bottom:5px;">${nome}</div><div style="font-size:10px; color:var(--text-muted);">${desc}</div></div>`;
  });
  renderizarDossieAlma();
  document.getElementById('mainMenu').style.display = 'none';
  document.getElementById('overlaySelecaoAlma').classList.remove('hidden');
}

// Dossiê da alma selecionada: o campo `lore` de personagensData (ver
// extra/Lore.docx §4 "A Balança Cármica"). Fica num painel próprio, e não
// dentro de cada card, porque são 13 cards de 150px — 13 parágrafos ali
// viraria um muro que ninguém lê. Aqui aparece um de cada vez, na largura
// inteira, e só pra quem clicou (ou seja, pra quem demonstrou interesse).
//
// Existe porque as duas pontas do ciclo de reencarnação nunca se tocavam: os
// finais dizem "você vai renascer como um peixe-pescador nas profundezas", e
// a tela seguinte oferecia o Peixe Dourado como "Pedágios 20% maiores" — uma
// ficha técnica. O Pedágio maior É a pressão da água; faltava dizer isso.
function renderizarDossieAlma() {
  const painel = byId('almaDossie');
  if (!painel) return;
  const appState = getAppState();
  const p = personagensData[appState.personagemSelecionado];
  const desbloqueado = p && (appState.meta.desbloqueados.includes(p.id) || appState.cheats.tudo);
  if (!p || !desbloqueado || !p.lore) { painel.innerHTML = ''; return; }
  painel.innerHTML = `<div class="alma-dossie-cabecalho">${p.icone} ${p.nome}</div><div class="alma-dossie-lore">${p.lore}</div>`;
}

export function selecionarAlma(id) {
  const appState = getAppState(); //NOSONAR
  if(!appState.meta.desbloqueados.includes(id) && !appState.cheats.tudo) return;
  tocar(sfxClick);
  appState.setPersonagem(id);
  abrirSelecaoAlma();
}

export function abrirSindicato(ticker) {
  const estado = getEstado();
  esconderAjudaYumi();
  emit('sfx:play', { sfx: sfxClick });
  document.getElementById('sindicatoOverlay').classList.remove('hidden');
  
  const selectEl = document.getElementById('sindicatoTicker');
  if (selectEl) {
    selectEl.innerHTML = '';
    estado.acoes.filter(a => a.ativa && !a.suspensa).forEach(a => {
      selectEl.innerHTML += `<option value="${a.ticker}" ${ticker === a.ticker ? 'selected' : ''}>${a.ticker} - ${a.nome}</option>`;
    });
  }

  window.atualizarCrimesSindicato = () => {
    const currentTicker = selectEl ? selectEl.value : ticker;
    const susp = estado.suspeita || 0;
    byId('valorSuspeita').textContent = `${susp}%`;
    byId('barraSuspeita').style.width = `${Math.min(100, susp)}%`;
    
    const grid = byId('listaCrimes');
    grid.innerHTML = '';
    
    SINDICATO_CRIMES.forEach(crime => {
      let custo = getCustoDinamico(crime.custoPct);
      custo /= getEvilMultiplier(estado);
      custo = Math.round(custo);
      const suspGanha = getSuspeitaDinamica(crime.suspeitaBase, false);
      const corSusp = suspGanha > 0 ? 'var(--blood)' : 'var(--mint)';
      const sinalSusp = suspGanha > 0 ? '+' : '';
      
      const btnDisabled = estado.saldo < custo ? 'opacity:0.4; cursor:not-allowed;' : '';
      
      grid.innerHTML += `
        <div class="shop-item" style="cursor:default; align-items:center; ${btnDisabled}">
          <div class="shop-item-info" style="flex:1;">
            <h3 style="color:var(--blood-light); margin-bottom:4px;">${crime.nome}</h3>
            <p style="font-size:10px; color:var(--text-dim);">${crime.desc}</p>
            <div style="font-size:10px; margin-top:5px; color:${corSusp};">Suspeita: ${sinalSusp}${suspGanha}%</div>
          </div>
          <button class="btn btn-buy" style="background:var(--panel-alt); border-color:var(--blood); color:var(--blood-light); min-width:80px;" 
            onclick="contratarCrime('${crime.id}', '${currentTicker}')" ${estado.saldo < custo ? 'disabled' : ''}>
            $${custo.toFixed(0)}
          </button>
        </div>`;
    });
  };

  if (selectEl) {
    selectEl.onchange = window.atualizarCrimesSindicato;
  }
  
  window.atualizarCrimesSindicato();
}
window.abrirSindicato = abrirSindicato;

window.atualizarTickerNoticias = function() {
    const estado = getEstado();
    if (!estado || !estado.acoes) return;
    const ativas = estado.acoes.filter(a => a.ativa && !a.suspensa);
    if (ativas.length === 0) return;

    const acao = ativas[Math.floor(Math.random() * ativas.length)];
    const d = acao.historico.length > 1 ? acao.preco - acao.historico[acao.historico.length - 2] : 0;
    const seta = d > 0 ? '▲' : d < 0 ? '▼' : '─';
    
    let noticiasPool;
    if (d > 0) {
        noticiasPool = noticiasPositivas[acao.ticker];
    } else if (d < 0) {
        noticiasPool = noticiasNegativas[acao.ticker];
    }

    let msg = t('...o vazio sussurra em estática...', '...the void whispers in static...', '...el vacío susurra en estática...');
    if (noticiasPool && noticiasPool.length > 0) {
        msg = noticiasPool[Math.floor(Math.random() * noticiasPool.length)];
    }

    const tickerBar = byId('tickerBar');
    if (tickerBar) {
        // O conteúdo vai dentro de .ticker-conteudo (ver style.css): a barra é
        // a janela, o span é a fita que rola. Antes o texto era filho direto
        // da barra e ficava cortado na borda quando não cabia.
        const texto = `<span style="color:${acao.cor}">[${acao.ticker} ${seta}]</span> ${msg}`;
        // Velocidade constante em caracteres por segundo, não duração fixa:
        // com duração fixa a manchete longa atravessaria rápido demais pra ser
        // lida e a curta se arrastaria. O piso evita que uma manchete de duas
        // palavras pisque na tela.
        const duracao = Math.max(14, (msg.length + acao.ticker.length + 4) * 0.22);
        tickerBar.innerHTML = `<span class="ticker-conteudo" style="animation-duration:${duracao.toFixed(1)}s">${texto}</span>`;
    }
}

export function fecharSindicato() {
  tocar(sfxClick);
  byId('sindicatoOverlay').classList.add('hidden');
}
window.fecharSindicato = fecharSindicato;

export function setupYumiHelpListeners() {
    const elementsToHelp = {
        '#btnAbrirIntel': '#btnAbrirIntel',
        '#btnSindicatoSidebar': '#btnSindicatoSidebar',
        '#btnAbrirTitulos': '#btnAbrirTitulos',
        '#btnAbrirTelefone': '#btnAbrirTelefone',
        '#btnAvancar': '#btnAvancar',
        '#cardMeta': '#cardMeta',
        '#cardKarma': '#cardKarma',
        '#painelTraders': '#painelTraders',
        '.col-main .portfolio-wrap': '.col-main .portfolio-wrap'
    };

    for (const selector in elementsToHelp) {
        const el = document.querySelector(selector);
        if (el) {
            if (el.dataset.yumiHelpBound === 'true') continue;
            el.dataset.yumiHelpBound = 'true';

            const key = elementsToHelp[selector];
            el.addEventListener('mouseenter', () => mostrarAjudaYumi(el, key));
            el.addEventListener('focus', () => mostrarAjudaYumi(el, key));
            el.addEventListener('mouseleave', esconderAjudaYumi);
            el.addEventListener('blur', esconderAjudaYumi);
        }
    }
}