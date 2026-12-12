create function public.cleanup_messages(p_owner uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count integer;
begin
  if p_owner is null then
    raise exception 'dono obrigatório' using errcode = '22023';
  end if;

  insert into public.message_state as ms (user_id, message_id, read_at, archived_at)
  select p_owner, m.id, now(), now()
  from public.messages m
  left join public.message_state s on s.message_id = m.id and s.user_id = p_owner
  where m.owner_id = p_owner
    and s.saved_at is null
    and s.archived_at is null
    and (
      (m.kind = 'news' and m.published_at < now() - interval '30 days')
      or (m.kind = 'game' and m.status = 'expired' and m.updated_at < now() - interval '1 day')
      or (m.kind = 'security_report' and m.published_at < now() - interval '14 days')
    )
  on conflict (user_id, message_id) do update set
    read_at = coalesce(ms.read_at, now()),
    archived_at = coalesce(ms.archived_at, now());

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.cleanup_messages(uuid) from public, anon, authenticated;
grant execute on function public.cleanup_messages(uuid) to service_role;
