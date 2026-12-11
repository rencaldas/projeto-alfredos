// Moldura comum: barra superior, faixa dos Alfredos e navegação inferior (celular).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { BOT_KEYS, LABELS, TAGLINES, plural, unreadCount, type BotKey, type Category, type Msg } from '../lib/model';
import { isNative } from '../lib/native';
import { pathFor } from '../lib/routes';
import { Badge, Icon } from './ui';

interface ShellProps {
  category: Category;
  messages: Msg[];
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onSignOut?: () => void;
  host?: ReactNode;
  children: ReactNode;
}

export function Shell({ category, messages, theme, onToggleTheme, onSignOut, host, children }: ShellProps) {
  const navigate = useNavigate();
  const botRow = useRef<HTMLElement>(null);
  const [showBots, setShowBots] = useState(false);
  const isBot = (key: Category): key is BotKey => (BOT_KEYS as Category[]).includes(key);
  // Clicar no Alfredo já selecionado volta para todas as mensagens.
  const go = (key: Category) => {
    navigate(pathFor(isBot(key) && key === category ? 'all' : key));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const tabActive = (key: Category) => key === category || (key === 'all' && isBot(category));
  const hideRow = category === 'saved' || category === 'archived';
  // No app, nas listas, os Alfredos ficam embaixo, perto do polegar.
  const dock = isNative && category !== 'dashboard' && !hideRow;

  // Quando a faixa dos bots sai da tela (ou some), eles aparecem na barra superior.
  useEffect(() => {
    const el = botRow.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setShowBots(!entry.isIntersecting), { rootMargin: '-64px 0px 0px 0px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <a className="skip" href="#main">Pular para o conteúdo</a>
      <header className={`topbar${showBots && !dock ? ' show-bots' : ''}`} id="topbar">
        <div className="topbar-inner">
          <button className="brand" type="button" onClick={() => go('dashboard')} aria-label="alfredos, ir para o painel">
            <span className="brand-mark" aria-hidden="true"><img className="brand-logo" src="/icon.svg" alt="" /></span><span>alfredos</span>
          </button>
          <nav className="top-tabs" aria-label="Principal">
            <button className={`top-tab${tabActive('dashboard') ? ' active' : ''}`} type="button" aria-current={tabActive('dashboard') ? 'page' : undefined} onClick={() => go('dashboard')}>
              <Icon name="dashboard" />Painel
            </button>
            <button className={`top-tab${tabActive('all') ? ' active' : ''}`} type="button" aria-current={tabActive('all') ? 'page' : undefined} onClick={() => go('all')}>
              <Icon name="all" />Mensagens<span className="count">{unreadCount(messages)}</span>
            </button>
          </nav>
          <nav className="nav-bots" aria-label="Alfredos">
            {BOT_KEYS.map((key) => {
              const unread = unreadCount(messages, key);
              return (
                <button key={key} type="button" className={`nav-bot bot-${key}${category === key ? ' active' : ''}`} title={`Alfredo ${LABELS[key]}`} onClick={() => go(key)}>
                  <Badge bot={key} /><span className="nav-bot-name">{LABELS[key]}</span>
                  <span className="nav-bot-count" hidden={!unread}>{unread}</span>
                </button>
              );
            })}
          </nav>
          <div className="top-actions">
            <button className={`top-link${category === 'saved' ? ' active' : ''}`} type="button" aria-label="Salvos" title="Salvos" onClick={() => go('saved')}><Icon name="saved" /></button>
            <button className={`top-link${category === 'archived' ? ' active' : ''}`} type="button" aria-label="Arquivadas" title="Arquivadas" onClick={() => go('archived')}><Icon name="archived" /></button>
            <button className="icon-btn" type="button" onClick={onToggleTheme} aria-label={theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'}>
              <Icon name={theme === 'dark' ? 'i-sun' : 'i-moon'} />
            </button>
            {onSignOut && (
              <button className="top-link signout" type="button" aria-label="Sair" title="Sair" onClick={onSignOut}><Icon name="i-logout" /></button>
            )}
          </div>
        </div>
      </header>

      <main className={`content${dock ? ' has-dock' : ''}`} id="main">
        {host}
        <nav className="bot-row" ref={botRow} aria-label="Alfredos" hidden={hideRow || dock}>
          {BOT_KEYS.map((key) => {
            const pool = messages.filter((m) => !m.archived && m.bot === key);
            const unread = unreadCount(messages, key);
            return (
              <button key={key} type="button" className={`bot-tile bot-${key}${category === key ? ' active' : ''}`} aria-current={category === key ? 'page' : undefined} onClick={() => go(key)}>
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
          {BOT_KEYS.map((key) => {
            const unread = unreadCount(messages, key);
            return (
              <button key={key} type="button" className={`dock-bot bot-${key}${category === key ? ' active' : ''}`} aria-current={category === key ? 'page' : undefined} onClick={() => go(key)}>
                <Badge bot={key} /><span>{LABELS[key]}</span>
                <span className="dock-count" hidden={!unread}>{unread}</span>
              </button>
            );
          })}
        </nav>
      )}
      <nav className="bottom-nav" aria-label="Navegação">
        {(['dashboard', 'all', 'saved', 'archived'] as Category[]).map((key) => (
          <button key={key} type="button" className={tabActive(key) ? 'active' : ''} aria-current={tabActive(key) ? 'page' : undefined} onClick={() => go(key)}>
            <Icon name={key} /><span>{key === 'archived' ? 'Arquivo' : LABELS[key]}</span>
          </button>
        ))}
      </nav>
      </div>
    </>
  );
}
