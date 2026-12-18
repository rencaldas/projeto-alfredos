import { beforeEach, describe, expect, it, vi } from 'vitest';

const nativeVault = { value: null as string | null, writes: 0, clears: 0 };
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true },
  registerPlugin: () => ({
    vaultWrite: async ({ value }: { value: string }) => { nativeVault.value = value; nativeVault.writes += 1; },
    vaultClear: async () => { nativeVault.value = null; nativeVault.clears += 1; }
  })
}));
vi.mock('@capacitor/app', () => ({ App: {} }));
vi.mock('@capacitor/haptics', () => ({ Haptics: {}, ImpactStyle: {} }));
vi.mock('@capacitor/splash-screen', () => ({ SplashScreen: {} }));
vi.mock('@capacitor/status-bar', () => ({ StatusBar: {}, Style: {} }));

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); }
});

store.set('alfredos.biometria', '1');
nativeVault.value = '{"access_token":"a","refresh_token":"r"}';

const vault = await import('./vault');
const SESSION = '{"access_token":"a","refresh_token":"r"}';
const LOGIN = { email: 'eu@exemplo.com', password: 'senha-de-teste' };

describe('migração da versão antiga', () => {
  it('ao abrir, apaga a sessão antiga do cofre e desliga a marca antiga', () => {
    expect(store.has('alfredos.biometria')).toBe(false);
    expect(nativeVault.value).toBeNull();
    expect(vault.biometricLoginEnabled()).toBe(false);
  });

  it('só migra uma vez', () => {
    expect(vault.migrateLegacyVault()).toBe(false);
  });
});

describe('sessão e cofre do login', () => {
  beforeEach(async () => {
    await vault.clearLogin();
    store.clear();
    nativeVault.value = null;
    nativeVault.writes = 0;
    nativeVault.clears = 0;
  });

  it('a sessão fica sempre no localStorage, com ou sem digital', async () => {
    vault.authStorage.setItem(vault.SESSION_KEY, SESSION);
    expect(store.get(vault.SESSION_KEY)).toBe(SESSION);
    await vault.saveLogin(LOGIN);
    vault.authStorage.setItem(vault.SESSION_KEY, '{"access_token":"b","refresh_token":"s"}');
    expect(store.get(vault.SESSION_KEY)).toContain('"b"');
    expect(nativeVault.writes).toBe(1);
  });

  it('renovar ou apagar a sessão não mexe no cofre', async () => {
    await vault.saveLogin(LOGIN);
    vault.authStorage.setItem(vault.SESSION_KEY, SESSION);
    vault.authStorage.removeItem(vault.SESSION_KEY);
    expect(vault.authStorage.getItem(vault.SESSION_KEY)).toBeNull();
    expect(nativeVault.value).not.toBeNull();
    expect(vault.biometricLoginEnabled()).toBe(true);
  });

  it('só conta como saída quando a sessão foi apagada do aparelho', () => {
    vault.authStorage.setItem(vault.SESSION_KEY, SESSION);
    expect(vault.hasStoredSession()).toBe(true);
    vault.authStorage.removeItem(vault.SESSION_KEY);
    expect(vault.hasStoredSession()).toBe(false);
  });

  it('ligar a digital guarda o login no cofre, nunca no localStorage', async () => {
    await vault.saveLogin(LOGIN);
    expect(vault.biometricLoginEnabled()).toBe(true);
    expect(vault.parseLogin(nativeVault.value ?? '')).toEqual(LOGIN);
    expect([...store.values()].some((value) => value.includes(LOGIN.password))).toBe(false);
  });

  it('desligar apaga o cofre', async () => {
    await vault.saveLogin(LOGIN);
    await vault.clearLogin();
    expect(vault.biometricLoginEnabled()).toBe(false);
    expect(nativeVault.value).toBeNull();
  });

  it('se o cofre recusar, a digital continua desligada', async () => {
    const original = vault.Alfredos.vaultWrite;
    vault.Alfredos.vaultWrite = async () => { throw new Error('sem digitais'); };
    await expect(vault.saveLogin(LOGIN)).rejects.toThrow();
    vault.Alfredos.vaultWrite = original;
    expect(vault.biometricLoginEnabled()).toBe(false);
  });
});

describe('leitura do cofre', () => {
  it('aceita só o formato do login', () => {
    expect(vault.parseLogin(JSON.stringify(LOGIN))).toEqual(LOGIN);
    expect(vault.parseLogin(SESSION)).toBeNull();
    expect(vault.parseLogin('{"email":"a@b.c","password":""}')).toBeNull();
    expect(vault.parseLogin('não é json')).toBeNull();
  });
});
