import { SITE_URL } from '../config';
import { refreshStoredLogin } from './biometric';
import { parseAuthLink, passwordError, type PasswordStep } from './password';
import { supabase } from './supabase';

/** Quem abriu um link e ainda não escolheu a senha continua na tela de senha, mesmo se recarregar a página. */
const STEP_KEY = 'alfredos.senha.pendente';
const readStep = (): PasswordStep | null => {
  try {
    const value = sessionStorage.getItem(STEP_KEY);
    return value === 'invite' || value === 'recovery' ? value : null;
  } catch { return null; }
};
const writeStep = (step: PasswordStep | null) => {
  try { if (step) sessionStorage.setItem(STEP_KEY, step); else sessionStorage.removeItem(STEP_KEY); } catch {}
};
export const clearPasswordStep = () => writeStep(null);

async function openLink(): Promise<PasswordStep | 'expired' | null> {
  const link = parseAuthLink(window.location.hash);
  if (!link) return readStep();
  // Os tokens saem do endereço antes de qualquer outra coisa, para não ficarem no histórico.
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  if (link.step === 'expired') return 'expired';
  const { error } = 'token_hash' in link
    ? await supabase.auth.verifyOtp({ token_hash: link.token_hash, type: link.step })
    : await supabase.auth.setSession({ access_token: link.access_token, refresh_token: link.refresh_token });
  if (error) return 'expired';
  writeStep(link.step);
  return link.step;
}

let opening: ReturnType<typeof openLink> | undefined;
/** Abre o link uma vez só, ainda que seja chamada por mais de um lugar. */
export const openAuthLink = () => (opening ??= openLink().catch(() => 'expired' as const));

export const requestPasswordReset = (email: string) => supabase.auth.resetPasswordForEmail(email, { redirectTo: SITE_URL });

/** Grava a senha nova, atualiza a entrada com a digital e desconecta os outros aparelhos. Devolve o erro para mostrar, ou null. */
export async function saveNewPassword(password: string): Promise<string | null> {
  const { data, error } = await supabase.auth.updateUser({ password });
  if (error) return passwordError(error);
  clearPasswordStep();
  if (data.user.email) await refreshStoredLogin({ email: data.user.email, password });
  await supabase.auth.signOut({ scope: 'others' }).catch(() => {});
  return null;
}

/** Troca a senha de quem está dentro do app, conferindo a atual antes. */
export async function changePassword(current: string, next: string): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  const email = data.session?.user.email;
  if (!email) return 'Sua sessão venceu. Entre de novo e repita a troca.';
  const { error } = await supabase.auth.signInWithPassword({ email, password: current });
  if (error) return error.code === 'invalid_credentials' || error.status === 400 ? 'A senha atual não confere.' : 'Não foi possível conferir a senha agora. Tente de novo em instantes.';
  return saveNewPassword(next);
}
