-- O que a pessoa limpou do sino fica na conta, e não no aparelho: limpou num lugar, some em todos.
-- Só tira do sino. A mensagem continua em Mensagens, lida ou não.
alter table public.message_state add column bell_cleared_at timestamptz;

create function public.clear_bell(p_message_ids uuid[])
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_count integer;
begin
  if v_user is null then
    raise exception 'login necessário' using errcode = '42501';
  end if;
  if coalesce(array_length(p_message_ids, 1), 0) > 500 then
    raise exception 'máximo de 500 mensagens por vez' using errcode = '22023';
  end if;

  insert into public.message_state as ms (user_id, message_id, bell_cleared_at)
  select v_user, m.id, now()
  from public.messages m
  where m.id = any (p_message_ids)
  on conflict (user_id, message_id) do update set
    bell_cleared_at = coalesce(ms.bell_cleared_at, excluded.bell_cleared_at);

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.clear_bell(uuid[]) from public, anon;
grant execute on function public.clear_bell(uuid[]) to authenticated;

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
  s.vote_reason,
  s.bell_cleared_at
from public.messages m
left join public.message_state s
  on s.message_id = m.id and s.user_id = (select auth.uid())
left join public.job_applications a
  on a.message_id = m.id and a.user_id = (select auth.uid());
