import { useSyncExternalStore } from 'react';

/**
 * Cópia local do que já chegou (mensagens e permissões), para o app abrir sem internet.
 * Fica no aparelho de quem entrou, separada por conta, e é apagada ao sair da conta.
 */
const PREFIX = 'alfredos:offline:';
const VERSION = 1;
/** Se a cópia inteira não couber no armazenamento do navegador, guarda só as mais recentes. */
const FALLBACK_ROWS = 150;

let currentUser: string | null = null;
/** Lido uma vez por conta: a cópia pode ter centenas de KB e não precisa ser relida a cada tela. */
const memo = new Map<string, { data: unknown; at: number } | undefined>();
const WRITE_DELAY_MS = 1500;
const pending = new Map<string, ReturnType<typeof setTimeout>>();

/** Quem está usando o app agora. Sem conta, nada é lido nem gravado. */
export function setOfflineUser(userId: string | null | undefined) {
  const next = userId ?? null;
  if (next !== currentUser) memo.clear();
  currentUser = next;
}

interface Snapshot<T> { v: number; user: string; at: number; data: T }

const storage = (): Storage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

export function readSnapshot<T>(key: string): { data: T; at: number } | undefined {
  const store = storage();
  if (!store || !currentUser) return undefined;
  if (memo.has(key)) return memo.get(key) as { data: T; at: number } | undefined;
  const found = parseSnapshot<T>(store, key);
  memo.set(key, found);
  return found;
}

function parseSnapshot<T>(store: Storage, key: string): { data: T; at: number } | undefined {
  try {
    const parsed = JSON.parse(store.getItem(PREFIX + key) ?? 'null') as Snapshot<T> | null;
    if (!parsed || parsed.v !== VERSION || parsed.user !== currentUser || !Number.isFinite(parsed.at)) return undefined;
    return { data: parsed.data, at: parsed.at };
  } catch {
    return undefined;
  }
}

export function writeSnapshot<T>(key: string, data: T, at = Date.now()) {
  const store = storage();
  if (!store || !currentUser) return;
  memo.set(key, { data, at });
  clearTimeout(pending.get(key));
  const user = currentUser;
  pending.set(key, setTimeout(() => {
    pending.delete(key);
    if (user === currentUser) persist(store, key, data, at);
  }, WRITE_DELAY_MS));
}

function persist<T>(store: Storage, key: string, data: T, at: number) {
  const save = (value: T) => store.setItem(PREFIX + key, JSON.stringify({ v: VERSION, user: currentUser ?? '', at, data: value } satisfies Snapshot<T>));
  try {
    save(data);
  } catch {
    try {
      if (Array.isArray(data)) save(data.slice(0, FALLBACK_ROWS) as T);
      else store.removeItem(PREFIX + key);
    } catch {
      store.removeItem(PREFIX + key);
    }
  }
}

export function clearSnapshots() {
  memo.clear();
  pending.forEach((timer) => clearTimeout(timer));
  pending.clear();
  const store = storage();
  if (!store) return;
  for (let index = store.length - 1; index >= 0; index -= 1) {
    const key = store.key(index);
    if (key?.startsWith(PREFIX)) store.removeItem(key);
  }
}

const subscribe = (listener: () => void) => {
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
};

export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine, () => true);

/** "Sem internet. Mostrando o que chegou até hoje, 14:32." */
export function offlineText(at: number, now = new Date()): string {
  if (!at) return 'Sem internet. Assim que a conexão voltar, as mensagens atualizam sozinhas.';
  const date = new Date(at);
  const time = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
  const sameDay = date.toDateString() === now.toDateString();
  const day = sameDay ? 'hoje' : new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' }).format(date);
  return `Sem internet. Mostrando o que chegou até ${day}, ${time}.`;
}
