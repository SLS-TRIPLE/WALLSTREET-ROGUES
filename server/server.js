// ================================================
// server/server.js
// Servidor multiplayer LOCAL (Fase 1). Roda na máquina do host, na mesma
// rede WiFi dos outros jogadores. Serve os arquivos do jogo (sem alterar
// nenhum deles) e coordena a Sala compartilhada via WebSocket.
//
// Como rodar (a partir da RAIZ do projeto, não desta pasta):
//   npm install
//   npm run host
// Depois compartilhe o endereço que aparecer no terminal com quem for jogar
// na mesma rede. Detalhes em SETUP-MULTIPLAYER.md.
//
// Única dependência: `ws` (WebSocket puro). Tudo o mais é Node nativo, de
// propósito — quanto menos dependências, mais fácil pro host rodar isso.
// ================================================
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { randomUUID } from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { Sala } from './sala.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_JOGO = path.join(__dirname, '..'); // a raiz do projeto (index.html, style.css, os módulos js)
const PORTA = Number(process.env.PORT) || 3000;

const TIPOS_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.mp3': 'audio/mpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

// --- Servidor de arquivos estáticos (o jogo em si, sem nenhuma alteração) ---
const server = http.createServer((req, res) => {
  let caminhoUrl = decodeURIComponent(req.url.split('?')[0]);
  if (caminhoUrl === '/') caminhoUrl = '/index.html';

  const caminhoAbsoluto = path.normalize(path.join(RAIZ_JOGO, caminhoUrl));

  // Proteção básica contra path traversal (ex.: "/../../algo-fora-do-jogo").
  if (!caminhoAbsoluto.startsWith(RAIZ_JOGO)) {
    res.writeHead(403);
    res.end('Proibido.');
    return;
  }

  fs.readFile(caminhoAbsoluto, (err, dados) => {
    if (err) {
      res.writeHead(404);
      res.end('Não encontrado.');
      return;
    }
    const ext = path.extname(caminhoAbsoluto);
    res.writeHead(200, { 'Content-Type': TIPOS_MIME[ext] || 'application/octet-stream' });
    res.end(dados);
  });
});

// --- Coordenação da sala via WebSocket ---
// v1: uma sala só por servidor. Suficiente pra "um grupo de amigos na mesma
// WiFi"; várias salas simultâneas (um Map<codigo, Sala>) é uma extensão
// futura direta, não uma reescrita.
const wss = new WebSocketServer({ server });
let sala = new Sala('LOCAL');

function broadcast() {
  const payload = JSON.stringify({ tipo: 'estado', sala: sala.paraEstadoPublico() });
  wss.clients.forEach(cliente => {
    if (cliente.readyState === WebSocket.OPEN) cliente.send(payload);
  });
}

wss.on('connection', (ws) => {
  const id = randomUUID();

  ws.on('message', (bruto) => {
    let msg;
    try {
      msg = JSON.parse(bruto.toString());
    } catch {
      return; // mensagem malformada, ignora
    }

    let resultado;
    switch (msg.tipo) {
      case 'entrar':
        resultado = sala.adicionarJogador(id, msg.nome);
        ws.send(JSON.stringify({ tipo: 'entrou', voceId: id, ...resultado }));
        break;
      case 'comprar':
        resultado = sala.comprar(id, msg.ticker, msg.qtd);
        if (resultado.erro) ws.send(JSON.stringify({ tipo: 'erro', msg: resultado.erro, params: resultado.erroParams }));
        break;
      case 'vender':
        resultado = sala.vender(id, msg.ticker, msg.qtd);
        if (resultado.erro) ws.send(JSON.stringify({ tipo: 'erro', msg: resultado.erro, params: resultado.erroParams }));
        break;
      case 'avancarDia':
        resultado = sala.avancarDia(id);
        if (resultado.erro) ws.send(JSON.stringify({ tipo: 'erro', msg: resultado.erro, params: resultado.erroParams }));
        break;
      case 'comprarTitulo':
        resultado = sala.comprarTitulo(id, msg.tipoId, msg.valorFace);
        if (resultado.erro) ws.send(JSON.stringify({ tipo: 'erro', msg: resultado.erro, params: resultado.erroParams }));
        break;
      case 'escolherPacto':
        resultado = sala.escolherPacto(id, msg.upgradeId);
        if (resultado.erro) ws.send(JSON.stringify({ tipo: 'erro', msg: resultado.erro, params: resultado.erroParams }));
        break;
      case 'marcarPronto':
        resultado = sala.marcarPronto(id);
        if (resultado.erro) ws.send(JSON.stringify({ tipo: 'erro', msg: resultado.erro, params: resultado.erroParams }));
        break;
      // contratarCrime/executarLigacao: manda a confirmação (sucesso ou
      // erro) direto pro socket que pediu — o modal de Ações cobre a tela
      // toda por cima de `#mpErro`, então sem essa resposta direta o
      // resultado passaria despercebido (era o bug real do Sindicato).
      case 'contratarCrime':
        resultado = sala.contratarCrime(id, msg.ticker, msg.idCrime);
        ws.send(JSON.stringify({ tipo: 'intel', ...resultado }));
        break;
      case 'executarLigacao':
        resultado = sala.executarLigacao(id, msg.ticker, msg.milagreId);
        ws.send(JSON.stringify({ tipo: 'intel', ...resultado }));
        break;
      // Intel (Anjo/Demônio) é privado de quem perguntou — manda a resposta
      // só pro socket que pediu, em vez de deixar o broadcast geral (que só
      // carrega o estado público da sala) revelar pra todo mundo.
      case 'consultarAnjo':
        resultado = sala.consultarAnjo(id, msg.ticker);
        ws.send(JSON.stringify({ tipo: 'intel', ...resultado }));
        break;
      case 'consultarDemonio':
        resultado = sala.consultarDemonio(id, msg.ticker, msg.propina);
        ws.send(JSON.stringify({ tipo: 'intel', ...resultado }));
        break;
      default:
        return; // tipo de mensagem desconhecido, ignora
    }
    broadcast();
  });

  ws.on('close', () => {
    sala.removerJogador(id);
    // Último jogador saiu: reseta a sala em vez de deixar o mercado/estado
    // da sessão anterior grudado pro próximo grupo que conectar nela.
    if (sala.jogadores.size === 0) {
      sala = new Sala('LOCAL');
    } else {
      broadcast();
    }
  });
});

server.listen(PORTA, () => {
  console.log('');
  console.log('✞ WALLSTREET ROGUES — Servidor Multiplayer Local ✞');
  console.log(`Rodando na porta ${PORTA}.`);
  console.log('');
  console.log('Compartilhe um destes endereços com quem for entrar (mesma rede WiFi):');
  Object.values(os.networkInterfaces()).flat().forEach((net) => {
    if (net && net.family === 'IPv4' && !net.internal) {
      console.log(`  → http://${net.address}:${PORTA}`);
    }
  });
  console.log('');
  console.log(`Você mesmo (host) pode abrir: http://localhost:${PORTA}`);
  console.log('');
});
