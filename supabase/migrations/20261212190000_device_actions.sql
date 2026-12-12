-- Ações direto da notificação ("Lida", "Salvar") e texto completo de vagas e alertas no celular
-- desbloqueado, sem abrir o app e sem o conteúdo passar pelo Google.
--
-- Cada aparelho ganha uma chave própria ao se registrar. O app guarda a chave; o servidor guarda só
-- o hash. Com token + chave, a função `device` (service_role) muda o estado de uma mensagem do dono
-- daquele aparelho ou devolve o texto dela. A chave não serve para mais nada.

alter table public.devices add column action_key_hash text check (action_key_hash ~ '^[0-9a-f]{64}$');

-- Agora devolve a chave nova (gerada a cada registro; a anterior deixa de valer).
drop function public.register_device(text, text);

create function public.register_device(p_token text, p_app_version text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_key text;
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

  -- 64 caracteres hexadecimais (dois UUID v4 aleatórios, ~244 bits).
  v_key := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

  insert into public.devices (token, user_id, app_version, action_key_hash)
  values (p_token, v_user, left(p_app_version, 40), encode(sha256(convert_to(v_key, 'UTF8')), 'hex'))
  on conflict (token) do update
    set user_id = excluded.user_id,
        app_version = excluded.app_version,
        action_key_hash = excluded.action_key_hash,
        last_seen_at = now(),
        disabled_at = null;

  return v_key;
end;
$$;

revoke execute on function public.register_device(text, text) from public, anon;
grant execute on function public.register_device(text, text) to authenticated;

-- Mesma regra de set_message_state, para um usuário informado. Só a função `device` (service_role) chama.
create function public.set_message_state_for(p_user uuid, p_message_ids uuid[], p_field text, p_value boolean)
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
  where m.id = any (p_message_ids) and m.owner_id = p_user
  on conflict (user_id, message_id) do update set
    read_at = case when p_field = 'read' then (case when p_value then coalesce(ms.read_at, now()) end) else ms.read_at end,
    saved_at = case when p_field = 'saved' then (case when p_value then coalesce(ms.saved_at, now()) end) else ms.saved_at end,
    archived_at = case when p_field = 'archived' then (case when p_value then coalesce(ms.archived_at, now()) end) else ms.archived_at end;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.set_message_state_for(uuid, uuid[], text, boolean) from public, anon, authenticated;
grant execute on function public.set_message_state_for(uuid, uuid[], text, boolean) to service_role;
