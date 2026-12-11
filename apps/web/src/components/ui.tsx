import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { LABELS, mediaUrl, type BotKey, type Msg } from '../lib/model';

const ICONS: Record<string, string> = {
  dashboard: 'i-dashboard', all: 'i-inbox', news: 'i-news', game: 'i-game', security: 'i-shield', job: 'i-job', saved: 'i-bookmark', archived: 'i-archive'
};

export const Icon = ({ name }: { name: string }) => (
  <svg aria-hidden="true"><use href={`#${ICONS[name] ?? name}`} /></svg>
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

/** Imagem com troca para a arte do bot se a fonte falhar (como no protótipo). */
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

export function Thumb({ m, bot }: { m?: Msg; bot: BotKey }) {
  if (bot === 'security') return <span className="stream-thumb bot-security" aria-hidden="true"><SentinelArt viewBox="98 42 124 112" /></span>;
  const url = m ? mediaUrl(m) : bot === 'job' ? '/assets/secretario.png' : null;
  const art = <span className={`thumb-art ${bot}`}><BotArtwork bot={bot} /></span>;
  return <span className={`stream-thumb bot-${bot}`} aria-hidden="true">{url ? <Img src={url} fallback={art} /> : art}</span>;
}

export function DealTag({ m }: { m: Msg }) {
  if (m.kind !== 'game') return null;
  return m.expired
    ? <span className="deal-tag ended"><span>Oferta encerrada</span></span>
    : <span className="deal-tag" aria-label="Grátis: 100% de desconto"><b>-100%</b><span>Grátis</span></span>;
}

// ---------- Aviso rápido (toast) ----------

const ToastContext = createContext<(text: string) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [text, setText] = useState('');
  const timer = useRef<number>(undefined);
  const show = useCallback((value: string) => {
    setText(value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setText(''), 2400);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toast" role="status" aria-live="polite" hidden={!text}>{text}</div>
    </ToastContext.Provider>
  );
}
