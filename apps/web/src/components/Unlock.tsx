// Tela de desbloqueio pela digital (só no app com a digital ativada).
import { useCallback, useEffect, useRef, useState } from 'react';
import { confirmWithBiometric, unlockWithBiometric, type UnlockResult } from '../lib/biometric';
import { Icon } from './ui';

interface UnlockProps {
  /** 'session' abre o cofre ao abrir o app; 'confirm' só confirma o dono ao voltar para o app. */
  mode: 'session' | 'confirm';
  onUnlocked: () => void;
  /** Desistir da digital e entrar com e-mail e senha. */
  onUseEmail: () => void;
}

const MESSAGES: Partial<Record<UnlockResult, string>> = {
  invalidated: 'As digitais do celular mudaram ou a sessão venceu. Entre com e-mail e senha para ativar de novo.',
  lockout: 'Muitas tentativas. Espere um pouco ou desbloqueie o celular e tente de novo.',
  offline: 'Sem conexão para confirmar a sessão. Confira a internet e tente de novo.',
  error: 'Não consegui usar a digital agora. Tente de novo.'
};

export function Unlock({ mode, onUnlocked, onUseEmail }: UnlockProps) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const started = useRef(false);

  const unlock = useCallback(async () => {
    setBusy(true);
    setMessage('');
    const result = mode === 'session' ? await unlockWithBiometric() : await confirmWithBiometric();
    setBusy(false);
    if (result === 'ok') { onUnlocked(); return; }
    if (result === 'invalidated') { onUseEmail(); return; }
    setMessage(MESSAGES[result] ?? '');
  }, [mode, onUnlocked, onUseEmail]);

  // Abre a janela da digital sozinho uma vez; depois, só pelo botão.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    unlock();
  }, [unlock]);

  return (
    <main className="login unlock">
      <section className="login-card" aria-labelledby="unlock-title">
        <img className="login-figure" src="/assets/alfredo.webp" alt="" width="569" height="560" />
        <span className="eyebrow">alfredos</span>
        <h1 id="unlock-title">{mode === 'session' ? 'Bem-vindo de volta.' : 'Os Alfredos estão bloqueados.'}</h1>
        <p>Use a sua digital para continuar.</p>
        {message && <p className="login-error" role="alert">{message}</p>}
        <button className="primary-btn unlock-btn" type="button" onClick={unlock} disabled={busy}>
          <Icon name="i-fingerprint" />{busy ? 'Aguardando a digital…' : 'Entrar com a digital'}
        </button>
        <button className="unlock-alt" type="button" onClick={onUseEmail}>Usar e-mail e senha</button>
      </section>
    </main>
  );
}
