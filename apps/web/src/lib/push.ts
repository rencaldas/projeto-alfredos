// Push no app Android: registra o token deste aparelho no Supabase (register_device) para a função
// `ingest` avisar quando um Alfredo publicar. Na web não faz nada.
import { isNative } from './native';
import { supabase } from './supabase';
import { Alfredos } from './vault';

const TOKEN_KEY = 'alfredos.push.token';
const SEEN_KEY = 'alfredos.push.registrado';
const ASKED_KEY = 'alfredos.push.perguntado';
/** Renova o registro de tempos em tempos, para o servidor saber que o aparelho continua ativo. */
const RENEW_MS = 7 * 24 * 60 * 60_000;

export type PushResult = 'ok' | 'denied' | 'unavailable' | 'error';

const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string | null) => {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* sem armazenamento */ }
};

/** Diz se vale registrar de novo: token novo ou registro antigo. */
export function needsRegister(token: string, savedToken: string | null, savedAt: number, now = Date.now()) {
  return token !== savedToken || !savedAt || now - savedAt > RENEW_MS;
}

/** Registra este aparelho, se os avisos estiverem permitidos. Não pede permissão. */
export async function registerPush(force = false): Promise<PushResult> {
  if (!isNative) return 'unavailable';
  try {
    if (!(await Alfredos.notificationsStatus()).granted) return 'denied';
    const { token } = await Alfredos.pushToken();
    if (!force && !needsRegister(token, read(TOKEN_KEY), Number(read(SEEN_KEY) ?? 0))) return 'ok';
    const { error } = await supabase.rpc('register_device', { p_token: token, p_app_version: 'android' });
    if (error) return 'error';
    write(TOKEN_KEY, token);
    write(SEEN_KEY, String(Date.now()));
    return 'ok';
  } catch (error) {
    const code = typeof error === 'object' && error && 'code' in error ? String((error as { code: unknown }).code) : '';
    return code === 'unavailable' ? 'unavailable' : 'error';
  }
}

/** Pede a permissão de avisos (uma janela do Android) e registra o aparelho. */
export async function enablePush(): Promise<PushResult> {
  if (!isNative) return 'unavailable';
  write(ASKED_KEY, '1');
  const { granted } = await Alfredos.notificationsRequest().catch(() => ({ granted: false }));
  return granted ? registerPush(true) : 'denied';
}

/** Na primeira vez com login no app, pede a permissão sozinho; depois só renova o registro. */
export async function startPush(): Promise<PushResult> {
  if (!isNative) return 'unavailable';
  return read(ASKED_KEY) ? registerPush() : enablePush();
}

/** Tira este aparelho da lista (antes de sair da conta, enquanto ainda há sessão). */
export async function unregisterPush() {
  const token = read(TOKEN_KEY);
  write(TOKEN_KEY, null);
  write(SEEN_KEY, null);
  if (!isNative || !token) return;
  await supabase.rpc('unregister_device', { p_token: token }).then(() => {}, () => {});
}

export async function openNotificationSettings() {
  if (isNative) await Alfredos.notificationSettings().catch(() => {});
}
