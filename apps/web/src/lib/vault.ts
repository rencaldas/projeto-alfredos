// Onde a sessão do Supabase fica guardada.
// Sem digital: no localStorage, como no navegador. Com digital (só no app): em memória e,
// criptografada, no cofre do Android, que só abre com a digital (ver SecureVault.java).
import { registerPlugin } from '@capacitor/core';
import { isNative } from './native';
import type { WidgetSnapshot } from './widgets';

export interface AlfredosPlugin {
  biometricStatus(): Promise<{ available: boolean; needsEnrollment: boolean }>;
  vaultStatus(): Promise<{ hasData: boolean }>;
  vaultWrite(options: { value: string }): Promise<void>;
  vaultRead(options: PromptText): Promise<{ value: string }>;
  vaultClear(): Promise<void>;
  biometricConfirm(options: PromptText): Promise<void>;
  widgetsUpdate(options: { snapshot: WidgetSnapshot }): Promise<void>;
  widgetsClear(): Promise<void>;
  widgetsStatus(): Promise<WidgetsStatus>;
  widgetsPin(options: { kind: WidgetKind }): Promise<{ requested: boolean }>;
  githubConfig(options: { username: string; lockScreen: boolean }): Promise<void>;
  notificationsStatus(): Promise<NotificationsStatus>;
  notificationsRequest(): Promise<NotificationsStatus>;
}
export type WidgetKind = 'summary' | 'game' | 'inbox' | 'github';
export interface WidgetsStatus { pinSupported: boolean; placed: Record<WidgetKind, number> }
export interface NotificationsStatus { granted: boolean; enabled: boolean }
export interface PromptText { title?: string; subtitle?: string; cancel?: string }

export const Alfredos = registerPlugin<AlfredosPlugin>('Alfredos');

export const SESSION_KEY = 'alfredos.auth';
const FLAG_KEY = 'alfredos.biometria';

const readFlag = () => { try { return localStorage.getItem(FLAG_KEY) === '1'; } catch { return false; } };
let vaultMode = isNative && readFlag();
const memory = new Map<string, string>();

/** true quando o app guarda a sessão no cofre da digital. */
export const biometricEnabled = () => vaultMode;

/** Adaptador de armazenamento passado ao cliente do Supabase. */
export const authStorage = {
  getItem(key: string): string | null {
    return vaultMode ? memory.get(key) ?? null : localStorage.getItem(key);
  },
  setItem(key: string, value: string) {
    if (!vaultMode) { localStorage.setItem(key, value); return; }
    memory.set(key, value);
    // Se o cofre recusar (ex.: digitais removidas do celular), volta ao armazenamento comum
    // e desliga a digital, em vez de deixar a sessão só na memória e deslogar no próximo início.
    if (key === SESSION_KEY) Alfredos.vaultWrite({ value }).catch(() => { fallBackToLocal(); });
  },
  removeItem(key: string) {
    memory.delete(key);
    localStorage.removeItem(key);
    if (vaultMode && key === SESSION_KEY) Alfredos.vaultClear().catch(() => {});
  }
};

function fallBackToLocal() {
  const value = memory.get(SESSION_KEY);
  if (value) localStorage.setItem(SESSION_KEY, value);
  localStorage.removeItem(FLAG_KEY);
  vaultMode = false;
  memory.clear();
}

/** Coloca a sessão lida do cofre na memória, para o Supabase encontrá-la. */
export function loadUnlockedSession(value: string) {
  memory.set(SESSION_KEY, value);
}

/** Passa a guardar a sessão atual no cofre. Lança erro se o aparelho não permitir. */
export async function moveSessionToVault() {
  const value = vaultMode ? memory.get(SESSION_KEY) : localStorage.getItem(SESSION_KEY);
  if (!value) throw new Error('Sem sessão para proteger');
  await Alfredos.vaultWrite({ value });
  memory.set(SESSION_KEY, value);
  localStorage.removeItem(SESSION_KEY);
  localStorage.setItem(FLAG_KEY, '1');
  vaultMode = true;
}

/** Volta a guardar a sessão no localStorage e apaga o cofre. */
export async function moveSessionOutOfVault() {
  const value = memory.get(SESSION_KEY);
  if (value) localStorage.setItem(SESSION_KEY, value);
  localStorage.removeItem(FLAG_KEY);
  vaultMode = false;
  memory.clear();
  await Alfredos.vaultClear().catch(() => {});
}
