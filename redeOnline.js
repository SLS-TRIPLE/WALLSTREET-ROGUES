// ================================================
// redeOnline.js
// Transporte do Multiplayer ONLINE (Fase 2) — chama a Edge Function
// `sala-acao` pra executar ações e usa o Supabase Realtime pra receber as
// atualizações de estado. Expõe o mesmo conjunto de operações "durante o
// jogo" que rede.js (Fase 1): enviarAcao/onEstado/onErro/estaConectado/
// getMeuId/desconectar — é isso que permite multiplayer.js reaproveitar a
// mesma tela e os mesmos botões pros dois modos.
//
// A ÚNICA diferença deliberada de interface é `conectar()`: na Fase 1 você
// se conecta a um IP; aqui você entra (ou cria) uma sala por código. São
// conceitos diferentes de propósito — máquina de alguém na sua rede vs.
// sessão num serviço sempre ligado — então forçar a mesma assinatura só
// pioraria a leitura do código sem ganhar nada.
//
// Carrega a biblioteca oficial do Supabase via CDN (esm.sh) só quando esta
// tela é usada, via import dinâmico — não pesa nada no resto do jogo, que
// continua 100% autocontido (single-player e Multiplayer Local no WiFi
// nunca baixam isso).
// ================================================
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './leaderboardConfig.js';
import { t } from './data.js';

let clienteSupabase = null;
let canal = null;
let meuId = null;
let meuCodigo = null;
let callbackEstado = () => {};
let callbackErro = () => {};
let callbackIntel = () => {};
let intervaloHeartbeat = null;

// Essas ações devolvem uma mensagem de resultado que vale a pena mostrar na
// hora (sucesso ou erro) em vez de só esperar o próximo estado da sala
// chegar — consultarAnjo/consultarDemonio são privados por natureza (a
// informação não fica gravada na sala), e contratarCrime/executarLigacao
// rodam de dentro do modal de Ações, que cobre a tela toda por cima de
// `#mpErro` — sem isso, o resultado (inclusive erros de validação, tipo
// "escolha uma entidade") fica invisível atrás do modal.
const ACOES_COM_RESULTADO = new Set(['consultarAnjo', 'consultarDemonio', 'contratarCrime', 'executarLigacao']);

// A sala precisa saber quem realmente ainda está com a aba aberta pra não
// travar esperando um jogador fantasma no botão de "todos prontos" (ver
// presenca.js) — como não existe uma conexão persistente aqui (é tudo
// requisição HTTP + Realtime), simulamos isso com um "sinal de vida"
// periódico. 20s dá bastante folga sob o limiar de 45s de presenca.js.
const INTERVALO_HEARTBEAT_MS = 20000;

export function estaConfigurado() {
  return !!SUPABASE_URL && !!SUPABASE_ANON_KEY;
}

export function estaConectado() {
  return !!meuCodigo;
}

export function getMeuId() {
  return meuId;
}

export function getMeuCodigo() {
  return meuCodigo;
}

async function getCliente() {
  if (!clienteSupabase) {
    const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
    clienteSupabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
  return clienteSupabase;
}

async function chamarEdgeFunction(corpo) {
  const resp = await fetch(`${SUPABASE_URL}/functions/v1/sala-acao`, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
  });
  let dados;
  try {
    dados = await resp.json();
  } catch {
    throw new Error(t(`Resposta inesperada do servidor (HTTP ${resp.status}).`, `Unexpected server response (HTTP ${resp.status}).`, `Respuesta inesperada del servidor (HTTP ${resp.status}).`, `服务器返回了意外响应（HTTP ${resp.status}）。`));
  }
  // `dados.erro`, quando presente, é um código estável vindo da Edge
  // Function (ver eventosMultiplayer.js) — não traduzido aqui: quem lê o
  // `.message` desta exceção (multiplayer.js) é quem sabe traduzir códigos
  // pro idioma do jogador. Só o fallback de HTTP puro (sem corpo JSON de
  // erro reconhecível) é texto pronto, porque não tem código pra ele.
  // `dados.erroParams` (ex.: o valor mínimo de um título) não cabe na
  // `.message` de um Error — pendurado como propriedade extra pra
  // `enviarAcao()` repassar pro `callbackErro` junto com o código.
  if (!resp.ok || dados.erro) {
    const erro = new Error(dados.erro || t(`Erro HTTP ${resp.status}.`, `HTTP error ${resp.status}.`, `Error HTTP ${resp.status}.`, `HTTP 错误 ${resp.status}。`));
    erro.erroParams = dados.erroParams;
    throw erro;
  }
  return dados;
}

// `codigoDesejado` vazio/undefined cria uma sala nova com código aleatório;
// preenchido, entra numa sala existente com esse código.
export async function conectar(codigoDesejado, nome) {
  if (!estaConfigurado()) {
    throw new Error(t('Multiplayer Online ainda não configurado nesta cópia do jogo (veja SETUP-MULTIPLAYER.md).', 'Multiplayer Online is not configured yet in this copy of the game (see SETUP-MULTIPLAYER.md).', 'El Multijugador Online aún no está configurado en esta copia del juego (consulta SETUP-MULTIPLAYER.md).', '此版本的游戏尚未配置在线多人模式（请查看 SETUP-MULTIPLAYER.md）。'));
  }

  const cliente = await getCliente();
  const resposta = await chamarEdgeFunction({ tipo: 'entrar', codigo: codigoDesejado, nome });

  meuId = resposta.voceId;
  meuCodigo = resposta.codigo;

  canal = cliente
    .channel(`sala:${meuCodigo}`)
    .on('postgres_changes', {
      event: 'UPDATE',
      schema: 'public',
      table: 'salas_online',
      filter: `codigo=eq.${meuCodigo}`,
    }, (payload) => {
      callbackEstado(payload.new.estado);
    })
    .subscribe();

  // O Realtime só avisa mudanças FUTURAS — o snapshot inicial vem direto
  // da resposta do 'entrar'.
  callbackEstado(resposta.sala);

  intervaloHeartbeat = setInterval(() => {
    if (meuId && meuCodigo) chamarEdgeFunction({ tipo: 'heartbeat', codigo: meuCodigo, jogadorId: meuId }).catch(() => {});
  }, INTERVALO_HEARTBEAT_MS);

  return resposta;
}

export function desconectar() {
  if (intervaloHeartbeat) { clearInterval(intervaloHeartbeat); intervaloHeartbeat = null; }
  if (meuId && meuCodigo) {
    chamarEdgeFunction({ tipo: 'sair', codigo: meuCodigo, jogadorId: meuId }).catch(() => {});
  }
  if (canal && clienteSupabase) clienteSupabase.removeChannel(canal);
  canal = null;
  meuId = null;
  meuCodigo = null;
}

export function enviarAcao(tipo, payload = {}) {
  if (!estaConectado()) return;
  chamarEdgeFunction({ tipo, codigo: meuCodigo, jogadorId: meuId, ...payload })
    .then((resposta) => { if (ACOES_COM_RESULTADO.has(tipo)) callbackIntel(resposta); })
    .catch((err) => callbackErro(err.message, err.erroParams));
}

export function onEstado(callback) {
  callbackEstado = callback;
}

export function onErro(callback) {
  callbackErro = callback;
}

// Resultado de consultarAnjo/consultarDemonio — privado de quem perguntou,
// chega separado do estado público da sala (ver comentário em ACOES_INTEL).
export function onIntel(callback) {
  callbackIntel = callback;
}
