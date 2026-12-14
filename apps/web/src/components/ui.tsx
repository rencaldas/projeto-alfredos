import { createContext, useCallback, useContext, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { LABELS, directLink, gameCta, isHistoricalLow, mediaUrl, storeOffers, type BotKey, type Msg } from '../lib/model';
import { storeLogo } from '../lib/storeLogos';

const ICONS: Record<string, string> = {
  dashboard: 'i-dashboard', all: 'i-inbox', news: 'i-news', game: 'i-game', security: 'i-shield', job: 'i-job', saved: 'i-bookmark', archived: 'i-archive', profile: 'i-user'
};

export const Icon = ({ name }: { name: string }) => (
  <svg aria-hidden="true"><use href={`#${ICONS[name] ?? name}`} /></svg>
);

export function CarouselControls({ scope, label, className = '' }: { scope: string; label: string; className?: string }) {
  const scroll = (event: ReactMouseEvent<HTMLButtonElement>, direction: number) => {
    const track = event.currentTarget.closest(scope)?.querySelector<HTMLElement>('.carousel-track');
    if (track) track.scrollBy({ left: direction * track.clientWidth * 0.8, behavior: 'smooth' });
  };
  return (
    <div className={`carousel-controls ${className}`} role="group" aria-label={`Controles de ${label}`}>
      <button type="button" className="carousel-prev" aria-label={`Rolar ${label} para trás`} onClick={(event) => scroll(event, -1)}><Icon name="i-chevron" /></button>
      <button type="button" className="carousel-next" aria-label={`Rolar ${label} para frente`} onClick={(event) => scroll(event, 1)}><Icon name="i-chevron" /></button>
    </div>
  );
}

export function DragScroll({ children, className }: { children: ReactNode; className: string }) {
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<{ target: HTMLDivElement; pointerId: number; startX: number; startScrollLeft: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);

  const startDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || event.button !== 0 || event.currentTarget.scrollWidth <= event.currentTarget.clientWidth) return;
    drag.current = { target: event.currentTarget, pointerId: event.pointerId, startX: event.clientX, startScrollLeft: event.currentTarget.scrollLeft, moved: false };
  };

  useEffect(() => {
    const move = (event: PointerEvent) => {
      const current = drag.current;
      if (!current || event.pointerId !== current.pointerId) return;
      const distance = event.clientX - current.startX;
      if (!current.moved && Math.abs(distance) > 5) {
        current.moved = true;
        current.target.classList.add('is-dragging');
      }
      if (current.moved) {
        event.preventDefault();
        current.target.scrollLeft = current.startScrollLeft - distance;
      }
    };

    const end = (event: PointerEvent) => {
      const current = drag.current;
      if (!current || event.pointerId !== current.pointerId) return;
      current.target.classList.remove('is-dragging');
      if (current.moved) {
        suppressClick.current = true;
        window.setTimeout(() => { suppressClick.current = false; }, 0);
      }
      drag.current = null;
    };

    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
  }, []);

  return (
    <div
      ref={track}
      className={`${className} carousel-track`}
      onPointerDown={startDrag}
      onClickCapture={(event) => {
        if (!suppressClick.current) return;
        event.preventDefault();
        event.stopPropagation();
        suppressClick.current = false;
      }}
      onDragStart={(event) => event.preventDefault()}
    >
      {children}
    </div>
  );
}

/** Cabeçalho das vitrines do Início. `flag` é o aviso do que pede atenção na vitrine. */
export function SectionHead({ id, title, note, flag, action }: { id: string; title: string; note: string; flag?: string; action?: ReactNode }) {
  const heading = <h2 id={id}>{title}{flag && <span className="section-flag">{flag}</span>}</h2>;
  if (!action) return <div className="section-head">{heading}<p>{note}</p></div>;
  return <div className="section-head"><div>{heading}<p>{note}</p></div>{action}</div>;
}

/** Vitrine sem nada: continua no Início e diz que está vazia de verdade. */
export const DashEmpty = ({ icon, title, text }: { icon: string; title: string; text: string }) => (
  <div className="dash-empty">
    <Icon name={icon} />
    <span><strong>{title}</strong><small>{text}</small></span>
  </div>
);

export function Badge({ bot, size = '' }: { bot: BotKey; size?: '' | 'sm' }) {
  const name = `Alfredo ${LABELS[bot]}`;
  return (
    <span className={`bot-badge ${size} bot-${bot}`} title={name}>
      <svg aria-hidden="true"><use href={`#b-${bot}`} /></svg>
      <span className="sr-only">{name}</span>
    </span>
  );
}

export const SentinelArt = ({ viewBox = '0 0 320 200' }: { viewBox?: string }) => (
  <svg className="art-svg" viewBox={viewBox} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <use href="#art-sentinel" width="320" height="200" />
  </svg>
);

export function BotArtwork({ bot }: { bot: BotKey }) {
  if (bot === 'security') return <Icon name="i-sentinel-art" />;
  if (bot === 'news') return <span className="paper-art"><i /><i /><i /></span>;
  return <svg aria-hidden="true"><use href={`#b-${bot}`} /></svg>;
}

function Img({ src, className, fallback }: { src: string; className?: string; fallback: ReactNode }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback}</>;
  return <img className={className} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}

export function CardMedia({ m }: { m: Msg }) {
  if (m.bot === 'security') return <span className="card-media" aria-hidden="true"><SentinelArt /></span>;
  const fallback = <span className="card-media feature-media-fallback" aria-hidden="true"><BotArtwork bot={m.bot} /></span>;
  const url = mediaUrl(m);
  return url ? <Img className="card-media" src={url} fallback={fallback} /> : fallback;
}

export function CardCover({ m }: { m: Msg }) {
  const url = mediaUrl(m);
  if (!url) return <CardMedia m={m} />;
  return (
    <span className="card-cover-media" aria-hidden="true">
      <Img className="card-cover-backdrop" src={url} fallback={<span className="card-cover-backdrop-fallback" />} />
      <Img className="card-cover-image" src={url} fallback={<span className="card-cover-fallback"><BotArtwork bot={m.bot} /></span>} />
    </span>
  );
}

export function WishlistCardContent({ m }: { m: Msg }) {
  const offers = storeOffers(m);
  return (
    <>
      <span className="wish-cover"><CardCover m={m} /></span>
      <span className="wish-copy">
        <span className="mini-kicker">{isHistoricalLow(m) ? 'Menor preço já visto' : `${m.p.discount ?? ''}% de desconto`}</span>
        <strong>{m.title}</strong>
        <span className="price-row"><b>{m.p.price}</b>{m.p.discount ? <em className="wish">-{m.p.discount}%</em> : null}{m.p.regular_price && <s>{m.p.regular_price}</s>}</span>
        <small>{[m.p.store ? `na ${m.p.store}` : '', offers.length > 1 ? `${offers.length} lojas em promoção` : ''].filter(Boolean).join(' · ')}</small>
        <span className="wish-cta">{offers.length > 1 ? 'Comparar lojas' : gameCta(m)}<Icon name={directLink(m) ? 'i-external' : 'i-chevron'} /></span>
      </span>
    </>
  );
}

export function Thumb({ m, bot }: { m?: Msg; bot: BotKey }) {
  if (bot === 'security') return <span className="stream-thumb bot-security" aria-hidden="true"><SentinelArt viewBox="98 42 124 112" /></span>;
  const url = m ? mediaUrl(m) : bot === 'job' ? '/assets/secretario.png' : null;
  const art = <span className={`thumb-art ${bot}`}><BotArtwork bot={bot} /></span>;
  return <span className={`stream-thumb bot-${bot}`} aria-hidden="true">{url ? <Img src={url} fallback={art} /> : art}</span>;
}

export function DealTag({ m }: { m: Msg }) {
  if (m.kind !== 'game') return null;
  const logo = storeLogo(m.p.store, m.p.platforms);
  return (
    <>
      {logo && (
        <span className={`store-badge store-${logo.key}`} title={logo.name} role="img" aria-label={`Loja: ${logo.name}`}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={logo.path} /></svg>
        </span>
      )}
      {m.expired
        ? <span className="deal-tag ended"><span>Oferta encerrada</span></span>
        : m.p.offer === 'discount' || m.p.offer === 'wishlist'
          ? <span className={`deal-tag sale${m.p.offer === 'wishlist' ? ' wish' : ''}`} aria-label={`${m.p.discount}% de desconto: ${m.p.price}`}><b>-{m.p.discount}%</b><span>{m.p.price}</span></span>
          : <span className="deal-tag" aria-label="Grátis: 100% de desconto"><b>-100%</b><span>Grátis</span></span>}
    </>
  );
}

export interface ToastAction { label: string; run: () => void }
const ToastContext = createContext<(text: string, action?: ToastAction) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ text: string; action?: ToastAction } | null>(null);
  const timer = useRef<number>(undefined);
  const show = useCallback((text: string, action?: ToastAction) => {
    setToast({ text, action });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), action ? 5000 : 2400);
  }, []);
  const runAction = () => {
    toast?.action?.run();
    window.clearTimeout(timer.current);
    setToast(null);
  };
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className={`toast${toast?.action ? ' has-action' : ''}`} role="status" aria-live="polite" hidden={!toast}>
        <span>{toast?.text}</span>
        {toast?.action && <button type="button" className="toast-action" onClick={runAction}>{toast.action.label}</button>}
      </div>
    </ToastContext.Provider>
  );
}

interface ConfirmOptions { title: string; message?: string; confirmLabel?: string; cancelLabel?: string; tone?: 'danger' | 'primary' }
const ConfirmContext = createContext<(options: ConfirmOptions) => Promise<boolean>>(async () => false);
export const useConfirm = () => useContext(ConfirmContext);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const resolver = useRef<(value: boolean) => void>(undefined);
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const ask = useCallback((next: ConfirmOptions) => new Promise<boolean>((resolve) => {
    resolver.current?.(false);
    resolver.current = resolve;
    setOptions(next);
    requestAnimationFrame(() => dialog.current?.showModal());
  }), []);
  const finish = (value: boolean) => {
    resolver.current?.(value);
    resolver.current = undefined;
    dialog.current?.close();
    setOptions(null);
  };
  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      <dialog ref={dialog} className="confirm" aria-labelledby="confirm-title" onCancel={(event) => { event.preventDefault(); finish(false); }}
        onClick={(event) => { if (event.target === event.currentTarget) finish(false); }}>
        {options && (
          <div className="confirm-box">
            <h2 id="confirm-title">{options.title}</h2>
            {options.message && <p>{options.message}</p>}
            <div className="confirm-actions">
              <button type="button" className="toolbar-btn" autoFocus onClick={() => finish(false)}>{options.cancelLabel ?? 'Cancelar'}</button>
              <button type="button" className={`primary-btn${options.tone === 'primary' ? '' : ' danger'}`} onClick={() => finish(true)}>{options.confirmLabel ?? 'Confirmar'}</button>
            </div>
          </div>
        )}
      </dialog>
    </ConfirmContext.Provider>
  );
}

