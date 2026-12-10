// ================================================
// scripts/sync-edge-functions.mjs
// As Edge Functions do Supabase só têm permissão de importar código de
// dentro de supabase/functions/ (o padrão oficial documentado é a pasta
// `_shared`) — não alcançam a raiz do projeto. Em vez de duplicar o motor
// de simulação à mão (e arriscar as duas cópias saírem de sincronia), este
// script copia os módulos-fonte (que continuam vivendo só na raiz, como
// fonte única de verdade) pra dentro de supabase/functions/_shared/
// automaticamente.
//
// Rode isto sempre que mudar simulacao.js/data.js/state.js/events.js/
// selectors.js/progressao.js/titulos.js/julgamento.js e for reimplantar a
// Edge Function:
//   npm run sync:edge
// ================================================
import { copyFileSync, mkdirSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(__dirname, '..');
const DESTINO = path.join(RAIZ, 'supabase', 'functions', '_shared');

const ARQUIVOS = [
  'simulacao.js',
  'data.js',
  'state.js',
  'events.js',
  'selectors.js',
  'storage.js',
  'progressao.js',
  'titulos.js',
  'julgamento.js',
  'presenca.js',
  'sindicato.js',
  'suplicas.js',
  'intel.js',
];

mkdirSync(DESTINO, { recursive: true });

ARQUIVOS.forEach((arquivo) => {
  copyFileSync(path.join(RAIZ, arquivo), path.join(DESTINO, arquivo));
  console.log(`Copiado: ${arquivo} → supabase/functions/_shared/${arquivo}`);
});

console.log('\nSincronização concluída. Se for reimplantar a Edge Function, rode:');
console.log('  supabase functions deploy sala-acao');
