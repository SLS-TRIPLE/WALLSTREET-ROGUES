// ================================================
// core/events.js
// Sistema de eventos pub/sub para desacoplar módulos.
// ================================================

const listeners = new Map();

export function on(event, fn) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(fn);

  // Retorna uma função para remover o listener (unsubscribe)
  return () => listeners.get(event)?.delete(fn);
}

export function emit(event, payload) {
  listeners.get(event)?.forEach(fn => {
    try {
      fn(payload);
    } catch (err) {
      console.error(`Erro no evento ${event}:`, err, 'Payload:', payload);
    }
  });
}