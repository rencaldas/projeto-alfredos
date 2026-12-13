import { useEffect, useRef, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { isDemo, useBotRuns, useInbox, useRealtime, useSession } from './lib/data';
import { supabase } from './lib/supabase';
import { hideSplash, listenNative, syncStatusBar } from './lib/native';
import { botFromSlug, categoryFromSlug } from './lib/routes';
import { clearWidgets, pushWidgets, syncGithubOnce, useWidgetSync } from './lib/widgetSync';
import { startPush, unregisterPush } from './lib/push';
import type { Category } from './lib/model';
import { Shell } from './components/Shell';
import { Dashboard } from './components/Dashboard';
import { Inbox } from './components/Inbox';
import { Login } from './components/Login';
import { Settings } from './components/Settings';
import { Applications } from './components/Applications';
import { Profile } from './components/Profile';
import { Icon } from './components/ui';

type Theme = 'dark' | 'light';

function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'));
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#1b2636' : '#f4f7fc');
    try { localStorage.setItem('alfredos.theme', theme); } catch {}
    syncStatusBar(theme);
  }, [theme]);
  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))];
}

type Place = Category | 'settings' | 'applications' | 'profile';

function Screen({ category }: { category: Place | 'message' }) {
  const [theme, toggleTheme] = useTheme();
  const client = useQueryClient();
  const inbox = useInbox();
  const runs = useBotRuns();
  const { id } = useParams();
  const [search] = useSearchParams();
  const location = useLocation();

  const openId = category === 'message' && id ? decodeURIComponent(id) : null;
  const openMsg = openId ? inbox.messages.find((m) => m.id === openId) : undefined;
  const resolved: Place = category === 'message' ? (openMsg?.archived ? 'archived' : 'all') : category;
  const listBot = resolved === 'saved' || resolved === 'archived' ? botFromSlug(search.get('alfredo')) : null;
  const inboxReady = !inbox.isPending && !inbox.isError && !isDemo;
  useWidgetSync(inbox.messages, inboxReady);

  const signOut = async () => {
    clearWidgets();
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
  } else if (resolved === 'profile') {
    content = <Profile messages={inbox.messages} />;
  } else if (resolved === 'applications') {
    content = <Applications messages={inbox.messages} />;
  } else if (resolved === 'dashboard') {
    content = <Dashboard messages={inbox.messages} runs={runs.data ?? []} />;
  } else {
    content = (
      <Inbox key={location.pathname + location.search} category={resolved} bot={listBot} messages={inbox.messages}
        initialFilter={search.get('filtro') === 'nao-lidas' ? 'unread' : 'all'} initialOpen={openMsg ? openMsg.id : null} />
    );
  }

  return (
    <Shell category={resolved} activeBot={listBot} messages={inbox.messages}>
      {content}
    </Shell>
  );
}

function InboxRoute() {
  const { slug } = useParams();
  const category = categoryFromSlug(slug);
  return category ? <Screen category={category} /> : <Navigate to="/caixa" replace />;
}

function useNativeBridge() {
  const navigate = useNavigate();
  const location = useLocation();
  const nav = useRef(navigate);
  const path = useRef(location.pathname);
  nav.current = navigate;
  path.current = location.pathname;
  useEffect(() => listenNative({
    navigate: (to) => nav.current(to),
    back: () => {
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
  const userId = session?.user?.id;
  useEffect(() => { if (userId && !isDemo) startPush(); }, [userId]);
  if (session === undefined) return null;
  if (!session) return <Login />;
  return (
    <Routes>
      <Route path="/" element={<Screen category="dashboard" />} />
      <Route path="/caixa" element={<InboxRoute />} />
      <Route path="/caixa/:slug" element={<InboxRoute />} />
      <Route path="/m/:id" element={<Screen category="message" />} />
      <Route path="/ajustes" element={<Screen category="settings" />} />
      <Route path="/candidaturas" element={<Screen category="applications" />} />
      <Route path="/perfil" element={<Screen category="profile" />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
