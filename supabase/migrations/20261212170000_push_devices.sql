-- Aparelhos que recebem push (Firebase Cloud Messaging).
-- O app só registra e remove o próprio token pelas funções abaixo; ninguém do lado do app lê a
-- tabela. Quem lê os tokens para enviar é a função `ingest` (service_role).

create table public.devices (
  token text primary key check (char_length(token) between 20 and 4096),
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null default 'android' check (platform in ('android')),
  app_version text check (char_length(app_version) <= 40),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  disabled_at timestamptz
);

create index devices_user_active_idx on public.devices (user_id) where disabled_at is null;

alter table public.devices enable row level security;
-- Sem políticas: nem anon nem authenticated acessam a tabela direto.
revoke all on public.devices from anon, authenticated;

-- Registra (ou renova) o token deste aparelho para quem está logado. Se o mesmo celular trocar de
-- conta, o token passa para a conta nova.
create function public.register_device(p_token text, p_app_version text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'login necessário' using errcode = '42501';
  end if;
  if p_token is null or char_length(p_token) not between 20 and 4096 then
    raise exception 'token inválido' using errcode = '22023';
  end if;
  -- Limite por conta, para um token vazado não encher a tabela.
  if (select count(*) from public.devices d where d.user_id = v_user and d.token <> p_token) >= 10 then
    delete from public.devices d
    where d.token = (select token from public.devices where user_id = v_user order by last_seen_at asc limit 1);
  end if;

  insert into public.devices (token, user_id, app_version)
  values (p_token, v_user, left(p_app_version, 40))
  on conflict (token) do update
    set user_id = excluded.user_id,
        app_version = excluded.app_version,
        last_seen_at = now(),
        disabled_at = null;
end;
$$;

-- Tira este aparelho da lista (ao sair da conta ou desligar os avisos). Só apaga token da própria conta.
create function public.unregister_device(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'login necessário' using errcode = '42501';
  end if;
  delete from public.devices where token = p_token and user_id = auth.uid();
end;
$$;

revoke execute on function public.register_device(text, text) from public, anon;
revoke execute on function public.unregister_device(text) from public, anon;
grant execute on function public.register_device(text, text) to authenticated;
grant execute on function public.unregister_device(text) to authenticated;
