// Caixa de entrada em vitrine: prateleiras Novas / Já lidas / Ofertas encerradas,
// cartões que abrem no lugar, seleção em lote e enquadramento do cartão aberto.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  LABELS, cardKicker, dayLabel, plural, shelves, sourceOf, timeLabel, visibleMessages,
  type BotKey, type Category, type Msg, type StateField, type ViewFilter
} from '../lib/model';
import { useSetState } from '../lib/data';
import { Badge, CardMedia, DealTag, Icon, useToast } from './ui';
import { Detail } from './Detail';

interface InboxProps {
  category: Category;
  /** Alfredo usado como filtro dentro de Salvos ou Arquivo. */
  bot?: BotKey | null;
  messages: Msg[];
  initialFilter?: ViewFilter['filter'];
  initialOpen?: string | null;
}

// Distância (px) que um cartão precisa deslizar para a ação valer.
const SWIPE_AT = 96;
const TOAST_TEXT: Record<StateField, [string, string]> = {
  read: ['Marcada como lida', 'Marcada como não lida'],
  saved: ['Mensagem salva', 'Removida dos salvos'],
  archived: ['Mensagem arquivada', 'Mensagem restaurada']
};

interface Swipe { id: string; x: number; y: number; dx: number; active: boolean; head: HTMLElement; card: HTMLElement }

// Posição real na página (offsetTop ignora as animações de entrada dos cartões).
const pageTop = (el: HTMLElement | null) => { let y = 0; for (let node = el; node; node = node.offsetParent as HTMLElement | null) y += node.offsetTop; return y; };

export function Inbox({ category, bot = null, messages, initialFilter = 'all', initialOpen = null }: InboxProps) {
  const toast = useToast();
  const setState = useSetState();
  const [filter, setFilter] = useState<ViewFilter['filter']>(initialFilter);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<ViewFilter['sort']>('newest');
  const [selectMode, setSelectMode] = useState(false);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(initialOpen);
  const [snapId, setSnapId] = useState<string | null>(null);
  const [opened, setOpened] = useState<Set<string>>(new Set(initialOpen ? [initialOpen] : []));
  // Mensagens lidas nesta visita ficam em "Novas" até trocar de tela, para o cartão não pular de lugar.
  const [pinned, setPinned] = useState<Set<string>>(new Set(initialOpen ? [initialOpen] : []));
  const [animate, setAnimate] = useState(true);
  const spacer = useRef<HTMLDivElement>(null);
  const swipe = useRef<Swipe | null>(null);
  const swallowClick = useRef(false);
  // Onde estava o cartão tocado, para ele não sair de baixo do dedo quando o anterior fecha.
  const anchor = useRef<{ id: string; top: number } | null>(null);

  const visible = useMemo(() => visibleMessages(messages, { category, bot, filter, query, sort, pinned }), [messages, category, bot, filter, query, sort, pinned]);
  const { fresh, seen, ended } = shelves(visible, pinned);
  const byId = (id: string) => messages.find((m) => m.id === id);

  useEffect(() => { const t = window.setTimeout(() => setAnimate(false), 900); return () => window.clearTimeout(t); }, []);

  const resetSpacer = () => { if (spacer.current) spacer.current.style.height = '0px'; };

  // Enquadra o cartão aberto logo abaixo da barra superior; um espaço no fim deixa até o último cartão subir.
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

  // Mensagem aberta por link (/m/:id): marca como lida e enquadra.
  useEffect(() => {
    if (!initialOpen) return;
    const m = byId(initialOpen);
    if (m && !m.read) setState.mutate({ ids: [m.id], field: 'read', value: true });
    fitCard(initialOpen, 'instant');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialOpen]);

  // Ao abrir um cartão, a página não rola até ele: se o cartão aberto antes estava acima e fechou,
  // compensa a altura que sumiu, e o cartão tocado fica onde estava.
  useLayoutEffect(() => {
    const a = anchor.current;
    anchor.current = null;
    if (!a) return;
    const card = document.querySelector<HTMLElement>(`[data-card="${CSS.escape(a.id)}"]`);
    if (!card) return;
    const shift = card.getBoundingClientRect().top - a.top;
    if (Math.abs(shift) > 1) window.scrollBy({ top: shift, behavior: 'instant' });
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
    // Ao trocar de cartão, o anterior fecha sem animação para o layout não "andar".
    if (open) setSnapId(open);
    const tapped = document.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"]`);
    anchor.current = tapped ? { id, top: tapped.getBoundingClientRect().top } : null;
    resetSpacer();
    setOpen(id);
    setOpened((prev) => new Set(prev).add(id));
    const m = byId(id);
    if (m && !m.read) {
      setPinned((prev) => new Set(prev).add(id));
      setState.mutate({ ids: [id], field: 'read', value: true });
    }
  };

  /** Aplica a mudança e oferece "Desfazer", que volta só as mensagens que de fato mudaram. */
  const undoable = (ids: string[], field: StateField, value: boolean, text: string) => {
    const changed = ids.filter((id) => byId(id)?.[field] !== value);
    setState.mutate({ ids, field, value });
    if (!changed.length) { toast(text); return; }
    toast(text, { label: 'Desfazer', run: () => setState.mutate({ ids: changed, field, value: !value }) });
  };

  const cardAction = (m: Msg, field: StateField, value: boolean) => {
    if (field === 'read' && !value) setPinned((prev) => { const next = new Set(prev); next.delete(m.id); return next; });
    if (field === 'archived' || (field === 'saved' && !value && category === 'saved')) { setOpen(null); resetSpacer(); }
    undoable([m.id], field, value, TOAST_TEXT[field][value ? 0 : 1]);
  };

  const applyBulk = (action: 'read' | 'unread' | 'save' | 'archive') => {
    const ids = [...chosen];
    if (!ids.length) return;
    const text = action === 'archive' ? `${ids.length} ${category === 'archived' ? 'restauradas' : 'arquivadas'}` : `${ids.length} mensagens atualizadas`;
    if (action === 'read' || action === 'unread') undoable(ids, 'read', action === 'read', text);
    if (action === 'unread') setPinned((prev) => { const next = new Set(prev); ids.forEach((id) => next.delete(id)); return next; });
    if (action === 'save') undoable(ids, 'saved', !ids.every((id) => byId(id)?.saved), text);
    if (action === 'archive') { undoable(ids, 'archived', category !== 'archived', text); setOpen(null); }
    setChosen(new Set());
  };

  // ---------- Deslizar o cartão (só toque): direita = lida/não lida, esquerda = arquivar/restaurar ----------
  const endSwipe = (s: Swipe, animate: boolean) => {
    s.head.style.transition = animate ? 'transform .2s ease' : '';
    s.head.style.transform = '';
    window.setTimeout(() => {
      s.head.style.transition = '';
      s.card.classList.remove('swiping', 'swipe-armed');
      delete s.card.dataset.swipe;
    }, animate ? 220 : 0);
  };

  const onSwipeStart = (m: Msg) => (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.pointerType !== 'touch' || selectMode || open === m.id) return;
    const head = event.currentTarget;
    const card = head.closest<HTMLElement>('.showcase');
    if (card) swipe.current = { id: m.id, x: event.clientX, y: event.clientY, dx: 0, active: false, head, card };
  };

  const onSwipeMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const s = swipe.current;
    if (!s) return;
    const dx = event.clientX - s.x;
    const dy = event.clientY - s.y;
    if (!s.active) {
      // Rolagem vertical tem prioridade; só vira gesto quando o movimento é claramente horizontal.
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { swipe.current = null; return; }
      if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
      s.active = true;
      try { s.head.setPointerCapture(event.pointerId); } catch { /* ponteiro já liberado: segue sem captura */ }
      s.card.classList.add('swiping');
    }
    s.dx = dx;
    s.card.dataset.swipe = dx > 0 ? 'right' : 'left';
    s.card.classList.toggle('swipe-armed', Math.abs(dx) >= SWIPE_AT);
    s.head.style.transform = `translateX(${dx}px)`;
  };

  const onSwipeEnd = (m: Msg) => (event: ReactPointerEvent<HTMLButtonElement>) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s?.active) return;
    // O toque que terminou um gesto não deve abrir o cartão.
    swallowClick.current = true;
    window.setTimeout(() => { swallowClick.current = false; }, 120);
    if (event.type !== 'pointerup' || Math.abs(s.dx) < SWIPE_AT) { endSwipe(s, true); return; }
    if (s.dx > 0) {
      endSwipe(s, true);
      if (m.read) setPinned((prev) => { const next = new Set(prev); next.delete(m.id); return next; });
      undoable([m.id], 'read', !m.read, TOAST_TEXT.read[m.read ? 1 : 0]);
      return;
    }
    const archive = category !== 'archived';
    s.head.style.transition = 'transform .18s ease-in';
    s.head.style.transform = 'translateX(-110%)';
    window.setTimeout(() => undoable([m.id], 'archived', archive, TOAST_TEXT.archived[archive ? 0 : 1]), 160);
    // Se o cartão continuar na tela (erro ao salvar), volta ao lugar.
    window.setTimeout(() => { if (s.card.isConnected) endSwipe(s, false); }, 900);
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
  const baseTitle = category === 'all' ? 'Caixa de entrada' : category === 'saved' ? 'Mensagens salvas' : category === 'archived' ? 'Arquivadas' : `Alfredo ${LABELS[category]}`;
  const title = bot ? `${baseTitle} · ${LABELS[bot]}` : baseTitle;
  const allVisibleChosen = visible.length > 0 && visible.every((m) => chosen.has(m.id));
  let index = 0;

  const card = (m: Msg) => {
    const isOpen = open === m.id && !selectMode;
    const isNew = !m.read;
    const i = index++;
    return (
      <article key={m.id} data-card={m.id}
        className={['showcase', `bot-${m.bot}`, isNew ? 'is-new' : 'is-read', isOpen && 'open', chosen.has(m.id) && 'chosen', m.expired && 'expired', !animate && 'still', snapId === m.id && 'snap'].filter(Boolean).join(' ')}
        style={{ animationDelay: `${Math.min(i, 8) * 45}ms` }}>
        <span className="swipe-hint" aria-hidden="true">
          <span className="swipe-read"><Icon name="i-check" />{m.read ? 'Não lida' : 'Lida'}</span>
          <span className="swipe-archive">{category === 'archived' ? 'Restaurar' : 'Arquivar'}<Icon name={category === 'archived' ? 'i-restore' : 'i-archive'} /></span>
        </span>
        <button type="button" className="showcase-head" onClick={() => { if (!swallowClick.current) toggleCard(m.id); }} aria-expanded={isOpen}
          onPointerDown={onSwipeStart(m)} onPointerMove={onSwipeMove} onPointerUp={onSwipeEnd(m)} onPointerCancel={onSwipeEnd(m)}
          aria-pressed={selectMode ? chosen.has(m.id) : undefined} aria-label={`${selectMode ? 'Selecionar' : isOpen ? 'Fechar' : 'Abrir'}: ${m.title}`}>
          <CardMedia m={m} />
          <DealTag m={m} />
          {selectMode && <span className="select-check"><Icon name="i-check" /></span>}
          <Badge bot={m.bot} />
          <span className="showcase-copy">
            <span className="showcase-kicker">{isNew && <span className="new-tag">Nova</span>}{cardKicker(m)}</span>
            <span className="showcase-title">{m.title}</span>
            <span className="showcase-summary">{m.summary}</span>
            <span className="showcase-meta">
              <span>{dayLabel(m.at)} · {timeLabel(m.at)}</span><span>{sourceOf(m)}</span>
              {m.saved && <span className="saved-flag"><Icon name="saved" />Salva</span>}
            </span>
          </span>
          {!selectMode && <span className="showcase-chevron" aria-hidden="true"><Icon name="i-chevron" /></span>}
        </button>
        <div className="showcase-body">
          <div className="showcase-inner">{opened.has(m.id) && <Detail m={m} onAction={(field, value) => cardAction(m, field, value)} />}</div>
        </div>
      </article>
    );
  };

  const shelf = (label: string, list: Msg[], readShelf: boolean, extra = '') => list.length > 0 && (
    <section className={`shelf ${readShelf ? 'read-shelf' : ''} ${extra}`}>
      <div className="shelf-head">{!readShelf && <span className="pulse" aria-hidden="true" />}<h2>{label}</h2><span className="shelf-count">{list.length}</span></div>
      <div className="shelf-grid">{list.map(card)}</div>
    </section>
  );

  return (
    <section className="inbox">
      <div className="inbox-head">
        <h1>{title}</h1>
        <span className="inbox-count">
          {category === 'archived' ? plural(visible.length, 'mensagem arquivada', 'mensagens arquivadas') : `${plural(visible.length, 'mensagem', 'mensagens')} · ${plural(unread, 'nova', 'novas')}`}
        </span>
      </div>
      <div className="inbox-tools">
        <div className="inbox-command-actions">
          <label className="sort-control">Ordenar
            <select value={sort} onChange={(e) => setSort(e.target.value as ViewFilter['sort'])} aria-label="Ordenar mensagens">
              <option value="newest">Mais recentes</option><option value="oldest">Mais antigas</option>
            </select>
          </label>
          <button className="toolbar-btn" type="button" aria-pressed={selectMode} onClick={() => { setSelectMode(!selectMode); resetView(); }}>
            <Icon name="i-select" />{selectMode ? 'Cancelar seleção' : 'Selecionar'}
          </button>
        </div>
        <div className="filter-row" aria-label="Filtros de mensagens">
          {([['all', 'Todas'], ['unread', 'Não lidas'], ['saved', 'Salvas']] as const).map(([key, label]) => (
            <button key={key} className={`filter-btn${filter === key ? ' active' : ''}`} type="button" onClick={() => { setFilter(key); resetView(); }}>{label}</button>
          ))}
        </div>
        <label className="search-wrap">
          <span className="sr-only">Buscar mensagens</span><Icon name="i-search" />
          <input type="search" placeholder="Buscar mensagens" autoComplete="off" value={query} onChange={(e) => { setQuery(e.target.value); resetView(); }} />
        </label>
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
          <button type="button" disabled={!chosen.size} onClick={() => applyBulk('save')}>{chosen.size > 0 && [...chosen].every((id) => byId(id)?.saved) ? 'Remover salvos' : 'Salvar'}</button>
          <button type="button" disabled={!chosen.size} onClick={() => applyBulk('archive')}>{category === 'archived' ? 'Restaurar' : 'Arquivar'}</button>
          <button type="button" onClick={() => setChosen(new Set())}>Limpar</button>
        </div>
      )}
      <div>
        {visible.length > 0 ? (
          <>
            {shelf('Novas', fresh, false)}
            {shelf('Já lidas', seen, true)}
            {shelf('Ofertas encerradas', ended, true, 'ended-shelf')}
          </>
        ) : (
          <div className="empty">
            <Icon name={category === 'archived' ? 'i-archive' : category === 'saved' ? 'i-bookmark' : 'i-search'} />
            <h3>{category === 'archived' ? 'Arquivo vazio' : category === 'saved' && !query.trim() ? 'Nada salvo ainda' : 'Nada por aqui'}</h3>
            <p>{category === 'archived' ? 'As mensagens arquivadas aparecem aqui.' : category === 'saved' && !query.trim() ? 'Use Salvar em uma mensagem para guardá-la aqui.' : 'Tente outra busca ou filtro.'}</p>
          </div>
        )}
      </div>
      <div ref={spacer} aria-hidden="true" />
    </section>
  );
}
