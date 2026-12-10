-- ================================================
-- supabase-schema.sql
-- Rode isto uma vez no "SQL Editor" do seu projeto Supabase (grátis) pra
-- criar a tabela do Ranking Global (item 3) já com as permissões corretas.
--
-- Escrito pra funcionar com a configuração RECOMENDADA na criação do
-- projeto: "Automatically expose new tables" DESLIGADO (mais seguro — é o
-- que o próprio Supabase sugere). Como essa opção fica desligada, os GRANTs
-- abaixo fazem manualmente, só pra esta tabela, o que ela faria automático
-- pra qualquer tabela nova.
--
-- Depois de rodar, copie a "Project URL" e a chave "anon public" (Project
-- Settings → API) pra dentro de leaderboardConfig.js.
-- ================================================

create table if not exists ranking_global (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(nome) between 1 and 30),
  patrimonio numeric not null check (patrimonio >= 0),
  rank text,
  quinzena integer not null check (quinzena between 1 and 10),
  personagem text,
  criado_em timestamptz not null default now()
);

-- Row Level Security: por padrão ninguém pode ler/escrever nada. As
-- policies abaixo abrem exatamente o necessário pra chave "anon public" —
-- leitura livre (é um ranking público) e escrita livre, mas só de valores
-- plausíveis (mesma checagem que já existe nas colunas acima).
--
-- Isso NÃO é anti-cheat de verdade (o jogo roda inteiro no navegador do
-- jogador, então tecnicamente dá pra forjar um número via DevTools) — é só
-- uma barreira contra lixo óbvio. Ranking Global é "honra ao mérito" na v1,
-- como já combinado.
alter table ranking_global enable row level security;

-- Com "Automatically expose new tables" desligado, o papel `anon` (usado
-- pela chave "anon public") não tem, por padrão, nem permissão de tocar
-- nesta tabela — nem chega a esbarrar nas policies de RLS acima sem isso.
-- Concede exatamente o necessário: ler e inserir, nada de alterar/apagar.
grant usage on schema public to anon;
grant select, insert on ranking_global to anon;

create policy "Qualquer um pode ler o ranking"
  on ranking_global for select
  using (true);

create policy "Qualquer um pode enviar seu resultado"
  on ranking_global for insert
  with check (
    char_length(nome) between 1 and 30
    and patrimonio >= 0
    and quinzena between 1 and 10
  );

-- Índice pra a consulta "top N por patrimônio" (a única que o jogo faz) ser
-- rápida mesmo com muitas linhas.
create index if not exists ranking_global_patrimonio_idx
  on ranking_global (patrimonio desc);

-- ------------------------------------------------------------------------
-- LIMITE DE 100 LINHAS: depois de cada resultado enviado, apaga tudo que
-- não estiver entre os 100 melhores por patrimônio (empate é desempatado
-- por quem chegou primeiro). A tela do Ranking Global já só EXIBE os top
-- 100 (leaderboard.js) — isso aqui garante que a TABELA em si também nunca
-- cresce além disso, independente de quantas runs forem enviadas ao longo
-- do tempo.
--
-- `security definer` é necessário porque quem dispara a trigger é o papel
-- `anon` (que só tem INSERT/SELECT, sem DELETE) — a função roda com o
-- privilégio de quem a criou (você, ao rodar este script), então consegue
-- apagar mesmo sem `anon` ter permissão de DELETE diretamente. `search_path`
-- fixo é boa prática de segurança pra toda função `security definer`.
create or replace function manter_top_100_ranking()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from ranking_global
  where id not in (
    select id from ranking_global
    order by patrimonio desc, criado_em desc
    limit 100
  );
  return null;
end;
$$;

drop trigger if exists trg_manter_top_100_ranking on ranking_global;
create trigger trg_manter_top_100_ranking
after insert on ranking_global
for each statement
execute function manter_top_100_ranking();
