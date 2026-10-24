import { useLayoutEffect, useRef, useState } from 'react';

/** Natural-height chat anchored at the newest post, without resetting on unchanged API polls. */
export function useMessageFeed(contentKey: string, active: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [faded, setFaded] = useState(false);

  useLayoutEffect(() => {
    const viewport = ref.current;
    if (!viewport) return;
    const list = viewport.querySelector<HTMLOListElement>('.messages');
    if (!list) { setFaded(false); return; }
    let frame = 0;
    let cancelled = false;
    let interrupted = false;
    let startedAt = 0;
    let trimmed = false;
    // A hidden older card leaves clean space above, so there is nothing to fade.
    const updateFade = () => setFaded(!trimmed && viewport.scrollTop > 2);
    const trim = (top: number | null) => {
      trimmed = top !== null;
      for (const item of list.children) (item as HTMLElement).classList.toggle('message--clipped', top !== null && (item as HTMLElement).offsetTop < top);
    };
    const interrupt = () => { interrupted = true; cancelAnimationFrame(frame); trim(null); updateFade(); };
    const position = () => {
      cancelAnimationFrame(frame);
      const latest = list.lastElementChild as HTMLElement | null;
      const end = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
      const oversized = latest && latest.offsetHeight > viewport.clientHeight - 40;
      const start = oversized ? Math.min(end, Math.max(0, latest.offsetTop - 24)) : end;
      viewport.scrollTop = start;
      // Normal feeds show whole cards only; an oversized newest post scrolls instead.
      trim(oversized ? null : viewport.scrollTop);
      updateFade();
      // Only a post taller than the column needs automatic movement. All text
      // remains present and can also be scrolled manually; rows never clamp.
      if (!oversized || !active || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      startedAt = performance.now();
      const travelMs = (end - start) / 28 * 1000;
      const cycleMs = 6_000 + travelMs + 12_000;
      const tick = (now: number) => {
        if (cancelled || interrupted) return;
        const progress = (now - startedAt) % cycleMs;
        viewport.scrollTop = start + Math.min(end - start, Math.max(0, progress - 6_000) * 0.028);
        updateFade();
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };
    viewport.addEventListener('scroll', updateFade, { passive: true });
    viewport.addEventListener('wheel', interrupt, { passive: true });
    viewport.addEventListener('touchstart', interrupt, { passive: true });
    const observer = new ResizeObserver(() => { if (!interrupted) position(); });
    observer.observe(viewport);
    observer.observe(list);
    position();
    void document.fonts.ready.then(() => { if (!cancelled && !interrupted) position(); });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      viewport.removeEventListener('scroll', updateFade);
      viewport.removeEventListener('wheel', interrupt);
      viewport.removeEventListener('touchstart', interrupt);
    };
  }, [contentKey, active]);

  return { ref, faded };
}
