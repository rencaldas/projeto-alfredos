-- Capas dos jogos da biblioteca e da lista de desejos.
-- Jogos lançados de 2024 em diante guardam a arte da Steam num endereço com código (…/apps/<id>/<código>/header.jpg),
-- e o endereço antigo (…/apps/<id>/header.jpg) dá 404. O Gamer pergunta à Steam e grava só esse final:
-- cover é a capa larga (header) e poster a capa em pé da biblioteca (library_capsule). Vazio: vale o endereço antigo.
alter table public.game_lists
  add column cover text not null default '',
  add column poster text not null default '',
  add constraint game_lists_cover_valid check (cover = '' or cover ~ '^([0-9a-f]{40}/)?[A-Za-z0-9_]{1,60}\.(jpg|jpeg|png|webp)$'),
  add constraint game_lists_poster_valid check (poster = '' or poster ~ '^([0-9a-f]{40}/)?[A-Za-z0-9_]{1,60}\.(jpg|jpeg|png|webp)$');

-- Igual à anterior, agora com cover e poster. Capa que não veio nesta rodada não apaga a que já estava gravada.
create or replace function public.replace_steam_games(p_owner uuid, p_list text, p_games jsonb)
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
      case when item.cover ~ '^([0-9a-f]{40}/)?[A-Za-z0-9_]{1,60}\.(jpg|jpeg|png|webp)$' then item.cover else '' end as cover,
      case when item.poster ~ '^([0-9a-f]{40}/)?[A-Za-z0-9_]{1,60}\.(jpg|jpeg|png|webp)$' then item.poster else '' end as poster,
      item.position::integer as rank
    from rows from (jsonb_to_recordset(p_games) as (appid integer, title text, minutes integer, last_played_at timestamptz, cover text, poster text))
      with ordinality as item(appid, title, minutes, last_played_at, cover, poster, position)
    where item.appid > 0
    order by item.appid, item.position
  ),
  removed as (
    delete from public.game_lists g
    where g.owner_id = p_owner and g.list = p_list and g.source = 'steam'
      and not exists (select 1 from parsed s where 'steam:' || s.appid = g.game_key)
  ),
  saved as (
    insert into public.game_lists as g (owner_id, list, game_key, appid, title, source, store, minutes, last_played_at, rank, cover, poster)
    select p_owner, p_list, 'steam:' || s.appid, s.appid, s.title, 'steam', 'Steam', s.minutes, s.last_played_at, s.rank, s.cover, s.poster
    from parsed s
    on conflict (owner_id, list, game_key) do update set
      title = coalesce(nullif(excluded.title, ''), g.title),
      source = 'steam',
      store = 'Steam',
      minutes = excluded.minutes,
      last_played_at = excluded.last_played_at,
      rank = excluded.rank,
      cover = coalesce(nullif(excluded.cover, ''), g.cover),
      poster = coalesce(nullif(excluded.poster, ''), g.poster)
    where (g.source, g.title, g.minutes, g.last_played_at, g.rank, g.cover, g.poster)
      is distinct from ('steam', coalesce(nullif(excluded.title, ''), g.title), excluded.minutes, excluded.last_played_at, excluded.rank,
        coalesce(nullif(excluded.cover, ''), g.cover), coalesce(nullif(excluded.poster, ''), g.poster))
  )
  select count(*) into v_count from parsed;
  return v_count;
end;
$$;

-- A biblioteca inteira de quem pediu, mais jogados primeiro, agora com as capas.
create or replace function public.my_library()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'key', g.game_key, 'appid', g.appid, 'title', g.title, 'store', g.store, 'source', g.source,
    'minutes', g.minutes, 'last_played_at', g.last_played_at, 'added_at', g.added_at,
    'cover', g.cover, 'poster', g.poster
  ) order by g.minutes desc, g.added_at desc), '[]'::jsonb)
  from public.game_lists g
  where g.owner_id = (select auth.uid()) and g.list = 'library';
$$;

-- Igual à anterior, agora com a capa (a da minha lista ou, se faltar, a que outra pessoa tem do mesmo jogo).
create or replace function public.games_in_common()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select g.appid, g.title, g.rank, g.cover, g.poster
    from public.game_lists g
    where g.owner_id = auth.uid() and g.list = 'wishlist' and g.appid is not null
  ),
  others as (
    select g.appid, g.list, g.title, g.owner_id, g.cover,
      coalesce(nullif(p.display_name, ''), nullif(u.raw_app_meta_data ->> 'name', ''), 'Alguém') as name
    from public.game_lists g
    join auth.users u on u.id = g.owner_id
    left join public.profiles p on p.user_id = g.owner_id
    where g.owner_id <> auth.uid() and g.appid in (select appid from mine)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'appid', m.appid,
    'title', coalesce(nullif(m.title, ''), (select max(o.title) from others o where o.appid = m.appid and o.title <> ''), ''),
    'cover', coalesce(nullif(m.cover, ''), (select max(o.cover) from others o where o.appid = m.appid and o.cover <> ''), ''),
    'poster', m.poster,
    'wanted_by', coalesce((select jsonb_agg(distinct o.name) from others o where o.appid = m.appid and o.list = 'wishlist'), '[]'::jsonb),
    'owned_by', coalesce((select jsonb_agg(distinct o.name) from others o where o.appid = m.appid and o.list = 'library'), '[]'::jsonb)
  ) order by m.rank nulls last, m.appid), '[]'::jsonb)
  from mine m
  where exists (select 1 from others o where o.appid = m.appid);
$$;
