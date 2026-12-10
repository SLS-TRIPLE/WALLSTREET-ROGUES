// ================================================
// leaderboard.js
// Ranking Global (item 3). Usa a API REST automática do Supabase
// (PostgREST) via `fetch` puro — sem precisar instalar a biblioteca
// supabase-js nem empacotar nada, o jogo continua sendo arquivos estáticos.
//
// Como ativar (grátis, sem cartão):
//   1. Crie um projeto em https://supabase.com
//   2. Abra o SQL Editor do projeto e rode o conteúdo de supabase-schema.sql
//   3. Em Project Settings → API, copie "Project URL" e a chave "anon public"
//   4. Cole os dois valores em leaderboardConfig.js
// Até isso ser preenchido, esta tela mostra um aviso e o resto do jogo
// (single-player e multiplayer local) continua funcionando normalmente —
// o Ranking Global é inteiramente opcional e nunca bloqueia nada.
//
// Igual ao aviso já dado sobre o Ranking Global: como todo o jogo roda no
// navegador do jogador, o resultado enviado é "honra ao mérito" — não há
// validação forte contra alguém forjar um número. As policies em
// supabase-schema.sql só barram valores obviamente inválidos.
// ================================================
import { t } from './data.js';
import { tocar, sfxClick } from './audio.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './leaderboardConfig.js';
import { escapeHtml } from './sanitize.js';

const TABELA = 'ranking_global';

function configurado() {
  return !!SUPABASE_URL && !!SUPABASE_ANON_KEY;
}

// Exportado pra quem for chamar enviarResultado() poder evitar trabalho
// desnecessário (ex.: perguntar o nome do jogador) quando o Ranking Global
// nem está configurado nesta cópia do jogo.
export function leaderboardConfigurado() {
  return configurado();
}

function cabecalhos() {
  // As chaves novas do Supabase (formato "sb_publishable_..."/"sb_secret_...")
  // não são JWT — a própria documentação pede pra mandar só no header
  // `apikey`, sem `Authorization: Bearer` (isso é diferente da chave antiga
  // "anon public", que exigia os dois).
  return {
    apikey: SUPABASE_ANON_KEY,
    'Content-Type': 'application/json',
  };
}

// Chamada no fim de qualquer run (vitória ou Game Over). Falha em silêncio
// de propósito — o Ranking Global nunca deve travar o fim de uma partida.
export async function enviarResultado({ nome, patrimonio, rank, quinzena, personagem }) {
  if (!configurado()) return;
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/${TABELA}`, {
      method: 'POST',
      headers: { ...cabecalhos(), Prefer: 'return=minimal' },
      body: JSON.stringify([{
        nome: String(nome || 'Anônimo').slice(0, 30),
        patrimonio: Math.max(0, Number(patrimonio) || 0),
        rank: rank || null,
        quinzena: Math.min(10, Math.max(1, Number(quinzena) || 1)),
        personagem: personagem || null,
      }]),
    });
  } catch (err) {
    console.warn('Não foi possível enviar ao Ranking Global:', err);
  }
}

async function buscarTopN(n = 100) {
  const url = `${SUPABASE_URL}/rest/v1/${TABELA}?select=nome,patrimonio,rank,quinzena,personagem&order=patrimonio.desc&limit=${n}`;
  const resp = await fetch(url, { headers: cabecalhos() });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return resp.json();
}

function byId(id) {
  return document.getElementById(id);
}

window.abrirRankingGlobal = async function () {
  tocar(sfxClick);
  byId('overlayRankingGlobal').classList.remove('hidden');
  const status = byId('rankingGlobalStatus');
  const lista = byId('rankingGlobalLista');

  if (!configurado()) {
    status.textContent = t(
      'Ranking Global ainda não configurado nesta cópia do jogo. Veja SETUP-MULTIPLAYER.md pra ativar (é grátis, sem cartão).',
      'Global Ranking not configured on this copy of the game yet. See SETUP-MULTIPLAYER.md to enable it (free, no card).',
      'El Ranking Global aún no está configurado en esta copia del juego. Consulta SETUP-MULTIPLAYER.md para activarlo (es gratis, sin tarjeta).',
      '此版本的游戏尚未配置全球排行榜。请查看 SETUP-MULTIPLAYER.md 进行启用（免费，无需信用卡）。'
    );
    lista.innerHTML = '';
    return;
  }

  status.textContent = t('Consultando os Credores...', 'Consulting the Creditors...', 'Consultando a los Acreedores...', '正在查询债主们……');
  lista.innerHTML = '';
  try {
    const linhas = await buscarTopN(100);
    status.textContent = '';
    if (linhas.length === 0) {
      lista.innerHTML = `<div class="portfolio-row"><span class="label">${t('Ninguém no ranking ainda. Seja o primeiro condenado.', 'No one on the ranking yet. Be the first Condemned.', 'Nadie en el ranking todavía. Sé el primer condenado.', '排行榜还空着呢。来当第一个被诅咒的人吧。')}</span></div>`;
      return;
    }
    lista.innerHTML = linhas.map((l, i) => `
      <div class="portfolio-row">
        <span class="label">#${i + 1} ${escapeHtml(l.nome)}${l.rank ? ` <span style="color:var(--mint)">[${escapeHtml(l.rank)}]</span>` : ''}</span>
        <span class="value font-pixel">$${Number(l.patrimonio).toFixed(2)}</span>
      </div>`).join('');
  } catch (err) {
    status.textContent = t('Não foi possível carregar o ranking agora. Tente de novo mais tarde.', 'Could not load the ranking right now. Try again later.', 'No se pudo cargar el ranking ahora. Inténtalo de nuevo más tarde.', '暂时无法加载排行榜，请稍后再试。');
  }
};

window.fecharRankingGlobal = function () {
  tocar(sfxClick);
  byId('overlayRankingGlobal').classList.add('hidden');
};
