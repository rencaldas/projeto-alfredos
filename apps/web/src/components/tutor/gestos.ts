import { useEffect, useRef, type PointerEvent } from 'react';
import type { Dir } from '../../lib/tutor/jogos';

/** A casa (`data-at`) embaixo do dedo. Funciona mesmo depois que ele saiu da casa onde começou. */
export function cellUnder(event: PointerEvent): number | null {
  const cell = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-at]');
  return cell && event.currentTarget.contains(cell) ? Number(cell.dataset.at) : null;
}

const KEYS: Record<string, Dir> = { ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3, w: 0, d: 1, s: 2, a: 3 };

/** Deslizar no quadro ou usar as setas (ou WASD). Com o dedo encostado, cada `step` pixels vale mais um passo. */
export function useSwipe(onDir: (dir: Dir) => void, { step = 28, repeat = true, onTap }: { step?: number; repeat?: boolean; onTap?: (event: PointerEvent) => void } = {}) {
  const latest = useRef(onDir);
  latest.current = onDir;
  const from = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const dir = event.ctrlKey || event.metaKey || event.altKey ? undefined : KEYS[event.key.length === 1 ? event.key.toLowerCase() : event.key];
      if (dir === undefined) return;
      event.preventDefault();
      latest.current(dir);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return {
    onPointerDown: (event: PointerEvent) => { from.current = { x: event.clientX, y: event.clientY, moved: false }; event.currentTarget.setPointerCapture(event.pointerId); },
    onPointerMove: (event: PointerEvent) => {
      const start = from.current;
      if (!start || (start.moved && !repeat)) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < step) return;
      from.current = { x: event.clientX, y: event.clientY, moved: true };
      latest.current(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0);
    },
    onPointerUp: (event: PointerEvent) => { if (from.current && !from.current.moved) onTap?.(event); from.current = null; },
    onPointerCancel: () => { from.current = null; }
  };
}
