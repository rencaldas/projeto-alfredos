import { useEffect, useRef, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { isDemo, useBotAccess, useBotRuns, useInbox, useRealtime, useSession, type BotAccess } from './lib/data';
import { supabase } from './lib/supabase';
import { clearPasswordStep, openAuthLink } from './lib/account';
import { hideSplash, listenNative, syncStatusBar } from './lib/native';
import { botFromSlug, categoryFromSlug } from './lib/routes';
import { clearWidgets, pushWidgets, syncGithub, useWidgetSync } from './lib/widgetSync';
import { startPush, unregisterPush } from './lib/push';
import { BOT_KEYS, type BotKey, type Category } from './lib/model';
import { Shell } from './components/Shell';
import { useNotifications } from './components/Notifications';
import { Dashboard } from './components/Dashboard';
import { Inbox } from './components/Inbox';
import { Login } from './components/Login';
import { NewPassword } from './components/Password';
import { Settings } from './components/Settings';
import { Applications } from './components/Applications';
import { Profile } from './components/Profile';
import { People } from './components/People';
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

type Place = Category | 'settings' | 'applications' | 'profile' | 'people';

function Screen({ category, access }: { category: Place | 'message'; access: BotAccess }) {
  const [theme, toggleTheme] = useTheme();
  const client = useQueryClient();
  const inbox = useInbox();
  const runs = useBotRuns(access.bots);
  const { id } = useParams();
  const [search] = useSearchParams();
  const location = useLocation();

  const openId = category === 'message' && id ? decodeURIComponent(id) : null;
  const openMsg = openId ? inbox.messages.find((m) => m.id === openId) : undefined;
  const resolved: Place = category === 'message' ? 'all' : category;
  const listBot = resolved === 'saved' ? botFromSlug(search.get('alfredo')) : null;
  const inboxReady = !inbox.isPending && !inbox.isError && !isDemo;
  const bell = useNotifications(inbox.messages, inbox.dataUpdatedAt);
  useWidgetSync(inbox.messages, access.bots, bell, inboxReady, inbox.dataUpdatedAt);

  const signOut = async () => {
    clearWidgets();
    await unregisterPush();
    await supabase.auth.signOut();
    client.clear();
  };

  let content;
  if (resolved === 'settings') {
    content = <Settings access={access} theme={theme} onToggleTheme={toggleTheme} onSignOut={isDemo ? undefined : signOut}
      onWidgetsChanged={() => { if (inboxReady) pushWidgets(inbox.messages, access.bots, bell); }} />;
  } else if (resolved === 'people') {
    content = <People />;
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
    content = <Dashboard messages={inbox.messages} runs={runs.data ?? []} allowedBots={access.bots} />;
  } else {
    content = (
      <Inbox key={location.pathname + location.search} category={resolved} bot={listBot} messages={inbox.messages}
        initialFilter={search.get('filtro') === 'nao-lidas' ? 'unread' : 'all'} initialOpen={openMsg ? openMsg.id : null} />
    );
  }

  return (
    <Shell category={resolved} activeBot={listBot} messages={inbox.messages} bell={bell} allowedBots={access.bots} isOwner={access.isOwner}>
      {content}
    </Shell>
  );
}

function InboxRoute({ access }: { access: BotAccess }) {
  const { slug } = useParams();
  const category = categoryFromSlug(slug);
  const bot = category && (BOT_KEYS as Category[]).includes(category) ? category as BotKey : null;
  if (bot && !access.bots.includes(bot)) return <Navigate to="/" replace />;
  return category ? <Screen category={category} access={access} /> : <Navigate to="/caixa" replace />;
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
  const [link, setLink] = useState<Awaited<ReturnType<typeof openAuthLink>>>(null);
  useEffect(() => { openAuthLink().then(setLink); }, []);
  const session = useSession();
  const access = useBotAccess(Boolean(session));
  useRealtime(Boolean(session) && !isDemo);
  useNativeBridge();
  useEffect(() => { if (session !== undefined) hideSplash(); }, [session]);
  const isOwner = access.data?.isOwner;
  useEffect(() => { if (isOwner !== undefined) syncGithub(isOwner); }, [isOwner]);
  const userId = session?.user?.id;
  useEffect(() => { if (userId && !isDemo) startPush(); }, [userId]);
  if (session === undefined) return null;
  if (!session) return <Login expiredLink={link === 'expired'} />;
  if (link === 'invite' || link === 'recovery') {
    return <NewPassword step={link} email={session.user?.email} onDone={() => setLink(null)}
      onCancel={() => { clearPasswordStep(); supabase.auth.signOut({ scope: 'local' }).finally(() => setLink(null)); }} />;
  }
  if (access.isPending) return null;
  if (access.isError || !access.data) {
    return (
      <main className="content" id="main">
        <div className="empty state-box" role="alert">
          <Icon name="i-close" /><h3>Não consegui carregar suas permissões</h3>
          <p>Confira a conexão e tente de novo.</p>
          <button className="primary-btn" type="button" onClick={() => access.refetch()}>Tentar de novo</button>
        </div>
      </main>
    );
  }
  const userAccess = access.data;
  return (
    <Routes>
      <Route path="/" element={<Screen category="dashboard" access={userAccess} />} />
      <Route path="/caixa" element={<InboxRoute access={userAccess} />} />
      <Route path="/caixa/:slug" element={<InboxRoute access={userAccess} />} />
      <Route path="/m/:id" element={<Screen category="message" access={userAccess} />} />
      <Route path="/ajustes" element={<Screen category="settings" access={userAccess} />} />
      <Route path="/candidaturas" element={userAccess.bots.includes('job')
        ? <Screen category="applications" access={userAccess} />
        : <Navigate to="/" replace />} />
      <Route path="/perfil" element={userAccess.isOwner
        ? <Screen category="profile" access={userAccess} />
        : <Navigate to="/" replace />} />
      <Route path="/pessoas" element={userAccess.isOwner
        ? <Screen category="people" access={userAccess} />
        : <Navigate to="/" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
