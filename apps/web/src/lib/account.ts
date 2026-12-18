import { SITE_URL } from '../config';
import { refreshStoredLogin } from './biometric';
import { parseAuthLink, passwordError, type PasswordStep } from './password';
import { savedPushToken, unregisterPush } from './push';
import { supabase } from './supabase';
import { clearWidgets } from './widgetSync';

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

/** Pergunta se pode trocar a conta aberta pela do link. Recebe o e-mail de quem está dentro. */
export type AskSwitch = (email: string) => Promise<boolean>;

async function openLink(askSwitch: AskSwitch): Promise<PasswordStep | 'expired' | null> {
  const link = parseAuthLink(window.location.hash);
  if (!link) return readStep();
  // Os tokens saem do endereço antes de qualquer outra coisa, para não ficarem no histórico.
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  if (link.step === 'expired') return 'expired';
  // Quem manda um link pode pôr nele a própria conta. Com alguém dentro, a troca só acontece se a pessoa confirmar.
  const { data: { session } } = await supabase.auth.getSession();
  if (session && !(await askSwitch(session.user.email ?? ''))) return readStep();
  const { error } = 'token_hash' in link
    ? await supabase.auth.verifyOtp({ token_hash: link.token_hash, type: link.step })
    : await supabase.auth.setSession({ access_token: link.access_token, refresh_token: link.refresh_token });
  if (error) return 'expired';
  writeStep(link.step);
  return link.step;
}

let opening: ReturnType<typeof openLink> | undefined;
/** Abre o link uma vez só, ainda que seja chamada por mais de um lugar. Vale a pergunta da primeira chamada. */
export const openAuthLink = (askSwitch: AskSwitch = async () => false) => (opening ??= openLink(askSwitch).catch(() => 'expired' as const));

export const requestPasswordReset = (email: string) => supabase.auth.resetPasswordForEmail(email, { redirectTo: SITE_URL });

/** Limpa o que a conta deixou no aparelho (avisos, widgets) e sai. Sem internet, sai só daqui. */
export async function signOut(scope: 'global' | 'local' = 'global') {
  await Promise.all([clearWidgets(), unregisterPush()]);
  const { error } = await supabase.auth.signOut({ scope }).catch((error: unknown) => ({ error }));
  if (error && scope !== 'local') await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
}

const REVOKE_KEY = 'alfredos.senha.aparelhos';
const writeRevoke = (userId: string | null) => {
  try { if (userId) localStorage.setItem(REVOKE_KEY, userId); else localStorage.removeItem(REVOKE_KEY); } catch {}
};

/** Os avisos de cada aparelho têm uma chave própria, que não cai junto com a sessão. Se falhar, `resumeRevoke` repete. */
async function revokeOtherDevices(userId: string) {
  writeRevoke(userId);
  const ok = await supabase.rpc('revoke_other_devices', { p_keep_token: savedPushToken() }).then(({ error }) => !error, () => false);
  if (ok) writeRevoke(null);
}

/** Termina, ao abrir o app, a troca de senha que não conseguiu desligar os outros aparelhos. */
export async function resumeRevoke(userId: string) {
  let pending: string | null = null;
  try { pending = localStorage.getItem(REVOKE_KEY); } catch {}
  if (pending === userId) await revokeOtherDevices(userId);
}

/** Grava a senha nova, atualiza a entrada com a digital e desconecta os outros aparelhos. Devolve o erro para mostrar, ou null. */
export async function saveNewPassword(password: string, current?: string): Promise<string | null> {
  const { data, error } = await supabase.auth.updateUser({ password, ...(current !== undefined && { current_password: current }) });
  if (error) return passwordError(error);
  clearPasswordStep();
  if (data.user.email) await refreshStoredLogin({ email: data.user.email, password });
  await supabase.auth.signOut({ scope: 'others' }).catch(() => {});
  await revokeOtherDevices(data.user.id);
  return null;
}

/** Troca a senha de quem está dentro do app, conferindo a atual antes. */
export async function changePassword(current: string, next: string): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  const email = data.session?.user.email;
  if (!email) return 'Sua sessão venceu. Entre de novo e repita a troca.';
  const { error } = await supabase.auth.signInWithPassword({ email, password: current });
  if (error) return error.code === 'invalid_credentials' || error.status === 400 ? 'A senha atual não confere.' : 'Não foi possível conferir a senha agora. Tente de novo em instantes.';
  return saveNewPassword(next, current);
}
