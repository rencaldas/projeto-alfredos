import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = {
  updateUser: vi.fn(), signOut: vi.fn(), getSession: vi.fn(), signInWithPassword: vi.fn(), setSession: vi.fn(), resetPasswordForEmail: vi.fn()
};
const refreshStoredLogin = vi.fn();
vi.mock('./supabase', () => ({ supabase: { auth } }));
vi.mock('./biometric', () => ({ refreshStoredLogin }));

const { changePassword, saveNewPassword } = await import('./account');
const EMAIL = 'pessoa@exemplo.com';

beforeEach(() => {
  vi.resetAllMocks();
  auth.getSession.mockResolvedValue({ data: { session: { user: { email: EMAIL } } } });
  auth.signInWithPassword.mockResolvedValue({ error: null });
  auth.updateUser.mockResolvedValue({ data: { user: { email: EMAIL } }, error: null });
  auth.signOut.mockResolvedValue({ error: null });
});

describe('changePassword', () => {
  it('confere a atual, grava a nova, atualiza a digital e desconecta só os outros aparelhos', async () => {
    expect(await changePassword('antiga-123', 'nova-12345')).toBeNull();
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: EMAIL, password: 'antiga-123' });
    expect(auth.updateUser).toHaveBeenCalledWith({ password: 'nova-12345' });
    expect(refreshStoredLogin).toHaveBeenCalledWith({ email: EMAIL, password: 'nova-12345' });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'others' });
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
  });

  it('a troca vale mesmo se desconectar os outros aparelhos falhar', async () => {
    auth.signOut.mockRejectedValue(new Error('rede'));
    expect(await saveNewPassword('nova-12345')).toBeNull();
  });
});
