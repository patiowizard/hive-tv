import { Fragment, useMemo } from 'react';
import { displayConfig } from '../config.ts';
import type { DisplayData, SlackMessage } from '../data/types.ts';
import { EdgeDecor } from './Decor.tsx';
import { useMessageFeed } from '../hooks/useMessageFeed.ts';
import { groupMessageDays } from '../lib/slack-days.ts';
import { slackInlineParts } from '../lib/slack-inline.ts';
import type { SlackChannel } from '../lib/schedule.ts';

function formatWhen(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: displayConfig.timeZone,
    hour: 'numeric',
    minute: '2-digit',
  }).format(Date.parse(iso));
}

function Channel({ label, messages, status, active, now }: { label: string; messages: SlackMessage[]; status: DisplayData['slack']['status']; active: boolean; now: number }) {
  // API is newest first; the screen reads like a chat from oldest to newest.
  const days = useMemo(() => groupMessageDays(status === 'ok' ? messages : [], now, displayConfig.timeZone), [messages, status, now]);
  const contentKey = JSON.stringify(days);
  const latestId = days.at(-1)?.messages.at(-1)?.id;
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
        {days.length === 0 ? (
          <div className="channel__empty">
            <p className="channel__empty-label">{emptyLabel}</p>
            <p>{emptyText}</p>
          </div>
        ) : (
          <div className="channel__scroll" ref={ref} tabIndex={0} aria-label={`${label} messages, newest at bottom`}>
            <ol className="messages" aria-live="off">
              {days.map(day => <Fragment key={day.key}>
                <li className="message-day"><p>{day.label}</p></li>
                {day.messages.map((message) => {
                  const latest = message.id === latestId;
                  return (
              <li className={`message${latest ? ' message--latest' : ''}`} key={message.id}>
                {latest && <span className="message__flag">Most recent</span>}
                <p className="message__meta">
                  <span className="message__author">{message.authorName}</span>
                  <span className="message__time">{formatWhen(message.postedAt)}</span>
                </p>
                <p className="message__text">{slackInlineParts(message.text).map((part, index) => part.bold ? <strong key={index}>{part.text}</strong> : part.text)}</p>
              </li>
                  );
                })}
              </Fragment>)}
            </ol>
          </div>
        )}
      </div>
    </div>
  );
}

export function SlackSlide({ data, channel = 'announcements', active = true, now = Date.now() }: { data: DisplayData['slack']; channel?: SlackChannel; active?: boolean; now?: number }) {
  // One channel per pass, alternating like Instagram/LinkedIn on the social slide.
  const shown = displayConfig.slackChannels.find(item => item.key === channel)!;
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
        <Channel key={shown.key} label={shown.label} messages={data[shown.key]} status={data.channelStates?.[shown.key].status ?? data.status} active={active} now={now} />
      </div>
    </section>
  );
}
