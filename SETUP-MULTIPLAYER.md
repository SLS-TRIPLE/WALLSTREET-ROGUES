# Multiplayer (Local e Online) e Ranking Global — guia de setup

Três funcionalidades novas, cada uma opcional e independente das outras:

- **🕸️ Multiplayer Local (WiFi)** — jogue com amigos na mesma rede, de graça, sem conta em lugar nenhum.
- **🌐 Multiplayer Online** — jogue com qualquer pessoa, de qualquer lugar, usando o mesmo projeto Supabase do Ranking Global.
- **🏆 Ranking Global** — um placar compartilhado entre qualquer jogador, em qualquer lugar.

O jogo single-player continua funcionando exatamente igual, com ou sem essas coisas configuradas. Os dois modos de multiplayer compartilham a mesma tela e o mesmo motor de preços (`simulacao.js`) — só o "fio" que carrega os dados por baixo é diferente.

---

## 🕸️ Multiplayer Local (WiFi)

**Pré-requisito:** [Node.js](https://nodejs.org) instalado na máquina de quem for hospedar (só o host precisa disso — quem entra só precisa de um navegador).

### Pra hospedar uma partida

1. Abra um terminal na pasta do jogo.
2. Rode (só precisa na primeira vez):
   ```
   npm install
   ```
3. Rode toda vez que quiser hospedar:
   ```
   npm run host
   ```
4. O terminal vai mostrar um ou mais endereços, tipo:
   ```
   → http://192.168.0.12:3000
   ```
5. Compartilhe esse endereço com quem for jogar (mensagem, verbalmente, como quiser).
6. Você mesmo (host) também entra na partida normalmente: abra o jogo no navegador (`http://localhost:3000`), clique em **🕸️ MULTIPLAYER LOCAL**, e em "IP do host" digite `localhost`.

### Pra entrar numa partida

1. Esteja na mesma rede WiFi de quem hospedou.
2. Abra o jogo no navegador — pode ser pelo endereço que o host te passou (`http://192.168.0.12:3000`) ou pela sua própria cópia dos arquivos, tanto faz, contanto que você aponte pro IP do host na hora de conectar.
3. Clique em **🕸️ MULTIPLAYER LOCAL**, digite seu nome e o IP do host, e entre.

### Problemas comuns

- **Não conecta:** confirme que estão os dois na mesma rede WiFi (não adianta um estar no WiFi de casa e outro no 4G). Redes de escritório/faculdade/WiFi público às vezes bloqueiam dispositivo-a-dispositivo mesmo sendo "a mesma rede" (chamado de isolamento de cliente/AP) — nesse caso não tem jeito fácil de contornar.
- **Firewall perguntou algo:** na primeira vez que o host roda o servidor, o Firewall do Windows costuma pedir permissão pra rede Node.js — clique em "Permitir".
- **Escopo:** mercado compartilhado, Karma, Pactos, Sinergias, Títulos, Rank de Ciclo/Meta dinâmica, Sindicato, Súplica Divina e Intel (Anjo/Demônio) — ver nota abaixo sobre o que foi simplificado. Sem host fixo: todo mundo marca "Pronto" e a rotação avança quando todos ativos estiverem prontos (ou qualquer um pode forçar o avanço). Quem não bate a própria Meta no Julgamento vira espectador (os outros continuam).

---

## 🌐 Ranking Global

Usa o [Supabase](https://supabase.com) — tier gratuito, sem necessidade de cartão de crédito.

### Setup (uma vez só)

1. Crie uma conta gratuita em [supabase.com](https://supabase.com) e crie um novo projeto.
2. No painel do projeto, abra **SQL Editor** e rode o conteúdo do arquivo [`supabase-schema.sql`](supabase-schema.sql) (cria a tabela do ranking com as permissões corretas).
3. Vá em **Project Settings → API** e copie:
   - **Project URL**
   - a chave **anon public** (⚠️ nunca a `service_role` — essa é secreta, a `anon public` é feita pra ser exposta no navegador)
4. Abra [`leaderboardConfig.js`](leaderboardConfig.js) e cole os dois valores:
   ```js
   export const SUPABASE_URL = 'https://xxxxxxxx.supabase.co';
   export const SUPABASE_ANON_KEY = 'sua-chave-anon-aqui';
   ```
5. Pronto — ao fim de qualquer run (vitória ou Game Over), seu resultado é enviado automaticamente, e a tela **🌐 RANKING GLOBAL** no menu passa a mostrar o placar de verdade.

### Sobre confiabilidade

Como todo o jogo roda no navegador do próprio jogador, o resultado enviado é **honra ao mérito** — não existe verificação forte contra alguém forjar um número via DevTools. As regras em `supabase-schema.sql` barram só valores obviamente inválidos (nomes vazios, patrimônio negativo, etc.), não trapaça deliberada. Isso é aceitável pra uma v1 competitiva "for fun"; anti-cheat de verdade exigiria mover a simulação do jogo pra um servidor — o mesmo caminho do Multiplayer em nuvem (Fase 2), descrito abaixo.

---

## 🌐 Multiplayer Online (Fase 2)

Usa o **mesmo projeto Supabase** do Ranking Global — se você já configurou a seção anterior, já tem metade do trabalho feito. A diferença é que aqui, além de tabelas, existe uma **Edge Function** (código de servidor que roda no Supabase) responsável por validar toda compra/venda — é o que torna esse modo seguro pra jogar com estranhos, ao contrário do Ranking Global (que é "honra ao mérito").

### 1. Rodar o schema da Fase 2

No **SQL Editor** do seu projeto Supabase, rode o conteúdo de [`supabase-schema-fase2.sql`](supabase-schema-fase2.sql) (além do `supabase-schema.sql` do Ranking Global, se ainda não rodou).

### 2. Instalar a CLI do Supabase

Só precisa uma vez. Siga o guia oficial: https://supabase.com/docs/guides/cli/getting-started (no Windows, o mais simples costuma ser via `scoop` ou baixando o executável).

### 3. Logar e vincular ao seu projeto

```
supabase login
supabase link --project-ref uxgqkitgxpsctecqikcn
```

(troque pelo Project ID do seu projeto, se for diferente)

### 4. Sincronizar o motor de simulação

As Edge Functions só enxergam código dentro de `supabase/functions/` — por isso o motor de preços (`simulacao.js` e módulos que ele usa) é copiado pra `supabase/functions/_shared/` em vez de importado direto da raiz. Rode isto sempre que mudar essas regras do jogo e for reimplantar:

```
npm run sync:edge
```

(já rodei essa cópia uma vez agora, então a primeira implantação já pode ser feita sem rodar isso de novo)

### 5. Implantar a Edge Function

```
supabase functions deploy sala-acao
```

### 6. Pronto

O jogo já está configurado pra usar isso (mesma `SUPABASE_URL`/`SUPABASE_ANON_KEY` de `leaderboardConfig.js`). Abra **🕸️ MULTIPLAYER** → aba **🌐 ONLINE**, deixe o código em branco pra criar uma sala nova (ou digite um código existente pra entrar numa), e compartilhe o código que aparecer no topo da tela com quem for jogar.

### Sobre segurança

Diferente do Ranking Global, aqui a tabela `salas_online` **não aceita escrita direta** de ninguém (nem com a chave pública) — só a Edge Function, usando a chave `service_role` (que fica só no servidor, nunca no navegador), consegue gravar. Isso fecha a brecha de alguém forjar o próprio saldo via DevTools/REST direto, que existia no design original do Ranking Global.

### Escopo

Igual ao Multiplayer Local — mesma lista acima.

### Limpeza automática de salas abandonadas

Uma sala é apagada assim que o último jogador clica em "Sair da Sala". Se alguém só fecha a aba sem clicar em Sair (o Realtime não detecta isso sozinho), a sala é apagada de qualquer forma dentro de até 10 minutos — um job agendado (`pg_cron`, configurado em `supabase-schema-fase2.sql`) remove qualquer sala sem nenhuma atividade (nem ação, nem o heartbeat de presença) nesse período. Não precisa fazer nada manual pra isso funcionar.

### O que foi simplificado em relação ao single-player

Personagens/Almas (e o sistema de Drift Cármico ligado a eles) não existem no multiplayer — todo jogador é "humano" puro. Em Súplica Divina, 3 dos 8 milagres (Habeas Corpus, Chuva de Maná, Escudo de Éter) dependem de sistemas que só existem no motor single-player (suspensão de ação/Limbo, dízimo dobrado, selo de seguro) e não foram portados — os outros 5 funcionam. No Sindicato, "Fuga VIP" virou liquidação imediata da posição (em vez de proteção automática num crash futuro) e "Bode Expiatório" sempre limpa a suspeita (não há NPC pra incriminar numa sala só de jogadores reais).
