-- Opinião do usuário (gostei / não gostei) em notícias, vagas e jogos. Os bots leem a do dono para ajustar a curadoria.
alter table public.message_state
  add column vote smallint,
  add column vote_reason text,
  add column voted_at timestamptz,
  add constraint message_state_vote_valid check (vote in (-1, 1)),
  add constraint message_state_vote_reason_valid check (
    vote_reason is null or (vote is not null and vote = -1 and vote_reason in ('level', 'stack', 'location', 'company'))
  ),
  add constraint message_state_voted_at_valid check ((vote is null) = (voted_at is null));

create index message_state_votes_idx on public.message_state (user_id, voted_at desc) where vote is not null;

create function public.set_message_vote(p_message_id uuid, p_vote smallint, p_reason text default null)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_kind public.message_kind;
begin
  if v_user is null then
    raise exception 'login necessário' using errcode = '42501';
  end if;
  if p_vote is not null and p_vote not in (-1, 1) then
    raise exception 'voto inválido' using errcode = '22023';
  end if;

  select m.kind into v_kind from public.messages m where m.id = p_message_id;
  if v_kind is null then
    raise exception 'mensagem não encontrada' using errcode = 'P0002';
  end if;
  if v_kind not in ('news', 'job', 'game') then
    raise exception 'esta mensagem não aceita opinião' using errcode = '22023';
  end if;
  if p_reason is not null and (v_kind <> 'job' or p_vote is distinct from -1) then
    raise exception 'motivo só vale para vaga que não interessou' using errcode = '22023';
  end if;

  -- Quem opina já viu a mensagem, então ela também conta como lida.
  insert into public.message_state as ms (user_id, message_id, read_at, vote, vote_reason, voted_at)
  values (
    v_user,
    p_message_id,
    case when p_vote is not null then now() end,
    p_vote,
    p_reason,
    case when p_vote is not null then now() end
  )
  on conflict (user_id, message_id) do update set
    read_at = coalesce(ms.read_at, excluded.read_at),
    vote = excluded.vote,
    vote_reason = excluded.vote_reason,
    voted_at = excluded.voted_at;
end;
$$;

revoke execute on function public.set_message_vote(uuid, smallint, text) from public, anon;
grant execute on function public.set_message_vote(uuid, smallint, text) to authenticated;

-- Só a opinião do próprio dono chega aos bots; a de quem recebeu acesso compartilhado fica só na tela dele.
create function public.bot_feedback(p_owner uuid, p_bot public.bot_name, p_limit integer default 100)
returns table (title text, vote smallint, reason text, source text, voted_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select m.title, s.vote, s.vote_reason, coalesce(m.payload ->> 'company', m.payload ->> 'source', m.payload ->> 'store'), s.voted_at
  from public.message_state s
  join public.messages m on m.id = s.message_id
  where s.user_id = p_owner and m.owner_id = p_owner and m.bot = p_bot and s.vote is not null
  order by s.voted_at desc
  limit least(greatest(coalesce(p_limit, 100), 1), 300);
$$;

revoke execute on function public.bot_feedback(uuid, public.bot_name, integer) from public, anon, authenticated;
grant execute on function public.bot_feedback(uuid, public.bot_name, integer) to service_role;

create or replace view public.inbox with (security_invoker = true) as
select
  m.id,
  m.bot,
  m.kind,
  m.source_key,
  m.title,
  m.summary,
  m.payload,
  m.priority,
  m.status,
  m.occurred_at,
  m.published_at,
  s.read_at,
  s.saved_at,
  s.archived_at,
  a.status as application_status,
  a.applied_at,
  a.status_at as application_status_at,
  s.vote,
  s.vote_reason
from public.messages m
left join public.message_state s
  on s.message_id = m.id and s.user_id = (select auth.uid())
left join public.job_applications a
  on a.message_id = m.id and a.user_id = (select auth.uid());
