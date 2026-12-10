// ================================================
// core/state.js
// Gerenciador central de estado do jogo.
// ================================================

let estado = null;
let appState = null;

export function getEstado() {
  return estado;
}

export function setEstado(novoEstado) {
  estado = novoEstado;
}

export function getAppState() {
    return appState;
}

export function setAppState(novoAppState) {
    appState = novoAppState;
}

export function resetEstado() {
    estado = null;
    appState = null;
}