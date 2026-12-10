-- ================================================
-- supabase-schema-fase2.sql
-- Rode isto no SQL Editor do MESMO projeto Supabase que já usa o Ranking
-- Global (supabase-schema.sql), depois de implantar a Edge Function
-- `sala-acao` (veja SETUP-MULTIPLAYER.md).
--
-- Diferença importante em relação à tabela do Ranking Global: aqui o
-- público (`anon`) só pode LER. Escrever é proibido pra qualquer um que não
-- seja a Edge Function (que usa a chave service_role, que ignora RLS).
-- Isso é o que impede um jogador de mandar um UPDATE via REST direto e
-- forjar o próprio saldo/carteira sem passar pelas regras do jogo.
-- ================================================

create table if not exists salas_online (
  codigo text primary key,
  estado jsonb not null,
  atualizado_em timestamptz not null default now()
);

alter table salas_online enable row level security;

-- Leitura pública: necessária tanto pro cliente carregar o estado quanto
-- pro Supabase Realtime conseguir notificar mudanças (Realtime respeita RLS).
create policy "Qualquer um pode ler o estado da sala"
  on salas_online for select
  using (true);

-- Nenhuma policy de insert/update/delete é criada de propósito — o público
-- (`anon`) não tem permissão nenhuma de escrever nesta tabela. Só a Edge
-- Function, usando a chave service_role (que ignora RLS por completo),
-- consegue gravar. Não precisa (e não deve) dar GRANT de escrita a `anon`.
grant usage on schema public to anon;
grant select on salas_online to anon;

-- IMPORTANTE: com "Automatically expose new tables" desligado (recomendado
-- pela própria Supabase), os GRANTs automáticos de privilégio no schema
-- public não são criados pra NENHUMA role em tabelas novas — nem pra
-- `service_role`. RLS e privilégio de tabela são checagens separadas:
-- service_role ignora RLS (bypassrls), mas ainda precisa do GRANT abaixo
-- pra poder gravar. Sem isso, a Edge Function recebe "permission denied for
-- table salas_online" mesmo usando a chave certa.
grant usage on schema public to service_role;
grant all on salas_online to service_role;

-- Habilita o Realtime (Postgres Changes) nesta tabela — sem isso, os
-- clientes nunca recebem as atualizações de estado, mesmo com RLS certo.
alter publication supabase_realtime add table salas_online;

-- Limpeza automática: sala saudável tem `atualizado_em` recente (toda ação
-- — inclusive o heartbeat de presença, a cada ~20s — atualiza essa coluna).
-- Uma sala sem ninguém de verdade (aba fechada sem clicar em Sair, o que o
-- Realtime não detecta sozinho) simplesmente para de receber atividade —
-- 10 minutos sem nenhum toque é sinal seguro de que não sobrou ninguém.
-- Isso roda sozinho via `pg_cron` (já vem habilitado no Supabase, só
-- precisa agendar):
create extension if not exists pg_cron with schema extensions;

select cron.schedule(
  'limpar-salas-online-abandonadas',
  '*/10 * * * *', -- a cada 10 minutos
  $$ delete from public.salas_online where atualizado_em < now() - interval '10 minutes'; $$
);
