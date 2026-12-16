-- Gerência de pessoas pelo app (função `members`, só para o dono).
-- Toda pessoa gerenciada tem uma linha em bot_accounts, com o Gamer próprio ligado ou não.
-- É essa linha que impede my_bot_access() de tratá-la como dona.

-- Grava de uma vez tudo o que a pessoa pode ver, para uma falha no meio não deixar acesso sobrando.
create or replace function public.set_member_access(
  p_owner uuid,
  p_member uuid,
  p_shared public.bot_name[],
  p_own_gamer boolean,
  p_steam_id text
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_owner is null or p_member is null or p_shared is null or p_own_gamer is null then
    raise exception 'dono, pessoa e acessos são obrigatórios' using errcode = '22023';
  end if;
  if p_owner = p_member then
    raise exception 'o dono não pode ser gerenciado' using errcode = '22023';
  end if;
  if p_own_gamer and 'gamer' = any (p_shared) then
    raise exception 'o Gamer é próprio ou compartilhado, não os dois' using errcode = '22023';
  end if;

  delete from public.bot_access a
  where a.owner_id = p_owner and a.member_id = p_member and not (a.bot = any (p_shared));

  insert into public.bot_access (owner_id, member_id, bot)
  select distinct p_owner, p_member, shared.bot
  from unnest(p_shared) as shared(bot)
  on conflict do nothing;

  insert into public.bot_accounts as b (user_id, bot, steam_id, active)
  values (p_member, 'gamer', p_steam_id, p_own_gamer)
  on conflict (user_id, bot) do update set steam_id = excluded.steam_id, active = excluded.active;
end;
$$;

revoke execute on function public.set_member_access(uuid, uuid, public.bot_name[], boolean, text) from public, anon, authenticated;
grant execute on function public.set_member_access(uuid, uuid, public.bot_name[], boolean, text) to service_role;

-- bot_accounts não é legível pelo app, então a regra abaixo consulta por esta função.
create or replace function public.my_paused_bots()
returns setof public.bot_name
language sql
stable
security definer
set search_path = ''
as $$
  select b.bot from public.bot_accounts b where b.user_id = auth.uid() and not b.active;
$$;

revoke execute on function public.my_paused_bots() from public, anon;
grant execute on function public.my_paused_bots() to authenticated;

-- Com o Gamer próprio desligado, as mensagens antigas dele somem para a pessoa, mas continuam guardadas e voltam ao religar.
alter policy "dono lê suas mensagens" on public.messages
  using (
    owner_id = (select auth.uid())
    and not (bot = any (array(select public.my_paused_bots())))
  );
