// Puxar para atualizar (só em telas de toque): arrastar para baixo a partir do topo da página.
import { useEffect, useRef, useState } from 'react';

/** Distância (px, já amortecida) que dispara a atualização. */
export const PULL_AT = 64;
const PULL_MAX = 104;

export function usePullToRefresh(onRefresh: () => Promise<unknown>, enabled = true) {
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const refresh = useRef(onRefresh);
  refresh.current = onRefresh;

  useEffect(() => {
    if (!enabled || !window.matchMedia('(pointer: coarse)').matches) return;
    let startX = 0;
    let startY = 0;
    let distance = 0;
    let tracking = false;
    let working = false;

    const start = (event: TouchEvent) => {
      if (working || event.touches.length !== 1 || window.scrollY > 0 || document.querySelector('dialog[open]')) return;
      startX = event.touches[0].clientX;
      startY = event.touches[0].clientY;
      distance = 0;
      tracking = true;
    };
    const move = (event: TouchEvent) => {
      if (!tracking) return;
      const dx = event.touches[0].clientX - startX;
      const dy = event.touches[0].clientY - startY;
      // Movimento horizontal (deslizar cartão) ou página rolada: não é puxar.
      if ((distance === 0 && Math.abs(dx) > Math.abs(dy)) || window.scrollY > 0) {
        tracking = false;
        if (distance) setPull(0);
        return;
      }
      distance = dy > 0 ? Math.min(dy * 0.5, PULL_MAX) : 0;
      setPull(distance);
    };
    const end = () => {
      if (!tracking) return;
      tracking = false;
      if (distance < PULL_AT) { setPull(0); return; }
      working = true;
      setBusy(true);
      setPull(PULL_AT);
      // Um mínimo de tempo na tela, para o giro não piscar quando a rede responde rápido.
      Promise.allSettled([refresh.current(), new Promise((resolve) => window.setTimeout(resolve, 650))]).finally(() => {
        working = false;
        setBusy(false);
        setPull(0);
      });
    };

    window.addEventListener('touchstart', start, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    window.addEventListener('touchend', end);
    window.addEventListener('touchcancel', end);
    return () => {
      window.removeEventListener('touchstart', start);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', end);
      window.removeEventListener('touchcancel', end);
    };
  }, [enabled]);

  return { pull, busy };
}
