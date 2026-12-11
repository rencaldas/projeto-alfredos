-- Caixa de entrada dos Alfredos: mensagens, estado por usuário e execuções dos bots.
-- Regras: só o dono lê suas mensagens; usuários nunca criam ou editam conteúdo;
-- a gravação acontece apenas pela função `ingest` (service_role).

create type public.bot_name as enum ('jornalista', 'gamer', 'sentinela', 'secretario');
create type public.message_kind as enum ('news', 'game', 'job', 'security_alert', 'security_report');
create type public.message_priority as enum ('high', 'normal', 'low');
create type public.message_status as enum ('active', 'expired');
create type public.run_status as enum ('running', 'success', 'failure');

-- ---------- Tabelas ----------

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  bot public.bot_name not null,
  kind public.message_kind not null,
  source_key text not null check (char_length(source_key) between 3 and 200),
  title text not null check (char_length(title) between 1 and 300),
  summary text not null default '' check (char_length(summary) <= 2000),
  payload jsonb not null default '{}'::jsonb
    check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) <= 32768),
  schema_version smallint not null default 1,
  priority public.message_priority not null default 'normal',
  status public.message_status not null default 'active',
  occurred_at timestamptz,
  published_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint messages_source_unique unique (owner_id, bot, source_key)
);

create index messages_owner_published_idx on public.messages (owner_id, published_at desc);
create index messages_owner_bot_published_idx on public.messages (owner_id, bot, published_at desc);

create table public.message_state (
  user_id uuid not null references auth.users (id) on delete cascade,
  message_id uuid not null references public.messages (id) on delete cascade,
  read_at timestamptz,
  saved_at timestamptz,
  archived_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, message_id)
);

create index message_state_message_idx on public.message_state (message_id);

create table public.bot_runs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  bot public.bot_name not null,
  run_id text not null check (char_length(run_id) between 1 and 100),
  started_at timestamptz not null,
  finished_at timestamptz,
  status public.run_status not null,
  published_count integer not null default 0 check (published_count >= 0),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  updated_at timestamptz not null default now(),
  constraint bot_runs_unique unique (owner_id, bot, run_id)
);

create index bot_runs_owner_bot_started_idx on public.bot_runs (owner_id, bot, started_at desc);

-- ---------- updated_at automático ----------

create function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function public.touch_updated_at() from public, anon, authenticated;

create trigger messages_touch before update on public.messages
  for each row execute function public.touch_updated_at();
create trigger message_state_touch before update on public.message_state
  for each row execute function public.touch_updated_at();
create trigger bot_runs_touch before update on public.bot_runs
  for each row execute function public.touch_updated_at();

-- ---------- Row Level Security ----------

alter table public.messages enable row level security;
alter table public.message_state enable row level security;
alter table public.bot_runs enable row level security;

create policy "dono lê suas mensagens" on public.messages
  for select to authenticated
  using (owner_id = (select auth.uid()));

create policy "dono lê o estado das suas mensagens" on public.message_state
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "dono marca suas mensagens" on public.message_state
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.messages m where m.id = message_id and m.owner_id = (select auth.uid()))
  );

create policy "dono atualiza o estado das suas mensagens" on public.message_state
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "dono limpa o estado das suas mensagens" on public.message_state
  for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "dono lê as execuções dos seus bots" on public.bot_runs
  for select to authenticated
  using (owner_id = (select auth.uid()));

-- Defesa em profundidade: além da RLS, tira privilégios que ninguém do lado do app precisa.
revoke all on public.messages, public.message_state, public.bot_runs from anon;
revoke insert, update, delete, truncate, references, trigger on public.messages, public.bot_runs from authenticated;
revoke truncate, references, trigger on public.message_state from authenticated;

-- ---------- Leitura da caixa de entrada ----------

-- security_invoker: a visão respeita a RLS de quem consulta.
create view public.inbox with (security_invoker = true) as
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
  s.archived_at
from public.messages m
left join public.message_state s
  on s.message_id = m.id and s.user_id = (select auth.uid());

revoke all on public.inbox from anon;
revoke insert, update, delete, truncate, references, trigger on public.inbox from authenticated;
grant select on public.inbox to authenticated;

-- ---------- Ações do app: lida, salva, arquivada (uma ou várias) ----------

create function public.set_message_state(p_message_ids uuid[], p_field text, p_value boolean)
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
  if p_field not in ('read', 'saved', 'archived') then
    raise exception 'campo inválido: %', p_field using errcode = '22023';
  end if;
  if coalesce(array_length(p_message_ids, 1), 0) > 500 then
    raise exception 'máximo de 500 mensagens por vez' using errcode = '22023';
  end if;

  insert into public.message_state as ms (user_id, message_id, read_at, saved_at, archived_at)
  select
    v_user,
    m.id,
    case when p_field = 'read' and p_value then now() end,
    case when p_field = 'saved' and p_value then now() end,
    case when p_field = 'archived' and p_value then now() end
  from public.messages m
  where m.id = any (p_message_ids)
  on conflict (user_id, message_id) do update set
    read_at = case when p_field = 'read' then (case when p_value then coalesce(ms.read_at, now()) end) else ms.read_at end,
    saved_at = case when p_field = 'saved' then (case when p_value then coalesce(ms.saved_at, now()) end) else ms.saved_at end,
    archived_at = case when p_field = 'archived' then (case when p_value then coalesce(ms.archived_at, now()) end) else ms.archived_at end;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.set_message_state(uuid[], text, boolean) from public, anon;
grant execute on function public.set_message_state(uuid[], text, boolean) to authenticated;

-- ---------- Gravação pela função ingest (somente service_role) ----------

create function public.ingest_message(
  p_owner uuid,
  p_bot public.bot_name,
  p_kind public.message_kind,
  p_source_key text,
  p_title text,
  p_summary text,
  p_payload jsonb,
  p_priority public.message_priority,
  p_occurred_at timestamptz,
  p_schema_version smallint
)
returns table (message_id uuid, created boolean)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.messages (owner_id, bot, kind, source_key, title, summary, payload, priority, occurred_at, schema_version)
  values (p_owner, p_bot, p_kind, p_source_key, p_title, coalesce(p_summary, ''), coalesce(p_payload, '{}'::jsonb),
          coalesce(p_priority, 'normal'), p_occurred_at, coalesce(p_schema_version, 1))
  on conflict on constraint messages_source_unique do nothing
  returning id into v_id;

  if v_id is not null then
    return query select v_id, true;
    return;
  end if;

  select m.id into v_id
  from public.messages m
  where m.owner_id = p_owner and m.bot = p_bot and m.source_key = p_source_key;

  return query select v_id, false;
end;
$$;

create function public.expire_message(p_owner uuid, p_bot public.bot_name, p_source_key text)
returns table (message_id uuid, changed boolean)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_status public.message_status;
begin
  select m.id, m.status into v_id, v_status
  from public.messages m
  where m.owner_id = p_owner and m.bot = p_bot and m.source_key = p_source_key
  for update;

  if v_id is null then
    return query select null::uuid, false;
    return;
  end if;

  if v_status = 'expired' then
    return query select v_id, false;
    return;
  end if;

  update public.messages set status = 'expired' where id = v_id;
  return query select v_id, true;
end;
$$;

create function public.record_bot_run(
  p_owner uuid,
  p_bot public.bot_name,
  p_run_id text,
  p_started_at timestamptz,
  p_finished_at timestamptz,
  p_status public.run_status,
  p_published_count integer,
  p_details jsonb
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  insert into public.bot_runs as br (owner_id, bot, run_id, started_at, finished_at, status, published_count, details)
  values (p_owner, p_bot, p_run_id, p_started_at, p_finished_at, p_status, coalesce(p_published_count, 0), coalesce(p_details, '{}'::jsonb))
  on conflict on constraint bot_runs_unique do update set
    finished_at = coalesce(excluded.finished_at, br.finished_at),
    status = excluded.status,
    published_count = greatest(excluded.published_count, br.published_count),
    details = br.details || excluded.details
  returning br.id;
$$;

revoke execute on function public.ingest_message(uuid, public.bot_name, public.message_kind, text, text, text, jsonb, public.message_priority, timestamptz, smallint) from public, anon, authenticated;
revoke execute on function public.expire_message(uuid, public.bot_name, text) from public, anon, authenticated;
revoke execute on function public.record_bot_run(uuid, public.bot_name, text, timestamptz, timestamptz, public.run_status, integer, jsonb) from public, anon, authenticated;
grant execute on function public.ingest_message(uuid, public.bot_name, public.message_kind, text, text, text, jsonb, public.message_priority, timestamptz, smallint) to service_role;
grant execute on function public.expire_message(uuid, public.bot_name, text) to service_role;
grant execute on function public.record_bot_run(uuid, public.bot_name, text, timestamptz, timestamptz, public.run_status, integer, jsonb) to service_role;
