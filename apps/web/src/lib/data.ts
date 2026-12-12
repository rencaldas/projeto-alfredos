// Acesso a dados: caixa de entrada, execuções dos bots e ações (lida, salva, arquivada).
// Atualiza na hora pelo Realtime do Supabase; sem ele, a cada minuto e ao voltar para a aba.
// As ações aparecem na hora (otimistas).

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { tapFeedback } from './native';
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

const RUN_BOTS = ['jornalista', 'gamer', 'sentinela', 'secretario'];

/** Últimas execuções de cada bot. Uma consulta por bot: o Jornalista roda de hora em hora e, numa lista única, empurraria os outros para fora. */
async function fetchRuns(): Promise<BotRun[]> {
  if (isDemo) return (await import('./demo')).demoRuns();
  const results = await Promise.all(RUN_BOTS.map((bot) => supabase
    .from('bot_runs')
    .select('bot, status, started_at, finished_at, published_count')
    .eq('bot', bot)
    .order('started_at', { ascending: false })
    .limit(3)));
  const failed = results.find((result) => result.error);
  if (failed?.error) throw failed.error;
  return results.flatMap((result) => (result.data ?? []) as BotRun[]);
}

export function useInbox() {
  const live = useLive();
  // Com o tempo real ligado, a consulta periódica vira só reserva.
  const query = useQuery({ queryKey: ['inbox'], queryFn: fetchInbox, refetchInterval: live ? 300_000 : 60_000, refetchOnWindowFocus: true, staleTime: 15_000 });
  const messages = useMemo(() => (query.data ?? []).map((row) => toMsg(row)), [query.data]);
  return { ...query, messages };
}

export function useBotRuns() {
  const live = useLive();
  return useQuery({ queryKey: ['bot_runs'], queryFn: fetchRuns, refetchInterval: live ? 600_000 : 120_000, staleTime: 30_000 });
}

interface StateChange { ids: string[]; field: StateField; value: boolean }

/** Lida ou arquivada aqui: o celular apaga a notificação dela. Falhar não atrapalha nada. */
function dismissNotifications(ids: string[]) {
  supabase.functions.invoke('dismiss', { body: { ids: ids.slice(0, 500) } }).then(() => {}, () => {});
}

export function useSetState() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ ids, field, value }: StateChange) => {
      if (isDemo || ids.length === 0) return;
      for (let start = 0; start < ids.length; start += 500) {
        const { error } = await supabase.rpc('set_message_state', { p_message_ids: ids.slice(start, start + 500), p_field: field, p_value: value });
        if (error) throw error;
      }
      if (value && (field === 'read' || field === 'archived')) dismissNotifications(ids);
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
    onSuccess: () => tapFeedback(),
    onError: (_error, _change, context) => {
      if (context?.previous) client.setQueryData(['inbox'], context.previous);
    },
    onSettled: () => {
      if (!isDemo) client.invalidateQueries({ queryKey: ['inbox'] });
    }
  });
}

// ---------- Tempo real ----------

let live = false;
const liveListeners = new Set<() => void>();
function setLive(value: boolean) {
  if (live === value) return;
  live = value;
  liveListeners.forEach((listener) => listener());
}

/** true enquanto o canal do Realtime está conectado. */
export function useLive(): boolean {
  return useSyncExternalStore((listener) => {
    liveListeners.add(listener);
    return () => { liveListeners.delete(listener); };
  }, () => live);
}

/**
 * Escuta mudanças nas tabelas do dono (o RLS filtra no servidor) e usa cada evento só como
 * sinal para buscar de novo. Rajadas viram uma busca só; ao reconectar, busca o que perdeu.
 */
export function useRealtime(enabled: boolean) {
  const client = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    const pending = new Set<'inbox' | 'bot_runs'>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let dropped = false;
    const refresh = (...keys: Array<'inbox' | 'bot_runs'>) => {
      keys.forEach((key) => pending.add(key));
      clearTimeout(timer);
      timer = setTimeout(() => {
        pending.forEach((key) => client.invalidateQueries({ queryKey: [key] }));
        pending.clear();
      }, 400);
    };

    const channel = supabase
      .channel('alfredos-inbox')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => refresh('inbox'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_state' }, () => refresh('inbox'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bot_runs' }, () => refresh('bot_runs'))
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          if (dropped) refresh('inbox', 'bot_runs');
          dropped = false;
          setLive(true);
        } else {
          dropped = true;
          setLive(false);
        }
      });

    return () => {
      clearTimeout(timer);
      setLive(false);
      supabase.removeChannel(channel);
    };
  }, [client, enabled]);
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
