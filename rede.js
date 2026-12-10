// ================================================
// rede.js
// Camada de transporte do multiplayer. Abstrai COMO os dados viajam entre
// os jogadores, pra que o resto do jogo (multiplayer.js) nunca precise
// saber se está falando com um servidor local (Fase 1 — WebSocket puro,
// implementado aqui) ou com a nuvem (Fase 2 — Supabase Realtime). Trocar de
// Fase 1 pra Fase 2 significa escrever uma nova implementação desta MESMA
// interface (conectar/enviarAcao/onEstado/onErro) e trocar só o import em
// multiplayer.js — nenhuma outra peça do jogo muda.
// ================================================
import { t } from './data.js';

let socket = null;
let meuId = null;
let callbackEstado = () => {};
let callbackErro = () => {};
let callbackIntel = () => {};

export function estaConectado() {
  return !!socket && socket.readyState === WebSocket.OPEN;
}

export function getMeuId() {
  return meuId;
}

export function conectar(url, nome) {
  return new Promise((resolve, reject) => {
    let socketNovo;
    try {
      socketNovo = new WebSocket(url);
    } catch (err) {
      reject(err);
      return;
    }

    socketNovo.onopen = () => {
      socketNovo.send(JSON.stringify({ tipo: 'entrar', nome }));
    };

    socketNovo.onmessage = (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }

      if (msg.tipo === 'entrou') {
        if (msg.erro) {
          reject(new Error(msg.erro));
          socketNovo.close();
          return;
        }
        socket = socketNovo;
        meuId = msg.voceId;
        resolve();
      } else if (msg.tipo === 'estado') {
        callbackEstado(msg.sala);
      } else if (msg.tipo === 'erro') {
        callbackErro(msg.msg, msg.params);
      } else if (msg.tipo === 'intel') {
        if (msg.erro) callbackErro(msg.erro, msg.erroParams); else callbackIntel(msg);
      }
    };

    socketNovo.onerror = () => {
      reject(new Error(t('Não foi possível conectar ao host. Confira o endereço/porta e se os dois estão na mesma rede WiFi.', "Could not connect to the host. Check the address/port and that both are on the same WiFi network.", 'No se pudo conectar al host. Verifica la dirección/puerto y que ambos estén en la misma red WiFi.', '无法连接到主机。请检查地址/端口，并确认两台设备在同一WiFi网络下。')));
    };

    socketNovo.onclose = () => {
      if (socket === socketNovo) {
        callbackErro(t('A conexão com o host foi encerrada.', 'The connection to the host was closed.', 'La conexión con el host se cerró.', '与主机的连接已断开。'));
        socket = null;
        meuId = null;
      }
    };
  });
}

export function desconectar() {
  if (socket) socket.close();
  socket = null;
  meuId = null;
}

export function enviarAcao(tipo, payload = {}) {
  if (!estaConectado()) return;
  socket.send(JSON.stringify({ tipo, ...payload }));
}

export function onEstado(callback) {
  callbackEstado = callback;
}

export function onErro(callback) {
  callbackErro = callback;
}

// Resultado de consultarAnjo/consultarDemonio — privado de quem perguntou,
// chega separado do estado público da sala (ver server.js).
export function onIntel(callback) {
  callbackIntel = callback;
}
