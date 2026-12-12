// Push no app Android: registra o token deste aparelho no Supabase (register_device) para a função
// `ingest` avisar quando um Alfredo publicar. Na web não faz nada.
import { SUPABASE_URL } from '../config';
import { isNative } from './native';
import { supabase } from './supabase';
import { Alfredos } from './vault';

const TOKEN_KEY = 'alfredos.push.token';
const SEEN_KEY = 'alfredos.push.registrado';
const ASKED_KEY = 'alfredos.push.perguntado';
/** O Android já guardou a chave do aparelho (ações da notificação). Registro antigo, sem chave, refaz. */
const KEY_SAVED = 'alfredos.push.chave';
/** Renova o registro de tempos em tempos, para o servidor saber que o aparelho continua ativo. */
const RENEW_MS = 7 * 24 * 60 * 60_000;

export type PushResult = 'ok' | 'denied' | 'unavailable' | 'error';

const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string | null) => {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* sem armazenamento */ }
};

/** Diz se vale registrar de novo: token novo, registro antigo ou ainda sem a chave do aparelho. */
export function needsRegister(token: string, savedToken: string | null, savedAt: number, now = Date.now(), hasKey = true) {
  return !hasKey || token !== savedToken || !savedAt || now - savedAt > RENEW_MS;
}

/** Registra este aparelho, se os avisos estiverem permitidos. Não pede permissão. */
export async function registerPush(force = false): Promise<PushResult> {
  if (!isNative) return 'unavailable';
  try {
    if (!(await Alfredos.notificationsStatus()).granted) return 'denied';
    const { token } = await Alfredos.pushToken();
    if (!force && !needsRegister(token, read(TOKEN_KEY), Number(read(SEEN_KEY) ?? 0), Date.now(), read(KEY_SAVED) === '1')) return 'ok';
    const { data, error } = await supabase.rpc('register_device', { p_token: token, p_app_version: 'android' });
    if (error) return 'error';
    // A chave nova vale para "Lida"/"Salvar" na notificação e para o texto completo de vagas e alertas.
    if (typeof data === 'string' && data) {
      await Alfredos.pushKey({ key: data, url: SUPABASE_URL, token });
      write(KEY_SAVED, '1');
    }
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
  write(KEY_SAVED, null);
  if (!isNative) return;
  await Alfredos.pushKey({ key: '' }).catch(() => {});
  if (!token) return;
  await supabase.rpc('unregister_device', { p_token: token }).then(() => {}, () => {});
}

export interface QuietHours { enabled: boolean; start: number; end: number; sentinel: boolean }

/** "23h às 7h" para o resumo do horário silencioso. */
export const quietLabel = (q: Pick<QuietHours, 'start' | 'end'>) => `${q.start}h às ${q.end}h`;

export async function openNotificationSettings() {
  if (isNative) await Alfredos.notificationSettings().catch(() => {});
}
