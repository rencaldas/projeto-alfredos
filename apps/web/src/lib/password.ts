/** Mínimo do app. O Supabase pode exigir mais; nesse caso a recusa dele vira uma mensagem em `passwordError`. */
export const PASSWORD_MIN = 8;

/** O que falta para a senha nova valer, ou null se está tudo certo. */
export function passwordProblem(next: string, repeat: string, current?: string): string | null {
  if (next.length < PASSWORD_MIN) return `Use pelo menos ${PASSWORD_MIN} caracteres.`;
  if (current !== undefined && next === current) return 'A senha nova precisa ser diferente da atual.';
  if (next !== repeat) return 'As duas senhas não são iguais.';
  return null;
}

const codeOf = (error: unknown) => (typeof error === 'object' && error && 'code' in error ? String((error as { code: unknown }).code) : '');

/** Explica em português por que o Supabase recusou a troca. */
export function passwordError(error: unknown): string {
  switch (codeOf(error)) {
    case 'same_password': return 'A senha nova precisa ser diferente da atual.';
    case 'weak_password': return 'Essa senha é fácil de adivinhar. Tente uma mais longa, com letras e números.';
    case 'session_expired':
    case 'session_not_found':
    case 'reauthentication_needed': return 'Sua sessão venceu. Entre de novo e repita a troca.';
    default: return 'Não foi possível salvar a senha agora. Confira a internet e tente de novo.';
  }
}

/** Explica por que o e-mail de recuperação não saiu. Não diz se o endereço tem conta. */
export function resetError(error: unknown): string {
  return codeOf(error).startsWith('over_')
    ? 'Muitos pedidos seguidos. Espere alguns minutos e tente de novo.'
    : 'Não foi possível enviar o e-mail agora. Se continuar assim, fale com quem criou o seu acesso.';
}

export type PasswordStep = 'invite' | 'recovery';
export type AuthLink =
  | { step: PasswordStep; access_token: string; refresh_token: string }
  | { step: PasswordStep; token_hash: string }
  | { step: 'expired' };

/** Lê o que vem depois do #: os tokens que o Supabase põe nos links de e-mail, ou o código dos links criados em Pessoas. */
export function parseAuthLink(hash: string): AuthLink | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  if (params.get('error_code') || params.get('error')) return { step: 'expired' };
  const type = params.get('type');
  const access_token = params.get('access_token');
  const refresh_token = params.get('refresh_token');
  if (type !== 'invite' && type !== 'recovery') return null;
  const token_hash = params.get('token_hash');
  if (token_hash) return { step: type, token_hash };
  if (!access_token || !refresh_token) return null;
  return { step: type, access_token, refresh_token };
}
