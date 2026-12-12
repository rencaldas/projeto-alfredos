import { useEffect, useRef, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { isDemo, useBotRuns, useInbox, useRealtime, useSession } from './lib/data';
import { supabase } from './lib/supabase';
import { hideSplash, isNative, listenNative, onAppResume, syncStatusBar } from './lib/native';
import { vaultHasSession } from './lib/biometric';
import { Alfredos, biometricEnabled } from './lib/vault';
import { categoryFromSlug } from './lib/routes';
import { clearWidgets, pushWidgets, syncGithubOnce, useWidgetSync } from './lib/widgetSync';
import type { Category } from './lib/model';
import { Shell } from './components/Shell';
import { Dashboard, Host } from './components/Dashboard';
import { Inbox } from './components/Inbox';
import { Login } from './components/Login';
import { Settings } from './components/Settings';
import { Unlock } from './components/Unlock';
import { Icon } from './components/ui';

type Theme = 'dark' | 'light';

function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'));
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#1b2636' : '#f4f7fc');
    try { localStorage.setItem('alfredos.theme', theme); } catch { /* modo privado */ }
    syncStatusBar(theme);
  }, [theme]);
  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))];
}

function Screen({ category }: { category: Category | 'message' | 'settings' }) {
  const [theme, toggleTheme] = useTheme();
  const client = useQueryClient();
  const inbox = useInbox();
  const runs = useBotRuns();
  const { id } = useParams();
  const [search] = useSearchParams();
  const location = useLocation();

  const openId = category === 'message' && id ? decodeURIComponent(id) : null;
  const openMsg = openId ? inbox.messages.find((m) => m.id === openId) : undefined;
  const resolved: Category | 'settings' = category === 'message' ? (openMsg?.archived ? 'archived' : 'all') : category;
  const inboxReady = !inbox.isPending && !inbox.isError && !isDemo;
  useWidgetSync(inbox.messages, inboxReady);

  const signOut = async () => {
    clearWidgets();
    await supabase.auth.signOut();
    client.clear();
  };

  let content;
  if (resolved === 'settings') {
    content = <Settings theme={theme} onToggleTheme={toggleTheme} onSignOut={isDemo ? undefined : signOut}
      onWidgetsChanged={() => { if (inboxReady) pushWidgets(inbox.messages); }} />;
  } else if (inbox.isPending) {
    content = <div className="empty state-box"><h3>Buscando suas mensagens…</h3></div>;
  } else if (inbox.isError) {
    content = (
      <div className="empty state-box">
        <Icon name="i-close" /><h3>Não consegui carregar as mensagens</h3>
        <p>Confira a conexão e tente de novo.</p>
        <button className="primary-btn" type="button" onClick={() => inbox.refetch()}>Tentar de novo</button>
      </div>
    );
  } else if (resolved === 'dashboard') {
    content = <Dashboard messages={inbox.messages} runs={runs.data ?? []} />;
  } else {
    content = (
      <Inbox key={location.pathname + location.search} category={resolved} messages={inbox.messages}
        initialFilter={search.get('filtro') === 'nao-lidas' ? 'unread' : 'all'} initialOpen={openMsg ? openMsg.id : null} />
    );
  }

  return (
    <Shell category={resolved} messages={inbox.messages} theme={theme} onToggleTheme={toggleTheme}
      onSignOut={isDemo ? undefined : signOut} host={resolved === 'dashboard' && !isNative && !inbox.isPending && !inbox.isError ? <Host messages={inbox.messages} /> : undefined}>
      {content}
    </Shell>
  );
}

function InboxRoute() {
  const { slug } = useParams();
  const category = categoryFromSlug(slug);
  return category ? <Screen category={category} /> : <Navigate to="/caixa" replace />;
}

/** Botão voltar e links alfredos:// no app Android. */
function useNativeBridge() {
  const navigate = useNavigate();
  const location = useLocation();
  // Refs: os ouvintes nativos são registrados uma vez e leem sempre a rota atual.
  const nav = useRef(navigate);
  const path = useRef(location.pathname);
  nav.current = navigate;
  path.current = location.pathname;
  useEffect(() => listenNative({
    navigate: (to) => nav.current(to),
    back: () => {
      // Primeiro fecha o cartão aberto, como o Esc no PC.
      const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
      if (dialog) {
        dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
        return true;
      }
      if (document.querySelector('.showcase.open')) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        return true;
      }
      if (path.current === '/') return false;
      if ((window.history.state?.idx ?? 0) > 0) nav.current(-1);
      else nav.current('/', { replace: true });
      return true;
    }
  }), []);
}

/** Depois deste tempo em segundo plano, o app pede a digital de novo. */
const RELOCK_AFTER_MS = 5 * 60_000;

/** Com a digital ativada, o app abre travado e trava de novo depois de um tempo fora. */
function useBiometricGate() {
  const [gate, setGate] = useState<'checking' | 'locked' | 'open'>(() => (isNative && biometricEnabled() ? 'checking' : 'open'));
  const [relock, setRelock] = useState(false);
  useEffect(() => {
    if (gate === 'checking') vaultHasSession().then((has) => setGate(has ? 'locked' : 'open'));
  }, [gate]);
  useEffect(() => onAppResume((away) => { if (biometricEnabled() && away >= RELOCK_AFTER_MS) setRelock(true); }), []);
  return { gate, setGate, relock, setRelock };
}

export function App() {
  const session = useSession();
  const client = useQueryClient();
  const { gate, setGate, relock, setRelock } = useBiometricGate();
  useRealtime(Boolean(session) && !isDemo);
  useNativeBridge();
  useEffect(() => { if (session !== undefined && gate !== 'checking') hideSplash(); }, [session, gate]);
  useEffect(() => { syncGithubOnce(); }, []);
  if (session === undefined || gate === 'checking') return null;
  if (!session && gate === 'locked') {
    return <Unlock mode="session" onUnlocked={() => setGate('open')} onUseEmail={() => { Alfredos.vaultClear().catch(() => {}); setGate('open'); }} />;
  }
  if (!session) return <Login />;
  return (
    <>
    {relock && (
      <div className="lock-overlay">
        <Unlock mode="confirm" onUnlocked={() => setRelock(false)}
          onUseEmail={async () => { setRelock(false); clearWidgets(); await supabase.auth.signOut(); client.clear(); }} />
      </div>
    )}
    <Routes>
      <Route path="/" element={<Screen category="dashboard" />} />
      <Route path="/caixa" element={<InboxRoute />} />
      <Route path="/caixa/:slug" element={<InboxRoute />} />
      <Route path="/m/:id" element={<Screen category="message" />} />
      <Route path="/ajustes" element={<Screen category="settings" />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  );
}
