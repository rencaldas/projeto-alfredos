import { beforeEach, describe, expect, it, vi } from 'vitest';

/** O aparelho e o servidor de mentira, para ver o que sobra deles ao sair ou trocar de conta. */
const native = { value: null as string | null, key: 'nenhuma', widgets: 0, updates: 0 };
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true },
  registerPlugin: () => ({
    vaultWrite: async ({ value }: { value: string }) => { native.value = value; },
    vaultClear: async () => { native.value = null; },
    biometricStatus: async () => ({ available: true }),
    notificationsStatus: async () => ({ granted: true, enabled: true }),
    pushToken: async () => ({ token: 'token-do-celular' }),
    pushKey: async ({ key }: { key: string }) => { native.key = key; },
    widgetsUpdate: async () => { native.updates += 1; },
    widgetsClear: async () => { native.widgets += 1; }
  })
}));
vi.mock('@capacitor/app', () => ({ App: {} }));
vi.mock('@capacitor/haptics', () => ({ Haptics: {}, ImpactStyle: {} }));
vi.mock('@capacitor/splash-screen', () => ({ SplashScreen: {} }));
vi.mock('@capacitor/status-bar', () => ({ StatusBar: {}, Style: {} }));

const getSession = vi.fn();
const rpc = vi.fn();
vi.mock('./supabase', () => ({ supabase: { auth: { getSession }, rpc } }));

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); }
});

const { registerPush, unregisterPush } = await import('./push');
const { afterPasswordLogin, refreshStoredLogin } = await import('./biometric');
const { allowWidgets, clearWidgets, pushWidgets } = await import('./widgetSync');
const vault = await import('./vault');

const enter = (id: string | null) => getSession.mockResolvedValue({ data: { session: id ? { user: { id } } : null } });
const calls = (name: string) => rpc.mock.calls.filter(([fn]) => fn === name).length;

beforeEach(() => {
  store.clear();
  Object.assign(native, { value: null, key: 'nenhuma', widgets: 0, updates: 0 });
  rpc.mockReset();
  rpc.mockImplementation(async (name: string) => ({ data: name === 'register_device' ? 'a'.repeat(64) : null, error: null }));
  enter('u1');
});

describe('avisos por conta', () => {
  it('registra uma vez por conta e de novo quando a conta muda', async () => {
    await registerPush();
    await registerPush();
    expect(calls('register_device')).toBe(1);
    enter('u2');
    await registerPush();
    expect(calls('register_device')).toBe(2);
  });

  it('sem sessão, não registra', async () => {
    enter(null);
    expect(await registerPush()).toBe('error');
    expect(calls('register_device')).toBe(0);
  });

  it('sair no meio do registro deixa o aparelho sem chave', async () => {
    const registering = registerPush();
    await unregisterPush();
    await registering;
    expect(native.key).toBe('');
    expect(calls('unregister_device')).toBe(1);
  });

  it('se o servidor não soube da saída, a próxima entrada tira o registro antigo', async () => {
    await registerPush();
    rpc.mockImplementation(async () => ({ data: null, error: { code: '42501' } }));
    await unregisterPush();
    rpc.mockClear();
    rpc.mockImplementation(async (name: string) => ({ data: name === 'register_device' ? 'b'.repeat(64) : null, error: null }));
    await registerPush();
    expect(rpc.mock.calls.map(([name]) => name)).toEqual(['unregister_device', 'register_device']);
  });
});

describe('widgets', () => {
  it('um envio atrasado não os preenche de novo depois de sair', async () => {
    const bell = { seenAt: 0, cleared: [] } as never;
    allowWidgets();
    pushWidgets([], [], bell);
    expect(native.updates).toBe(1);
    await clearWidgets();
    pushWidgets([], [], bell);
    expect(native.updates).toBe(1);
  });
});

describe('digital por conta', () => {
  const ANA = { email: 'ana@exemplo.com', password: 'senha-da-ana' };
  const BIA = { email: 'bia@exemplo.com', password: 'senha-da-bia' };

  it('a senha de outra conta não entra na digital sem a pessoa pedir', async () => {
    await vault.saveLogin(ANA);
    expect(await afterPasswordLogin(BIA)).toBe('offer');
    expect(native.value).toBeNull();
    expect(vault.biometricLoginEnabled()).toBe(false);
  });

  it('a mesma conta, com outra senha, só atualiza', async () => {
    await vault.saveLogin(ANA);
    expect(await afterPasswordLogin({ email: ' Ana@Exemplo.com', password: 'nova' })).toBe('none');
    expect(vault.parseLogin(native.value ?? '')?.password).toBe('nova');
  });

  it('trocar a senha de outra conta desliga a digital', async () => {
    await vault.saveLogin(ANA);
    await refreshStoredLogin(BIA);
    expect(native.value).toBeNull();
  });
});
