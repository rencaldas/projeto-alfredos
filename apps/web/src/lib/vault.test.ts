import { beforeEach, describe, expect, it, vi } from 'vitest';

// Plugin nativo falso: guarda o "cofre" em memória.
const nativeVault = { value: null as string | null, writes: 0 };
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true },
  registerPlugin: () => ({
    vaultWrite: async ({ value }: { value: string }) => { nativeVault.value = value; nativeVault.writes += 1; },
    vaultClear: async () => { nativeVault.value = null; }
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

const vault = await import('./vault');
const SESSION = '{"access_token":"a","refresh_token":"r"}';

describe('cofre da sessão', () => {
  beforeEach(async () => {
    await vault.moveSessionOutOfVault();
    store.clear();
    nativeVault.value = null;
    nativeVault.writes = 0;
  });

  it('sem digital, a sessão fica no localStorage', () => {
    vault.authStorage.setItem(vault.SESSION_KEY, SESSION);
    expect(store.get(vault.SESSION_KEY)).toBe(SESSION);
    expect(nativeVault.writes).toBe(0);
  });

  it('ao ativar, a sessão sai do localStorage e vai para o cofre', async () => {
    store.set(vault.SESSION_KEY, SESSION);
    await vault.moveSessionToVault();
    expect(vault.biometricEnabled()).toBe(true);
    expect(store.has(vault.SESSION_KEY)).toBe(false);
    expect(nativeVault.value).toBe(SESSION);
    expect(vault.authStorage.getItem(vault.SESSION_KEY)).toBe(SESSION);
  });

  it('com digital, renovar a sessão grava no cofre e nunca no localStorage', async () => {
    store.set(vault.SESSION_KEY, SESSION);
    await vault.moveSessionToVault();
    vault.authStorage.setItem(vault.SESSION_KEY, '{"access_token":"b","refresh_token":"s"}');
    await Promise.resolve();
    expect(nativeVault.value).toContain('"b"');
    expect(store.has(vault.SESSION_KEY)).toBe(false);
  });

  it('sair da conta com digital apaga o cofre', async () => {
    store.set(vault.SESSION_KEY, SESSION);
    await vault.moveSessionToVault();
    vault.authStorage.removeItem(vault.SESSION_KEY);
    await Promise.resolve();
    expect(nativeVault.value).toBeNull();
    expect(vault.authStorage.getItem(vault.SESSION_KEY)).toBeNull();
  });

  it('ao desligar, a sessão volta para o localStorage e o cofre é apagado', async () => {
    store.set(vault.SESSION_KEY, SESSION);
    await vault.moveSessionToVault();
    await vault.moveSessionOutOfVault();
    expect(vault.biometricEnabled()).toBe(false);
    expect(store.get(vault.SESSION_KEY)).toBe(SESSION);
    expect(nativeVault.value).toBeNull();
  });

  it('não ativa sem sessão', async () => {
    await expect(vault.moveSessionToVault()).rejects.toThrow();
    expect(vault.biometricEnabled()).toBe(false);
  });
});

describe('cofre recusando gravação', () => {
  it('volta a sessão para o localStorage e desliga a digital', async () => {
    store.set(vault.SESSION_KEY, SESSION);
    await vault.moveSessionToVault();
    const original = vault.Alfredos.vaultWrite;
    vault.Alfredos.vaultWrite = async () => { throw new Error('sem digitais'); };
    vault.authStorage.setItem(vault.SESSION_KEY, '{"access_token":"c","refresh_token":"t"}');
    await new Promise((resolve) => setTimeout(resolve, 0));
    vault.Alfredos.vaultWrite = original;
    expect(vault.biometricEnabled()).toBe(false);
    expect(store.get(vault.SESSION_KEY)).toContain('"c"');
  });
});
