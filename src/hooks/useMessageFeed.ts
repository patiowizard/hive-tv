import { useLayoutEffect, useRef, useState } from 'react';

/** Natural-height chat anchored at the newest day, without resetting on unchanged API polls. */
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
    const updateFade = () => setFaded(viewport.scrollTop > 2);
    const interrupt = () => { interrupted = true; cancelAnimationFrame(frame); };
    const position = () => {
      cancelAnimationFrame(frame);
      const latestDay = list.querySelectorAll<HTMLElement>('.message-day');
      const heading = latestDay.item(latestDay.length - 1);
      // Offsets are in stage pixels, unaffected by the display's CSS scale.
      const dayTop = heading ? list.offsetTop + heading.offsetTop : 0;
      const end = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
      const oversized = viewport.scrollHeight - dayTop > viewport.clientHeight;
      const start = oversized ? Math.min(end, Math.max(0, dayTop - 24)) : end;
      viewport.scrollTop = start;
      updateFade();
      // Scroll the entire latest day when its combined messages overflow, even
      // when every individual post fits. Older days stay manually accessible.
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
