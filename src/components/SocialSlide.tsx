import { displayConfig } from '../config.ts';
import type { DisplayData, SocialPost } from '../data/types.ts';
import type { Platform } from '../lib/schedule.ts';
import { EdgeDecor, SlantPair } from './Decor.tsx';

function formatPostDate(iso: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: displayConfig.timeZone, dateStyle: 'long' }).format(Date.parse(iso));
}

export function SocialSlide({ data, platform }: { data: DisplayData['social']; platform: Platform }) {
  const account = displayConfig.accounts[platform];
  const post: SocialPost | null = data.status === 'ok' ? data.latest[platform] : null;

  // LinkedIn has no media API, so its slide centers the platform's own embed beside the QR.
  const embed = !!post?.embedUrl;

  return (
    <section className={`slide slide--social${embed ? ' slide--social-embed' : ''}`}>
      <EdgeDecor />

      <div className="social">
        <div className="media">
          <span className="tab media__tab">{account.label}</span>
          <div className="media__mat">
            {post?.embedUrl ? (
              <div className="media__embed">
                <iframe src={post.embedUrl} title={`Latest ${account.label} post`} scrolling="no" />
              </div>
            ) : post?.mediaType === 'video' ? (
              <video className="media__image" src={post.mediaUrl} autoPlay muted loop playsInline aria-label={post.mediaAlt} />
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
              {post.caption && <p className="post__caption">{post.caption}</p>}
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
