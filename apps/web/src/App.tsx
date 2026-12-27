import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { isDemo, useBotAccess, useBotRuns, useInbox, useRealtime, useSession, type BotAccess } from './lib/data';
import { clearPasswordStep, openAuthLink, resumeRevoke, signOut } from './lib/account';
import { hideSplash, listenNative, syncStatusBar } from './lib/native';
import { PEOPLE_PATH, botFromSlug, categoryFromSlug } from './lib/routes';
import { ViewingProvider, createViewClient, useViewing, type Viewing } from './lib/assist';
import { loadPersonView, type Person } from './lib/people';
import { peopleError } from './lib/peopleRules';
import { allowWidgets, clearWidgets, pushWidgets, syncGithub, useWidgetSync } from './lib/widgetSync';
import { startPush, unregisterPush } from './lib/push';
import { hasStoredSession } from './lib/vault';
import { BOT_KEYS, type BotKey, type Category } from './lib/model';
import { AssistBar, AssistSettings } from './components/Assist';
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
import { Library } from './components/Library';
import { Coop } from './components/Coop';
import { Dlcs } from './components/Dlcs';
import { Tutor } from './components/Tutor';
import { Icon, OfflineBanner, Skeleton, useConfirm } from './components/ui';
import { clearSnapshots, offlineText, setOfflineUser, useOnline } from './lib/offline';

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

type Place = Category | 'settings' | 'applications' | 'profile' | 'people' | 'library' | 'coop' | 'dlc' | 'tutor';

type OnView = (person: Person) => void;

function Screen({ category, access, onView }: { category: Place | 'message'; access: BotAccess; onView?: OnView }) {
  const [theme, toggleTheme] = useTheme();
  const viewing = useViewing();
  const inbox = useInbox();
  const online = useOnline();
  const runs = useBotRuns(access.bots);
  const { id } = useParams();
  const [search] = useSearchParams();
  const location = useLocation();

  const openId = category === 'message' && id ? decodeURIComponent(id) : null;
  const openMsg = openId ? inbox.messages.find((m) => m.id === openId) : undefined;
  const resolved: Place = category === 'message' ? 'all' : category;
  const listBot = resolved === 'saved' ? botFromSlug(search.get('alfredo')) : null;
  // Os widgets são do celular de quem entrou: a conta que ele está só vendo não vai para lá.
  const inboxReady = !inbox.isPending && !inbox.isError && !isDemo && !viewing;
  const bell = useNotifications(inbox.messages, inbox.dataUpdatedAt);
  useWidgetSync(inbox.messages, access.bots, bell, inboxReady, inbox.dataUpdatedAt);

  let content;
  if (resolved === 'settings' && viewing) {
    content = <AssistSettings />;
  } else if (resolved === 'settings') {
    content = <Settings access={access} theme={theme} onToggleTheme={toggleTheme} onSignOut={isDemo ? undefined : () => signOut()}
      onWidgetsChanged={() => { if (inboxReady) pushWidgets(inbox.messages, access.bots, bell); }} />;
  } else if (resolved === 'people') {
    content = onView ? <People onView={onView} /> : null;
  } else if (resolved === 'tutor') {
    content = <Tutor />;
  } else if (inbox.isPending) {
    content = <Skeleton label="Buscando suas mensagens…" />;
  } else if (inbox.isError && !inbox.data) {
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
  } else if (resolved === 'library') {
    content = <Library messages={inbox.messages} />;
  } else if (resolved === 'coop') {
    content = <Coop />;
  } else if (resolved === 'dlc') {
    content = <Dlcs />;
  } else if (resolved === 'dashboard') {
    content = <Dashboard messages={inbox.messages} runs={runs.data ?? []} allowedBots={access.bots} tutor={access.tutor} />;
  } else {
    content = (
      <Inbox key={location.pathname + location.search} category={resolved} bot={listBot} messages={inbox.messages}
        initialFilter={search.get('filtro') === 'nao-lidas' ? 'unread' : 'all'} initialOpen={openMsg ? openMsg.id : null} />
    );
  }

  // Sem internet (ou com o servidor fora), a tela continua com a cópia do aparelho e avisa até quando ela vai.
  const stale = !viewing && !isDemo && Boolean(inbox.data) && (!online || inbox.isError);
  return (
    <Shell category={resolved} activeBot={listBot} messages={inbox.messages} bell={bell} allowedBots={access.bots} isOwner={access.isOwner} tutor={access.tutor}>
      {stale && <OfflineBanner text={online ? 'Não consegui atualizar agora. Mostrando a última cópia guardada; tento de novo sozinho.' : offlineText(inbox.dataUpdatedAt)} />}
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

function StateScreen({ title, text, onRetry, children }: { title: string; text: string; onRetry: () => void; children?: ReactNode }) {
  return (
    <>
      {children}
      <main className="content" id="main">
        <div className="empty state-box" role="alert">
          <Icon name="i-close" /><h3>{title}</h3>
          <p>{text}</p>
          <button className="primary-btn" type="button" onClick={onRetry}>Tentar de novo</button>
        </div>
      </main>
    </>
  );
}

function AppRoutes({ access, onView }: { access: BotAccess; onView?: OnView }) {
  const viewing = useViewing();
  return (
    <Routes>
      <Route path="/" element={<Screen category="dashboard" access={access} />} />
      <Route path="/caixa" element={<InboxRoute access={access} />} />
      <Route path="/caixa/:slug" element={<InboxRoute access={access} />} />
      <Route path="/m/:id" element={<Screen category="message" access={access} />} />
      <Route path="/ajustes" element={<Screen category="settings" access={access} />} />
      <Route path="/candidaturas" element={access.bots.includes('job')
        ? <Screen category="applications" access={access} />
        : <Navigate to="/" replace />} />
      <Route path="/biblioteca" element={access.bots.includes('game')
        ? <Screen category="library" access={access} />
        : <Navigate to="/" replace />} />
      <Route path="/jogar-com-amigos" element={access.bots.includes('game') && !viewing
        ? <Screen category="coop" access={access} />
        : <Navigate to="/" replace />} />
      <Route path="/dlcs" element={access.bots.includes('game') && !viewing
        ? <Screen category="dlc" access={access} />
        : <Navigate to="/" replace />} />
      {['/tutor', '/tutor/:jogo'].map((path) => (
        <Route key={path} path={path} element={access.tutor
          ? <Screen category="tutor" access={access} />
          : <Navigate to="/" replace />} />
      ))}
      <Route path="/perfil" element={access.isOwner
        ? <Screen category="profile" access={access} />
        : <Navigate to="/" replace />} />
      <Route path="/pessoas" element={access.isOwner
        ? <Screen category="people" access={access} onView={onView} />
        // Voltar para Pessoas sai da visualização (useAssist): redirecionar aqui levaria ao Início.
        : viewing ? null : <Navigate to="/" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

/** O app inteiro com os dados da pessoa, montado dentro do cache e do contexto dela. */
function ViewedApp() {
  const access = useBotAccess(true);
  const viewing = useViewing();
  const bar = <header className="topbar"><AssistBar /></header>;
  if (access.isPending) return <>{bar}<main className="content" id="main"><Skeleton label={`Abrindo a conta de ${viewing?.name ?? 'outra pessoa'}…`} /></main></>;
  if (access.isError) return <StateScreen title="Não consegui abrir a conta da pessoa" text={peopleError(access.error)} onRetry={() => access.refetch()}>{bar}</StateScreen>;
  return <AppRoutes access={access.data} />;
}

/** Entra e sai da visualização de outra conta. Voltar para Pessoas também sai. */
function useAssist(userId: string | undefined) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [current, setCurrent] = useState<{ viewing: Viewing; client: ReturnType<typeof createViewClient> } | null>(null);
  const leave = () => setCurrent(null);
  useEffect(leave, [userId]);
  useEffect(() => { if (pathname === PEOPLE_PATH) leave(); }, [pathname]);
  const enter = (person: Person) => {
    setCurrent({
      client: createViewClient(),
      viewing: { id: person.id, name: person.name || person.email, load: () => loadPersonView(person.id), exit: () => { leave(); navigate(PEOPLE_PATH); } }
    });
    navigate('/');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };
  return { current, enter, leave };
}

function useNativeBridge(onDeepLink: () => void) {
  const navigate = useNavigate();
  const location = useLocation();
  const nav = useRef(navigate);
  const path = useRef(location.pathname);
  const deepLink = useRef(onDeepLink);
  nav.current = navigate;
  deepLink.current = onDeepLink;
  path.current = location.pathname;
  useEffect(() => listenNative({
    // O toque num aviso ou widget é sempre da conta de quem entrou.
    navigate: (to) => { deepLink.current(); nav.current(to); },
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
  const confirm = useConfirm();
  // Precisa vir antes do useSession, que também chama openAuthLink e não sabe perguntar.
  useEffect(() => {
    openAuthLink((email) => confirm({
      title: 'Abrir o link e trocar de conta?',
      message: `${email ? `Você está como ${email}. ` : ''}O link entra na conta para a qual ele foi criado. Só continue se foi você quem pediu ou se conhece quem mandou.`,
      confirmLabel: 'Trocar de conta',
      cancelLabel: 'Ficar nesta'
    })).then(setLink);
  }, [confirm]);
  const session = useSession();
  setOfflineUser(isDemo ? null : session?.user?.id);
  const access = useBotAccess(Boolean(session));
  useRealtime(Boolean(session) && !isDemo);
  const userId = session?.user?.id;
  const assist = useAssist(userId);
  useNativeBridge(assist.leave);
  useEffect(() => { if (session !== undefined) hideSplash(); }, [session]);
  const isOwner = access.data?.isOwner;
  useEffect(() => { if (isOwner !== undefined) syncGithub(isOwner); }, [isOwner]);
  const choosingPassword = link === 'invite' || link === 'recovery';
  const signedOut = session === null;
  useEffect(() => {
    if (isDemo) return;
    if (signedOut) {
      if (hasStoredSession()) return;
      // Vale para qualquer saída, inclusive a sessão que venceu ou foi encerrada em outro aparelho.
      clearSnapshots();
      clearWidgets();
      unregisterPush();
      return;
    }
    if (!userId || choosingPassword) return;
    allowWidgets();
    resumeRevoke(userId).then(startPush);
  }, [userId, signedOut, choosingPassword]);
  if (session === undefined) return null;
  if (!session) return <Login expiredLink={link === 'expired'} />;
  if (choosingPassword) {
    return <NewPassword step={link} email={session.user?.email} onDone={() => setLink(null)}
      onCancel={() => { clearPasswordStep(); signOut('local').finally(() => setLink(null)); }} />;
  }
  if (access.isPending) return null;
  if (!access.data) {
    return <StateScreen title="Não consegui carregar suas permissões" text="Confira a conexão e tente de novo." onRetry={() => access.refetch()} />;
  }
  if (assist.current && access.data.isOwner) {
    const { viewing, client } = assist.current;
    return (
      <QueryClientProvider key={viewing.id} client={client}>
        <ViewingProvider value={viewing}><ViewedApp /></ViewingProvider>
      </QueryClientProvider>
    );
  }
  return <AppRoutes access={access.data} onView={assist.enter} />;
}
