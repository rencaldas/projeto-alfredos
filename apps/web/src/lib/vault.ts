// Sessão e cofre da digital.
// A sessão do Supabase fica sempre no localStorage, como no navegador: o app abre direto e só
// pede login quando a sessão cai (Sair, sessão revogada, dados do app apagados).
// Com a digital ligada (só no app), o cofre do Android guarda o login criptografado; ele só abre
// com a digital e serve para entrar de novo sem digitar a senha (ver SecureVault.java).
import { registerPlugin } from '@capacitor/core';
import { isNative } from './native';
import type { QuietHours } from './push';
import type { WallpaperPosition, WallpaperStatus, WallpaperWeeks } from './wallpaper';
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
  pushToken(): Promise<{ token: string }>;
  notificationSettings(): Promise<void>;
  pushKey(options: { key: string; url?: string; token?: string }): Promise<void>;
  quietHours(): Promise<QuietHours>;
  setQuietHours(options: Partial<QuietHours>): Promise<QuietHours>;
  batteryStatus(): Promise<{ unrestricted: boolean }>;
  batteryRequest(): Promise<void>;
  lockWallpaperStatus(): Promise<WallpaperStatus>;
  lockWallpaper(options: { enabled: boolean; position: WallpaperPosition; weeks: WallpaperWeeks }): Promise<WallpaperStatus>;
  lockWallpaperPhoto(options: { data?: string }): Promise<WallpaperStatus>;
}
export type WidgetKind = 'summary' | 'game' | 'inbox' | 'github';
export interface WidgetsStatus { pinSupported: boolean; placed: Record<WidgetKind, number> }
export interface NotificationsStatus { granted: boolean; enabled: boolean }
export interface PromptText { title?: string; subtitle?: string; cancel?: string }
export interface StoredLogin { email: string; password: string }

export const Alfredos = registerPlugin<AlfredosPlugin>('Alfredos');

export const SESSION_KEY = 'alfredos.auth';
const LOGIN_FLAG = 'alfredos.digital.login';
/** Versão antiga: a sessão inteira ficava no cofre e o app pedia a digital toda vez que abria. */
const LEGACY_FLAG = 'alfredos.biometria';

const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string | null) => {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* sem armazenamento */ }
};

/** Adaptador de armazenamento passado ao cliente do Supabase. */
export const authStorage = {
  getItem: (key: string) => read(key),
  setItem: (key: string, value: string) => write(key, value),
  removeItem: (key: string) => write(key, null)
};

/**
 * Quem vinha da versão antiga tinha a sessão só no cofre. Ela não serve mais: o cofre é apagado
 * e a pessoa entra uma vez com e-mail e senha, quando já pode ligar a digital no formato novo.
 */
export function migrateLegacyVault() {
  if (!isNative || read(LEGACY_FLAG) !== '1') return false;
  write(LEGACY_FLAG, null);
  write(LOGIN_FLAG, null);
  Alfredos.vaultClear().catch(() => {});
  return true;
}
migrateLegacyVault();

/** true quando o cofre guarda o login para entrar com a digital. */
export const biometricLoginEnabled = () => isNative && read(LOGIN_FLAG) === '1';

/** Guarda o login no cofre. Gravar não pede a digital; só ler pede. */
export async function saveLogin(login: StoredLogin) {
  await Alfredos.vaultWrite({ value: JSON.stringify({ email: login.email, password: login.password }) });
  write(LOGIN_FLAG, '1');
}

/** Apaga o login do cofre e desliga a digital. */
export async function clearLogin() {
  write(LOGIN_FLAG, null);
  await Alfredos.vaultClear().catch(() => {});
}

/** Lê o que o cofre devolveu. Qualquer coisa fora do formato vira null. */
export function parseLogin(value: string): StoredLogin | null {
  try {
    const data = JSON.parse(value) as Partial<StoredLogin>;
    return typeof data.email === 'string' && data.email && typeof data.password === 'string' && data.password
      ? { email: data.email, password: data.password }
      : null;
  } catch {
    return null;
  }
}
