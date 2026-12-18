-- Minha biblioteca e lista de desejos em comum.
-- O Gamer grava os jogos da Steam de cada conta (biblioteca e lista de desejos). A pessoa marca no app os jogos
-- grátis que resgatou em qualquer loja. O Gamer lê a biblioteca para não avisar jogo que a pessoa já tem.
create table public.game_lists (
  owner_id uuid not null references auth.users (id) on delete cascade,
  list text not null,
  game_key text not null,
  appid integer,
  title text not null default '',
  store text not null default '',
  source text not null,
  minutes integer not null default 0,
  last_played_at timestamptz,
  rank integer,
  added_at timestamptz not null default now(),
  primary key (owner_id, list, game_key),
  constraint game_lists_list_valid check (list in ('library', 'wishlist')),
  constraint game_lists_source_valid check (source in ('steam', 'resgate')),
  constraint game_lists_resgate_only_library check (source = 'steam' or list = 'library'),
  constraint game_lists_key_valid check (
    game_key ~ '^steam:[0-9]{1,10}$' or (game_key like 'title:%' and char_length(game_key) between 7 and 210)
  ),
  constraint game_lists_appid_valid check (appid is null or appid > 0),
  constraint game_lists_title_valid check (char_length(title) <= 200),
  constraint game_lists_store_valid check (char_length(store) <= 60),
  constraint game_lists_minutes_valid check (minutes >= 0)
);

create index game_lists_appid_idx on public.game_lists (appid, list) where appid is not null;

alter table public.game_lists enable row level security;

create policy "dono lê os seus jogos" on public.game_lists
  for select to authenticated
  using (owner_id = (select auth.uid()));

-- A pessoa só cria e apaga os resgatados dela (por claim_game). Os da Steam são do servidor.
create policy "dono marca o que resgatou" on public.game_lists
  for insert to authenticated
  with check (owner_id = (select auth.uid()) and list = 'library' and source = 'resgate');

create policy "dono desmarca o que resgatou" on public.game_lists
  for delete to authenticated
  using (owner_id = (select auth.uid()) and source = 'resgate');

revoke all on public.game_lists from anon, authenticated;
grant select, insert, delete on public.game_lists to authenticated;
grant all on public.game_lists to service_role;

-- Troca de uma vez os jogos da Steam de uma lista. Os resgatados à mão ficam, menos o que a Steam passou a trazer.
-- p_games: [{ appid, title, minutes, last_played_at }], na ordem da lista. Linha igual não é regravada.
create function public.replace_steam_games(p_owner uuid, p_list text, p_games jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count integer;
begin
  if p_owner is null or p_list is null or p_list not in ('library', 'wishlist') or jsonb_typeof(p_games) is distinct from 'array' then
    raise exception 'dono, lista e jogos são obrigatórios' using errcode = '22023';
  end if;

  with parsed as (
    select distinct on (item.appid)
      item.appid,
      left(coalesce(item.title, ''), 200) as title,
      greatest(coalesce(item.minutes, 0), 0) as minutes,
      item.last_played_at,
      item.position::integer as rank
    from rows from (jsonb_to_recordset(p_games) as (appid integer, title text, minutes integer, last_played_at timestamptz))
      with ordinality as item(appid, title, minutes, last_played_at, position)
    where item.appid > 0
    order by item.appid, item.position
  ),
  removed as (
    delete from public.game_lists g
    where g.owner_id = p_owner and g.list = p_list and g.source = 'steam'
      and not exists (select 1 from parsed s where 'steam:' || s.appid = g.game_key)
  ),
  saved as (
    insert into public.game_lists as g (owner_id, list, game_key, appid, title, source, store, minutes, last_played_at, rank)
    select p_owner, p_list, 'steam:' || s.appid, s.appid, s.title, 'steam', 'Steam', s.minutes, s.last_played_at, s.rank
    from parsed s
    on conflict (owner_id, list, game_key) do update set
      title = coalesce(nullif(excluded.title, ''), g.title),
      source = 'steam',
      store = 'Steam',
      minutes = excluded.minutes,
      last_played_at = excluded.last_played_at,
      rank = excluded.rank
    where (g.source, g.title, g.minutes, g.last_played_at, g.rank)
      is distinct from ('steam', coalesce(nullif(excluded.title, ''), g.title), excluded.minutes, excluded.last_played_at, excluded.rank)
  )
  select count(*) into v_count from parsed;
  return v_count;
end;
$$;

revoke execute on function public.replace_steam_games(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.replace_steam_games(uuid, text, jsonb) to service_role;

-- Para o Gamer: tudo o que a conta já tem. Em jsonb porque a API devolve no máximo 1000 linhas.
create function public.bot_library(p_owner uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('appid', g.appid, 'title', g.title, 'source', g.source)), '[]'::jsonb)
  from public.game_lists g
  where g.owner_id = p_owner and g.list = 'library';
$$;

revoke execute on function public.bot_library(uuid) from public, anon, authenticated;
grant execute on function public.bot_library(uuid) to service_role;

-- Marca (ou desmarca) um jogo grátis como resgatado. Só vale para mensagem de jogo que a pessoa enxerga,
-- e resgatar conta como lida.
create function public.claim_game(p_message_id uuid, p_claimed boolean)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_message record;
  v_key text;
begin
  if v_user is null then
    raise exception 'login necessário' using errcode = '42501';
  end if;

  select m.kind, m.title, m.payload into v_message from public.messages m where m.id = p_message_id;
  if not found then
    raise exception 'mensagem não encontrada' using errcode = 'P0002';
  end if;
  if v_message.kind <> 'game' then
    raise exception 'só jogos vão para a biblioteca' using errcode = '22023';
  end if;

  v_key := case
    when (v_message.payload ->> 'appid') ~ '^[0-9]{1,10}$' then 'steam:' || (v_message.payload ->> 'appid')
    else 'title:' || left(lower(regexp_replace(trim(v_message.title), '\s+', ' ', 'g')), 200)
  end;

  if not p_claimed then
    delete from public.game_lists g
    where g.owner_id = v_user and g.list = 'library' and g.game_key = v_key and g.source = 'resgate';
    return;
  end if;

  insert into public.game_lists (owner_id, list, game_key, appid, title, store, source)
  values (
    v_user, 'library', v_key,
    case when (v_message.payload ->> 'appid') ~ '^[0-9]{1,10}$' then (v_message.payload ->> 'appid')::integer end,
    left(v_message.title, 200), left(coalesce(v_message.payload ->> 'store', ''), 60), 'resgate'
  )
  on conflict (owner_id, list, game_key) do nothing;

  insert into public.message_state as ms (user_id, message_id, read_at)
  values (v_user, p_message_id, now())
  on conflict (user_id, message_id) do update set read_at = coalesce(ms.read_at, excluded.read_at);
end;
$$;

revoke execute on function public.claim_game(uuid, boolean) from public, anon;
grant execute on function public.claim_game(uuid, boolean) to authenticated;

-- A biblioteca inteira de quem pediu, mais jogados primeiro.
create function public.my_library()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'key', g.game_key, 'appid', g.appid, 'title', g.title, 'store', g.store, 'source', g.source,
    'minutes', g.minutes, 'last_played_at', g.last_played_at, 'added_at', g.added_at
  ) order by g.minutes desc, g.added_at desc), '[]'::jsonb)
  from public.game_lists g
  where g.owner_id = (select auth.uid()) and g.list = 'library';
$$;

revoke execute on function public.my_library() from public, anon;
grant execute on function public.my_library() to authenticated;

-- Os jogos da minha lista de desejos que outras pessoas da conta também querem ou já têm.
-- A conta é uma só (o dono e quem ele cadastrou em Pessoas), então a comparação é com todo mundo dela.
-- Só sai o nome e o jogo: nada de e-mail, horas jogadas ou o resto da lista da outra pessoa.
create function public.games_in_common()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select g.appid, g.title, g.rank
    from public.game_lists g
    where g.owner_id = auth.uid() and g.list = 'wishlist' and g.appid is not null
  ),
  others as (
    select g.appid, g.list, g.title, g.owner_id,
      coalesce(nullif(p.display_name, ''), nullif(u.raw_app_meta_data ->> 'name', ''), 'Alguém') as name
    from public.game_lists g
    join auth.users u on u.id = g.owner_id
    left join public.profiles p on p.user_id = g.owner_id
    where g.owner_id <> auth.uid() and g.appid in (select appid from mine)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'appid', m.appid,
    'title', coalesce(nullif(m.title, ''), (select max(o.title) from others o where o.appid = m.appid and o.title <> ''), ''),
    'wanted_by', coalesce((select jsonb_agg(distinct o.name) from others o where o.appid = m.appid and o.list = 'wishlist'), '[]'::jsonb),
    'owned_by', coalesce((select jsonb_agg(distinct o.name) from others o where o.appid = m.appid and o.list = 'library'), '[]'::jsonb)
  ) order by m.rank nulls last, m.appid), '[]'::jsonb)
  from mine m
  where exists (select 1 from others o where o.appid = m.appid);
$$;

revoke execute on function public.games_in_common() from public, anon;
grant execute on function public.games_in_common() to authenticated;
