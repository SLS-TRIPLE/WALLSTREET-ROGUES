// ================================================
// eslint.config.js
// Lint mínimo pra pegar a classe de bug que mais nos mordeu neste projeto:
// variáveis/funções referenciadas mas nunca declaradas/importadas
// (ex.: usar `estado` sem `const estado = getEstado()`, ou uma `window.x`
// nunca atribuída). `no-undef` sozinho já teria pego todos esses casos.
//
// Como rodar:
//   npm install
//   npm run lint
// ================================================

const regrasComuns = {
  // A regra que realmente importa aqui: nunca deixar passar um
  // identificador usado sem estar declarado, importado ou nos globals abaixo.
  'no-undef': 'error',
  // Ajuda a achar código morto (ex.: a variável `conteudo` que nunca
  // chegou a ser usada, ou o inverso: usada sem existir) sem travar o lint.
  'no-unused-vars': 'warn',
};

export default [
  {
    // Jogo (roda no navegador): tudo na raiz do projeto, exceto o servidor
    // multiplayer (que roda em Node e tem seus próprios globals — ver bloco
    // abaixo).
    files: ['**/*.js'],
    ignores: ['node_modules/**', 'extra/**', 'server/**'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        // Ambiente de navegador
        window: 'readonly',
        document: 'readonly',
        localStorage: 'readonly',
        sessionStorage: 'readonly',
        console: 'readonly',
        Audio: 'readonly',
        Proxy: 'readonly',
        Reflect: 'readonly',
        Blob: 'readonly',
        URL: 'readonly',
        WebSocket: 'readonly',
        FileReader: 'readonly',
        structuredClone: 'readonly',
        requestAnimationFrame: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        alert: 'readonly',
        confirm: 'readonly',
        prompt: 'readonly',
        location: 'readonly',
        fetch: 'readonly',
      },
    },
    rules: regrasComuns,
  },
  {
    // server/ (Multiplayer Local, Fase 1): roda em Node, não no navegador —
    // globals bem diferentes (sem window/document, com process etc.).
    files: ['server/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        process: 'readonly',
        console: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
      },
    },
    rules: regrasComuns,
  },
];
