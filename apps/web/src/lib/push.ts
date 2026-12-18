import { SUPABASE_URL } from '../config';
import { isNative } from './native';
import { supabase } from './supabase';
import { Alfredos } from './vault';

const TOKEN_KEY = 'alfredos.push.token';
const SEEN_KEY = 'alfredos.push.registrado';
const ASKED_KEY = 'alfredos.push.perguntado';
const KEY_SAVED = 'alfredos.push.chave';
const USER_KEY = 'alfredos.push.conta';
/** Token que não deu para tirar do servidor ao sair. A próxima entrada tenta de novo. */
const PENDING_KEY = 'alfredos.push.remover';
const RENEW_MS = 7 * 24 * 60 * 60_000;

export type PushResult = 'ok' | 'denied' | 'unavailable' | 'error';

const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string | null) => {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch {}
};

export function needsRegister(token: string, savedToken: string | null, savedAt: number, now = Date.now(), hasKey = true, sameUser = true) {
  return !hasKey || !sameUser || token !== savedToken || !savedAt || now - savedAt > RENEW_MS;
}

/** O token deste aparelho, para a troca de senha não desligar os avisos dele. */
export const savedPushToken = () => read(TOKEN_KEY);

// Registrar e remover correm em fila: sair no meio de um registro não pode deixar o aparelho registrado.
let queue: Promise<unknown> = Promise.resolve();
function inOrder<T>(task: () => Promise<T>): Promise<T> {
  const next = queue.then(task, task);
  queue = next.catch(() => {});
  return next;
}

export const registerPush = (force = false): Promise<PushResult> => inOrder(() => register(force));

async function register(force: boolean): Promise<PushResult> {
  if (!isNative) return 'unavailable';
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return 'error';
    const userId = session.user.id;
    const pending = read(PENDING_KEY);
    if (pending && (await removeDevice(pending))) write(PENDING_KEY, null);
    if (!(await Alfredos.notificationsStatus()).granted) return 'denied';
    const { token } = await Alfredos.pushToken();
    if (!force && !needsRegister(token, read(TOKEN_KEY), Number(read(SEEN_KEY) ?? 0), Date.now(), read(KEY_SAVED) === '1', read(USER_KEY) === userId)) return 'ok';
    const { data, error } = await supabase.rpc('register_device', { p_token: token, p_app_version: 'android' });
    if (error) return 'error';
    if (typeof data === 'string' && data) {
      await Alfredos.pushKey({ key: data, url: SUPABASE_URL, token });
      write(KEY_SAVED, '1');
    }
    write(TOKEN_KEY, token);
    write(USER_KEY, userId);
    write(SEEN_KEY, String(Date.now()));
    return 'ok';
  } catch (error) {
    const code = typeof error === 'object' && error && 'code' in error ? String((error as { code: unknown }).code) : '';
    return code === 'unavailable' ? 'unavailable' : 'error';
  }
}

export async function enablePush(): Promise<PushResult> {
  if (!isNative) return 'unavailable';
  write(ASKED_KEY, '1');
  const { granted } = await Alfredos.notificationsRequest().catch(() => ({ granted: false }));
  return granted ? registerPush(true) : 'denied';
}

export async function startPush(): Promise<PushResult> {
  if (!isNative) return 'unavailable';
  return read(ASKED_KEY) ? registerPush() : enablePush();
}

const removeDevice = (token: string) => supabase.rpc('unregister_device', { p_token: token }).then(({ error }) => !error, () => false);

/**
 * Desliga os avisos deste aparelho e tira da barra os que a conta deixou.
 * Também roda quando a sessão acaba sozinha. Aí o servidor recusa a remoção, que fica pendente.
 */
export const unregisterPush = (): Promise<void> => inOrder(async () => {
  const token = read(TOKEN_KEY);
  if (!token && !read(KEY_SAVED)) return;
  for (const key of [TOKEN_KEY, SEEN_KEY, KEY_SAVED, USER_KEY]) write(key, null);
  if (!isNative) return;
  await Alfredos.pushKey({ key: '' }).catch(() => {});
  if (token && !(await removeDevice(token))) write(PENDING_KEY, token);
});

export interface QuietHours { enabled: boolean; start: number; end: number; sentinel: boolean }

export const quietLabel = (q: Pick<QuietHours, 'start' | 'end'>) => `${q.start}h às ${q.end}h`;

export async function openNotificationSettings() {
  if (isNative) await Alfredos.notificationSettings().catch(() => {});
}
