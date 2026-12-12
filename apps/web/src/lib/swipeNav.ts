// Arrastar o dedo para o lado na própria tela passa de seção (Painel, Mensagens, Salvos, Arquivo),
// como páginas lado a lado: dedo para a esquerda traz a próxima, para a direita volta à anterior.
//
// Para o movimento ficar liso: só transform e opacity mudam (a placa de vídeo compõe, sem refazer
// layout), no máximo uma vez por quadro, e a seção nova só é montada depois que a antiga saiu de
// cena — o trabalho pesado do React acontece com a tela já invisível.
import { useEffect, useRef, type RefObject } from 'react';

/** Distância mínima (px) para o arraste trocar de seção. */
export const PAGE_SWIPE_AT = 72;
/** Arraste curto mas rápido (px/ms) também vale. */
export const PAGE_SWIPE_FLICK = 0.45;
/** Começar colado na borda é o gesto de voltar do Android, não troca de seção. */
export const EDGE_GUARD = 24;
/** Duração (ms) da saída da seção antiga. */
export const LEAVE_MS = 140;

/**
 * Para qual seção o arraste leva, ou null quando não vale: curto e lento, mais vertical que
 * horizontal, fora de uma seção (Ajustes) ou já na ponta.
 */
export function pageSwipeTarget(current: number, count: number, dx: number, dy: number, ms = Infinity): number | null {
  if (current < 0 || Math.abs(dx) < Math.abs(dy) * 1.3) return null;
  const fast = Math.abs(dx) >= 30 && Math.abs(dx) / Math.max(ms, 1) >= PAGE_SWIPE_FLICK;
  if (Math.abs(dx) < PAGE_SWIPE_AT && !fast) return null;
  const next = current + (dx < 0 ? 1 : -1);
  return next >= 0 && next < count ? next : null;
}

/** Onde o arraste não troca de seção: campos, texto para copiar e faixas que rolam para o lado. */
function blocked(target: EventTarget | null, root: HTMLElement): boolean {
  if (!(target instanceof Element)) return true;
  if (target.closest('input, textarea, select, [contenteditable="true"], pre, .copy-block, .no-page-swipe, dialog')) return true;
  for (let node: Element | null = target; node && node !== root; node = node.parentElement) {
    if (node.scrollWidth > node.clientWidth + 2) {
      const overflow = getComputedStyle(node).overflowX;
      if (overflow === 'auto' || overflow === 'scroll') return true;
    }
  }
  return Boolean(window.getSelection()?.toString());
}

// Direção da última troca, para a seção nova entrar pelo lado certo.
let pendingEnter: 'from-right' | 'from-left' | null = null;
export const takeEnter = () => { const value = pendingEnter; pendingEnter = null; return value; };
/** A seção que está montando agora veio de um arraste (lido antes da entrada ser consumida). */
export const swipeEntering = () => pendingEnter !== null;

/** Seção nova montada: tira o estado de saída e anima a entrada pelo lado certo. */
export function enterPage(el: HTMLElement) {
  const enter = takeEnter();
  el.style.transition = '';
  el.style.transform = '';
  el.style.opacity = '';
  if (!enter) { el.style.willChange = ''; return () => {}; }
  el.style.willChange = 'transform, opacity';
  el.classList.remove('enter-from-right', 'enter-from-left');
  el.classList.add(`enter-${enter}`);
  const t = window.setTimeout(() => { el.classList.remove(`enter-${enter}`); el.style.willChange = ''; }, 300);
  return () => window.clearTimeout(t);
}

interface Drag { x: number; y: number; t: number; dx: number; dy: number; horizontal: boolean | null }

/**
 * Liga o gesto ao elemento: a tela acompanha o dedo e, ao soltar, troca de seção ou volta ao lugar.
 * Só toque; mouse e caneta seguem como estão.
 */
export function usePageSwipe(ref: RefObject<HTMLElement | null>, current: number, count: number, onGo: (index: number) => void) {
  // Os valores mudam a cada tela; os ouvintes ficam os mesmos e leem sempre o atual.
  const latest = useRef({ current, count, onGo });
  latest.current = { current, count, onGo };

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    let drag: Drag | null = null;
    let frame = 0;
    let shift = 0;
    let swallowUntil = 0;
    let leaving = false;

    const paint = () => {
      frame = 0;
      root.style.transform = `translate3d(${shift}px, 0, 0)`;
      root.style.opacity = String(1 - Math.min(Math.abs(shift) / window.innerWidth, 0.3));
    };

    const settle = () => {
      if (frame) { cancelAnimationFrame(frame); frame = 0; }
      root.style.transition = 'transform .2s cubic-bezier(.22,1,.36,1), opacity .2s';
      root.style.transform = '';
      root.style.opacity = '';
      window.setTimeout(() => { if (!drag && !leaving) { root.style.transition = ''; root.style.willChange = ''; } }, 220);
    };

    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      const width = window.innerWidth;
      if (leaving || event.touches.length !== 1 || latest.current.current < 0 || touch.clientX < EDGE_GUARD || touch.clientX > width - EDGE_GUARD
        || blocked(event.target, root)) { drag = null; return; }
      drag = { x: touch.clientX, y: touch.clientY, t: event.timeStamp, dx: 0, dy: 0, horizontal: null };
    };

    const onMove = (event: TouchEvent) => {
      if (!drag) return;
      const touch = event.touches[0];
      drag.dx = touch.clientX - drag.x;
      drag.dy = touch.clientY - drag.y;
      if (drag.horizontal === null) {
        if (Math.abs(drag.dx) < 10 && Math.abs(drag.dy) < 10) return;
        // A rolagem vertical tem prioridade: só vira troca de seção quando o movimento é claramente de lado.
        drag.horizontal = Math.abs(drag.dx) > Math.abs(drag.dy) * 1.3;
        if (!drag.horizontal) { drag = null; return; }
        // A tela vira uma camada própria só durante o gesto.
        root.style.transition = '';
        root.style.willChange = 'transform, opacity';
      }
      const { current: index, count: total } = latest.current;
      const edge = (drag.dx > 0 && index === 0) || (drag.dx < 0 && index === total - 1);
      // Na ponta a tela resiste, para mostrar que não há seção daquele lado.
      shift = drag.dx * (edge ? 0.12 : 0.5);
      if (!frame) frame = requestAnimationFrame(paint);
    };

    const onEnd = (event: TouchEvent) => {
      const d = drag;
      drag = null;
      if (!d?.horizontal) return;
      // O toque que terminou o arraste não pode abrir o cartão que estava embaixo do dedo.
      swallowUntil = event.timeStamp + 350;
      const { current: index, count: total, onGo } = latest.current;
      const target = event.type === 'touchend' ? pageSwipeTarget(index, total, d.dx, d.dy, event.timeStamp - d.t) : null;
      if (target === null) { settle(); return; }
      if (frame) { cancelAnimationFrame(frame); frame = 0; }
      // A seção atual sai para o lado do dedo; só então a nova é montada (enterPage tira a saída).
      leaving = true;
      const forward = target > index;
      root.style.transition = `transform ${LEAVE_MS}ms cubic-bezier(.4,0,1,1), opacity ${LEAVE_MS}ms linear`;
      root.style.transform = `translate3d(${forward ? -18 : 18}vw, 0, 0)`;
      root.style.opacity = '0';
      window.setTimeout(() => {
        leaving = false;
        pendingEnter = forward ? 'from-right' : 'from-left';
        onGo(target);
        // Se a troca não acontecer (rota igual), a tela não pode ficar invisível.
        window.setTimeout(() => { if (root.style.opacity === '0') { takeEnter(); settle(); } }, 400);
      }, LEAVE_MS);
    };

    const onClick = (event: MouseEvent) => {
      if (event.timeStamp > swallowUntil) return;
      event.preventDefault();
      event.stopPropagation();
    };

    root.addEventListener('touchstart', onStart, { passive: true });
    root.addEventListener('touchmove', onMove, { passive: true });
    root.addEventListener('touchend', onEnd);
    root.addEventListener('touchcancel', onEnd);
    root.addEventListener('click', onClick, true);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      root.removeEventListener('touchstart', onStart);
      root.removeEventListener('touchmove', onMove);
      root.removeEventListener('touchend', onEnd);
      root.removeEventListener('touchcancel', onEnd);
      root.removeEventListener('click', onClick, true);
    };
  }, [ref]);
}
