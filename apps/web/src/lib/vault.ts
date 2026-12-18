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
  botsLock(): Promise<{ enabled: boolean }>;
  setBotsLock(options: { enabled: boolean }): Promise<{ enabled: boolean }>;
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
export type WidgetKind = 'bots' | 'summary' | 'game' | 'inbox' | 'github';
export interface WidgetsStatus { pinSupported: boolean; placed: Record<WidgetKind, number> }
export interface NotificationsStatus { granted: boolean; enabled: boolean }
export interface PromptText { title?: string; subtitle?: string; cancel?: string }
export interface StoredLogin { email: string; password: string }

export const Alfredos = registerPlugin<AlfredosPlugin>('Alfredos');

export const SESSION_KEY = 'alfredos.auth';
const LOGIN_FLAG = 'alfredos.digital.login';
/** De quem é a senha guardada. O cofre só abre com a digital, então o e-mail fica à parte. */
const LOGIN_OWNER = 'alfredos.digital.conta';
const LEGACY_FLAG = 'alfredos.biometria';

const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string | null) => {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch {}
};

export const authStorage = {
  getItem: (key: string) => read(key),
  setItem: (key: string, value: string) => write(key, value),
  removeItem: (key: string) => write(key, null)
};

/** Sem internet, uma sessão vencida some da tela, mas continua guardada e volta sozinha. Só conta como saída quando foi apagada. */
export const hasStoredSession = () => authStorage.getItem(SESSION_KEY) !== null;

export function migrateLegacyVault() {
  if (!isNative || read(LEGACY_FLAG) !== '1') return false;
  write(LEGACY_FLAG, null);
  write(LOGIN_FLAG, null);
  Alfredos.vaultClear().catch(() => {});
  return true;
}
migrateLegacyVault();

export const biometricLoginEnabled = () => isNative && read(LOGIN_FLAG) === '1';
export const isStoredLoginOf = (email: string) => read(LOGIN_OWNER) === email.trim().toLowerCase();

export async function saveLogin(login: StoredLogin) {
  await Alfredos.vaultWrite({ value: JSON.stringify({ email: login.email, password: login.password }) });
  write(LOGIN_FLAG, '1');
  write(LOGIN_OWNER, login.email.trim().toLowerCase());
}

export async function clearLogin() {
  write(LOGIN_FLAG, null);
  write(LOGIN_OWNER, null);
  await Alfredos.vaultClear().catch(() => {});
}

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
