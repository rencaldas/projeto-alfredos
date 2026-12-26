-- Vitrines "Para jogar com amigos": o catálogo de jogos cooperativos em promoção, com o preço de todas as lojas.
-- Não são mensagens: não contam como não lidas, não entram no sino e não mandam push. O Gamer troca a lista inteira
-- a cada rodada. São preços públicos, iguais para todo mundo, então qualquer pessoa com login lê.
create table public.game_catalog (
  name text primary key,
  games jsonb not null,
  updated_at timestamptz not null default now(),
  constraint game_catalog_name_valid check (name in ('coop')),
  constraint game_catalog_games_valid check (jsonb_typeof(games) = 'array' and jsonb_array_length(games) <= 200)
);

alter table public.game_catalog enable row level security;

create policy "quem entrou lê as vitrines" on public.game_catalog
  for select to authenticated
  using (true);

revoke all on public.game_catalog from anon, authenticated;
grant select on public.game_catalog to authenticated;
grant all on public.game_catalog to service_role;
