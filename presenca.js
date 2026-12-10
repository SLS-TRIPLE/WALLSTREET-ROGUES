// ================================================
// presenca.js
// Define quando um jogador é considerado "presente" numa sala Online pra
// fins do avanço automático por "todos prontos". Sem isso, fechar a aba sem
// clicar em "Sair da Sala" deixa um jogador fantasma na sala pra sempre (o
// Realtime não avisa desconexão de cliente), e a sala fica esperando um
// "pronto" que nunca vem — travando o avanço pros jogadores reais.
//
// O Multiplayer Local (WiFi) NÃO usa isto: lá a conexão é um WebSocket
// direto, e `ws.on('close')` já remove o jogador de verdade assim que ele
// desconecta (server/server.js) — não existe fantasma pra filtrar.
// ================================================
export const LIMIAR_PRESENCA_MS = 45000; // 45s — folga pro heartbeat de ~20s + latência de rede

export function tocarAtividade(jogador) {
  if (jogador) jogador.ultimaAtividade = Date.now();
}

export function estaPresente(jogador, agora = Date.now()) {
  return agora - (jogador.ultimaAtividade || 0) < LIMIAR_PRESENCA_MS;
}
