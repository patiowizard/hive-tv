import { useMemo } from 'react';
import { displayConfig } from '../config.ts';
import type { DisplayData, SlackMessage } from '../data/types.ts';
import { EdgeDecor } from './Decor.tsx';
import { useMessageFeed } from '../hooks/useMessageFeed.ts';

function formatWhen(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: displayConfig.timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(Date.parse(iso));
}

function Channel({ label, messages, status, active }: { label: string; messages: SlackMessage[]; status: DisplayData['slack']['status']; active: boolean }) {
  // API is newest first; the screen reads like a chat from oldest to newest.
  const shown = useMemo(() => status === 'ok' ? [...messages].reverse() : [], [messages, status]);
  const contentKey = JSON.stringify(shown);
  const { ref, faded } = useMessageFeed(contentKey, active);
  const emptyLabel = status === 'not-configured' ? 'Not connected yet' : status === 'unavailable' ? 'Temporarily unavailable' : 'All quiet';
  const emptyText = status === 'ok' ? `Nothing new in ${label}.` : 'Newest messages will show here.';

  return (
    <div className="channel">
      <h3 className="channel__name">
        <span className="gold">#</span>
        {label.slice(1)}
      </h3>
      <div className={`channel__body${faded ? ' channel__body--faded' : ''}`}>
        {shown.length === 0 ? (
          <div className="channel__empty">
            <p className="channel__empty-label">{emptyLabel}</p>
            <p>{emptyText}</p>
          </div>
        ) : (
          <div className="channel__scroll" ref={ref} tabIndex={0} aria-label={`${label} messages, newest at bottom`}>
          <ol className="messages" aria-live="off">
            {shown.map((message) => (
              <li key={message.id}>
                <p className="message__meta">
                  <span className="message__author">{message.authorName}</span>
                  <span className="message__time">{formatWhen(message.postedAt)}</span>
                </p>
                <p className="message__text">{message.text}</p>
              </li>
            ))}
          </ol>
          </div>
        )}
      </div>
    </div>
  );
}

export function SlackSlide({ data, active = true }: { data: DisplayData['slack']; active?: boolean }) {
  const [first, second] = displayConfig.slackChannels;
  return (
    <section className="slide slide--slack">
      <EdgeDecor />
      <header className="slide-head">
        <span className="tab">Slack</span>
        <h2 className="headline">
          What’s <span className="gold">happening</span>
        </h2>
      </header>
      <div className="channels">
        <Channel label={first.label} messages={data[first.key]} status={data.channelStates?.[first.key].status ?? data.status} active={active} />
        <Channel label={second.label} messages={data[second.key]} status={data.channelStates?.[second.key].status ?? data.status} active={active} />
      </div>
    </section>
  );
}
