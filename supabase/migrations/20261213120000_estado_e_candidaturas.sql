create table public.bot_state (
  owner_id uuid not null references auth.users (id) on delete cascade,
  bot public.bot_name not null,
  name text not null check (name ~ '^[a-z][a-z0-9-]{2,59}$'),
  value jsonb not null check (jsonb_typeof(value) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (owner_id, bot, name)
);

create trigger bot_state_touch before update on public.bot_state
  for each row execute function public.touch_updated_at();

alter table public.bot_state enable row level security;
revoke all on public.bot_state from anon, authenticated;

create type public.application_status as enum ('applied', 'interview', 'offer', 'rejected', 'withdrawn');

create table public.job_applications (
  user_id uuid not null references auth.users (id) on delete cascade,
  message_id uuid not null references public.messages (id) on delete cascade,
  status public.application_status not null,
  applied_at timestamptz not null default now(),
  status_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, message_id)
);

create trigger job_applications_touch before update on public.job_applications
  for each row execute function public.touch_updated_at();

alter table public.job_applications enable row level security;

create policy "dono lê suas candidaturas" on public.job_applications
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "dono registra candidatura nas suas vagas" on public.job_applications
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.messages m
      where m.id = message_id and m.owner_id = (select auth.uid()) and m.kind = 'job'
    )
  );

create policy "dono atualiza suas candidaturas" on public.job_applications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "dono apaga suas candidaturas" on public.job_applications
  for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.job_applications from anon;
revoke truncate, references, trigger on public.job_applications from authenticated;

create function public.set_job_application(p_message_id uuid, p_status public.application_status)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'login necessário' using errcode = '42501';
  end if;

  if p_status is null then
    delete from public.job_applications where user_id = v_user and message_id = p_message_id;
    return;
  end if;

  insert into public.job_applications as a (user_id, message_id, status)
  values (v_user, p_message_id, p_status)
  on conflict (user_id, message_id) do update set
    status = excluded.status,
    status_at = case when a.status = excluded.status then a.status_at else now() end;
end;
$$;

revoke execute on function public.set_job_application(uuid, public.application_status) from public, anon;
grant execute on function public.set_job_application(uuid, public.application_status) to authenticated;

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
  a.status_at as application_status_at
from public.messages m
left join public.message_state s
  on s.message_id = m.id and s.user_id = (select auth.uid())
left join public.job_applications a
  on a.message_id = m.id and a.user_id = (select auth.uid());

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'job_applications'
  ) then
    alter publication supabase_realtime add table public.job_applications;
  end if;
end
$$;
