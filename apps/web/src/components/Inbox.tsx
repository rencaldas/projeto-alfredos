import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  LABELS, canVote, gamePromotionShelves, isFreeGame, isWishlist, plural, shelves, visibleMessages,
  type BotKey, type Category, type Msg, type StateField, type ViewFilter
} from '../lib/model';
import { Link } from 'react-router';
import { useSetState } from '../lib/data';
import { APPLICATIONS_PATH, COOP_PATH, DLC_PATH, LIBRARY_PATH } from '../lib/routes';
import { useViewing } from '../lib/assist';
import { useViewOnly } from './Assist';
import { DashEmpty, Icon, TileContent, useToast } from './ui';
import { Carousel, revealInCarousel } from './Carousel';
import { Detail } from './Detail';
import { ClaimButton } from './Games';
import { CoopShelves } from './Coop';
import { DlcShelf } from './Dlcs';
import { VotePill, VoteReasonPanel, useVote, type VoteHandler } from './Vote';
import { swipeEntering } from '../lib/swipeNav';

interface InboxProps {
  category: Category;
  bot?: BotKey | null;
  messages: Msg[];
  initialFilter?: ViewFilter['filter'];
  initialOpen?: string | null;
}

const TOAST_TEXT: Record<StateField, [string, string]> = {
  read: ['Marcada como lida', 'Marcada como não lida'],
  saved: ['Salva para mais tarde', 'Tirada de Mais tarde']
};

const pageTop = (el: HTMLElement | null) => { let y = 0; for (let node = el; node; node = node.offsetParent as HTMLElement | null) y += node.offsetTop; return y; };

export function Inbox({ category, bot = null, messages, initialFilter = 'all', initialOpen = null }: InboxProps) {
  const toast = useToast();
  const setState = useSetState();
  const sendVote = useVote();
  const viewing = useViewing();
  const viewOnly = useViewOnly();
  const [asking, setAsking] = useState<string | null>(null);
  const [filter, setFilter] = useState<ViewFilter['filter']>(initialFilter);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<ViewFilter['sort']>('newest');
  const [selectMode, setSelectMode] = useState(false);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(initialOpen);
  const [snapId, setSnapId] = useState<string | null>(null);
  const [opened, setOpened] = useState<Set<string>>(new Set(initialOpen ? [initialOpen] : []));
  const [pinned, setPinned] = useState<Set<string>>(new Set(initialOpen ? [initialOpen] : []));
  const [animate, setAnimate] = useState(() => !swipeEntering());
  const spacer = useRef<HTMLDivElement>(null);
  const anchor = useRef<{ id: string; top: number } | null>(null);

  const visible = useMemo(() => visibleMessages(messages, { category, bot, filter, query, sort, pinned }), [messages, category, bot, filter, query, sort, pinned]);
  const splitGames = category === 'game' || category === 'all';
  const { wishlist, free, fresh, seen, ended } = shelves(visible, pinned, { splitWishlist: splitGames, splitFree: splitGames });
  const freshPromotions = fresh.filter((m) => m.kind === 'game' && m.p.offer === 'discount');
  const priceShelves = gamePromotionShelves(freshPromotions);
  const popularPromotions = [...freshPromotions]
    .sort((a, b) => Number(b.p.reviews ?? 0) - Number(a.p.reviews ?? 0) || Number(b.p.rating ?? 0) - Number(a.p.rating ?? 0))
    .slice(0, 8);
  const historicalLowPromotions = freshPromotions.filter((m) => m.p.historical_low === true);
  // Na tela do Gamer, sem busca nem filtro, as vitrines de jogos aparecem mesmo vazias e dizem que não há nada.
  const showEmptyGames = category === 'game' && filter === 'all' && !query.trim();
  const byId = (id: string) => messages.find((m) => m.id === id);

  useEffect(() => { const t = window.setTimeout(() => setAnimate(false), 900); return () => window.clearTimeout(t); }, []);

  const resetSpacer = () => { if (spacer.current) spacer.current.style.height = '0px'; };

  const fitCard = useCallback((id: string, behavior: ScrollBehavior = 'smooth') => {
    const go = (how: ScrollBehavior, exact: boolean) => {
      const card = document.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"]`);
      const pad = spacer.current;
      if (!card || !pad) return;
      const topbar = document.getElementById('topbar')?.offsetHeight ?? 0;
      const top = Math.max(0, pageTop(card) - topbar - 14);
      const pageWithoutSpacer = document.documentElement.scrollHeight - pad.offsetHeight;
      pad.style.height = `${exact ? Math.max(0, top + window.innerHeight - pageWithoutSpacer) : window.innerHeight}px`;
      if (Math.abs(window.scrollY - top) > 3) window.scrollTo({ top, behavior: how });
    };
    requestAnimationFrame(() => go(behavior, false));
    window.setTimeout(() => go('smooth', true), 560);
  }, []);

  useEffect(() => {
    if (!initialOpen) return;
    const m = byId(initialOpen);
    if (m && !m.read) setState.mutate({ ids: [m.id], field: 'read', value: true });
    fitCard(initialOpen, 'instant');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialOpen]);

  useLayoutEffect(() => {
    const a = anchor.current;
    anchor.current = null;
    if (!a) return;
    const card = document.querySelector<HTMLElement>(`[data-card="${CSS.escape(a.id)}"]`);
    if (!card) return;
    revealInCarousel(card);
    const shift = card.getBoundingClientRect().top - a.top;
    if (Math.abs(shift) > 1) window.scrollBy({ top: shift, behavior: 'instant' });
  }, [open]);

  // Um card lido fica preso em "Novas" só enquanto está aberto. Ao fechar, depois da animação, ele desce para "Já lidas".
  useEffect(() => {
    if (open) return;
    const t = window.setTimeout(() => setPinned((prev) => (prev.size ? new Set() : prev)), 520);
    return () => window.clearTimeout(t);
  }, [open]);

  // Ofertas abrem a loja em outra aba: quando a pessoa volta ao app, a oferta já lida desce para "Já lidas".
  useEffect(() => {
    if (open) return;
    const onBack = () => { if (document.visibilityState === 'visible') setPinned((prev) => (prev.size ? new Set() : prev)); };
    document.addEventListener('visibilitychange', onBack);
    return () => document.removeEventListener('visibilitychange', onBack);
  }, [open]);

  useEffect(() => {
    if (!snapId) return;
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => setSnapId(null)));
    return () => cancelAnimationFrame(frame);
  }, [snapId]);

  const toggleCard = (id: string) => {
    if (selectMode) {
      setChosen((prev) => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; });
      return;
    }
    if (open === id) { setOpen(null); resetSpacer(); return; }
    if (open) setSnapId(open);
    const tapped = document.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"]`);
    anchor.current = tapped ? { id, top: tapped.getBoundingClientRect().top } : null;
    resetSpacer();
    setOpen(id);
    setOpened((prev) => new Set(prev).add(id));
    fitCard(id);
    const m = byId(id);
    if (m && !m.read) {
      setPinned((prev) => new Set(prev).add(id));
      setState.mutate({ ids: [id], field: 'read', value: true });
    }
  };

  const undoable = (ids: string[], field: StateField, value: boolean, text: string) => {
    const changed = ids.filter((id) => byId(id)?.[field] !== value);
    setState.mutate({ ids, field, value });
    if (!changed.length) { toast(text); return; }
    toast(text, { label: 'Desfazer', run: () => setState.mutate({ ids: changed, field, value: !value }) });
  };

  const cardAction = (m: Msg, field: StateField, value: boolean) => {
    if (viewOnly()) return;
    if (field === 'read' && !value) setPinned((prev) => { const next = new Set(prev); next.delete(m.id); return next; });
    if (field === 'saved' && !value && category === 'saved') { setOpen(null); resetSpacer(); }
    undoable([m.id], field, value, TOAST_TEXT[field][value ? 0 : 1]);
  };

  const applyBulk = (action: 'read' | 'unread' | 'save') => {
    const ids = [...chosen];
    if (!ids.length || viewOnly()) return;
    const text = `${ids.length} mensagens atualizadas`;
    if (action === 'read' || action === 'unread') undoable(ids, 'read', action === 'read', text);
    if (action === 'unread') setPinned((prev) => { const next = new Set(prev); ids.forEach((id) => next.delete(id)); return next; });
    if (action === 'save') undoable(ids, 'saved', !ids.every((id) => byId(id)?.saved), text);
    setChosen(new Set());
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (selectMode) { setSelectMode(false); setChosen(new Set()); }
      else if (open) { setOpen(null); resetSpacer(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [selectMode, open]);

  const resetView = () => { setChosen(new Set()); setOpen(null); resetSpacer(); };
  const unread = visible.filter((m) => !m.read).length;
  const baseTitle = category === 'all' ? 'Caixa de entrada' : category === 'saved' ? 'Para mais tarde' : `Alfredo ${LABELS[category]}`;
  const title = bot ? `${baseTitle} · ${LABELS[bot]}` : baseTitle;
  const allVisibleChosen = visible.length > 0 && visible.every((m) => chosen.has(m.id));
  let index = 0;

  const openOffer = (m: Msg) => {
    if (m.read) return;
    setPinned((prev) => new Set(prev).add(m.id));
    setState.mutate({ ids: [m.id], field: 'read', value: true });
  };

  const vote = (m: Msg): VoteHandler => (value, reason = null) => {
    // Opinar marca como lida; o card fica onde está até você sair da tela.
    if (!m.read) setPinned((prev) => new Set(prev).add(m.id));
    if (!viewing) setAsking(value === -1 && !reason && m.kind === 'job' && open !== m.id ? m.id : null);
    sendVote(m, value, reason);
  };

  const card = (m: Msg) => {
    const isOpen = open === m.id && !selectMode;
    const isNew = !m.read;
    const wishlistCard = isWishlist(m);
    const i = index++;
    const offer = m.kind === 'game' && !wishlistCard && !selectMode ? m.p.url ?? null : null;
    const head = (
      <>
        <TileContent m={m} isNew={isNew} />
        {selectMode && <span className="select-check"><Icon name="i-check" /></span>}
      </>
    );
    const votable = canVote(m) && !selectMode;
    const voteClass = [votable && 'votable', m.vote === 1 && 'liked', m.vote === -1 && 'disliked'];
    const voting = votable && !isOpen && (
      <>
        {asking === m.id && m.vote === -1 && <VoteReasonPanel m={m} onVote={vote(m)} onClose={() => setAsking(null)} />}
        <VotePill m={m} onVote={vote(m)} />
      </>
    );
    if (offer) {
      return (
        <article key={m.id} data-card={m.id}
          className={['showcase', 'is-link', `bot-${m.bot}`, isNew ? 'is-new' : 'is-read', ...voteClass, m.expired && 'expired', !animate && 'still'].filter(Boolean).join(' ')}
          style={{ animationDelay: `${Math.min(i, 8) * 45}ms` }}>
          <div className="showcase-top">
          <a className="showcase-head" href={offer} target="_blank" rel="noopener noreferrer" onClick={() => openOffer(m)}
            aria-label={`${m.title}: abrir a oferta${m.p.store ? ` na ${m.p.store}` : ''}`}>
            {head}
          </a>
          {voting}
          {isFreeGame(m) && !m.expired && !viewing && <ClaimButton m={m} />}
          </div>
        </article>
      );
    }
    return (
      <article key={m.id} data-card={m.id}
        className={['showcase', wishlistCard && 'wish', `bot-${m.bot}`, isNew ? 'is-new' : 'is-read', ...voteClass, isOpen && 'open', chosen.has(m.id) && 'chosen', m.expired && 'expired', !animate && 'still', snapId === m.id && 'snap'].filter(Boolean).join(' ')}
        style={{ animationDelay: `${Math.min(i, 8) * 45}ms` }}>
        <div className="showcase-top">
        <button type="button" className="showcase-head" onClick={() => toggleCard(m.id)} aria-expanded={isOpen}
          aria-pressed={selectMode ? chosen.has(m.id) : undefined} aria-label={`${selectMode ? 'Selecionar' : isOpen ? 'Fechar' : 'Abrir'}: ${m.title}`}>
          {head}
          {isOpen && <span className="showcase-chevron" aria-hidden="true"><Icon name="i-chevron" /></span>}
        </button>
        {voting}
        </div>
        <div className="showcase-body">
          <div className="showcase-inner">{opened.has(m.id) && <Detail m={m} onAction={(field, value) => cardAction(m, field, value)} onVote={vote(m)} />}</div>
        </div>
      </article>
    );
  };

  const shelf = (label: string, list: Msg[], readShelf: boolean, extra = '', note = '', empty?: { title: string; text: string }) => {
    const isCarousel = extra.split(/\s+/).includes('carousel-shelf');
    return (list.length > 0 || empty) && (
      <section key={label} className={`shelf ${readShelf ? 'read-shelf' : ''} ${extra}`}>
        <div className="shelf-head">
          {!readShelf && <span className="pulse" aria-hidden="true" />}
          <h2>{label}</h2>
          <span className="shelf-count">{list.length}</span>
          {note && <span className="shelf-note">{note}</span>}
        </div>
        {list.length > 0
          ? isCarousel
            ? <Carousel label={label}>{list.map(card)}</Carousel>
            : <div className="shelf-grid">{list.map(card)}</div>
          : empty && <DashEmpty icon="i-game" title={empty.title} text={empty.text} />}
      </section>
    );
  };

  return (
    <section className={`inbox${selectMode ? ' selecting' : ''}`}>
      <div className="inbox-head">
        <h1>{title}</h1>
        {category === 'job' && <Link className="filter-btn apps-link" to={APPLICATIONS_PATH}>Painel de candidaturas</Link>}
        {category === 'game' && <Link className="filter-btn apps-link" to={LIBRARY_PATH}>{viewing ? 'Biblioteca' : 'Minha biblioteca'}</Link>}
        {category === 'game' && !viewing && <Link className="filter-btn apps-link" to={COOP_PATH}>Jogar com amigos</Link>}
        {category === 'game' && !viewing && <Link className="filter-btn apps-link" to={DLC_PATH}>DLCs</Link>}
        <span className="inbox-count">
          {`${plural(visible.length, 'mensagem', 'mensagens')} · ${plural(unread, 'nova', 'novas')}`}
        </span>
      </div>
      <div className="inbox-tools">
        <div className="search-row">
          <label className="search-wrap">
            <span className="sr-only">Buscar mensagens</span><Icon name="i-search" />
            <input type="search" placeholder="Buscar mensagens" autoComplete="off" value={query} onChange={(e) => { setQuery(e.target.value); resetView(); }} />
          </label>
          <button className="sort-btn" type="button" data-sort={sort}
            aria-label={sort === 'newest' ? 'Ordem: mais recentes primeiro. Tocar para ver as mais antigas primeiro' : 'Ordem: mais antigas primeiro. Tocar para ver as mais recentes primeiro'}
            title={sort === 'newest' ? 'Mais recentes primeiro' : 'Mais antigas primeiro'}
            onClick={() => { const next = sort === 'newest' ? 'oldest' : 'newest'; setSort(next); resetView(); toast(next === 'newest' ? 'Mais recentes primeiro' : 'Mais antigas primeiro'); }}>
            <Icon name="i-sort" />
          </button>
        </div>
        <div className="filter-row" aria-label="Filtros de mensagens">
          {([['all', 'Todas'], ['unread', 'Não lidas'], ['saved', 'Mais tarde']] as const).map(([key, label]) => (
            <button key={key} className={`filter-btn${filter === key ? ' active' : ''}`} type="button" onClick={() => { setFilter(key); resetView(); }}>{label}</button>
          ))}
          <button className="toolbar-btn select-btn" type="button" aria-pressed={selectMode} onClick={() => { setSelectMode(!selectMode); resetView(); }}>
            <Icon name="i-select" />{selectMode ? 'Cancelar' : 'Selecionar'}
          </button>
        </div>
      </div>
      {selectMode && (
        <div className="bulk-bar">
          <strong>{plural(chosen.size, 'selecionada', 'selecionadas')}</strong>
          <button type="button" disabled={!visible.length} onClick={() => setChosen(allVisibleChosen ? new Set() : new Set(visible.map((m) => m.id)))}>
            {allVisibleChosen ? 'Desmarcar visíveis' : 'Selecionar todas as visíveis'}
          </button>
          <span className="bulk-spacer" />
          <button type="button" disabled={!chosen.size} onClick={() => applyBulk('read')}>Marcar lidas</button>
          <button type="button" disabled={!chosen.size} onClick={() => applyBulk('unread')}>Marcar não lidas</button>
          <button type="button" disabled={!chosen.size} onClick={() => applyBulk('save')}>{chosen.size > 0 && [...chosen].every((id) => byId(id)?.saved) ? 'Tirar de Mais tarde' : 'Mais tarde'}</button>
          <button type="button" onClick={() => setChosen(new Set())}>Limpar</button>
        </div>
      )}
      <div>
        {visible.length > 0 ? (
          <>
            {shelf('Sua lista de desejos', wishlist, false, 'wish-shelf carousel-shelf', 'Jogos que você quer, em promoção agora em qualquer loja',
              showEmptyGames ? { title: 'Nenhum jogo da sua lista em promoção', text: 'Quando um jogo da sua lista de desejos da Steam entrar em promoção em qualquer loja, ele aparece aqui.' } : undefined)}
            {shelf('Jogos grátis', free, false, 'free-shelf carousel-shelf', 'Jogos de graça por tempo limitado na Epic, na Steam e na GOG',
              showEmptyGames ? { title: 'Nenhum jogo grátis agora', text: 'O Alfredo Gamer procura a cada 30 minutos. Quando achar um jogo de graça, ele aparece aqui.' } : undefined)}
            {showEmptyGames && !selectMode && !viewing && <><CoopShelves /><DlcShelf /></>}
            {category === 'game' && (
              <>
                {shelf('Mais populares', popularPromotions, false, 'carousel-shelf popular-shelf', 'Ordenadas pelo número de avaliações na Steam')}
                {shelf('Menor preço histórico', historicalLowPromotions, false, 'carousel-shelf historical-shelf')}
                {fresh.length > 0 && (
                <section className="game-promo-group" aria-labelledby="promo-title">
                  <div className="shelf-head">
                    <span className="pulse" aria-hidden="true" />
                    <h2 id="promo-title">Promoções novas</h2>
                    <span className="shelf-count">{priceShelves.reduce((total, { messages: items }) => total + items.length, 0)}</span>
                    <span className="shelf-note">Cada jogo aparece só na faixa do preço dele, do mais barato ao mais caro.</span>
                  </div>
                  {priceShelves.map(({ label, limit, messages: items }) => shelf(label, items, false, 'carousel-shelf price-shelf', '',
                    showEmptyGames && limit ? { title: 'Nenhuma promoção nova nessa faixa', text: 'Quando o Alfredo Gamer achar uma promoção com esse preço, ela aparece aqui.' } : undefined))}
                </section>
                )}
              </>
            )}
            {category !== 'game' && shelf('Novas', fresh, false)}
            {shelf(category === 'game' ? 'Promoções já lidas' : 'Já lidas', seen, true, category === 'game' ? 'carousel-shelf' : '')}
            {shelf(category === 'job' ? 'Vagas encerradas' : category === 'game' ? 'Ofertas encerradas' : 'Encerradas', ended, true, category === 'game' ? 'ended-shelf carousel-shelf' : 'ended-shelf')}
          </>
        ) : (
          <div className="empty">
            <Icon name={category === 'saved' ? 'saved' : 'i-search'} />
            <h3>{category === 'saved' && !query.trim() ? 'Nada para mais tarde' : 'Nada por aqui'}</h3>
            <p>{category === 'saved' && !query.trim() ? 'Abra uma mensagem e toque em Salvar para mais tarde: ela fica aqui até você voltar a ela.' : 'Tente outra busca ou filtro.'}</p>
          </div>
        )}
      </div>
      <div ref={spacer} aria-hidden="true" />
    </section>
  );
}
