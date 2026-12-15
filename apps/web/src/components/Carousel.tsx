import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';

const GLIDE_MS = 460;
/** Quanto a velocidade do arraste (px/ms) ainda empurra a faixa depois de soltar. */
const MOMENTUM_MS = 220;
const glides = new WeakMap<HTMLElement, number>();

const maxScroll = (track: HTMLElement) => track.scrollWidth - track.clientWidth;

function stopGlide(track: HTMLElement) {
  const frame = glides.get(track);
  if (frame === undefined) return;
  cancelAnimationFrame(frame);
  glides.delete(track);
  track.style.scrollSnapType = '';
}

/** Leva a faixa até `left` com animação. O encaixe nativo fica desligado no caminho, senão ele pula para o fim. */
export function glideTo(track: HTMLElement, left: number) {
  stopGlide(track);
  const from = track.scrollLeft;
  const to = Math.max(0, Math.min(left, maxScroll(track)));
  if (Math.abs(to - from) < 1) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { track.scrollLeft = to; return; }
  track.style.scrollSnapType = 'none';
  const start = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, Math.max(0, (now - start) / GLIDE_MS));
    track.scrollLeft = from + (to - from) * (1 - (1 - t) ** 3);
    if (t < 1) { glides.set(track, requestAnimationFrame(step)); return; }
    glides.delete(track);
    track.style.scrollSnapType = '';
  };
  glides.set(track, requestAnimationFrame(step));
}

/** Posição de rolagem que encosta cada card no começo da faixa. */
function stops(track: HTMLElement): number[] {
  const pad = parseFloat(getComputedStyle(track).paddingLeft) || 0;
  const origin = track.getBoundingClientRect().left + pad - track.scrollLeft;
  return [...track.children].map((card) => Math.min(card.getBoundingClientRect().left - origin, maxScroll(track)));
}

const nearest = (list: number[], value: number) => list.reduce((best, stop) => (Math.abs(stop - value) < Math.abs(best - value) ? stop : best), list[0] ?? 0);

/** Encosta no começo da faixa o card que acabou de ser aberto. */
export function revealInCarousel(card: HTMLElement) {
  const track = card.closest<HTMLElement>('.carousel-track');
  if (track) glideTo(track, stops(track)[[...track.children].indexOf(card)] ?? 0);
}

interface Drag { pointerId: number; startX: number; startLeft: number; lastX: number; lastTime: number; speed: number; moved: boolean }

const Arrow = ({ side, label, hidden, onClick }: { side: 'prev' | 'next'; label: string; hidden: boolean; onClick: () => void }) => (
  <button type="button" className={`carousel-arrow ${side}`} aria-label={`${side === 'prev' ? 'Cards anteriores' : 'Próximos cards'} de ${label}`} disabled={hidden} onClick={onClick}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d={side === 'prev' ? 'm14.5 5.5-6.5 6.5 6.5 6.5' : 'm9.5 5.5 6.5 6.5-6.5 6.5'} /></svg>
  </button>
);

/** Faixa de cards com setas nas laterais, arraste com o mouse e uma ponta do próximo card sempre à vista. */
export function Carousel({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const [edges, setEdges] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const track = ref.current;
    if (!track) return;
    const start = track.scrollLeft <= 2;
    const end = track.scrollLeft >= maxScroll(track) - 2;
    setEdges((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
  }, []);

  // A quantidade e a largura dos cards mudam com filtros e com o card aberto.
  useEffect(measure);

  const page = useCallback((direction: 1 | -1, whole = true) => {
    const track = ref.current;
    if (!track) return;
    const list = stops(track);
    const card = track.firstElementChild?.getBoundingClientRect().width ?? track.clientWidth;
    const jump = whole ? Math.max(1, Math.floor(track.clientWidth / card)) : 1;
    const current = list.indexOf(nearest(list, track.scrollLeft));
    glideTo(track, list[Math.max(0, Math.min(list.length - 1, current + direction * jump))] ?? 0);
  }, []);

  useEffect(() => {
    const track = ref.current;
    if (!track) return;
    const resize = new ResizeObserver(measure);
    resize.observe(track);

    const move = (event: PointerEvent) => {
      const current = drag.current;
      if (!current || event.pointerId !== current.pointerId) return;
      const distance = event.clientX - current.startX;
      if (!current.moved && Math.abs(distance) > 5) {
        current.moved = true;
        track.classList.add('is-dragging');
      }
      if (!current.moved) return;
      event.preventDefault();
      const elapsed = event.timeStamp - current.lastTime;
      if (elapsed > 0) current.speed = current.speed * 0.4 + ((event.clientX - current.lastX) / elapsed) * 0.6;
      current.lastX = event.clientX;
      current.lastTime = event.timeStamp;
      track.scrollLeft = current.startLeft - distance;
    };

    const end = (event: PointerEvent) => {
      const current = drag.current;
      if (!current || event.pointerId !== current.pointerId) return;
      drag.current = null;
      if (!current.moved) return;
      suppressClick.current = true;
      window.setTimeout(() => { suppressClick.current = false; }, 0);
      const speed = event.timeStamp - current.lastTime > 80 ? 0 : current.speed;
      glideTo(track, nearest(stops(track), track.scrollLeft - speed * MOMENTUM_MS));
      track.classList.remove('is-dragging');
    };

    // Shift + roda do mouse anda um card por vez. Trackpad e roda comum seguem com o navegador.
    const wheel = (event: WheelEvent) => {
      const delta = event.deltaX || event.deltaY;
      if (!event.shiftKey || Math.abs(delta) < 40) { stopGlide(track); return; }
      event.preventDefault();
      if (!glides.has(track)) page(delta > 0 ? 1 : -1, false);
    };
    const touch = () => stopGlide(track);

    track.addEventListener('wheel', wheel, { passive: false });
    track.addEventListener('touchstart', touch, { passive: true });
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    return () => {
      resize.disconnect();
      stopGlide(track);
      track.removeEventListener('wheel', wheel);
      track.removeEventListener('touchstart', touch);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
  }, [measure, page]);

  const startDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const track = event.currentTarget;
    if (event.pointerType !== 'mouse' || event.button !== 0 || maxScroll(track) <= 0) return;
    // No detalhe de um card aberto o mouse seleciona texto, não arrasta a faixa.
    if ((event.target as Element).closest('.showcase-body')) return;
    stopGlide(track);
    drag.current = { pointerId: event.pointerId, startX: event.clientX, startLeft: track.scrollLeft, lastX: event.clientX, lastTime: event.timeStamp, speed: 0, moved: false };
  };

  return (
    <div className="carousel" role="group" aria-label={label}>
      <div ref={ref} className="carousel-track" onScroll={measure} onPointerDown={startDrag} onDragStart={(event) => event.preventDefault()}
        onClickCapture={(event) => {
          if (!suppressClick.current) return;
          event.preventDefault();
          event.stopPropagation();
          suppressClick.current = false;
        }}>
        {children}
      </div>
      <Arrow side="prev" label={label} hidden={edges.start} onClick={() => page(-1)} />
      <Arrow side="next" label={label} hidden={edges.end} onClick={() => page(1)} />
    </div>
  );
}
