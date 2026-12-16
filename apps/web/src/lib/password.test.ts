import { describe, expect, it } from 'vitest';
import { PASSWORD_MIN, parseAuthLink, passwordError, passwordProblem, resetError } from './password';

describe('passwordProblem', () => {
  const good = 'a'.repeat(PASSWORD_MIN);

  it('aceita senha com o tamanho mínimo e repetição igual', () => {
    expect(passwordProblem(good, good)).toBeNull();
    expect(passwordProblem(good, good, 'senha-antiga')).toBeNull();
  });

  it('recusa senha curta, repetição diferente e senha igual à atual', () => {
    expect(passwordProblem(good.slice(1), good.slice(1))).toContain(String(PASSWORD_MIN));
    expect(passwordProblem(good, `${good}b`)).toContain('não são iguais');
    expect(passwordProblem(good, good, good)).toContain('diferente da atual');
  });
});

describe('mensagens de erro', () => {
  it('explica as recusas conhecidas do Supabase', () => {
    expect(passwordError({ code: 'same_password' })).toContain('diferente da atual');
    expect(passwordError({ code: 'weak_password' })).toContain('fácil de adivinhar');
    expect(passwordError({ code: 'session_not_found' })).toContain('Entre de novo');
  });

  it('tem uma saída para erro desconhecido', () => {
    expect(passwordError(new Error('x'))).toContain('tente de novo');
    expect(passwordError(null)).toContain('tente de novo');
  });

  it('separa limite de envio de falha no envio', () => {
    expect(resetError({ code: 'over_email_send_rate_limit' })).toContain('Espere alguns minutos');
    expect(resetError({ code: 'email_address_not_authorized' })).toContain('Não foi possível enviar');
  });
});

describe('parseAuthLink', () => {
  it('lê os links de convite e de recuperação', () => {
    expect(parseAuthLink('#access_token=a&refresh_token=r&type=invite')).toEqual({ step: 'invite', access_token: 'a', refresh_token: 'r' });
    expect(parseAuthLink('#access_token=a&refresh_token=r&type=recovery')?.step).toBe('recovery');
  });

  it('lê os links criados em Pessoas, que levam só o código', () => {
    expect(parseAuthLink('#token_hash=abc&type=invite')).toEqual({ step: 'invite', token_hash: 'abc' });
    expect(parseAuthLink('#token_hash=abc&type=recovery')).toEqual({ step: 'recovery', token_hash: 'abc' });
    expect(parseAuthLink('#token_hash=abc&type=email_change')).toBeNull();
  });

  it('reconhece o link vencido', () => {
    expect(parseAuthLink('#error=access_denied&error_code=otp_expired&error_description=x')).toEqual({ step: 'expired' });
  });

  it('ignora endereço comum, outro tipo de link e link sem os tokens', () => {
    expect(parseAuthLink('')).toBeNull();
    expect(parseAuthLink('#secao')).toBeNull();
    expect(parseAuthLink('#access_token=a&refresh_token=r&type=magiclink')).toBeNull();
    expect(parseAuthLink('#access_token=a&type=invite')).toBeNull();
  });
});
