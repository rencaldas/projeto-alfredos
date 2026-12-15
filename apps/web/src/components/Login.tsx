import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { requestPasswordReset } from '../lib/account';
import { afterPasswordLogin, enableBiometricLogin, hasBiometricLogin, loginWithBiometric, markBiometricOffered, type UnlockResult } from '../lib/biometric';
import { resetError } from '../lib/password';
import { AuthLayout } from './AuthLayout';
import { PasswordField } from './Password';
import { Icon, useConfirm, useToast } from './ui';

const BIO_MESSAGES: Partial<Record<UnlockResult, string>> = {
  invalidated: 'A digital precisa ser ativada de novo (a senha ou as digitais do celular mudaram). Entre com e-mail e senha.',
  lockout: 'Muitas tentativas. Espere um pouco ou desbloqueie o celular e tente de novo.',
  offline: 'Não foi possível entrar agora. Confira a internet e tente de novo.',
  error: 'Não consegui usar a digital agora. Tente de novo.'
};

function EmailField({ value, onChange, autoFocus }: { value: string; onChange: (value: string) => void; autoFocus?: boolean }) {
  return (
    <div className="field">
      <label htmlFor="login-email">E-mail</label>
      <span className="field-box">
        <input id="login-email" type="email" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false} required
          placeholder="voce@exemplo.com" value={value} autoFocus={autoFocus} onChange={(event) => onChange(event.target.value)} />
      </span>
    </div>
  );
}

function ForgotPassword({ email, setEmail, expired, onBack }: { email: string; setEmail: (value: string) => void; expired: boolean; onBack: () => void }) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    const { error: failure } = await requestPasswordReset(email.trim());
    setBusy(false);
    if (failure) setError(resetError(failure));
    else setSent(true);
  };

  if (sent) {
    return (
      <div className="auth-form" role="status">
        <span className="auth-mark"><Icon name="i-mail" /></span>
        <header>
          <h1>Confira o seu e-mail</h1>
          <p>Se <strong>{email.trim()}</strong> tiver acesso aos Alfredos, o link para criar uma senha nova chega em instantes. Ele vale uma vez só.</p>
        </header>
        <button className="auth-submit" type="button" onClick={onBack}>Voltar para a entrada</button>
        <button className="auth-link" type="button" onClick={() => setSent(false)}>Não chegou? Pedir de novo</button>
      </div>
    );
  }

  return (
    <form className="auth-form" onSubmit={submit}>
      <header>
        <h1>{expired ? 'Esse link não vale mais' : 'Esqueceu a senha?'}</h1>
        <p>{expired ? 'Ele já foi usado ou passou do prazo. Informe o seu e-mail para receber outro.' : 'Informe o seu e-mail para receber um link e criar uma senha nova.'}</p>
      </header>
      <EmailField value={email} onChange={setEmail} autoFocus />
      {error && <p className="auth-error" role="alert">{error}</p>}
      <button className="auth-submit" type="submit" disabled={busy}>{busy ? 'Enviando…' : 'Enviar o link'}</button>
      <button className="auth-link" type="button" onClick={onBack}>Voltar para a entrada</button>
    </form>
  );
}

export function Login({ expiredLink = false }: { expiredLink?: boolean }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [bio, setBio] = useState(false);
  const [forgot, setForgot] = useState(expiredLink);
  const started = useRef(false);
  const confirm = useConfirm();
  const toast = useToast();

  const bioLogin = useCallback(async () => {
    setBusy(true);
    setError('');
    const result = await loginWithBiometric();
    setBusy(false);
    if (result === 'ok' || result === 'cancel') return;
    if (result === 'invalidated') setBio(false);
    setError(BIO_MESSAGES[result] ?? '');
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    hasBiometricLogin().then((has) => {
      setBio(has);
      if (has) bioLogin();
    });
  }, [bioLogin]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const login = { email: email.trim(), password };
    setBusy(true);
    setError('');
    const { error: authError } = await supabase.auth.signInWithPassword(login);
    setBusy(false);
    if (authError) {
      setError(authError.status === 400 ? 'E-mail ou senha incorretos.' : 'Não foi possível entrar agora. Tente de novo em instantes.');
      setPassword('');
      return;
    }
    if ((await afterPasswordLogin(login)) === 'offer') {
      markBiometricOffered();
      const yes = await confirm({
        title: 'Usar a digital para entrar?',
        message: 'Você continua conectado e o app abre direto. A digital só aparece quando precisar entrar de novo, no lugar da senha.',
        confirmLabel: 'Ativar digital',
        cancelLabel: 'Agora não',
        tone: 'primary'
      });
      if (yes) toast((await enableBiometricLogin(login)) ? 'Digital ativada' : 'Não foi possível ativar a digital');
    }
  };

  if (forgot) {
    return (
      <AuthLayout>
        <ForgotPassword email={email} setEmail={setEmail} expired={expiredLink} onBack={() => { setForgot(false); setError(''); }} />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <form className="auth-form" onSubmit={submit}>
        <header>
          <h1>Bem-vindo de volta</h1>
          <p>Entre para ver o que os Alfredos separaram.</p>
        </header>
        {bio && (
          <>
            <button className="auth-submit" type="button" onClick={bioLogin} disabled={busy}>
              <Icon name="i-fingerprint" />{busy ? 'Aguardando a digital…' : 'Entrar com a digital'}
            </button>
            <span className="auth-or">ou com a senha</span>
          </>
        )}
        <EmailField value={email} onChange={setEmail} />
        <div className="field-group">
          <PasswordField label="Senha" value={password} onChange={setPassword} autoComplete="current-password" />
          <button className="auth-link auth-forgot" type="button" onClick={() => setForgot(true)}>Esqueci a senha</button>
        </div>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button className={`auth-submit${bio ? ' secondary' : ''}`} type="submit" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
        <p className="auth-foot">O acesso é por convite.</p>
      </form>
    </AuthLayout>
  );
}
