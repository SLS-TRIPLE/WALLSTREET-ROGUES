// ================================================
// supabase/functions/sala-acao/index.ts
// Ponto de entrada da Sala Online (Fase 2). Roda no Edge Runtime (Deno) do
// Supabase — cada chamada é isolada, sem memória entre requisições, então
// toda a autoridade do jogo vive na tabela `salas_online`: lemos a linha,
// aplicamos a ação com a mesma lógica de simulacao.js do jogo (via
// _shared/, sincronizado da raiz por scripts/sync-edge-functions.mjs),
// gravamos de volta, e o Supabase Realtime avisa todo mundo conectado.
//
// Usa a chave service_role (disponível automaticamente como variável de
// ambiente dentro da função — nunca é exposta ao navegador) pra poder ler
// e escrever mesmo com o RLS bloqueando escrita direta do público em
// `salas_online`. Isso é o que impede um jogador de simplesmente mandar um
// UPDATE via REST direto e forjar o próprio saldo.
// ================================================
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  criarEstadoSalaOnline,
  gerarCodigo,
  adicionarJogador,
  removerJogador,
  comprar,
  vender,
  avancarDia,
  comprarTitulo,
  escolherPacto,
  marcarPronto,
  heartbeat,
  contratarCrime,
  executarLigacao,
  consultarAnjo,
  consultarDemonio,
  paraEstadoPublico,
} from '../_shared/sala-online-logica.js';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function jsonResponse(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

// Projetos criados com o formato NOVO de chaves da Supabase (sb_secret_...)
// não populam a variável legada SUPABASE_SERVICE_ROLE_KEY — o valor vem, em
// vez disso, dentro do dicionário JSON SUPABASE_SECRET_KEYS (chave
// 'default'). Projetos mais antigos (formato JWT) continuam usando a
// variável legada. Tenta as duas pra funcionar nos dois casos.
function getChaveServiceRole(): string {
  const legada = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (legada) return legada;
  const dicionario = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (dicionario) {
    try {
      return JSON.parse(dicionario).default ?? '';
    } catch {
      return '';
    }
  }
  return '';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  // Erros de infraestrutura (não de jogo) também viram códigos estáveis, não
  // prosa em português — quem lê isso é sempre o `traduzirErro()` do cliente
  // (ver eventosMultiplayer.js), nunca um humano direto, e o cliente pode
  // estar em qualquer idioma.
  let corpo: Record<string, unknown>;
  try {
    corpo = await req.json();
  } catch {
    return jsonResponse({ erro: 'corpo_invalido' }, 400);
  }

  const tipo = corpo.tipo as string;
  if (!tipo) return jsonResponse({ erro: 'sem_tipo_acao' }, 400);

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    getChaveServiceRole(),
  );

  try {
    // --- Criar/entrar numa sala (única ação que não exige `codigo` de uma sala já existente) ---
    if (tipo === 'entrar') {
      const codigoSolicitado = String(corpo.codigo || '').trim().toUpperCase().slice(0, 8);
      const codigoSala = codigoSolicitado || gerarCodigo();

      const { data: linhaExistente } = await supabase
        .from('salas_online')
        .select('estado')
        .eq('codigo', codigoSala)
        .maybeSingle();

      const estadoSala = linhaExistente?.estado ?? criarEstadoSalaOnline();

      const jogadorId = crypto.randomUUID();
      const resultado = adicionarJogador(estadoSala, jogadorId, corpo.nome as string);
      // `erroParams` (ex.: o valor mínimo de um título) precisa viajar junto
    // com o código — sem eles a frase final no cliente perde informação
    // (ver eventosMultiplayer.js:traduzirErro).
    if (resultado.erro) return jsonResponse({ erro: resultado.erro, erroParams: resultado.erroParams }, 400);

      const { error: erroGravar } = await supabase
        .from('salas_online')
        .upsert({ codigo: codigoSala, estado: estadoSala, atualizado_em: new Date().toISOString() });
      if (erroGravar) return jsonResponse({ erro: 'falha_criar_sala' }, 500);

      return jsonResponse({
        ok: true,
        codigo: codigoSala,
        voceId: jogadorId,
        sala: paraEstadoPublico(codigoSala, estadoSala),
      });
    }

    // --- Ações que exigem uma sala já existente ---
    const codigo = String(corpo.codigo || '').trim().toUpperCase();
    const jogadorId = String(corpo.jogadorId || '');
    if (!codigo || !jogadorId) return jsonResponse({ erro: 'sala_ou_jogador_ausente' }, 400);

    const { data: linha, error: erroLeitura } = await supabase
      .from('salas_online')
      .select('estado')
      .eq('codigo', codigo)
      .maybeSingle();
    if (erroLeitura || !linha) return jsonResponse({ erro: 'sala_nao_encontrada' }, 404);

    const estadoSala = linha.estado;
    // deno-lint-ignore no-explicit-any
    let resultado: { ok?: boolean; erro?: string; [chave: string]: any };

    switch (tipo) {
      case 'comprar':
        resultado = comprar(estadoSala, jogadorId, corpo.ticker as string, corpo.qtd as number);
        break;
      case 'vender':
        resultado = vender(estadoSala, jogadorId, corpo.ticker as string, corpo.qtd as number);
        break;
      case 'avancarDia':
        resultado = avancarDia(estadoSala);
        break;
      case 'comprarTitulo':
        resultado = comprarTitulo(estadoSala, jogadorId, corpo.tipoId as string, corpo.valorFace as number);
        break;
      case 'escolherPacto':
        resultado = escolherPacto(estadoSala, jogadorId, corpo.upgradeId as string);
        break;
      case 'marcarPronto':
        resultado = marcarPronto(estadoSala, jogadorId);
        break;
      case 'heartbeat':
        resultado = heartbeat(estadoSala, jogadorId);
        break;
      case 'contratarCrime': {
        const acaoCrime = estadoSala.acoes.find((a: { ticker: string }) => a.ticker === corpo.ticker);
        resultado = contratarCrime(estadoSala, jogadorId, acaoCrime, corpo.idCrime as string);
        break;
      }
      case 'executarLigacao': {
        const acaoLigacao = estadoSala.acoes.find((a: { ticker: string }) => a.ticker === corpo.ticker);
        resultado = executarLigacao(estadoSala, jogadorId, acaoLigacao, corpo.milagreId as string);
        break;
      }
      case 'consultarAnjo': {
        const acaoAnjo = estadoSala.acoes.find((a: { ticker: string }) => a.ticker === corpo.ticker);
        resultado = consultarAnjo(estadoSala, jogadorId, acaoAnjo);
        break;
      }
      case 'consultarDemonio': {
        const acaoDemonio = estadoSala.acoes.find((a: { ticker: string }) => a.ticker === corpo.ticker);
        resultado = consultarDemonio(estadoSala, jogadorId, acaoDemonio, corpo.propina as number);
        break;
      }
      case 'sair':
        removerJogador(estadoSala, jogadorId);
        resultado = { ok: true };
        break;
      default:
        return jsonResponse({ erro: 'acao_desconhecida' }, 400);
    }

    // `erroParams` (ex.: o valor mínimo de um título) precisa viajar junto
    // com o código — sem eles a frase final no cliente perde informação
    // (ver eventosMultiplayer.js:traduzirErro).
    if (resultado.erro) return jsonResponse({ erro: resultado.erro, erroParams: resultado.erroParams }, 400);

    // Sala vazia (último jogador saiu): apaga a linha em vez de deixar uma
    // sala morta pra sempre no banco — ninguém mais vai ler esse código, e
    // não tem mais ninguém conectado pra receber um Realtime UPDATE de
    // qualquer forma (o jogador que saiu já está desconectando).
    if (tipo === 'sair' && estadoSala.jogadores.length === 0) {
      const { error: erroApagar } = await supabase.from('salas_online').delete().eq('codigo', codigo);
      if (erroApagar) return jsonResponse({ erro: 'falha_fechar_sala' }, 500);
      return jsonResponse({ ok: true, salaFechada: true });
    }

    const { error: erroGravar } = await supabase
      .from('salas_online')
      .update({ estado: estadoSala, atualizado_em: new Date().toISOString() })
      .eq('codigo', codigo);
    if (erroGravar) return jsonResponse({ erro: 'falha_salvar_acao' }, 500);

    // O corpo da mudança em si (saldo, mercado, etc.) chega pra todo mundo
    // via Realtime — mas algumas ações (Intel do Anjo/Demônio) devolvem
    // informação que é PRIVADA de quem perguntou (não fica gravada na
    // sala), então essa vai só na resposta HTTP mesmo, não no broadcast.
    return jsonResponse(resultado);
  } catch (err) {
    console.error('Erro na Sala Online:', err);
    return jsonResponse({ erro: 'erro_interno_servidor' }, 500);
  }
});
