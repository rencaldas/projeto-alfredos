import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { BOT_KEYS, LABELS, TAGLINES, plural, unreadCount, type BotKey, type Category, type Msg } from '../lib/model';
import { appLayout, isNative, tapFeedback } from '../lib/native';
import { PULL_AT, usePullToRefresh } from '../lib/pull';
import { useProfile } from '../lib/profileData';
import { LIBRARY_PATH, PEOPLE_PATH, PROFILE_PATH, TUTOR_PATH, listPath, pathFor } from '../lib/routes';
import { useViewing } from '../lib/assist';
import { enterPage, usePageSwipe } from '../lib/swipeNav';
import { AssistBar } from './Assist';
import { Avatar } from './Avatar';
import { BellIcon, NotificationsPanel, bellLabel, type Notifications } from './Notifications';
import { Badge, Icon } from './ui';

interface ShellProps {
  category: Category | 'settings' | 'applications' | 'profile' | 'people' | 'library' | 'coop' | 'dlc' | 'tutor';
  activeBot?: BotKey | null;
  messages: Msg[];
  bell: Notifications;
  allowedBots: BotKey[];
  isOwner: boolean;
  tutor: boolean;
  children: ReactNode;
}

type Tab = Category | 'profile';
const TABS: Tab[] = ['dashboard', 'all', 'profile'];
const tabPath = (key: Tab) => (key === 'profile' ? PROFILE_PATH : pathFor(key));
const tabLabel = (key: Tab) => (key === 'profile' ? 'Perfil' : LABELS[key]);
const isBot = (key: string): key is BotKey => (BOT_KEYS as string[]).includes(key);

export function Shell({ category, activeBot = null, messages, bell, allowedBots, isOwner, tutor, children }: ShellProps) {
  const navigate = useNavigate();
  const viewing = useViewing();
  const tabs = isOwner ? TABS : TABS.filter((tab) => tab !== 'profile');
  const hasLibrary = allowedBots.includes('game');
  const libraryLabel = viewing ? 'Biblioteca da pessoa' : 'Minha biblioteca';
  const inList = category === 'saved';
  const showBots = category === 'all' || inList || isBot(category);
  const currentBot = isBot(category) ? category : inList ? activeBot : null;

  const top = () => window.scrollTo({ top: 0, behavior: 'smooth' });
  const go = (key: Tab) => { navigate(tabPath(key)); top(); };
  const showBot = (bot: BotKey | null) => {
    if (inList) navigate(listPath(bot), { replace: true });
    else navigate(pathFor(bot ?? 'all'));
    top();
  };
  const pickBot = (bot: BotKey) => showBot(bot === currentBot ? null : bot);
  const tabActive = (key: Tab) => key === category || (key === 'all' && isBot(category));
  const dock = appLayout && showBots;
  const me = useProfile(isOwner).data;
  const photo = <Avatar src={me?.github?.data.avatar} name="" className="nav-avatar" fallback={<Icon name="profile" />} />;
  const tabButton = (key: Tab) => (
    <button key={key} type="button" className={tabActive(key) ? 'active' : ''} aria-current={tabActive(key) ? 'page' : undefined} onClick={() => go(key)}>
      {key === 'profile' ? photo : <Icon name={key} />}<span>{tabLabel(key)}</span>
    </button>
  );
  const client = useQueryClient();
  const { pull, busy } = usePullToRefresh(async () => {
    tapFeedback();
    await Promise.all([client.refetchQueries({ queryKey: ['inbox'] }), client.refetchQueries({ queryKey: ['bot_runs'] })]);
  });

  const main = useRef<HTMLElement>(null);
  usePageSwipe(main, tabs.findIndex(tabActive), tabs.length, (index) => {
    tapFeedback();
    navigate(tabPath(tabs[index]));
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  useLayoutEffect(() => (main.current ? enterPage(main.current) : undefined), [category]);

  return (
    <>
      <a className="skip" href="#main">Pular para o conteúdo</a>
      <div className={`pull-refresh${busy ? ' busy' : ''}${pull >= PULL_AT ? ' ready' : ''}`} hidden={!pull && !busy} aria-hidden={!busy}
        role="status" aria-label={busy ? 'Atualizando mensagens' : undefined} style={{ '--pull': `${pull}px` } as CSSProperties}>
        <span className="pull-spinner" />
      </div>
      <header className={`topbar${isNative ? '' : ' show-bots'}`} id="topbar">
        <AssistBar />
        <div className="topbar-inner">
          <button className="brand" type="button" onClick={() => go('dashboard')} aria-label="alfredos, ir para o início">
            <svg className="brand-logo" aria-hidden="true"><use href="#logo-alfredos" /></svg><span>alfredos</span>
          </button>
          <nav className="top-tabs" aria-label="Principal">
            <button className={`top-tab${tabActive('dashboard') ? ' active' : ''}`} type="button" aria-current={tabActive('dashboard') ? 'page' : undefined} onClick={() => go('dashboard')}>
              <Icon name="dashboard" />Início
            </button>
            <button className={`top-tab${tabActive('all') ? ' active' : ''}`} type="button" aria-current={tabActive('all') ? 'page' : undefined} onClick={() => go('all')}>
              <Icon name="all" />Mensagens<span className="count">{unreadCount(messages)}</span>
            </button>
          </nav>
          <nav className="nav-bots" aria-label="Alfredos">
            {allowedBots.map((key) => {
              const unread = unreadCount(messages, key);
              return (
                <button key={key} type="button" className={`nav-bot bot-${key}${currentBot === key ? ' active' : ''}`} title={`Alfredo ${LABELS[key]}`} onClick={() => pickBot(key)}>
                  <Badge bot={key} /><span className="nav-bot-name">{LABELS[key]}</span>
                  <span className="nav-bot-count" hidden={!unread}>{unread}</span>
                </button>
              );
            })}
          </nav>
          <div className="top-actions">
            <button className={`top-link${bell.open ? ' active' : ''}`} type="button" aria-label={bellLabel(bell.count)} title="Notificações" aria-haspopup="dialog" onClick={bell.show}><BellIcon count={bell.count} /></button>
            {hasLibrary && (
              <button className={`top-link settings-link top-library${category === 'library' ? ' active' : ''}`} type="button" aria-label={libraryLabel} title={libraryLabel}
                aria-current={category === 'library' ? 'page' : undefined} onClick={() => { navigate(LIBRARY_PATH); top(); }}><Icon name="library" /></button>
            )}
            {tutor && (
              <button className={`top-link settings-link${category === 'tutor' ? ' active' : ''}`} type="button" aria-label="Alfredo Tutor" title="Alfredo Tutor"
                aria-current={category === 'tutor' ? 'page' : undefined} onClick={() => { navigate(TUTOR_PATH); top(); }}><Icon name="b-tutor" /></button>
            )}
            {isOwner && (
              <button className={`top-link settings-link${category === 'people' ? ' active' : ''}`} type="button" aria-label="Pessoas" title="Pessoas"
                aria-current={category === 'people' ? 'page' : undefined} onClick={() => navigate(PEOPLE_PATH)}><Icon name="i-users" /></button>
            )}
            <button className={`top-link settings-link${category === 'settings' ? ' active' : ''}`} type="button" aria-label="Ajustes" title="Ajustes"
              aria-current={category === 'settings' ? 'page' : undefined} onClick={() => navigate('/ajustes')}><Icon name="i-settings" /></button>
            {isOwner && (
              <button className={`top-link top-profile${tabActive('profile') ? ' active' : ''}`} type="button" aria-label="Perfil" title="Perfil" aria-current={tabActive('profile') ? 'page' : undefined} onClick={() => go('profile')}>
                {photo}
              </button>
            )}
          </div>
        </div>
      </header>

      <main ref={main} className={`content${dock ? ' has-dock' : ''}`} id="main">
        <nav className="bot-row" aria-label="Alfredos" hidden={!showBots || appLayout}>
          {allowedBots.map((key) => {
            const pool = messages.filter((m) => !m.archived && m.bot === key);
            const unread = unreadCount(messages, key);
            return (
              <button key={key} type="button" className={`bot-tile bot-${key}${currentBot === key ? ' active' : ''}`} aria-current={currentBot === key ? 'page' : undefined} onClick={() => pickBot(key)}>
                <span className="bot-tile-art" aria-hidden="true"><svg><use href={`#b-${key}`} /></svg></span>
                <Badge bot={key} />
                <span className="bot-tile-copy">
                  <span className="who">Alfredo</span>
                  <strong>{LABELS[key]}</strong>
                  <em>{TAGLINES[key]}</em>
                  <small>{unread ? plural(unread, 'nova', 'novas') : 'Tudo lido'} · {pool.length} no total</small>
                </span>
                <span className="bot-tile-count" hidden={!unread}>{unread}</span>
              </button>
            );
          })}
        </nav>
        {children}
      </main>

      <div className="bottom-stack">
      {dock && (
        <nav className="bot-dock" aria-label="Alfredos">
          {allowedBots.map((key) => {
            const unread = unreadCount(messages, key);
            return (
              <button key={key} type="button" className={`dock-bot bot-${key}${currentBot === key ? ' active' : ''}`} aria-current={currentBot === key ? 'page' : undefined} onClick={() => pickBot(key)}>
                <Badge bot={key} /><span>{LABELS[key]}</span>
                <span className="dock-count" hidden={!unread}>{unread}</span>
              </button>
            );
          })}
        </nav>
      )}
      <nav className="bottom-nav" aria-label="Navegação">
        {tabs.filter((key) => key !== 'profile').map(tabButton)}
        <button type="button" className={bell.open ? 'active' : ''} aria-label={bellLabel(bell.count)} aria-haspopup="dialog" onClick={bell.show}>
          <BellIcon count={bell.count} /><span>Notificações</span>
        </button>
        {tabs.filter((key) => key === 'profile').map(tabButton)}
      </nav>
      </div>
      <NotificationsPanel {...bell} bots={allowedBots} />
    </>
  );
}
