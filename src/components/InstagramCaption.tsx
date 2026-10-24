import { useLayoutEffect, useRef } from 'react';
import { useReducedMotion } from '../hooks/useReducedMotion.ts';
import { displayConfig } from '../config.ts';

/** Full source caption in the existing eight-line reading area. */
export function InstagramCaption({ caption, active, budgetMs = displayConfig.timing.slotMs - displayConfig.timing.fadeMs }: {
  caption: string; active: boolean; budgetMs?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  useLayoutEffect(() => {
    const viewport = ref.current;
    const text = viewport?.firstElementChild;
    if (!viewport || !text) return;
    let frame = 0;
    let cancelled = false;
    let interrupted = false;
    let elapsed = 0;
    let lastTime: number | null = null;
    let end = 0;
    let speed = 0.028;
    const startHold = Math.min(6000, budgetMs * 0.1);
    const endHold = Math.min(12_000, budgetMs * 0.1);
    const stop = () => { interrupted = true; cancelAnimationFrame(frame); };
    const keydown = (event: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) stop();
    };
    const tick = (now: number) => {
      if (cancelled || interrupted) return;
      // A suspended/hidden tab must not jump past unread text on returning.
      if (lastTime !== null && !document.hidden) elapsed += Math.min(100, now - lastTime);
      lastTime = now;
      const cycle = startHold + end / speed + endHold;
      const phase = elapsed % cycle;
      viewport.scrollTop = Math.min(end, Math.max(0, phase - startHold) * speed);
      frame = requestAnimationFrame(tick);
    };
    const measure = () => {
      if (cancelled || interrupted) return;
      cancelAnimationFrame(frame);
      viewport.scrollTop = 0;
      elapsed = 0;
      lastTime = null;
      end = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
      const travelBudget = Math.max(1, budgetMs - startHold - endHold);
      speed = Math.max(0.028, end / travelBudget);
      if (active && !reduced && end > 1) frame = requestAnimationFrame(tick);
    };
    viewport.addEventListener('wheel', stop, { passive: true });
    viewport.addEventListener('touchstart', stop, { passive: true });
    viewport.addEventListener('keydown', keydown);
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(text);
    measure();
    void document.fonts.ready.then(measure);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      viewport.removeEventListener('wheel', stop);
      viewport.removeEventListener('touchstart', stop);
      viewport.removeEventListener('keydown', keydown);
    };
  }, [caption, active, reduced, budgetMs]);
  return <div ref={ref} className="post__caption post__caption--scroll" tabIndex={0} aria-label="Instagram caption; scroll to read">
    <p className="post__caption-text">{caption}</p>
  </div>;
}
