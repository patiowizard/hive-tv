import { useEffect, useRef, useState } from 'react';
import { displayConfig } from '../config.ts';
import type { DisplayData, SocialPost } from '../data/types.ts';
import type { Platform } from '../lib/schedule.ts';
import { EdgeDecor, SlantPair } from './Decor.tsx';
import { useReducedMotion } from '../hooks/useReducedMotion.ts';
import { InstagramCarousel } from './InstagramCarousel.tsx';
import { InstagramCaption } from './InstagramCaption.tsx';

function LinkedInEmbed({ post, active, budgetMs }: { post: SocialPost; active: boolean; budgetMs: number }) {
  const viewport = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);
  const reduced = useReducedMotion();
  const height = Math.max(650, Math.min(12_000, post.embedHeight || 1500));
  const scrolls = post.embedMediaType === 'image' || post.embedMediaType === 'none';
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    el.scrollTop = 0;
    if (!active || !loaded || reduced || !scrolls) return;
    let frame = 0;
    let began = 0;
    let interrupted = false;
    const stop = () => { interrupted = true; cancelAnimationFrame(frame); };
    const tick = (now: number) => {
      if (interrupted) return;
      if (!began) began = now;
      const distance = el.scrollHeight - el.clientHeight;
      const startHold = Math.min(6000, budgetMs * 0.1);
      const endHold = Math.min(12_000, budgetMs * 0.1);
      const speed = Math.max(0.032, distance / Math.max(1, budgetMs - startHold - endHold));
      const travel = distance / speed;
      const phase = (now - began) % (startHold + travel + endHold);
      el.scrollTop = Math.min(distance, Math.max(0, phase - startHold) * speed);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    el.addEventListener('wheel', stop, { passive: true });
    el.addEventListener('touchstart', stop, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('wheel', stop);
      el.removeEventListener('touchstart', stop);
    };
  }, [post.embedUrl, post.embedMediaType, scrolls, height, active, loaded, reduced, budgetMs]);
  return <div className="media__embed" ref={viewport} tabIndex={0} aria-label="LinkedIn post; scroll to read">
    <div className="media__embed-content" style={{ height: height * 2.5 }}>
      <iframe src={post.embedUrl} title="Latest LinkedIn post" scrolling="no" style={{ height }} onLoad={() => setLoaded(true)} />
    </div>
  </div>;
}

function ReelVideo({ post, active }: { post: SocialPost; active: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (active) void video.play().catch(() => {});
    else { video.pause(); video.currentTime = 0; }
  }, [post.mediaUrl, active]);
  return <video ref={ref} className="media__image" src={post.mediaUrl} muted loop playsInline preload="metadata" aria-label={post.mediaAlt} />;
}

function formatPostDate(iso: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: displayConfig.timeZone, dateStyle: 'long' }).format(Date.parse(iso));
}

export function SocialSlide({ data, platform, active, budgetMs = displayConfig.timing.slotMs - displayConfig.timing.fadeMs }: {
  data: DisplayData['social']; platform: Platform; active: boolean; budgetMs?: number;
}) {
  const account = displayConfig.accounts[platform];
  const post: SocialPost | null = data.status === 'ok' ? data.latest[platform] : null;

  // LinkedIn has no media API, so its slide is built around the platform's own embed:
  // the card already carries the name, date and caption, leaving only the QR beside it.
  if (post?.embedUrl) {
    return (
      <section className="slide slide--linkedin">
        <EdgeDecor />
        <div className="linkedin">
          <div className="media__mat linkedin__card">
            <LinkedInEmbed key={post.embedUrl} post={post} active={active} budgetMs={budgetMs} />
          </div>
          <div className="linkedin__aside">
            <span className="tab">{account.label}</span>
            <h2 className="headline linkedin__headline">
              Latest
              <br />
              <span className="gold">post</span>
            </h2>
            <div className="qr linkedin__qr">
              <img src={post.qrImageUrl} alt={`QR code for the ${account.label} post`} />
            </div>
            <p className="scan__text">
              Scan to open
              <br />
              the post on <span className="gold">{account.label}</span>
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="slide slide--social">
      <EdgeDecor />

      <div className="social">
        <div className="media">
          <span className="tab media__tab">{account.label}</span>
          <div className="media__mat">
            {post?.mediaItems && post.mediaItems.length > 1 ? (
              <InstagramCarousel key={post.id} items={post.mediaItems} active={active} budgetMs={budgetMs} />
            ) : post?.mediaType === 'video' ? (
              <ReelVideo post={post} active={active} />
            ) : post ? (
              <img className="media__image" src={post.mediaUrl} alt={post.mediaAlt} />
            ) : (
              <div className="media__empty">
                <svg viewBox="0 0 1300 1625" aria-hidden="true">
                  <SlantPair x0={820} width={90} height={1625} />
                </svg>
                <p className="media__empty-title">Post image</p>
                <p className="media__empty-note">Not connected yet</p>
              </div>
            )}
          </div>
          <span className="media__underline" />
        </div>

        <div className="post">
          <h2 className="headline">
            Latest <span className="gold">post</span>
          </h2>
          <p className="post__handle">{account.handle}</p>
          {post ? (
            <>
              <p className="post__date">{formatPostDate(post.publishedAt)}</p>
              {post.caption && (platform === 'instagram'
                ? <InstagramCaption key={post.id} caption={post.caption} active={active} budgetMs={budgetMs} />
                : <p className="post__caption">{post.caption}</p>)}
            </>
          ) : (
            <p className="post__caption post__caption--empty">The newest {account.label} post, its caption and its date show here.</p>
          )}
          <div className="scan">
            <div className="qr">
              {post ? <img src={post.qrImageUrl} alt={`QR code for the ${account.label} post`} /> : <span className="qr__empty">Post QR</span>}
            </div>
            <p className="scan__text">
              Scan to open
              <br />
              the post on <span className="gold">{account.label}</span>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
