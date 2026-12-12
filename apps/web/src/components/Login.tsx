import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { enableBiometric, markBiometricOffered, shouldOfferBiometric } from '../lib/biometric';
import { useConfirm, useToast } from './ui';

export function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const confirm = useConfirm();
  const toast = useToast();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (authError) {
      setError(authError.status === 400 ? 'E-mail ou senha incorretos.' : 'Não foi possível entrar agora. Tente de novo em instantes.');
      setPassword('');
      return;
    }
    // No app: oferece a digital uma vez. A pergunta continua mesmo depois que esta tela sai.
    if (await shouldOfferBiometric()) {
      markBiometricOffered();
      const yes = await confirm({ title: 'Entrar com a digital da próxima vez?', message: 'Sua sessão fica guardada no celular e só abre com a sua digital.', confirmLabel: 'Ativar digital', cancelLabel: 'Agora não', tone: 'primary' });
      if (yes) toast((await enableBiometric()) ? 'Digital ativada' : 'Não foi possível ativar a digital');
    }
  };

  return (
    <main className="login" id="main">
      <form className="login-card" onSubmit={submit}>
        <img className="login-figure" src="/assets/alfredo.webp" alt="" width="569" height="560" />
        <span className="eyebrow">alfredos</span>
        <h1>Bem-vindo de volta.</h1>
        <p>Entre para ver o que os Alfredos separaram para você.</p>
        <label>E-mail<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Senha<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p className="login-error" role="alert">{error}</p>}
        <button className="primary-btn" type="submit" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </main>
  );
}
