// ================================================
// core/storage.js
// Camada de abstração para o localStorage.
// ================================================

const PREFIX = 'wallstreet_rogues_';

export function loadJson(key, fallback = null) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch (err) {
    console.warn(`Falha ao carregar ${key} do localStorage.`, err);
    return fallback;
  }
}

export function saveJson(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch (err) {
    console.warn(`Falha ao salvar ${key} no localStorage.`, err);
    return false;
  }
}

export function removeSave(key) {
  localStorage.removeItem(PREFIX + key);
}