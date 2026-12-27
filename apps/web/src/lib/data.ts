import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { openAuthLink } from './account';
import { tapFeedback } from './native';
import { fetchView, useViewing } from './assist';
import { readSnapshot, writeSnapshot } from './offline';
import { BOT_KEYS, toMsg, type ApplicationStatus, type BotKey, type BotRun, type InboxRow, type StateField, type Vote, type VoteReason } from './model';

export const isDemo = import.meta.env.DEV && new URLSearchParams(window.location.search).has('demo');

const STATE_COLUMN: Record<StateField, 'read_at' | 'saved_at'> = { read: 'read_at', saved: 'saved_at' };

async function fetchInbox(): Promise<InboxRow[]> {
  if (isDemo) return (await import('./demo')).demoRows();
  const { data, error } = await supabase.from('inbox').select('*').order('published_at', { ascending: false }).limit(500);
  if (error) throw error;
  return (data ?? []) as InboxRow[];
}

const BOT_NAMES: Record<BotKey, string> = { news: 'jornalista', game: 'gamer', security: 'sentinela', job: 'secretario' };
const BOT_KEYS_BY_NAME: Record<string, BotKey> = { jornalista: 'news', gamer: 'game', sentinela: 'security', secretario: 'job' };

async function fetchRuns(bots: BotKey[]): Promise<BotRun[]> {
  if (isDemo) return (await import('./demo')).demoRuns();
  const results = await Promise.all(bots.map((bot) => supabase
    .from('bot_runs')
    .select('bot, status, started_at, finished_at, published_count')
    .eq('bot', BOT_NAMES[bot])
    .order('started_at', { ascending: false })
    .limit(3)));
  const failed = results.find((result) => result.error);
  if (failed?.error) throw failed.error;
  return results.flatMap((result) => (result.data ?? []) as BotRun[]);
}

export function useInbox() {
  const client = useQueryClient();
  const viewing = useViewing();
  // O tempo real é da conta de quem entrou: vendo outra pessoa, a busca é sempre a cada minuto.
  const live = useLive() && !viewing;
  const queryFn = async () => (viewing ? (await fetchView(client, viewing)).messages : fetchInbox());
  // Sem internet, abre com a última cópia guardada no aparelho; vendo outra pessoa, nunca.
  const offline = !viewing && !isDemo;
  const cached = offline ? readSnapshot<InboxRow[]>('inbox') : undefined;
  const query = useQuery({
    queryKey: ['inbox'], queryFn, refetchInterval: live ? 300_000 : 60_000, refetchOnWindowFocus: true, staleTime: 15_000,
    initialData: cached?.data, initialDataUpdatedAt: cached?.at
  });
  useKeepOffline('inbox', offline, query.data, query.dataUpdatedAt);
  const messages = useMemo(() => (query.data ?? []).map((row) => toMsg(row)), [query.data]);
  return { ...query, messages };
}

/** Guarda no aparelho cada versão nova do que veio do servidor. */
function useKeepOffline<T>(key: string, enabled: boolean, data: T | undefined, updatedAt: number) {
  useEffect(() => {
    if (!enabled || data === undefined || readSnapshot(key)?.at === updatedAt) return;
    writeSnapshot(key, data, updatedAt);
  }, [key, enabled, data, updatedAt]);
}

export interface BotAccess {
  isOwner: boolean;
  bots: BotKey[];
  /** O Tutor não tem mensagens, então fica fora de `bots`. */
  tutor: boolean;
}

const toBotKeys = (names: string[]) => names.map((name) => BOT_KEYS_BY_NAME[name]).filter((bot): bot is BotKey => Boolean(bot));

export function useBotAccess(enabled: boolean) {
  const client = useQueryClient();
  const viewing = useViewing();
  const offline = !viewing && !isDemo && enabled;
  const cached = offline ? readSnapshot<BotAccess>('access') : undefined;
  const query = useQuery({
    queryKey: ['bot_access'],
    queryFn: async (): Promise<BotAccess> => {
      // Nunca como dono: Pessoas e Perfil usam a sessão de quem está vendo.
      if (viewing) {
        const { bots } = await fetchView(client, viewing);
        return { isOwner: false, bots: toBotKeys(bots), tutor: bots.includes('tutor') };
      }
      if (isDemo) return { isOwner: true, bots: BOT_KEYS, tutor: true };
      const { data, error } = await supabase.rpc('my_bot_access');
      if (error) throw error;
      const row = (data as Array<{ is_owner: boolean; bots: string[] }> | null)?.[0];
      if (!row) throw new Error('O banco não retornou as permissões do usuário.');
      return { isOwner: row.is_owner, bots: row.is_owner ? BOT_KEYS : toBotKeys(row.bots), tutor: row.is_owner || row.bots.includes('tutor') };
    },
    enabled,
    initialData: cached?.data,
    initialDataUpdatedAt: cached?.at
  });
  useKeepOffline('access', offline, query.data, query.dataUpdatedAt);
  return query;
}

export function useBotRuns(bots: BotKey[]) {
  const client = useQueryClient();
  const viewing = useViewing();
  const live = useLive() && !viewing;
  return useQuery({
    queryKey: ['bot_runs', bots],
    queryFn: async () => (viewing ? (await fetchView(client, viewing)).runs : fetchRuns(bots)),
    refetchInterval: live ? 600_000 : 120_000,
    staleTime: 30_000
  });
}

interface StateChange { ids: string[]; field: StateField; value: boolean }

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
      if (value && field === 'read') dismissNotifications(ids);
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

/** Grava na conta o que foi limpo do sino, para não voltar em nenhum aparelho. */
export function useClearBell() {
  const client = useQueryClient();
  return useCallback(async (ids: string[]) => {
    const { error } = await supabase.rpc('clear_bell', { p_message_ids: ids });
    if (error) throw error;
    // Sem esperar a busca: uma limpeza feita neste meio-tempo segue assim que ela chegar.
    void client.invalidateQueries({ queryKey: ['inbox'] });
  }, [client]);
}

interface VoteChange { id: string; vote: Vote | null; reason: VoteReason | null }

export function useSetVote() {
  const client = useQueryClient();
  return useMutation({
    mutationKey: ['vote'],
    mutationFn: async ({ id, vote, reason }: VoteChange) => {
      if (isDemo) return;
      const { error } = await supabase.rpc('set_message_vote', { p_message_id: id, p_vote: vote, p_reason: reason });
      if (error) throw error;
      if (vote) dismissNotifications([id]);
    },
    onMutate: async ({ id, vote, reason }) => {
      await client.cancelQueries({ queryKey: ['inbox'] });
      const previous = client.getQueryData<InboxRow[]>(['inbox'])?.find((row) => row.id === id);
      const stamp = new Date().toISOString();
      client.setQueryData<InboxRow[]>(['inbox'], (rows) =>
        rows?.map((row) => (row.id === id ? { ...row, vote, vote_reason: reason, read_at: row.read_at ?? (vote ? stamp : null) } : row)));
      return { previous };
    },
    onSuccess: () => tapFeedback(),
    onError: (_error, { id }, context) => {
      const previous = context?.previous;
      if (previous) client.setQueryData<InboxRow[]>(['inbox'], (rows) => rows?.map((row) => (row.id === id ? previous : row)));
    },
    onSettled: () => {
      // Com outro voto a caminho, a busca traria o valor antigo dele de volta à tela.
      if (!isDemo && client.isMutating({ mutationKey: ['vote'] }) === 1) client.invalidateQueries({ queryKey: ['inbox'] });
    }
  });
}

interface ApplicationChange { id: string; status: ApplicationStatus | null }

export function useSetApplication() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: ApplicationChange) => {
      if (isDemo) return;
      const { error } = await supabase.rpc('set_job_application', { p_message_id: id, p_status: status });
      if (error) throw error;
    },
    onMutate: async ({ id, status }) => {
      await client.cancelQueries({ queryKey: ['inbox'] });
      const previous = client.getQueryData<InboxRow[]>(['inbox']);
      const stamp = new Date().toISOString();
      client.setQueryData<InboxRow[]>(['inbox'], (rows) => rows?.map((row) => {
        if (row.id !== id) return row;
        if (!status) return { ...row, application_status: null, applied_at: null, application_status_at: null };
        const changed = row.application_status !== status;
        return {
          ...row,
          application_status: status,
          applied_at: row.applied_at ?? stamp,
          application_status_at: changed ? stamp : row.application_status_at ?? stamp
        };
      }));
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

let live = false;
const liveListeners = new Set<() => void>();
function setLive(value: boolean) {
  if (live === value) return;
  live = value;
  liveListeners.forEach((listener) => listener());
}

export function useLive(): boolean {
  return useSyncExternalStore((listener) => {
    liveListeners.add(listener);
    return () => { liveListeners.delete(listener); };
  }, () => live);
}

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
      .on('postgres_changes', { event: '*', schema: 'public', table: 'job_applications' }, () => refresh('inbox'))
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

export function useSession(): Session | null | undefined {
  const client = useQueryClient();
  const [session, setSession] = useState<Session | null | undefined>(isDemo ? ({} as Session) : undefined);
  useEffect(() => {
    if (isDemo) return;
    let stopped = false;
    let unsubscribe = () => {};
    let user: string | null | undefined;
    const apply = (next: Session | null) => {
      const id = next?.user.id ?? null;
      // O que ficou em memória é da conta anterior.
      if (user !== undefined && user !== id) client.clear();
      user = id;
      setSession(next);
    };
    // O link de convite ou de senha troca a sessão, então é aberto antes de ler a que estava guardada.
    openAuthLink().then(() => {
      if (stopped) return;
      supabase.auth.getSession().then(({ data }) => { if (!stopped) apply(data.session); });
      const { data } = supabase.auth.onAuthStateChange((_event, next) => apply(next));
      unsubscribe = () => data.subscription.unsubscribe();
    });
    return () => { stopped = true; unsubscribe(); };
  }, [client]);
  return session;
}
