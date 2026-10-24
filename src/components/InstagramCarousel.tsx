import { useEffect, useRef, useState } from 'react';
import type { SocialMediaItem } from '../data/types.ts';
import { useReducedMotion } from '../hooks/useReducedMotion.ts';
import { displayConfig } from '../config.ts';

const PAGE_MS = 10_000;
const SWIPE_MS = 700;

function CarouselPage({ item, active, onReady }: { item: SocialMediaItem; active: boolean; onReady: (id: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!video.current) return;
    if (active) void video.current.play().catch(() => {});
    else { video.current.pause(); video.current.currentTime = 0; }
  }, [active]);
  return <div className="carousel__page">
    {item.mediaType === 'video'
      ? <video ref={video} src={item.mediaUrl} muted loop playsInline preload="auto" aria-label={item.mediaAlt} onLoadedData={() => onReady(item.id)} />
      : <img src={item.mediaUrl} alt={item.mediaAlt} onLoad={() => onReady(item.id)} />}
  </div>;
}

export function InstagramCarousel({ items, active, budgetMs = displayConfig.timing.slotMs - displayConfig.timing.fadeMs }: {
  items: SocialMediaItem[]; active: boolean; budgetMs?: number;
}) {
  const [index, setIndex] = useState(0);
  const [animate, setAnimate] = useState(false);
  const [ready, setReady] = useState<Set<string>>(() => new Set());
  const [visible, setVisible] = useState(() => !document.hidden);
  const reduced = useReducedMotion();
  const count = items.length;
  // Fit every page into the selected slot. The caller reserves the outgoing fade.
  const pageMs = Math.max(1, Math.min(PAGE_MS, Math.floor(budgetMs / count)));
  const swipeMs = Math.min(SWIPE_MS, pageMs * 0.4);
  const mediaKey = items.map(item => `${item.id}:${item.mediaUrl}`).join('|');
  const next = items[(index + 1) % count];
  const current = items[index % count];
  const canAdvance = !!current && !!next && ready.has(current.id) && ready.has(next.id);
  const markReady = (id: string) => setReady(old => old.has(id) ? old : new Set([...old, id]));

  useEffect(() => {
    const change = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', change);
    return () => document.removeEventListener('visibilitychange', change);
  }, []);
  useEffect(() => { setAnimate(false); setIndex(0); }, [active, mediaKey]);
  useEffect(() => {
    if (!active || !visible || !canAdvance || count < 2 || index === count) return;
    const timer = window.setTimeout(() => { setAnimate(true); setIndex(i => i + 1); }, pageMs);
    return () => window.clearTimeout(timer);
  }, [active, visible, canAdvance, count, index, pageMs]);
  useEffect(() => {
    // The extra first page lets the final swipe move forward seamlessly. Reset
    // to its identical original after the transition, never swipe backwards.
    if (index !== count) return;
    const timer = window.setTimeout(() => { setAnimate(false); setIndex(0); }, reduced ? 0 : swipeMs);
    return () => window.clearTimeout(timer);
  }, [index, count, reduced, swipeMs]);

  return <div className="carousel" role="group" aria-roledescription="carousel" aria-label={`Instagram carousel, page ${index % count + 1} of ${count}`}>
    <div className="carousel__track" style={{ transform: `translateX(-${index * 100}%)`, transition: animate && !reduced ? `transform ${swipeMs}ms cubic-bezier(.22,.61,.36,1)` : 'none' }}>
      {[...items, items[0]!].map((item, position) => <CarouselPage key={`${item.id}-${position}`} item={item}
        active={active && visible && position === index} onReady={markReady} />)}
    </div>
  </div>;
}
