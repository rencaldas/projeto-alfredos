-- Jornalista e Secretário próprios, como já existe no Gamer: cada pessoa com os interesses e as vagas dela.
-- settings guarda o que o bot precisa saber da pessoa. A tabela continua sem acesso pelo app: só o servidor lê.
alter table public.bot_accounts
  add column settings jsonb,
  drop constraint bot_accounts_bot_valid,
  add constraint bot_accounts_bot_valid check (bot in ('gamer', 'jornalista', 'secretario')),
  add constraint bot_accounts_steam_only_gamer check (steam_id is null or bot = 'gamer'),
  add constraint bot_accounts_settings_valid check (
    settings is null or (jsonb_typeof(settings) = 'object' and pg_column_size(settings) <= 32768)
  );

-- Troca tudo o que a pessoa vê numa transação só. Substitui set_member_access, que fica no banco até a
-- função `members` nova estar no ar. p_accounts: [{ bot, active, steam_id, settings }].
create function public.set_member_bots(p_owner uuid, p_member uuid, p_shared public.bot_name[], p_accounts jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_owner is null or p_member is null or p_shared is null or p_accounts is null or jsonb_typeof(p_accounts) <> 'array' then
    raise exception 'dono, pessoa e acessos são obrigatórios' using errcode = '22023';
  end if;
  if p_owner = p_member then
    raise exception 'o dono não pode ser gerenciado' using errcode = '22023';
  end if;
  -- É a linha do Gamer, ligada ou não, que impede my_bot_access() de tratar a pessoa como dona.
  if not exists (select 1 from jsonb_array_elements(p_accounts) as item where item ->> 'bot' = 'gamer') then
    raise exception 'a conta do Gamer é obrigatória' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_accounts) as item(bot public.bot_name, active boolean)
    where item.active and item.bot = any (p_shared)
  ) then
    raise exception 'cada Alfredo é próprio ou compartilhado, não os dois' using errcode = '22023';
  end if;

  delete from public.bot_access a
  where a.owner_id = p_owner and a.member_id = p_member and not (a.bot = any (p_shared));

  insert into public.bot_access (owner_id, member_id, bot)
  select distinct p_owner, p_member, shared.bot
  from unnest(p_shared) as shared(bot)
  on conflict do nothing;

  insert into public.bot_accounts as b (user_id, bot, active, steam_id, settings)
  select p_member, item.bot, item.active, item.steam_id, item.settings
  from jsonb_to_recordset(p_accounts) as item(bot public.bot_name, active boolean, steam_id text, settings jsonb)
  on conflict (user_id, bot) do update set
    active = excluded.active, steam_id = excluded.steam_id, settings = excluded.settings;
end;
$$;

revoke execute on function public.set_member_bots(uuid, uuid, public.bot_name[], jsonb) from public, anon, authenticated;
grant execute on function public.set_member_bots(uuid, uuid, public.bot_name[], jsonb) to service_role;
