-- Correções da auditoria de segurança de 2026-12-17.

-- Quem dá e tira acesso é só a função `members`, com a service_role. Com a escrita liberada para
-- qualquer conta, uma pessoa convidada podia criar acessos em nome próprio e passar mensagens a outra.
drop policy "dono gerencia acessos aos seus bots" on public.bot_access;
revoke all on public.bot_access from authenticated;
grant select on public.bot_access to authenticated;

-- Trocar a senha encerra as sessões, mas a chave de cada aparelho (device) não depende da sessão.
-- O app chama esta função logo depois da troca e mantém só o aparelho em uso.
create function public.revoke_other_devices(p_keep_token text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_count integer;
begin
  if v_user is null then
    raise exception 'login necessário' using errcode = '42501';
  end if;
  delete from public.devices d
  where d.user_id = v_user and (p_keep_token is null or d.token <> p_keep_token);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.revoke_other_devices(text) from public, anon;
grant execute on function public.revoke_other_devices(text) to authenticated;

-- Usada quando o dono troca o e-mail de alguém: quem usava a conta sai de todo lugar,
-- e os links de convite ou de senha mandados para o e-mail antigo deixam de valer.
create function public.sign_out_member(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user is null then
    raise exception 'usuário obrigatório' using errcode = '22023';
  end if;
  delete from public.devices where user_id = p_user;
  delete from auth.one_time_tokens where user_id = p_user;
  delete from auth.sessions where user_id = p_user;
end;
$$;

revoke execute on function public.sign_out_member(uuid) from public, anon, authenticated;
grant execute on function public.sign_out_member(uuid) to service_role;

-- A trava faz os inserts da mesma pessoa esperarem a vez. Sem ela, vários ao mesmo tempo
-- contavam antes de os outros gravarem e passavam do limite.
create or replace function public.limit_linkedin_posts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('linkedin_posts:' || new.user_id::text, 0));
  if (select count(*) from public.linkedin_posts where user_id = new.user_id) >= 100 then
    raise exception 'limite de 100 posts do LinkedIn' using errcode = '54000';
  end if;
  return new;
end;
$$;
