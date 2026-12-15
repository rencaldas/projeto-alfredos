-- Contas com um Alfredo próprio: as mensagens são gravadas no nome da pessoa, e não compartilhadas pelo dono.
-- Hoje só o Gamer roda por conta, com a lista de desejos da Steam de cada um.
create table public.bot_accounts (
  user_id uuid not null references auth.users (id) on delete cascade,
  bot public.bot_name not null default 'gamer',
  steam_id text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (user_id, bot),
  constraint bot_accounts_bot_valid check (bot = 'gamer'),
  constraint bot_accounts_steam_id_valid check (steam_id ~ '^[0-9]{17}$')
);

alter table public.bot_accounts enable row level security;
revoke all on public.bot_accounts from anon, authenticated;
grant all on public.bot_accounts to service_role;

-- Quem está em bot_accounts tem mensagens próprias, mas não é o dono do projeto: vê só os Alfredos liberados.
create or replace function public.my_bot_access()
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
      not exists (select 1 from public.bot_accounts b where b.user_id = current_user_access.user_id)
      and (
        exists (select 1 from public.messages m where m.owner_id = current_user_access.user_id)
        or exists (select 1 from public.bot_runs r where r.owner_id = current_user_access.user_id)
        or exists (select 1 from public.bot_state s where s.owner_id = current_user_access.user_id)
        or exists (select 1 from public.profiles p where p.user_id = current_user_access.user_id)
        or exists (select 1 from public.bot_access a where a.owner_id = current_user_access.user_id)
      ) as is_owner
    from current_user_access
  ),
  allowed as (
    select a.bot
    from public.bot_access a, current_user_access
    where a.member_id = current_user_access.user_id
    union
    select b.bot
    from public.bot_accounts b, current_user_access
    where b.user_id = current_user_access.user_id and b.active
  ),
  grants as (
    select coalesce(
      array_agg(allowed.bot order by array_position(array['gamer', 'jornalista', 'sentinela', 'secretario']::public.bot_name[], allowed.bot)),
      array[]::public.bot_name[]
    ) as bots
    from allowed
  )
  select
    ownership.is_owner,
    case when ownership.is_owner then
      array['gamer', 'jornalista', 'sentinela', 'secretario']::public.bot_name[]
    else grants.bots end
  from ownership cross join grants;
$$;
