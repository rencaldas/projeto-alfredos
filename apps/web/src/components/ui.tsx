import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { LABELS, alertText, cardKicker, cardNote, dayLabel, endsLabel, gameCta, isCatalog, isHistoricalLow, isSale, isWishlist, mediaUrl, projectOf, sourceOf, storeOffers, timeLabel, type BotKey, type Msg } from '../lib/model';
import { storeLogo } from '../lib/storeLogos';

const ICONS: Record<string, string> = {
  dashboard: 'i-dashboard', all: 'i-inbox', news: 'i-news', game: 'i-game', security: 'i-shield', job: 'i-job', saved: 'i-clock', library: 'i-library', profile: 'i-user'
};

export const Icon = ({ name }: { name: string }) => (
  <svg aria-hidden="true"><use href={`#${ICONS[name] ?? name}`} /></svg>
);

export function Switch({ label, hint, on, onToggle }: { label: string; hint?: string; on: boolean; onToggle: () => void }) {
  return (
    <div className="setting-switch">
      <span className="setting-copy"><strong>{label}</strong>{hint && <span>{hint}</span>}</span>
      <button className="switch" type="button" role="switch" aria-checked={on} aria-label={label} onClick={onToggle}><span /></button>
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

/**
 * Formato da tela enquanto os dados chegam, no lugar de um "Carregando…". Leitores de tela ouvem só o rótulo.
 * `cards`: vitrines de cards (Início e caixas); `list`: linhas (Pessoas); `profile`: capa e blocos.
 */
export function Skeleton({ kind = 'cards', label }: { kind?: 'cards' | 'list' | 'profile'; label: string }) {
  const cards = (n: number) => Array.from({ length: n }, (_, i) => (
    <div key={i} className="sk-card"><span className="sk sk-media" /><span className="sk sk-line w80" /><span className="sk sk-line w50" /></div>
  ));
  return (
    <div className="skeleton" role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">
        {kind === 'profile' && <span className="sk sk-cover" />}
        <span className="sk sk-title" />
        {kind === 'list'
          ? Array.from({ length: 4 }, (_, i) => <div key={i} className="sk-row"><span className="sk sk-avatar" /><span className="sk sk-line w60" /></div>)
          : <><span className="sk sk-line w30" /><div className="sk-grid">{cards(kind === 'profile' ? 2 : 3)}</div>
            <span className="sk sk-line w30" /><div className="sk-grid">{cards(3)}</div></>}
      </div>
    </div>
  );
}

/** Aviso de que o app está mostrando a cópia guardada no aparelho. */
export const OfflineBanner = ({ text }: { text: string }) => (
  <div className="offline-banner" role="status"><Icon name="i-clock" /><span>{text}</span></div>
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

function Img({ src, className, fallback, onSize }: { src: string; className?: string; fallback: ReactNode; onSize?: (width: number, height: number) => void }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback}</>;
  return (
    <img className={className} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)}
      onLoad={(event) => onSize?.(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight)} />
  );
}

export function CardMedia({ m }: { m: Msg }) {
  if (m.bot === 'security') return <span className="card-media" aria-hidden="true"><SentinelArt /></span>;
  const fallback = <span className="card-media feature-media-fallback" aria-hidden="true"><BotArtwork bot={m.bot} /></span>;
  const url = mediaUrl(m);
  return url ? <Img className="card-media" src={url} fallback={fallback} /> : fallback;
}

/** Proporção das capas de jogo (460 × 215), a mesma da moldura do card. */
const COVER_RATIO = 460 / 215;

/** Capa inteira do jogo. Se a imagem vier em outra proporção, um fundo borrado dela mesma completa a moldura. */
export function GameCover({ m }: { m: Msg }) {
  const url = mediaUrl(m);
  const [fits, setFits] = useState(true);
  const fallback = <span className="card-media feature-media-fallback" aria-hidden="true"><BotArtwork bot={m.bot} /></span>;
  if (!url) return fallback;
  return (
    <>
      {!fits && <img className="game-cover-backdrop" src={url} alt="" aria-hidden="true" referrerPolicy="no-referrer" />}
      <Img className={`game-cover${fits ? '' : ' odd'}`} src={url} fallback={fallback}
        onSize={(width, height) => setFits(Math.abs(width / height / COVER_RATIO - 1) < 0.05)} />
    </>
  );
}

/** Nome do projeto em destaque nos alertas do Sentinela. */
const ProjectName = ({ name }: { name: string }) => <><span className="project-icon"><Icon name="i-repo" /></span><span className="project-name">{name}</span></>;

/** Preço em verde, desconto e preço normal riscado, em uma linha. */
export function PriceRow({ m }: { m: Msg }) {
  return (
    <span className="price-row">
      {m.expired
        ? <span className="ended-text">{isSale(m) ? 'Promoção encerrada' : 'Oferta encerrada'}</span>
        : isSale(m)
          ? <><b>{m.p.price}</b>{m.p.discount ? <em className={isWishlist(m) ? 'wish' : undefined}>-{m.p.discount}%</em> : null}{m.p.regular_price && <s>{m.p.regular_price}</s>}</>
          : <><b>Grátis</b><em className="free">-100%</em></>}
    </span>
  );
}

/** A linha de preço com a loja embaixo. É o mesmo na lista de desejos, em Mensagens e no sino. */
function GamePrice({ m, until = false }: { m: Msg; until?: boolean }) {
  const wish = isWishlist(m);
  const offers = storeOffers(m);
  const logo = storeLogo(m.p.store, m.p.platforms);
  const note = [
    m.p.store ? `na ${m.p.store}` : '',
    offers.length > 1 ? `${offers.length} lojas em promoção` : '',
    !wish && m.p.rating ? `${m.p.rating}% positivas` : '',
    until && !isSale(m) && !m.expired && m.p.ends_at ? endsLabel(m) : ''
  ].filter(Boolean).join(' · ');
  return (
    <span className="tile-body">
      <PriceRow m={m} />
      <span className="tile-note">{logo && <svg viewBox="0 0 24 24" aria-hidden="true"><path d={logo.path} /></svg>}<span>{note}</span></span>
    </span>
  );
}

/**
 * O card único de Mensagens e da lista de desejos do Início. Cada linha tem altura reservada,
 * então todos ficam do mesmo tamanho, com título curto ou longo.
 */
export function TileContent({ m, isNew = false }: { m: Msg; isNew?: boolean }) {
  const game = m.kind === 'game';
  const wish = isWishlist(m);
  const project = projectOf(m);
  const offers = storeOffers(m);
  // Jogo grátis mostra até quando dá para resgatar; o resto, quando a mensagem chegou.
  const when = game && !isSale(m) && !m.expired && m.p.ends_at ? endsLabel(m) : `${dayLabel(m.at)} · ${timeLabel(m.at)}`;
  const catalog = isCatalog(m);
  const kicker = catalog ? (m.p.base_game ? `DLC de ${m.p.base_game}` : m.p.modes) : wish && !m.expired ? (isHistoricalLow(m) ? 'Menor preço já visto' : `${m.p.discount ?? ''}% de desconto`) : cardKicker(m);
  return (
    <>
      <span className="tile-cover">{game ? <GameCover m={m} /> : <CardMedia m={m} />}</span>
      <span className="tile-copy">
        <span className="tile-kicker">
          {isNew && <span className="new-tag">Nova</span>}
          <span className="tile-kicker-text">{kicker}</span>
          {m.saved && <span className="saved-flag"><Icon name="saved" />Mais tarde</span>}
        </span>
        {project ? <span className="showcase-title project"><ProjectName name={project.name} /></span> : <span className="showcase-title">{m.title}</span>}
        {game ? <GamePrice m={m} /> : <span className="tile-body tile-summary">{project ? alertText(m) : m.summary}</span>}
        <span className="tile-foot">
          {(wish || catalog) && !m.expired
            ? <span className="tile-cta">{offers.length > 1 ? 'Comparar lojas' : gameCta(m)}</span>
            : <>{!game && <Badge bot={m.bot} size="sm" />}<span>{[when, game ? '' : project ? project.owner : sourceOf(m)].filter(Boolean).join(' · ')}</span></>}
        </span>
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

export function StoreBadge({ m }: { m: Msg }) {
  const logo = storeLogo(m.p.store, m.p.platforms);
  if (!logo) return null;
  return (
    <span className={`store-badge store-${logo.key}`} title={logo.name} role="img" aria-label={`Loja: ${logo.name}`}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={logo.path} /></svg>
    </span>
  );
}

export function DealTag({ m }: { m: Msg }) {
  if (m.kind !== 'game') return null;
  return (
    <>
      <StoreBadge m={m} />
      {m.expired
        ? <span className="deal-tag ended"><span>Oferta encerrada</span></span>
        : m.p.offer === 'discount' || m.p.offer === 'wishlist'
          ? <span className={`deal-tag sale${m.p.offer === 'wishlist' ? ' wish' : ''}`} aria-label={`${m.p.discount}% de desconto: ${m.p.price}`}><b>-{m.p.discount}%</b><span>{m.p.price}</span></span>
          : <span className="deal-tag" aria-label="Grátis: 100% de desconto"><b>-100%</b><span>Grátis</span></span>}
    </>
  );
}

/** Card deitado com a arte à direita: Em foco, no Início, e o painel do sino. */
/** `priced` troca a etiqueta de preço do canto pelo preço à esquerda, como na lista de desejos. */
export function FeatureCardContent({ m, isNew = false, foot, priced = false }: { m: Msg; isNew?: boolean; foot?: ReactNode; priced?: boolean }) {
  const project = projectOf(m);
  const price = priced && m.kind === 'game';
  return (
    <>
      <CardMedia m={m} />
      {!price && <DealTag m={m} />}
      <span className="feature-card-copy">
        <span className="mini-kicker">{isNew && <span className="new-tag">Nova</span>}{cardKicker(m)}</span>
        {project ? <strong className="project"><ProjectName name={project.name} /></strong> : <strong>{m.title}</strong>}
        {price ? <GamePrice m={m} until /> : <small>{project ? alertText(m) : m.kind === 'news' ? m.summary : cardNote(m)}</small>}
        <span className="card-bot">{foot ?? <><Badge bot={m.bot} size="sm" />Alfredo {LABELS[m.bot]}</>}</span>
      </span>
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

