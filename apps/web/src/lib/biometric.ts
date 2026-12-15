import { supabase } from './supabase';
import { isNative } from './native';
import { Alfredos, biometricLoginEnabled, clearLogin, parseLogin, saveLogin, type StoredLogin } from './vault';

export type UnlockResult = 'ok' | 'cancel' | 'invalidated' | 'lockout' | 'offline' | 'error';

const ASKED_KEY = 'alfredos.digital.perguntado';
const codeOf = (error: unknown) => (typeof error === 'object' && error && 'code' in error ? String((error as { code: unknown }).code) : 'error');

export async function biometricAvailable(): Promise<boolean> {
  if (!isNative) return false;
  try {
    return (await Alfredos.biometricStatus()).available;
  } catch {
    return false;
  }
}

export async function hasBiometricLogin(): Promise<boolean> {
  if (!biometricLoginEnabled()) return false;
  try {
    return (await Alfredos.vaultStatus()).hasData;
  } catch {
    return false;
  }
}

export async function loginWithBiometric(): Promise<UnlockResult> {
  let value: string;
  try {
    ({ value } = await Alfredos.vaultRead({ title: 'Entrar nos Alfredos', subtitle: 'Toque no sensor de digital', cancel: 'Usar e-mail e senha' }));
  } catch (error) {
    const code = codeOf(error);
    if (code === 'invalidated') await clearLogin();
    return code === 'cancel' || code === 'invalidated' || code === 'lockout' ? code : 'error';
  }
  const login = parseLogin(value);
  if (!login) { await clearLogin(); return 'invalidated'; }
  try {
    const { error } = await supabase.auth.signInWithPassword(login);
    if (!error) return 'ok';
    if (error.status === 400) { await clearLogin(); return 'invalidated'; }
    return 'offline';
  } catch {
    return 'offline';
  }
}

export async function confirmWithBiometric(): Promise<UnlockResult> {
  try {
    await Alfredos.biometricConfirm({ title: 'Ativar a digital', subtitle: 'Toque no sensor de digital', cancel: 'Cancelar' });
    return 'ok';
  } catch (error) {
    const code = codeOf(error);
    return code === 'cancel' || code === 'lockout' ? code : 'error';
  }
}

export async function enableBiometricLogin(login: StoredLogin): Promise<boolean> {
  if (!(await biometricAvailable())) return false;
  if ((await confirmWithBiometric()) !== 'ok') return false;
  try {
    await saveLogin(login);
    return true;
  } catch {
    return false;
  }
}

export async function disableBiometricLogin() {
  await clearLogin();
}

export async function afterPasswordLogin(login: StoredLogin): Promise<'offer' | 'none'> {
  if (!isNative) return 'none';
  if (biometricLoginEnabled()) {
    await refreshStoredLogin(login);
    return 'none';
  }
  try { if (localStorage.getItem(ASKED_KEY)) return 'none'; } catch { return 'none'; }
  return (await biometricAvailable()) ? 'offer' : 'none';
}

/** Depois de trocar a senha, a digital passa a guardar a nova. Se não der, ela é desligada em vez de ficar com a antiga. */
export async function refreshStoredLogin(login: StoredLogin) {
  if (biometricLoginEnabled()) await saveLogin(login).catch(() => clearLogin());
}

export function markBiometricOffered() {
  try { localStorage.setItem(ASKED_KEY, '1'); } catch {}
}
