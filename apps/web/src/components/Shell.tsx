// Moldura comum: barra superior, faixa dos Alfredos e navegação inferior (celular).
import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { BOT_KEYS, LABELS, TAGLINES, plural, unreadCount, type BotKey, type Category, type Msg } from '../lib/model';
import { isNative, tapFeedback } from '../lib/native';
import { PULL_AT, usePullToRefresh } from '../lib/pull';
import { listPath, pathFor } from '../lib/routes';
import { takeEnter, usePageSwipe } from '../lib/swipeNav';
import { Badge, Icon } from './ui';

interface ShellProps {
  category: Category | 'settings';
  /** Alfredo usado como filtro dentro de Salvos ou Arquivo. */
  activeBot?: BotKey | null;
  messages: Msg[];
  host?: ReactNode;
  children: ReactNode;
}

const TABS: Category[] = ['dashboard', 'all', 'saved', 'archived'];
const isBot = (key: string): key is BotKey => (BOT_KEYS as string[]).includes(key);

export function Shell({ category, activeBot = null, messages, host, children }: ShellProps) {
  const navigate = useNavigate();
  const inList = category === 'saved' || category === 'archived';
  // Os Alfredos só aparecem onde filtram alguma coisa: Mensagens, Salvos e Arquivo.
  const showBots = category === 'all' || inList || isBot(category);
  const currentBot = isBot(category) ? category : inList ? activeBot : null;

  const top = () => window.scrollTo({ top: 0, behavior: 'smooth' });
  const go = (key: Category) => { navigate(pathFor(key)); top(); };
  // Tocar no Alfredo já escolhido tira o filtro. Em Salvos e Arquivo, o Alfredo filtra a lista sem sair dela.
  const showBot = (bot: BotKey | null) => {
    if (inList) navigate(listPath(category as 'saved' | 'archived', bot), { replace: true });
    else navigate(pathFor(bot ?? 'all'));
    top();
  };
  const pickBot = (bot: BotKey) => showBot(bot === currentBot ? null : bot);
  const tabActive = (key: Category) => key === category || (key === 'all' && isBot(category));
  // No app, os Alfredos ficam embaixo, perto do polegar; na web, na barra de cima.
  const dock = isNative && showBots;
  const client = useQueryClient();
  const { pull, busy } = usePullToRefresh(async () => {
    tapFeedback();
    await Promise.all([client.refetchQueries({ queryKey: ['inbox'] }), client.refetchQueries({ queryKey: ['bot_runs'] })]);
  });

  // Arrastar o dedo para o lado na própria tela troca de seção, na ordem da barra de baixo.
  const main = useRef<HTMLElement>(null);
  usePageSwipe(main, TABS.findIndex(tabActive), TABS.length, (index) => { tapFeedback(); go(TABS[index]); });
  // A seção nova entra pelo lado de onde o dedo a trouxe.
  useLayoutEffect(() => {
    const enter = takeEnter();
    const el = main.current;
    if (!enter || !el) return;
    el.classList.remove('enter-from-right', 'enter-from-left');
    void el.offsetWidth;
    el.classList.add(`enter-${enter}`);
    const t = window.setTimeout(() => el.classList.remove(`enter-${enter}`), 320);
    return () => window.clearTimeout(t);
  }, [category]);

  return (
    <>
      <a className="skip" href="#main">Pular para o conteúdo</a>
      <div className={`pull-refresh${busy ? ' busy' : ''}${pull >= PULL_AT ? ' ready' : ''}`} hidden={!pull && !busy} aria-hidden={!busy}
        role="status" aria-label={busy ? 'Atualizando mensagens' : undefined} style={{ '--pull': `${pull}px` } as CSSProperties}>
        <span className="pull-spinner" />
      </div>
      {/* Na web, os quatro Alfredos ficam sempre na barra de cima, com ícone e nome. */}
      <header className={`topbar${isNative ? '' : ' show-bots'}`} id="topbar">
        <div className="topbar-inner">
          <button className="brand" type="button" onClick={() => go('dashboard')} aria-label="alfredos, ir para o painel">
            <svg className="brand-logo" aria-hidden="true"><use href="#logo-alfredos" /></svg><span>alfredos</span>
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
                <button key={key} type="button" className={`nav-bot bot-${key}${currentBot === key ? ' active' : ''}`} title={`Alfredo ${LABELS[key]}`} onClick={() => pickBot(key)}>
                  <Badge bot={key} /><span className="nav-bot-name">{LABELS[key]}</span>
                  <span className="nav-bot-count" hidden={!unread}>{unread}</span>
                </button>
              );
            })}
          </nav>
          <div className="top-actions">
            <button className={`top-link${category === 'saved' ? ' active' : ''}`} type="button" aria-label="Salvos" title="Salvos" onClick={() => go('saved')}><Icon name="saved" /></button>
            <button className={`top-link${category === 'archived' ? ' active' : ''}`} type="button" aria-label="Arquivadas" title="Arquivadas" onClick={() => go('archived')}><Icon name="archived" /></button>
            <button className={`top-link settings-link${category === 'settings' ? ' active' : ''}`} type="button" aria-label="Ajustes" title="Ajustes"
              aria-current={category === 'settings' ? 'page' : undefined} onClick={() => navigate('/ajustes')}><Icon name="i-settings" /></button>
          </div>
        </div>
      </header>

      <main ref={main} className={`content${dock ? ' has-dock' : ''}`} id="main">
        {host}
        <nav className="bot-row" aria-label="Alfredos" hidden={!showBots || isNative}>
          {BOT_KEYS.map((key) => {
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
          {BOT_KEYS.map((key) => {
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
        {TABS.map((key) => (
          <button key={key} type="button" className={tabActive(key) ? 'active' : ''} aria-current={tabActive(key) ? 'page' : undefined} onClick={() => go(key)}>
            <Icon name={key} /><span>{key === 'archived' ? 'Arquivo' : LABELS[key]}</span>
          </button>
        ))}
      </nav>
      </div>
    </>
  );
}
