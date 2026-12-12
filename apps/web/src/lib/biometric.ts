// Entrar com a digital: ativar depois do login, desbloquear ao abrir e pedir de novo ao voltar.
import { supabase } from './supabase';
import { isNative } from './native';
import { Alfredos, biometricEnabled, loadUnlockedSession, moveSessionOutOfVault, moveSessionToVault } from './vault';

export type UnlockResult = 'ok' | 'cancel' | 'invalidated' | 'lockout' | 'offline' | 'error';

const ASKED_KEY = 'alfredos.biometria.perguntado';
const codeOf = (error: unknown) => (typeof error === 'object' && error && 'code' in error ? String((error as { code: unknown }).code) : 'error');

export async function biometricAvailable(): Promise<boolean> {
  if (!isNative) return false;
  try {
    return (await Alfredos.biometricStatus()).available;
  } catch {
    return false;
  }
}

/** Há sessão guardada esperando a digital? */
export async function vaultHasSession(): Promise<boolean> {
  if (!isNative || !biometricEnabled()) return false;
  try {
    return (await Alfredos.vaultStatus()).hasData;
  } catch {
    return false;
  }
}

/** Pede a digital, abre o cofre e entrega a sessão ao Supabase. */
export async function unlockWithBiometric(): Promise<UnlockResult> {
  let value: string;
  try {
    ({ value } = await Alfredos.vaultRead({ title: 'Entrar nos Alfredos', subtitle: 'Toque no sensor de digital', cancel: 'Usar e-mail e senha' }));
  } catch (error) {
    const code = codeOf(error);
    return code === 'cancel' || code === 'invalidated' || code === 'lockout' ? code : 'error';
  }
  try {
    const stored = JSON.parse(value) as { access_token?: string; refresh_token?: string };
    if (!stored.access_token || !stored.refresh_token) return 'invalidated';
    loadUnlockedSession(value);
    const { error } = await supabase.auth.setSession({ access_token: stored.access_token, refresh_token: stored.refresh_token });
    if (!error) return 'ok';
    // Sessão revogada ou vencida: só resta entrar de novo. Falha de rede: pode tentar de novo.
    if (error.status && error.status >= 400 && error.status < 500) { await Alfredos.vaultClear(); return 'invalidated'; }
    return 'offline';
  } catch {
    return 'error';
  }
}

/** Confirma que é o dono, sem abrir o cofre (ao voltar para o app). */
export async function confirmWithBiometric(): Promise<UnlockResult> {
  try {
    await Alfredos.biometricConfirm({ title: 'Desbloquear os Alfredos', subtitle: 'Toque no sensor de digital', cancel: 'Cancelar' });
    return 'ok';
  } catch (error) {
    const code = codeOf(error);
    return code === 'cancel' || code === 'lockout' ? code : 'error';
  }
}

/** Liga a digital: confirma o dono e passa a sessão para o cofre. */
export async function enableBiometric(): Promise<boolean> {
  if (!(await biometricAvailable())) return false;
  if ((await confirmWithBiometric()) !== 'ok') return false;
  try {
    await moveSessionToVault();
    return true;
  } catch {
    return false;
  }
}

export async function disableBiometric() {
  await moveSessionOutOfVault();
}

/** Depois de entrar com e-mail e senha, oferece a digital uma vez (se o aparelho tiver). */
export async function shouldOfferBiometric(): Promise<boolean> {
  if (!isNative || biometricEnabled()) return false;
  try { if (localStorage.getItem(ASKED_KEY)) return false; } catch { return false; }
  return biometricAvailable();
}

export function markBiometricOffered() {
  try { localStorage.setItem(ASKED_KEY, '1'); } catch { /* sem armazenamento */ }
}
