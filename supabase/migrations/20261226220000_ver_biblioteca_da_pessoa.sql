-- "Ver como a pessoa" passa a trazer também a biblioteca dela e os jogos para jogar junto, só para leitura.
-- Quem não tem o Gamer não tem a tela da biblioteca, então as duas listas vão vazias.
-- my_library() e games_in_common() já filtram por auth.uid(), que member_view troca pela pessoa.
grant execute on function public.my_library() to service_role;
grant execute on function public.games_in_common() to service_role;

create or replace function public.member_view(p_member uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_bots jsonb;
  v_messages jsonb;
  v_runs jsonb;
  v_library jsonb := '[]'::jsonb;
  v_common jsonb := '[]'::jsonb;
begin
  if p_member is null then
    raise exception 'pessoa obrigatória' using errcode = '22023';
  end if;

  -- Só nesta transação, auth.uid() passa a ser a pessoa: a visão inbox, my_bot_access() e my_paused_bots() respondem por ela.
  perform set_config('request.jwt.claim.sub', p_member::text, true);

  select to_jsonb(a.bots) into v_bots from public.my_bot_access() as a;

  -- A service_role passa por cima do RLS, então os filtros abaixo repetem as regras de leitura de messages e bot_runs.
  -- Mudou a regra lá, mude aqui: tests/db.test.mjs compara os dois resultados.
  select coalesce(jsonb_agg(to_jsonb(seen) order by seen.published_at desc), '[]'::jsonb) into v_messages
  from (
    select i.*
    from public.inbox i
    join public.messages m on m.id = i.id
    where (m.owner_id = p_member and not (m.bot = any (array(select public.my_paused_bots()))))
      or exists (
        select 1 from public.bot_access a
        where a.owner_id = m.owner_id and a.member_id = p_member and a.bot = m.bot
      )
    order by i.published_at desc
    limit 500
  ) as seen;

  select coalesce(jsonb_agg(to_jsonb(latest) - 'position' order by latest.started_at desc), '[]'::jsonb) into v_runs
  from (
    select r.bot, r.status, r.started_at, r.finished_at, r.published_count,
      row_number() over (partition by r.bot order by r.started_at desc) as position
    from public.bot_runs r
    where r.owner_id = p_member
      or exists (
        select 1 from public.bot_access a
        where a.owner_id = r.owner_id and a.member_id = p_member and a.bot = r.bot
      )
  ) as latest
  where latest.position <= 3;

  if v_bots ? 'gamer' then
    v_library := public.my_library();
    v_common := public.games_in_common();
  end if;

  return jsonb_build_object('bots', v_bots, 'messages', v_messages, 'runs', v_runs, 'library', v_library, 'common', v_common);
end;
$$;
