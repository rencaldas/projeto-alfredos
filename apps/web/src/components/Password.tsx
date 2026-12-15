import { useId, useState, type FormEvent } from 'react';
import { changePassword, saveNewPassword } from '../lib/account';
import { PASSWORD_MIN, passwordProblem, type PasswordStep } from '../lib/password';
import { AuthLayout } from './AuthLayout';
import { Icon, useToast } from './ui';

interface PasswordFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: 'current-password' | 'new-password';
  hint?: string;
  autoFocus?: boolean;
}

/** Campo de senha com o botão de mostrar o que foi digitado. */
export function PasswordField({ label, value, onChange, autoComplete, hint, autoFocus }: PasswordFieldProps) {
  const id = useId();
  const [shown, setShown] = useState(false);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <span className="field-box">
        <input id={id} type={shown ? 'text' : 'password'} autoComplete={autoComplete} required value={value} autoFocus={autoFocus}
          autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby={hint ? `${id}-dica` : undefined}
          onChange={(event) => onChange(event.target.value)} />
        <button type="button" className="field-eye" aria-label={shown ? 'Esconder a senha' : 'Mostrar a senha'} aria-pressed={shown} onClick={() => setShown(!shown)}>
          <Icon name={shown ? 'i-eye-off' : 'i-eye'} />
        </button>
      </span>
      {hint && <small id={`${id}-dica`}>{hint}</small>}
    </div>
  );
}

const MIN_HINT = `Pelo menos ${PASSWORD_MIN} caracteres.`;

/** Aberta pelos links de convite e de recuperação: a pessoa já está identificada e só falta escolher a senha. */
export function NewPassword({ step, email, onDone, onCancel }: { step: PasswordStep; email?: string; onDone: () => void; onCancel: () => void }) {
  const toast = useToast();
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const problem = passwordProblem(next, repeat);
    if (problem) { setError(problem); return; }
    setBusy(true);
    setError('');
    const failure = await saveNewPassword(next);
    setBusy(false);
    if (failure) { setError(failure); return; }
    toast('Senha salva');
    onDone();
  };

  return (
    <AuthLayout>
      <form className="auth-form" onSubmit={submit}>
        <header>
          <h1>{step === 'invite' ? 'Crie a sua senha' : 'Escolha uma senha nova'}</h1>
          <p>{step === 'invite' ? 'Seu acesso está pronto. Com a senha, você entra de qualquer aparelho.' : 'Depois de salvar, os outros aparelhos vão pedir a senha nova.'}</p>
        </header>
        {email && <div className="auth-who"><Icon name="i-user" /><span>{email}</span></div>}
        <input type="email" autoComplete="username" value={email ?? ''} readOnly hidden />
        <PasswordField label="Senha nova" value={next} onChange={setNext} autoComplete="new-password" hint={MIN_HINT} autoFocus />
        <PasswordField label="Repita a senha nova" value={repeat} onChange={setRepeat} autoComplete="new-password" />
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button className="auth-submit" type="submit" disabled={busy}>{busy ? 'Salvando…' : 'Salvar e entrar'}</button>
        <button className="auth-link" type="button" onClick={onCancel}>Cancelar e sair</button>
      </form>
    </AuthLayout>
  );
}

/** Formulário de troca dentro dos Ajustes. */
export function ChangePassword({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const problem = passwordProblem(next, repeat, current);
    if (problem) { setError(problem); return; }
    setBusy(true);
    setError('');
    const failure = await changePassword(current, next);
    setBusy(false);
    if (failure) { setError(failure); return; }
    toast('Senha trocada');
    onClose();
  };

  return (
    <form className="password-form" onSubmit={submit}>
      <PasswordField label="Senha atual" value={current} onChange={setCurrent} autoComplete="current-password" autoFocus />
      <PasswordField label="Senha nova" value={next} onChange={setNext} autoComplete="new-password" hint={MIN_HINT} />
      <PasswordField label="Repita a senha nova" value={repeat} onChange={setRepeat} autoComplete="new-password" />
      {error && <p className="auth-error" role="alert">{error}</p>}
      <p className="settings-hint settings-hint-flat">Seus outros aparelhos vão pedir a senha nova.</p>
      <div className="settings-actions">
        <button className="primary-btn" type="submit" disabled={busy}>{busy ? 'Salvando…' : 'Salvar senha'}</button>
        <button className="settings-btn" type="button" onClick={onClose} disabled={busy}>Cancelar</button>
      </div>
    </form>
  );
}
