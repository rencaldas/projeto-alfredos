import { useEffect, useRef, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { isDemo, useBotRuns, useInbox, useRealtime, useSession } from './lib/data';
import { supabase } from './lib/supabase';
import { hideSplash, isNative, listenNative, syncStatusBar } from './lib/native';
import { botFromSlug, categoryFromSlug } from './lib/routes';
import { clearWidgets, pushWidgets, syncGithubOnce, useWidgetSync } from './lib/widgetSync';
import { startPush, unregisterPush } from './lib/push';
import type { Category } from './lib/model';
import { Shell } from './components/Shell';
import { Dashboard, Host } from './components/Dashboard';
import { Inbox } from './components/Inbox';
import { Login } from './components/Login';
import { Settings } from './components/Settings';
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
  const listBot = resolved === 'saved' || resolved === 'archived' ? botFromSlug(search.get('alfredo')) : null;
  const inboxReady = !inbox.isPending && !inbox.isError && !isDemo;
  useWidgetSync(inbox.messages, inboxReady);

  const signOut = async () => {
    clearWidgets();
    // Antes de sair, enquanto ainda há sessão: este celular para de receber avisos da conta.
    await unregisterPush();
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
      <Inbox key={location.pathname + location.search} category={resolved} bot={listBot} messages={inbox.messages}
        initialFilter={search.get('filtro') === 'nao-lidas' ? 'unread' : 'all'} initialOpen={openMsg ? openMsg.id : null} />
    );
  }

  return (
    <Shell category={resolved} activeBot={listBot} messages={inbox.messages} host={resolved === 'dashboard' && !isNative && !inbox.isPending && !inbox.isError ? <Host messages={inbox.messages} /> : undefined}>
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

export function App() {
  const session = useSession();
  useRealtime(Boolean(session) && !isDemo);
  useNativeBridge();
  useEffect(() => { if (session !== undefined) hideSplash(); }, [session]);
  useEffect(() => { syncGithubOnce(); }, []);
  // Com login no app: registra o aparelho para o push (na primeira vez, pede a permissão).
  // Na demonstração a sessão é um objeto vazio, sem usuário.
  const userId = session?.user?.id;
  useEffect(() => { if (userId && !isDemo) startPush(); }, [userId]);
  if (session === undefined) return null;
  // A sessão fica salva: o login só aparece quando ela cai, e aí a digital entra no lugar da senha.
  if (!session) return <Login />;
  return (
    <Routes>
      <Route path="/" element={<Screen category="dashboard" />} />
      <Route path="/caixa" element={<InboxRoute />} />
      <Route path="/caixa/:slug" element={<InboxRoute />} />
      <Route path="/m/:id" element={<Screen category="message" />} />
      <Route path="/ajustes" element={<Screen category="settings" />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
