<div align="center">

![WALLSTREET ROGUES](Imagens/FUNDOS/menu-fundo.jpg)

# 💀 WALLSTREET ROGUES ✞
### Mercado das Almas

**Você morreu. Sua dívida não.**
Sobreviva 10 ciclos no Purgatório Financeiro.

Um jogo do estúdio **[SLS TRIPLE](https://github.com/SLS-TRIPLE)** · desenvolvido de 30 de maio a 9 de outubro de 2026

</div>

---

## 🎮 Sobre o jogo

*WALLSTREET ROGUES* é um roguelike de trading em pixel art. Você acorda no Purgatório Financeiro com uma dívida impagável e só um jeito de sair: operar o mercado das almas.

A cada ciclo você invoca **entidades instáveis** (os ativos do jogo), paga o **Pedágio do Ceifador** e tenta não decepcionar a **Yumi**. Se o saldo zerar, a run acaba e você recomeça.

### Recursos

- 📈 **Mercado dinâmico**: preços simulados em tempo real, com notícias no ticker e eventos que viram o jogo.
- 👹 **Entidades**: dezenas de ativos com personalidade e riscos próprios.
- 🕵️ **Intel, Títulos, Súplica e Sindicato**: sistemas para ganhar vantagem (ou se afundar mais rápido).
- 💀 **Roguelike**: cada run é diferente, com progressão entre as runs.
- 🕸️ **Multiplayer local (WiFi)**: jogue com amigos na mesma rede.
- 🌐 **Multiplayer online**: partidas com qualquer pessoa, de qualquer lugar.
- 🏆 **Ranking global**: compare sua pontuação com todo mundo.
- 🌍 **4 idiomas**: Português, English, Español e 中文.
- 📱 **PWA**: funciona em tela cheia no celular e no desktop.

## ▶️ Jogar

Jogue direto no navegador, sem instalar nada:

**👉 https://sls-triple.github.io/WALLSTREET-ROGUES/**

### Controles

O jogo é todo jogado com **mouse** (ou **toque**, no celular): clique nos botões para comprar, vender, invocar entidades e abrir os menus. Não há atalhos de teclado. O botão **⚙️ SISTEMA** pausa o jogo e abre o menu do sistema.

## 🛠️ Rodar localmente

O jogo é feito em JavaScript puro (módulos ES), sem etapa de build. Só precisa servir os arquivos por HTTP:

```bash
# qualquer servidor estático serve, por exemplo:
npx serve .
# ou
python -m http.server 8080
```

Depois abra `http://localhost:8080`.

> Abrir o `index.html` direto com duplo clique (`file://`) não funciona, porque os módulos ES exigem HTTP.

### Multiplayer local

Requer [Node.js](https://nodejs.org) só na máquina do host:

```bash
npm install
npm run host
```

O passo a passo completo, incluindo o multiplayer online e o ranking global (Supabase), está em [SETUP-MULTIPLAYER.md](SETUP-MULTIPLAYER.md).

## 🗂️ Estrutura

| Pasta / arquivo | O que é |
|---|---|
| `index.html`, `style.css` | Interface do jogo |
| `engine.js`, `market.js`, `simulacao.js` | Motor do jogo e simulação do mercado |
| `ui.js`, `audio.js`, `preloader.js` | Interface, áudio e carregamento |
| `data.js` | Entidades, eventos e textos |
| `multiplayer.js`, `rede.js`, `redeOnline.js`, `server/` | Multiplayer local e online |
| `leaderboard.js`, `supabase-schema*.sql` | Ranking global |
| `Imagens/`, `Musicas/` | Arte e trilha sonora |
| `testes.html`, `testes.js` | Testes de regressão no navegador |

## 🧪 Testes e lint

```bash
npm install
npm run lint
```

Os testes de regressão rodam abrindo `testes.html` em um servidor local.

## 🎨 Créditos dos assets

- **Arte e trilha sonora:** criadas para este jogo com ferramentas de IA generativa do Google (Gemini).
- **Fontes:** Press Start 2P, VT323, Pixelify Sans e Noto Sans SC, carregadas do Google Fonts (licença SIL Open Font License). Não estão incluídas no repositório.

O que **não** está neste repositório: os pacotes do itch.io (`builds/`), os masters em alta resolução das imagens (`_originais/`) e os rascunhos de trabalho (`extra/`).

## 📜 Licença

Todos os direitos reservados © 2026 SLS TRIPLE. O código e os assets (arte, música, textos) não podem ser copiados, redistribuídos ou usados em outros projetos sem autorização do autor.
