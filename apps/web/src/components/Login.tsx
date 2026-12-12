import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { afterPasswordLogin, enableBiometricLogin, hasBiometricLogin, loginWithBiometric, markBiometricOffered, type UnlockResult } from '../lib/biometric';
import { Icon, useConfirm, useToast } from './ui';

const BIO_MESSAGES: Partial<Record<UnlockResult, string>> = {
  invalidated: 'A digital precisa ser ativada de novo (a senha ou as digitais do celular mudaram). Entre com e-mail e senha.',
  lockout: 'Muitas tentativas. Espere um pouco ou desbloqueie o celular e tente de novo.',
  offline: 'Não foi possível entrar agora. Confira a internet e tente de novo.',
  error: 'Não consegui usar a digital agora. Tente de novo.'
};

export function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [bio, setBio] = useState(false);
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

  // Com login guardado, abre a janela da digital sozinho uma vez; depois, só pelo botão.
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
    // No app: oferece a digital uma vez. A pergunta continua mesmo depois que esta tela sai.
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

  return (
    <main className="login" id="main">
      <form className="login-card" onSubmit={submit}>
        <img className="login-figure" src="/assets/alfredo.webp" alt="" width="569" height="560" />
        <span className="eyebrow">alfredos</span>
        <h1>Bem-vindo de volta.</h1>
        <p>Entre para ver o que os Alfredos separaram para você.</p>
        {bio && (
          <button className="primary-btn unlock-btn" type="button" onClick={bioLogin} disabled={busy}>
            <Icon name="i-fingerprint" />{busy ? 'Aguardando a digital…' : 'Entrar com a digital'}
          </button>
        )}
        <label>E-mail<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Senha<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p className="login-error" role="alert">{error}</p>}
        <button className={bio ? 'settings-btn login-secondary' : 'primary-btn'} type="submit" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </main>
  );
}
