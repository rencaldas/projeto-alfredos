// Arrastar o dedo para o lado numa barra de botões passa para o botão vizinho.
import { useRef, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';

/** Distância mínima (px) para o arraste valer. */
export const SWIPE_NAV_AT = 36;

/**
 * Para onde o arraste leva, seguindo o dedo: para a direita, o próximo botão; para a esquerda,
 * o anterior. null quando não vale (curto, mais vertical que horizontal, ou já na ponta).
 */
export function swipeTarget(current: number, count: number, dx: number, dy: number): number | null {
  if (Math.abs(dx) < SWIPE_NAV_AT || Math.abs(dx) < Math.abs(dy) * 1.5) return null;
  const from = current < 0 ? (dx > 0 ? -1 : count) : current;
  const next = from + (dx > 0 ? 1 : -1);
  return next >= 0 && next < count ? next : null;
}

export function useSwipeNav(current: number, count: number, onGo: (index: number) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const swallow = useRef(false);

  return {
    onPointerDown(event: ReactPointerEvent<HTMLElement>) {
      start.current = event.pointerType === 'touch' ? { x: event.clientX, y: event.clientY } : null;
    },
    onPointerUp(event: ReactPointerEvent<HTMLElement>) {
      const s = start.current;
      start.current = null;
      if (!s) return;
      const target = swipeTarget(current, count, event.clientX - s.x, event.clientY - s.y);
      if (target === null) return;
      // O toque que terminou o arraste não pode valer também como clique no botão.
      swallow.current = true;
      window.setTimeout(() => { swallow.current = false; }, 120);
      onGo(target);
    },
    onPointerCancel() { start.current = null; },
    onClickCapture(event: ReactMouseEvent<HTMLElement>) {
      if (!swallow.current) return;
      event.preventDefault();
      event.stopPropagation();
    }
  };
}
