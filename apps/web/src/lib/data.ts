// Acesso a dados: caixa de entrada, execuções dos bots e ações (lida, salva, arquivada).
// Atualiza sozinho a cada minuto e ao voltar para a aba; as ações aparecem na hora (otimistas).

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { toMsg, type BotRun, type InboxRow, type StateField } from './model';

// Modo demonstração (só em desenvolvimento, com ?demo na URL): dados de exemplo, sem login.
export const isDemo = import.meta.env.DEV && new URLSearchParams(window.location.search).has('demo');

const STATE_COLUMN: Record<StateField, 'read_at' | 'saved_at' | 'archived_at'> = { read: 'read_at', saved: 'saved_at', archived: 'archived_at' };

async function fetchInbox(): Promise<InboxRow[]> {
  if (isDemo) return (await import('./demo')).demoRows();
  const { data, error } = await supabase.from('inbox').select('*').order('published_at', { ascending: false }).limit(500);
  if (error) throw error;
  return (data ?? []) as InboxRow[];
}

async function fetchRuns(): Promise<BotRun[]> {
  if (isDemo) return (await import('./demo')).demoRuns();
  const { data, error } = await supabase
    .from('bot_runs')
    .select('bot, status, started_at, finished_at, published_count')
    .order('started_at', { ascending: false })
    .limit(40);
  if (error) throw error;
  return (data ?? []) as BotRun[];
}

export function useInbox() {
  const query = useQuery({ queryKey: ['inbox'], queryFn: fetchInbox, refetchInterval: 60_000, refetchOnWindowFocus: true, staleTime: 15_000 });
  const messages = useMemo(() => (query.data ?? []).map((row) => toMsg(row)), [query.data]);
  return { ...query, messages };
}

export function useBotRuns() {
  return useQuery({ queryKey: ['bot_runs'], queryFn: fetchRuns, refetchInterval: 120_000, staleTime: 30_000 });
}

interface StateChange { ids: string[]; field: StateField; value: boolean }

export function useSetState() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ ids, field, value }: StateChange) => {
      if (isDemo || ids.length === 0) return;
      for (let start = 0; start < ids.length; start += 500) {
        const { error } = await supabase.rpc('set_message_state', { p_message_ids: ids.slice(start, start + 500), p_field: field, p_value: value });
        if (error) throw error;
      }
    },
    onMutate: async ({ ids, field, value }) => {
      await client.cancelQueries({ queryKey: ['inbox'] });
      const previous = client.getQueryData<InboxRow[]>(['inbox']);
      const column = STATE_COLUMN[field];
      const stamp = new Date().toISOString();
      const set = new Set(ids);
      client.setQueryData<InboxRow[]>(['inbox'], (rows) =>
        rows?.map((row) => (set.has(row.id) ? { ...row, [column]: value ? row[column] ?? stamp : null } : row)));
      return { previous };
    },
    onError: (_error, _change, context) => {
      if (context?.previous) client.setQueryData(['inbox'], context.previous);
    },
    onSettled: () => {
      if (!isDemo) client.invalidateQueries({ queryKey: ['inbox'] });
    }
  });
}

/** undefined enquanto carrega; null quando não há sessão. */
export function useSession(): Session | null | undefined {
  const [session, setSession] = useState<Session | null | undefined>(isDemo ? ({} as Session) : undefined);
  useEffect(() => {
    if (isDemo) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);
  return session;
}
