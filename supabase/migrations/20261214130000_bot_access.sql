create table public.bot_access (
  owner_id uuid not null references auth.users (id) on delete cascade,
  member_id uuid not null references auth.users (id) on delete cascade,
  bot public.bot_name not null,
  granted_at timestamptz not null default now(),
  primary key (owner_id, member_id, bot),
  check (owner_id <> member_id)
);

create index bot_access_member_idx on public.bot_access (member_id, owner_id);

alter table public.bot_access enable row level security;

create policy "membro consulta seus acessos" on public.bot_access
  for select to authenticated
  using (member_id = (select auth.uid()));

create policy "dono gerencia acessos aos seus bots" on public.bot_access
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

revoke all on public.bot_access from anon;
grant select, insert, update, delete on public.bot_access to authenticated;
grant all on public.bot_access to service_role;

create function public.my_bot_access()
returns table (is_owner boolean, bots public.bot_name[])
language sql
stable
security definer
set search_path = ''
as $$
  with current_user_access as (
    select auth.uid() as user_id
  ),
  ownership as (
    select
      exists (select 1 from public.messages m where m.owner_id = current_user_access.user_id)
      or exists (select 1 from public.bot_runs r where r.owner_id = current_user_access.user_id)
      or exists (select 1 from public.bot_state s where s.owner_id = current_user_access.user_id)
      or exists (select 1 from public.profiles p where p.user_id = current_user_access.user_id)
      or exists (select 1 from public.bot_access a where a.owner_id = current_user_access.user_id) as is_owner
    from current_user_access
  ),
  grants as (
    select coalesce(array_agg(allowed.bot order by allowed.position), array[]::public.bot_name[]) as bots
    from (
      select distinct a.bot,
        case a.bot
          when 'gamer' then 1
          when 'jornalista' then 2
          when 'sentinela' then 3
          when 'secretario' then 4
        end as position
      from public.bot_access a, current_user_access
      where a.member_id = current_user_access.user_id
    ) as allowed
  )
  select
    ownership.is_owner,
    case when ownership.is_owner then
      array['gamer', 'jornalista', 'sentinela', 'secretario']::public.bot_name[]
    else grants.bots end
  from ownership cross join grants;
$$;

revoke execute on function public.my_bot_access() from public, anon;
grant execute on function public.my_bot_access() to authenticated;

create policy "membro lê mensagens dos bots compartilhados" on public.messages
  for select to authenticated
  using (
    exists (
      select 1 from public.bot_access a
      where a.owner_id = messages.owner_id
        and a.member_id = (select auth.uid())
        and a.bot = messages.bot
    )
  );

create policy "membro lê execuções dos bots compartilhados" on public.bot_runs
  for select to authenticated
  using (
    exists (
      select 1 from public.bot_access a
      where a.owner_id = bot_runs.owner_id
        and a.member_id = (select auth.uid())
        and a.bot = bot_runs.bot
    )
  );

create policy "membro marca suas mensagens compartilhadas" on public.message_state
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.messages m
      where m.id = message_state.message_id
        and exists (
          select 1 from public.bot_access a
          where a.owner_id = m.owner_id
            and a.member_id = (select auth.uid())
            and a.bot = m.bot
        )
    )
  );

create policy "membro registra candidatura em vaga compartilhada" on public.job_applications
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.messages m
      where m.id = job_applications.message_id
        and m.kind = 'job'
        and exists (
          select 1 from public.bot_access a
          where a.owner_id = m.owner_id
            and a.member_id = (select auth.uid())
            and a.bot = m.bot
        )
    )
  );

create or replace function public.set_message_state_for(p_user uuid, p_message_ids uuid[], p_field text, p_value boolean)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count integer;
begin
  if p_user is null then
    raise exception 'usuário obrigatório' using errcode = '22023';
  end if;
  if p_field not in ('read', 'saved', 'archived') then
    raise exception 'campo inválido: %', p_field using errcode = '22023';
  end if;
  if coalesce(array_length(p_message_ids, 1), 0) > 50 then
    raise exception 'máximo de 50 mensagens por vez' using errcode = '22023';
  end if;

  insert into public.message_state as ms (user_id, message_id, read_at, saved_at, archived_at)
  select
    p_user,
    m.id,
    case when p_field = 'read' and p_value then now() end,
    case when p_field = 'saved' and p_value then now() end,
    case when p_field = 'archived' and p_value then now() end
  from public.messages m
  where m.id = any (p_message_ids)
    and (
      m.owner_id = p_user
      or exists (
        select 1 from public.bot_access a
        where a.owner_id = m.owner_id and a.member_id = p_user and a.bot = m.bot
      )
    )
  on conflict (user_id, message_id) do update set
    read_at = case when p_field = 'read' then (case when p_value then coalesce(ms.read_at, now()) end) else ms.read_at end,
    saved_at = case when p_field = 'saved' then (case when p_value then coalesce(ms.saved_at, now()) end) else ms.saved_at end,
    archived_at = case when p_field = 'archived' then (case when p_value then coalesce(ms.archived_at, now()) end) else ms.archived_at end;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.set_job_application(p_message_id uuid, p_status public.application_status)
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

