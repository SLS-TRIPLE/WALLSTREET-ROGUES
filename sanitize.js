// ================================================
// sanitize.js
// Escapa texto controlado por OUTRO jogador antes de entrar em innerHTML —
// nomes digitados na sala multiplayer (Local/Online) e no Ranking Global são
// o único texto livre neste jogo que não vem de data.js (ou seja, não é
// confiável). Sem isso, alguém entrando numa sala com o nome
// `<img src=x onerror=alert(1)>` executaria esse script no navegador de
// TODO MUNDO que visse aquele nome — na lista de jogadores, no log de
// eventos da sala e no Ranking Global.
//
// Nunca use `nome`/qualquer texto vindo da rede direto num template string
// que vira innerHTML sem passar por aqui primeiro.
// ================================================
const MAPA_ESCAPE = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => MAPA_ESCAPE[c]);
}
