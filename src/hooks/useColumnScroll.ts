import { useLayoutEffect, useRef, useState } from 'react';

/** Same pacing as the Slack feed: 6 s at the top, 28 px/s down, 6 s at the bottom, then loop. */
const HOLD_TOP_MS = 6_000;
const HOLD_BOTTOM_MS = 6_000;
const PX_PER_MS = 0.028;

/**
 * Auto-scrolls one calendar day when its events are taller than the column,
 * and reports which edges should fade. Long single words shrink rather than
 * break mid-word. Offsets are stage pixels, unaffected by the display scale.
 */
export function useColumnScroll(contentKey: string, active: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [fade, setFade] = useState({ top: false, bottom: false });

  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    let cancelled = false;
    const fitWords = () => {
      for (const el of box.querySelectorAll<HTMLElement>('.cal-ev__title, .cal-ev__time')) {
        el.style.fontSize = '';
        let size = parseFloat(getComputedStyle(el).fontSize);
        while (el.scrollWidth > el.clientWidth + 1 && size > 44) { size -= 2; el.style.fontSize = `${size}px`; }
      }
    };
    fitWords();
    void document.fonts.ready.then(() => { if (!cancelled) fitWords(); });
    let frame = 0;
    const end = () => Math.max(0, box.scrollHeight - box.clientHeight);
    const update = () => setFade(previous => {
      const next = { top: box.scrollTop > 2, bottom: box.scrollTop < end() - 2 };
      return next.top === previous.top && next.bottom === previous.bottom ? previous : next;
    });
    box.scrollTop = 0;
    update();
    if (end() <= 0 || !active || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => { cancelled = true; };
    const startedAt = performance.now();
    const tick = (now: number) => {
      const travel = end() / PX_PER_MS;
      const progress = (now - startedAt) % (HOLD_TOP_MS + travel + HOLD_BOTTOM_MS);
      box.scrollTop = Math.min(end(), Math.max(0, progress - HOLD_TOP_MS) * PX_PER_MS);
      update();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelled = true; cancelAnimationFrame(frame); };
  }, [contentKey, active]);

  return { ref, fade };
}
