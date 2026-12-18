import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = {
  updateUser: vi.fn(), signOut: vi.fn(), getSession: vi.fn(), signInWithPassword: vi.fn(), setSession: vi.fn(), resetPasswordForEmail: vi.fn()
};
const rpc = vi.fn();
const refreshStoredLogin = vi.fn();
const unregisterPush = vi.fn();
const clearWidgets = vi.fn();
vi.mock('./supabase', () => ({ supabase: { auth, rpc } }));
vi.mock('./biometric', () => ({ refreshStoredLogin }));
vi.mock('./push', () => ({ unregisterPush, savedPushToken: () => 'token-deste-aparelho' }));
vi.mock('./widgetSync', () => ({ clearWidgets }));

const store = new Map<string, string>();
const storage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); }
};
vi.stubGlobal('localStorage', storage);
vi.stubGlobal('sessionStorage', storage);

const { changePassword, resumeRevoke, saveNewPassword, signOut } = await import('./account');
const EMAIL = 'pessoa@exemplo.com';
const USER = { id: 'u1', email: EMAIL };

beforeEach(() => {
  vi.resetAllMocks();
  store.clear();
  rpc.mockResolvedValue({ error: null });
  auth.getSession.mockResolvedValue({ data: { session: { user: { email: EMAIL } } } });
  auth.signInWithPassword.mockResolvedValue({ error: null });
  auth.updateUser.mockResolvedValue({ data: { user: USER }, error: null });
  auth.signOut.mockResolvedValue({ error: null });
});

describe('changePassword', () => {
  it('confere a atual, grava a nova, atualiza a digital e desconecta só os outros aparelhos', async () => {
    expect(await changePassword('antiga-123', 'nova-12345')).toBeNull();
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: EMAIL, password: 'antiga-123' });
    expect(auth.updateUser).toHaveBeenCalledWith({ password: 'nova-12345', current_password: 'antiga-123' });
    expect(refreshStoredLogin).toHaveBeenCalledWith({ email: EMAIL, password: 'nova-12345' });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'others' });
    expect(rpc).toHaveBeenCalledWith('revoke_other_devices', { p_keep_token: 'token-deste-aparelho' });
  });

  it('não grava nada se a senha atual está errada', async () => {
    auth.signInWithPassword.mockResolvedValue({ error: { code: 'invalid_credentials', status: 400 } });
    expect(await changePassword('errada', 'nova-12345')).toContain('não confere');
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it('não culpa a senha quando a falha é outra', async () => {
    auth.signInWithPassword.mockResolvedValue({ error: { status: 429 } });
    expect(await changePassword('antiga-123', 'nova-12345')).not.toContain('não confere');
    expect(auth.updateUser).not.toHaveBeenCalled();
  });
});

describe('saveNewPassword', () => {
  it('mantém a digital e os outros aparelhos como estão se o Supabase recusa', async () => {
    auth.updateUser.mockResolvedValue({ data: { user: null }, error: { code: 'weak_password' } });
    expect(await saveNewPassword('12345678')).toContain('fácil de adivinhar');
    expect(refreshStoredLogin).not.toHaveBeenCalled();
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('a troca vale mesmo se desconectar os outros aparelhos falhar', async () => {
    auth.signOut.mockRejectedValue(new Error('rede'));
    expect(await saveNewPassword('nova-12345')).toBeNull();
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('se não der para desligar os outros aparelhos, tenta de novo ao abrir, só na mesma conta', async () => {
    rpc.mockResolvedValue({ error: { code: 'rede' } });
    expect(await saveNewPassword('nova-12345')).toBeNull();
    await resumeRevoke('outra');
    expect(rpc).toHaveBeenCalledTimes(1);
    rpc.mockResolvedValue({ error: null });
    await resumeRevoke('u1');
    expect(rpc).toHaveBeenCalledTimes(2);
    await resumeRevoke('u1');
    expect(rpc).toHaveBeenCalledTimes(2);
  });
});

describe('signOut', () => {
  it('tira os avisos e os widgets antes de encerrar a sessão', async () => {
    const order: string[] = [];
    unregisterPush.mockImplementation(async () => { order.push('push'); });
    clearWidgets.mockImplementation(async () => { order.push('widgets'); });
    auth.signOut.mockImplementation(async () => { order.push('sessão'); return { error: null }; });
    await signOut();
    expect(order.at(-1)).toBe('sessão');
    expect(order).toHaveLength(3);
  });

  it('sem internet, sai pelo menos deste aparelho', async () => {
    auth.signOut.mockResolvedValueOnce({ error: { status: 0 } });
    await signOut();
    expect(auth.signOut).toHaveBeenLastCalledWith({ scope: 'local' });
  });
});

describe('link de convite ou de senha', () => {
  const open = async (session: object | null, answer: boolean) => {
    vi.resetModules();
    vi.stubGlobal('window', {
      location: { hash: '#type=recovery&access_token=a&refresh_token=r', pathname: '/', search: '' },
      history: { state: null, replaceState: vi.fn() }
    });
    auth.getSession.mockResolvedValue({ data: { session } });
    auth.setSession.mockResolvedValue({ error: null });
    const ask = vi.fn(async () => answer);
    const { openAuthLink } = await import('./account');
    return { step: await openAuthLink(ask), ask };
  };

  it('sem ninguém conectado, abre direto', async () => {
    const { step, ask } = await open(null, false);
    expect(step).toBe('recovery');
    expect(ask).not.toHaveBeenCalled();
  });

  it('com uma conta aberta, só troca se a pessoa confirmar', async () => {
    const refused = await open({ user: USER }, false);
    expect(refused.step).toBeNull();
    expect(refused.ask).toHaveBeenCalledWith(EMAIL);
    expect(auth.setSession).not.toHaveBeenCalled();
    expect((await open({ user: USER }, true)).step).toBe('recovery');
    expect(auth.setSession).toHaveBeenCalledTimes(1);
  });
});
