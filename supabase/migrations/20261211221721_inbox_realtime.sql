-- Tempo real do app: avisa o app quando chega mensagem, muda um estado ou roda um bot.
-- O Realtime aplica o RLS de cada tabela: o dono só recebe eventos das próprias linhas.
-- O app usa o evento só como sinal para buscar de novo pela view `inbox`.
do $$
declare
  t text;
begin
  foreach t in array array['messages', 'message_state', 'bot_runs'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end
$$;
