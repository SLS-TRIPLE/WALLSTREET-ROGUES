// ================================================
// multiplayer.js
// Controlador da tela de Multiplayer — cobre os dois modos:
//   - Local (WiFi), via rede.js — Fase 1.
//   - Online (nuvem), via redeOnline.js — Fase 2.
// Ambos expõem a MESMA interface pra ação em jogo (enviarAcao/onEstado/
// onErro/estaConectado/getMeuId/desconectar), então a tela de jogo, o
// render e os botões de compra/venda/avançar são um código só,
// independente de qual transporte está ativo — é exatamente isso que
// evita reescrever a UI quando a Fase 2 entrou.
//
// Deliberadamente independente do `estado` singleton do jogo single-player
// (state.js) — a sala compartilhada vive só aqui, espelhando o que o
// transporte ativo manda a cada atualização.
//
// Escopo: mercado compartilhado com compra/venda, avanço de rotação por
// "todos prontos" (sem host fixo), Karma, Pactos, Sinergias, Títulos, Rank
// de Ciclo/Meta dinâmica, Sindicato, Súplica Divina e Intel — cada jogador
// evolui sozinho dentro do mesmo mercado e do mesmo relógio de sala. Quem
// não bate a própria Meta no Julgamento é só marcado eliminado (vira
// espectador), os outros continuam. Ver SETUP-MULTIPLAYER.md pra o que foi
// simplificado (sem Personagens/Drift Cármico; alguns milagres/crimes
// adaptados por dependerem de sistemas exclusivos do single-player).
// ================================================
import { t, upgradesData, sinergiasData, TITULOS_CONFIG, SINDICATO_CRIMES, SPRITES_ENTIDADES, acoesData, padroesMercado } from './data.js';
import { patrimonioJogador, getAlinhamentoJogador } from './progressao.js';
import { desenharSparkline } from './ui.js';
import { estaPresente } from './presenca.js';
import { getMilagresDisponiveis } from './suplicas.js';
import { traduzirEvento, traduzirErro, traduzirResultadoDireto, traduzirInfoDemonio } from './eventosMultiplayer.js';
import { escapeHtml } from './sanitize.js';
import * as redeLocal from './rede.js';
import * as redeOnline from './redeOnline.js';

let redeAtiva = redeLocal;
let modoAtivo = 'local'; // 'local' | 'online', só pra exibição (código da sala etc.)
let ultimaSala = null; // última `sala` recebida — usada pra popular o <select> de tickers nos modais de ação sob demanda

function byId(id) {
  return document.getElementById(id);
}

export function abrirMultiplayer() {
  document.getElementById('mainMenu').style.display = 'none';
  byId('overlayMultiplayerHub').classList.remove('hidden');
  const status = byId('mpStatusConexao');
  if (status) status.textContent = '';
  selecionarModoMultiplayer('local');
}

window.abrirMultiplayer = abrirMultiplayer;

window.fecharMultiplayerHub = function () {
  byId('overlayMultiplayerHub').classList.add('hidden');
  document.getElementById('mainMenu').style.display = 'flex';
};

window.selecionarModoMultiplayer = selecionarModoMultiplayer;
function selecionarModoMultiplayer(modo) {
  const local = modo === 'local';
  byId('mpBlocoLocal').style.display = local ? 'block' : 'none';
  byId('mpBlocoOnline').style.display = local ? 'none' : 'block';
  byId('mpTabLocal').classList.toggle('btn-primary', local);
  byId('mpTabOnline').classList.toggle('btn-primary', !local);
  const status = byId('mpStatusConexao');
  if (status) status.textContent = '';
}

function iniciarSalaComum() {
  redeAtiva.onEstado(renderizarSalaMultiplayer);
  redeAtiva.onErro((codigoOuMsg, params) => {
    // O transporte (rede.js/redeOnline.js) passa adiante o que o servidor
    // mandou: quase sempre um código estável (ex.: 'fundos_insuficientes'),
    // às vezes com parâmetros (ex.: 'valor_minimo_titulo' + o mínimo em si),
    // mas também pode já ser uma frase pronta no idioma certo (erros gerados
    // no próprio transporte, tipo conexão perdida). `traduzirErro` cobre os
    // três casos — devolve o código sem tradução reconhecida como está.
    const msg = traduzirErro(codigoOuMsg, params);
    const erroEl = byId('mpErro');
    if (erroEl) erroEl.textContent = msg;
    // `#mpErro` vive na tela de baixo — invisível atrás de qualquer modal
    // aberto por cima (Títulos, Ações). Espelha o erro no modal que
    // estiver visível no momento, senão ele passa despercebido.
    mostrarFeedbackModal(msg, true);
  });
  redeAtiva.onIntel(mostrarResultadoAcao);
  byId('overlayMultiplayerHub').classList.add('hidden');
  byId('overlayMultiplayerJogo').classList.remove('hidden');
  const codigoWrap = byId('mpCodigoSalaWrap');
  if (codigoWrap) codigoWrap.style.display = modoAtivo === 'online' ? 'block' : 'none';
}

window.entrarNaSalaMultiplayer = async function () {
  const ip = byId('mpInputIp').value.trim();
  const porta = byId('mpInputPorta').value.trim() || '3000';
  const nome = byId('mpInputNome').value.trim() || t('Condenado Anônimo', 'Anonymous Condemned', 'Condenado Anónimo', '匿名罪人');
  const status = byId('mpStatusConexao');

  if (!ip) {
    status.textContent = t('Digite o endereço IP do host.', "Enter the host's IP address.", 'Ingresa la dirección IP del host.', '请输入主机的IP地址。');
    return;
  }

  status.textContent = t('Conectando...', 'Connecting...', 'Conectando...', '连接中……');
  try {
    redeAtiva = redeLocal;
    modoAtivo = 'local';
    await redeLocal.conectar(`ws://${ip}:${porta}`, nome);
    iniciarSalaComum();
  } catch (err) {
    status.textContent = (err.message && traduzirErro(err.message, err.erroParams)) || t('Falha na conexão.', 'Connection failed.', 'Fallo de conexión.', '连接失败。');
  }
};

window.entrarNaSalaOnline = async function () {
  const codigo = byId('mpInputCodigoSala').value.trim();
  const nome = byId('mpInputNomeOnline').value.trim() || t('Condenado Anônimo', 'Anonymous Condemned', 'Condenado Anónimo', '匿名罪人');
  const status = byId('mpStatusConexao');

  status.textContent = t('Conectando...', 'Connecting...', 'Conectando...', '连接中……');
  try {
    redeAtiva = redeOnline;
    modoAtivo = 'online';
    await redeOnline.conectar(codigo, nome);
    iniciarSalaComum();
  } catch (err) {
    status.textContent = (err.message && traduzirErro(err.message, err.erroParams)) || t('Falha na conexão.', 'Connection failed.', 'Fallo de conexión.', '连接失败。');
  }
};

window.sairDaSalaMultiplayer = function () {
  redeAtiva.desconectar();
  byId('overlayMultiplayerJogo').classList.add('hidden');
  byId('overlayMultiplayerHub').classList.remove('hidden');
};

window.mpComprar = function (ticker) {
  const qtdEl = byId(`mpQtd-${ticker}`);
  const qtd = Math.max(1, parseInt(qtdEl?.value) || 1);
  redeAtiva.enviarAcao('comprar', { ticker, qtd });
};

window.mpVender = function (ticker) {
  const qtdEl = byId(`mpQtd-${ticker}`);
  const qtd = Math.max(1, parseInt(qtdEl?.value) || 1);
  redeAtiva.enviarAcao('vender', { ticker, qtd });
};

// Evita que um clique duplo (ou impaciência esperando o Realtime confirmar)
// dispare a mesma ação de avanço duas vezes seguidas — cada clique real só
// deveria avançar UM dia por vez.
const ultimoClique = {};
function comDebounce(nomeAcao, fn, intervaloMs = 1000) {
  return function (...args) {
    const agora = Date.now();
    if (ultimoClique[nomeAcao] && agora - ultimoClique[nomeAcao] < intervaloMs) return;
    ultimoClique[nomeAcao] = agora;
    fn(...args);
  };
}

window.mpMarcarPronto = comDebounce('pronto', () => {
  redeAtiva.enviarAcao('marcarPronto');
});

// Botão de emergência: força a rotação a avançar sem esperar todo mundo
// ficar pronto (útil se alguém travou/ficou fantasma na sala).
window.mpForcarAvanco = comDebounce('forcar', () => {
  redeAtiva.enviarAcao('avancarDia');
});

window.mpAbrirTitulos = function () {
  const feedback = byId('mpTitulosFeedback');
  if (feedback) feedback.textContent = '';
  const grid = byId('mpTitulosGrid');
  if (grid) {
    grid.innerHTML = TITULOS_CONFIG.map((cfg) => `
      <div class="sidebar-box">
        <div style="font-family:var(--font-pixel); font-size:11px; color:var(--yellow);">${cfg.nome}</div>
        <div style="font-size:10px; color:var(--text-dim); margin:6px 0;">${cfg.desc}</div>
        <div style="font-size:10px; color:var(--text-muted); margin-bottom:6px;">${t('Mínimo', 'Minimum', 'Mínimo', '最低')}: $${cfg.min}</div>
        <div class="qty-controls">
          <input type="number" id="mpTitInput-${cfg.id}" class="stock-qtd-input" value="${cfg.min}" min="${cfg.min}">
          <button class="btn btn-titulo" onclick="mpComprarTitulo('${cfg.id}')">${t('ALOCAR', 'ALLOCATE', 'ASIGNAR', '分配')}</button>
        </div>
      </div>`).join('');
  }
  byId('overlayMpTitulos')?.classList.remove('hidden');
};

window.mpFecharTitulos = function () {
  byId('overlayMpTitulos')?.classList.add('hidden');
};

window.mpComprarTitulo = function (tipoId) {
  const input = byId(`mpTitInput-${tipoId}`);
  const valorFace = Math.floor(Number(input?.value) || 0);
  redeAtiva.enviarAcao('comprarTitulo', { tipoId, valorFace });
  mpFecharTitulos();
};

window.mpEscolherPacto = function (upgradeId) {
  redeAtiva.enviarAcao('escolherPacto', { upgradeId });
};

function renderizarSalaMultiplayer(sala) {
  ultimaSala = sala;
  const meuId = redeAtiva.getMeuId();
  const meu = sala.jogadores.find((j) => j.id === meuId);

  const diaEl = byId('mpDia');
  if (diaEl) diaEl.textContent = `${sala.dia}/${sala.diasPorCiclo || 10} — ${t('Ciclo', 'Cycle', 'Ciclo', '周期')} ${sala.quinzena || 1}`;

  const codigoEl = byId('mpCodigoSalaValor');
  if (codigoEl && sala.codigo) codigoEl.textContent = sala.codigo;

  const grid = byId('mpStockGrid');
  if (grid) {
    const desabilitado = !meu || meu.eliminado;
    grid.innerHTML = sala.acoes.map((a) => {
      const d = a.historico.length > 1 ? a.preco - a.historico[a.historico.length - 2] : 0;
      const seta = d > 0 ? '▲' : d < 0 ? '▼' : '─';
      const dir = d > 0 ? 'up' : d < 0 ? 'down' : 'flat';
      const percentual = a.historico.length > 1 ? ((d / a.historico[a.historico.length - 2]) * 100).toFixed(1) : '0.0';
      // O servidor manda `a.nome` já "assado" num idioma fixo (não tem como
      // saber o idioma de cada jogador) — usamos o nome local, resolvido
      // pelo ticker, que já vem no idioma certo pra quem está vendo.
      const nomeLocal = acoesData.find((x) => x.ticker === a.ticker)?.nome || a.nome;
      return `
        <div class="stock-card">
          <div class="stock-header">
            <div>
              <div class="stock-ticker font-pixel" style="color:${a.cor}">${a.ticker}</div>
              <div class="stock-name">${nomeLocal}</div>
            </div>
            <div class="stock-price-block">
              <div class="stock-price ${dir}">$${a.preco.toFixed(2)}</div>
              <div class="stock-delta ${dir}-text font-pixel">${seta} ${Math.abs(percentual)}%</div>
            </div>
          </div>
          ${SPRITES_ENTIDADES[a.ticker] ? `<img class="stock-sprite-banner" src="${SPRITES_ENTIDADES[a.ticker]}" alt="${nomeLocal}" style="border-color:${a.cor}" loading="lazy">` : ''}
          <canvas id="spark-${a.ticker}" class="sparkline"></canvas>
          <div style="font-size:10px; color:var(--text-muted); text-align:center; margin:6px 0;">${t('Disponível', 'Available', 'Disponible', '可用')}: ${a.disponivel} / ${a.supplyTotal}</div>
          <div class="qty-controls">
            <span class="qty-label font-pixel">${t('Qtd:', 'Qty:', 'Cant.:', '数量：')}</span>
            <input type="number" id="mpQtd-${a.ticker}" class="stock-qtd-input" value="1" min="1" ${desabilitado ? 'disabled' : ''}>
          </div>
          <div class="stock-actions">
            <button class="btn btn-buy" onclick="mpComprar('${a.ticker}')" ${desabilitado ? 'disabled' : ''}>▲ ${t('INV', 'SUM', 'INV', '召')}</button>
            <button class="btn btn-sell" onclick="mpVender('${a.ticker}')" ${desabilitado ? 'disabled' : ''}>▼ ${t('BAN', 'BAN', 'DES', '驱')}</button>
          </div>
        </div>`;
    }).join('');
    // Canvas só tem largura/altura reais depois de estar no DOM — desenha
    // no próximo tick, mesmo padrão que o single-player usa (ui.js).
    setTimeout(() => sala.acoes.forEach((a) => desenharSparkline(a)), 0);
  }

  const painelJogadores = byId('mpJogadores');
  if (painelJogadores) {
    painelJogadores.innerHTML = sala.jogadores.map((j) => `
      <div class="portfolio-row">
        <span class="label">${j.eliminado ? '💀 ' : j.pronto ? '✔ ' : ''}${escapeHtml(j.nome)}${j.rankUltimoCiclo ? ` [${j.rankUltimoCiclo}]` : ''}${j.id === sala.hostId ? ' 👑' : ''}${j.id === meuId ? ` (${t('você', 'you', 'tú', '你')})` : ''}</span>
        <span class="value font-pixel">$${j.saldo.toFixed(2)}</span>
      </div>`).join('');
  }

  renderizarMeuStatus(meu, sala);

  // No Local (WiFi) não existe jogador fantasma — a conexão WebSocket cai
  // na hora e o servidor já remove quem desconectou. No Online, sem
  // presença recente (heartbeat) o jogador não conta como "precisa ficar
  // pronto" (ver presenca.js) — sem isso, uma aba fechada sem clicar em
  // Sair travaria a sala esperando um pronto que nunca chega.
  const ativos = sala.jogadores.filter((j) => !j.eliminado && (modoAtivo === 'local' || estaPresente(j)));
  const prontos = ativos.filter((j) => j.pronto).length;
  const statusProntos = byId('mpStatusProntos');
  if (statusProntos) statusProntos.textContent = `${prontos}/${ativos.length} ${t('prontos pra avançar a rotação', 'ready to advance the rotation', 'listos para avanzar la rotación', '已准备好推进轮转')}`;

  const btnPronto = byId('btnMpPronto');
  if (btnPronto) {
    const jaPronto = !!meu?.pronto;
    btnPronto.textContent = jaPronto ? `✔ ${t('PRONTO (clique pra desmarcar)', 'READY (click to unmark)', 'LISTO (clic para desmarcar)', '已准备（点击取消）')}` : `▶ ${t('MARCAR COMO PRONTO', 'MARK AS READY', 'MARCAR COMO LISTO', '标记为已准备')}`;
    btnPronto.classList.toggle('btn-primary', !jaPronto);
    btnPronto.classList.toggle('btn-buy', jaPronto);
    btnPronto.disabled = !meu || meu.eliminado;
  }

  const log = byId('mpLog');
  if (log) {
    // O servidor manda `{codigo, params}` — nunca `{tag, msg}` prontos —
    // porque não sabe em que idioma cada jogador conectado está (ver
    // eventosMultiplayer.js). Cada cliente traduz pro próprio idioma aqui.
    log.innerHTML = sala.log.map((l) => {
      const { tag, msg } = traduzirEvento(l.codigo, l.params);
      return `<div class="news-entry"><span class="tag">[${tag}]</span> ${msg}</div>`;
    }).join('');
  }

  renderizarJulgamentoMp(meu);
}

const NOME_ALINHAMENTO = {
  anjo: t('Luz', 'Light', 'Luz', '光明'),
  demonio: t('Abismo', 'Abyss', 'Abismo', '深渊'),
  normal: t('Cinza', 'Grey', 'Gris', '灰色'),
};

function renderizarMeuStatus(meu, sala) {
  const painel = byId('mpMeuStatus');
  if (!painel) return;
  if (!meu) { painel.innerHTML = ''; return; }

  const patrimonio = patrimonioJogador(meu, sala);
  const pctMeta = meu.meta > 0 ? Math.min(100, (patrimonio / meu.meta) * 100) : 100;
  const alinhamento = NOME_ALINHAMENTO[getAlinhamentoJogador(meu)];

  const pactosHtml = (meu.upgrades || []).map((id) => {
    const up = upgradesData.find((u) => u.id === id);
    return `<span class="stock-name" style="border:1px solid var(--border); border-radius:4px; padding:2px 6px; margin:2px; display:inline-block;">${up?.nome || id}</span>`;
  }).join('') || `<span class="stock-name">${t('Nenhum pacto ainda.', 'No pacts yet.', 'Ningún pacto todavía.', '还没有契约。')}</span>`;

  const sinergiasHtml = Object.entries(meu.contagemSinergias || {}).filter(([, qtd]) => qtd > 0).map(([tagId, qtd]) => {
    const dados = sinergiasData[tagId];
    if (!dados) return '';
    const tierAtual = [...dados.tiers].reverse().find((tier) => qtd >= tier.req);
    return `<div class="portfolio-row"><span class="label">${dados.icone} ${dados.nome} (${qtd})</span><span class="value font-pixel" style="font-size:12px;">${tierAtual ? tierAtual.nome : '—'}</span></div>`;
  }).join('');

  painel.innerHTML = `
    <div class="stat-card" style="margin-bottom:6px;"><div class="stat-label">🩸 ${t('Almas Livres', 'Free Souls', 'Almas Libres', '自由灵魂')}</div><div class="stat-value">$${meu.saldo.toFixed(2)}</div></div>
    <div class="stat-card" style="margin-bottom:6px;"><div class="stat-label">💀 ${t('Peso da Alma', 'Soul Weight', 'Peso del Alma', '灵魂重量')}</div><div class="stat-value">$${patrimonio.toFixed(2)}</div></div>
    <div class="stat-card" style="margin-bottom:6px;">
      <div class="stat-label">🎯 ${t('Meta do Ciclo', 'Cycle Goal', 'Meta del Ciclo', '周期目标')}</div><div class="stat-value">$${meu.meta}</div>
      <div class="goal-bar-wrap"><div class="goal-bar-fill" style="width:${pctMeta}%"></div></div>
    </div>
    <div class="stat-card" style="margin-bottom:10px;"><div class="stat-label">⚖️ ${t('Karma', 'Karma', 'Karma', '业力')} · 🕵️ ${t('Suspeita', 'Suspicion', 'Sospecha', '嫌疑')}</div><div class="stat-value">${meu.karma || 0} · ${alinhamento} — ${meu.suspeita || 0}%</div></div>
    <button class="btn btn-titulo full-btn" style="margin-bottom:8px;" onclick="mpAbrirTitulos()" ${meu.eliminado ? 'disabled' : ''}>📜 ${t('PACTOS DE DÍZIMO', 'TITHE PACTS', 'PACTOS DE DIEZMO', '什一税契约')}</button>
    <button class="btn btn-phone full-btn" style="margin-bottom:8px; background:var(--cyan); border-color:var(--cyan); color:var(--bg);" onclick="mpAbrirAcoes('suplica')" ${meu.eliminado ? 'disabled' : ''}>👼 ${t('SÚPLICA DIVINA', 'DIVINE SUPPLICATION', 'SÚPLICA DIVINA', '神圣祈愿')}</button>
    <button class="btn full-btn" style="margin-bottom:8px; background:var(--blood); border-color:var(--blood); color:var(--text);" onclick="mpAbrirAcoes('sindicato')" ${meu.eliminado ? 'disabled' : ''}>🕸️ ${t('SINDICATO', 'SYNDICATE', 'SINDICATO', '辛迪加')}</button>
    <button class="btn btn-intel full-btn" style="margin-bottom:10px;" onclick="mpAbrirAcoes('intel')" ${meu.eliminado ? 'disabled' : ''}>🔮 ${t('CLARIVIDÊNCIA (INTEL)', 'CLAIRVOYANCE (INTEL)', 'CLARIVIDENCIA (INTEL)', '洞察（情报）')}</button>
    <div class="section-title" style="margin:0 0 6px;">✞ ${t('pactos ativos', 'active pacts', 'pactos activos', '生效契约')}</div>
    <div style="margin-bottom:10px;">${pactosHtml}</div>
    ${sinergiasHtml ? `<div class="section-title" style="margin:0 0 6px;">✨ ${t('ressonâncias', 'resonances', 'resonancias', '共鸣')}</div><div class="portfolio-wrap" style="margin-bottom:10px;">${sinergiasHtml}</div>` : ''}
  `;
}

function renderizarJulgamentoMp(meu) {
  const overlay = byId('overlayMpJulgamento');
  if (!overlay) return;
  if (!meu || !meu.ofertaPactos) { overlay.classList.add('hidden'); return; }

  const rank = meu.rankUltimoCiclo;
  const desempenho = (meu.desempenhoUltimoCiclo || 0).toFixed(1);
  const titulo = byId('mpJulgamentoTitulo');
  if (titulo) titulo.textContent = t(`Julgamento superado — Rank ${rank}`, `Judgment passed — Rank ${rank}`, `Juicio superado — Rank ${rank}`, `审判通过——${rank}级`);
  const desc = byId('mpJulgamentoDesc');
  if (desc) desc.textContent = t(`Você passou ${desempenho}% da Meta. Escolha uma recompensa:`, `You exceeded the Goal by ${desempenho}%. Choose a reward:`, `Superaste la Meta en ${desempenho}%. Elige una recompensa:`, `你超出目标${desempenho}%。请选择奖励：`);

  const grid = byId('mpJulgamentoGrid');
  if (grid) {
    const opcoesHtml = meu.ofertaPactos.opcoes.map((id) => {
      const up = upgradesData.find((u) => u.id === id);
      return `<button class="shop-item" onclick="mpEscolherPacto('${id}')" style="display:block; width:100%; text-align:left; margin-bottom:8px;">
        <div style="font-family:var(--font-pixel); font-size:11px; color:var(--yellow);">${up?.nome || id}</div>
        <div style="font-size:10px; color:var(--text-dim);">${up?.desc || ''}</div>
      </button>`;
    }).join('');
    const dinheiroHtml = `<button class="shop-item" onclick="mpEscolherPacto('DINHEIRO')" style="display:block; width:100%; text-align:left; border-color:var(--mint);">
      <div style="font-family:var(--font-pixel); font-size:11px; color:var(--mint);">${t('Dinheiro', 'Cash', 'Dinero', '现金')}</div>
      <div style="font-size:10px; color:var(--text-dim);">+$${meu.ofertaPactos.dinheiro}</div>
    </button>`;
    grid.innerHTML = opcoesHtml + dinheiroHtml;
  }
  overlay.classList.remove('hidden');
}

// ================================================
// Ações extras (Fase B): Súplica Divina, Sindicato, Intel — um modal só,
// com abas, compartilhando o mesmo <select> de ticker-alvo entre elas.
// ================================================
let abaAcoesAtual = 'suplica';

window.mpAbrirAcoes = function (aba) {
  const select = byId('mpAcoesTicker');
  if (select && ultimaSala) {
    // `a.nome` vem do servidor já "assado" num idioma fixo (ver comentário
    // em renderizarSalaMultiplayer) — resolve o nome local pelo ticker.
    select.innerHTML = ultimaSala.acoes.map((a) => `<option value="${a.ticker}">${a.ticker} — ${acoesData.find((x) => x.ticker === a.ticker)?.nome || a.nome}</option>`).join('');
  }
  byId('mpIntelResultado').innerHTML = '';
  const feedback = byId('mpAcoesFeedback');
  if (feedback) feedback.textContent = '';
  window.mpSelecionarAbaAcoes(aba || 'suplica');
  byId('overlayMpAcoes').classList.remove('hidden');
};

window.mpFecharAcoes = function () {
  byId('overlayMpAcoes').classList.add('hidden');
};

window.mpSelecionarAbaAcoes = function (aba) {
  abaAcoesAtual = aba;
  ['suplica', 'sindicato', 'intel'].forEach((nome) => {
    byId(`mpAcoesTab${nome}`)?.classList.toggle('btn-primary', nome === aba);
  });
  const conteudo = byId('mpAcoesConteudo');
  if (!conteudo) return;

  if (aba === 'suplica') {
    conteudo.innerHTML = getMilagresDisponiveis().map((m) => `
      <button class="shop-item" onclick="mpInvocarMilagre('${m.id}')" style="display:block; width:100%; text-align:left; margin-bottom:8px;">
        <div style="font-family:var(--font-pixel); font-size:11px; color:var(--cyan);">${m.nome}</div>
        <div style="font-size:10px; color:var(--text-dim);">${m.desc}</div>
        <div style="font-size:9px; color:var(--text-muted); margin-top:4px;">${t('Chance base', 'Base chance', 'Probabilidad base', '基础概率')}: ${m.baseChance}%</div>
      </button>`).join('');
  } else if (aba === 'sindicato') {
    conteudo.innerHTML = SINDICATO_CRIMES.map((c) => `
      <button class="shop-item" onclick="mpContratarCrime('${c.id}')" style="display:block; width:100%; text-align:left; margin-bottom:8px; border-color:var(--blood);">
        <div style="font-family:var(--font-pixel); font-size:11px; color:var(--blood-light);">${c.nome}</div>
        <div style="font-size:10px; color:var(--text-dim);">${c.desc}</div>
      </button>`).join('');
  } else if (aba === 'intel') {
    conteudo.innerHTML = `
      <button class="btn btn-intel full-btn" style="margin-bottom:8px;" onclick="mpConsultarAnjo()">👼 ${t('CONSULTAR O ANJO (revela probabilidades)', 'ASK THE ANGEL (reveal probabilities)', 'CONSULTAR AL ÁNGEL (revela probabilidades)', '询问天使（揭示概率）')}</button>
      <div style="display:flex; gap:10px; align-items:center; margin-bottom:8px;">
        <span class="qty-label font-pixel" style="font-size:9px;">${t('Propina:', 'Bribe:', 'Soborno:', '贿赂：')}</span>
        <input type="number" id="mpDemonioPropina" class="stock-qtd-input" value="40" min="0" style="flex:1;">
      </div>
      <button class="btn full-btn" style="background:var(--blood); border-color:var(--blood); color:var(--text);" onclick="mpConsultarDemonio()">😈 ${t('SUBORNAR O DEMÔNIO (risco de traição)', 'BRIBE THE DEMON (betrayal risk)', 'SOBORNAR AL DEMONIO (riesgo de traición)', '贿赂恶魔（有背叛风险）')}</button>
    `;
  }
};

window.mpInvocarMilagre = comDebounce('milagre', (milagreId) => {
  const ticker = byId('mpAcoesTicker')?.value;
  redeAtiva.enviarAcao('executarLigacao', { ticker, milagreId });
});

window.mpContratarCrime = comDebounce('crime', (idCrime) => {
  const ticker = byId('mpAcoesTicker')?.value;
  redeAtiva.enviarAcao('contratarCrime', { ticker, idCrime });
});

window.mpConsultarAnjo = comDebounce('anjo', () => {
  const ticker = byId('mpAcoesTicker')?.value;
  redeAtiva.enviarAcao('consultarAnjo', { ticker });
});

window.mpConsultarDemonio = comDebounce('demonio', () => {
  const ticker = byId('mpAcoesTicker')?.value;
  const propina = Math.max(0, Math.floor(Number(byId('mpDemonioPropina')?.value) || 0));
  redeAtiva.enviarAcao('consultarDemonio', { ticker, propina });
});

// Escreve uma mensagem de erro no feedback do modal que estiver ABERTO no
// momento (Títulos ou Ações) — sem isso, erros de validação (saldo
// insuficiente, entidade não escolhida, etc.) caem em `#mpErro`, que fica
// por baixo do modal e passa despercebido (era exatamente esse o bug do
// Sindicato: os cliques funcionavam, mas o erro/confirmação era invisível).
function mostrarFeedbackModal(msg, isErro) {
  const titulosAberto = !byId('overlayMpTitulos')?.classList.contains('hidden');
  const acoesAberto = !byId('overlayMpAcoes')?.classList.contains('hidden');
  const alvo = titulosAberto ? byId('mpTitulosFeedback') : acoesAberto ? byId('mpAcoesFeedback') : null;
  if (!alvo) return;
  alvo.textContent = msg;
  alvo.style.color = isErro ? 'var(--blood-light)' : 'var(--mint)';
}

// Resultado de consultarAnjo/consultarDemonio/contratarCrime/executarLigacao
// — as duas primeiras têm payload rico (probabilidades/traição), as outras
// duas só confirmam sucesso com uma mensagem simples.
function mostrarResultadoAcao(dados) {
  if (dados.erro) { mostrarFeedbackModal(traduzirErro(dados.erro, dados.erroParams), true); return; }

  if (dados.probabilidades) {
    const alvo = byId('mpIntelResultado');
    if (!alvo || abaAcoesAtual !== 'intel') return;
    // `p.label`/`dados.estadoAtualLabel` vêm do servidor (Node/Deno), onde
    // data.js fica travado em português (ver storage.js:loadJson) — cada um
    // vem acompanhado da CHAVE crua do estado (`p.estado`/`dados.estadoAtual`),
    // então resolvemos o label localmente, no idioma real deste jogador.
    const estadoAtualLabel = padroesMercado[dados.estadoAtual]?.label || dados.estadoAtualLabel;
    const linhas = dados.probabilidades.map((p) => `${padroesMercado[p.estado]?.label || p.label}: <span style="color:var(--yellow)">${p.prob}%</span>`).join('<br>');
    alvo.innerHTML = `
      <div class="sidebar-box" style="margin-top:10px; font-size:11px;">
        <strong style="color:var(--cyan);">${t('Sussurro dos Anjos', "Angel's Whisper", 'Susurro de los Ángeles', '天使的低语')} (${dados.ticker}):</strong><br>
        ${t('Estado atual', 'Current state', 'Estado actual', '当前状态')}: ${estadoAtualLabel} (${t('muda em ≤', 'changes in ≤', 'cambia en ≤', '将在≤')} ${dados.diasRestantes} ${t('dias', 'days', 'días', '天内变化')})<br><br>
        ${linhas}${dados.ruido > 0 ? `<br>${t('Ruído Abissal', 'Abyssal Noise', 'Ruido Abisal', '深渊噪声')}: <span style="color:var(--blood-light)">${dados.ruido}%</span>` : ''}
        ${dados.bonusRitual ? `<br><span style="color:var(--mint)">+ ${t('Bênção: 1 Ritual Extra!', 'Blessing: 1 Extra Ritual!', '¡Bendición: 1 Ritual Extra!', '祝福：额外+1仪式！')}</span>` : ''}
      </div>`;
  } else if ('traicao' in dados) {
    const alvo = byId('mpIntelResultado');
    if (!alvo || abaAcoesAtual !== 'intel') return;
    const msg = traduzirInfoDemonio(dados.codigo, dados.params, dados.clarividenciaTotal);
    alvo.innerHTML = `<div class="sidebar-box" style="margin-top:10px; font-size:11px; color:${dados.traicao ? 'var(--blood-light)' : 'var(--pink)'};">${msg}</div>`;
  } else if (dados.eventos) {
    // executarLigacao — pode render mais de um evento (ex.: falha do
    // milagre + refund do Milagre Garantido juntos).
    const msg = dados.eventos.map((ev) => traduzirResultadoDireto(ev.codigo, ev.params)).join(' ');
    mostrarFeedbackModal(msg, !dados.sucesso);
  } else if (dados.codigo) {
    // contratarCrime — confirmação simples de sucesso.
    mostrarFeedbackModal(traduzirResultadoDireto(dados.codigo, dados.params), false);
  }
}
