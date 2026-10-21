import { displayConfig } from '../config.ts';
import type { DisplayData, SlackMessage } from '../data/types.ts';
import { EdgeDecor } from './Decor.tsx';

const MAX_MESSAGES = 4;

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

function Channel({ label, messages, status }: { label: string; messages: SlackMessage[]; status: DisplayData['slack']['status'] }) {
  const shown = status === 'ok' ? messages.slice(0, MAX_MESSAGES) : [];
  const emptyLabel = status === 'not-configured' ? 'Not connected yet' : status === 'unavailable' ? 'Temporarily unavailable' : 'All quiet';
  const emptyText = status === 'ok' ? `Nothing new in ${label}.` : 'Newest messages will show here.';

  return (
    <div className="channel">
      <h3 className="channel__name">
        <span className="gold">#</span>
        {label.slice(1)}
      </h3>
      <div className="channel__body">
        {shown.length === 0 ? (
          <div className="channel__empty">
            <p className="channel__empty-label">{emptyLabel}</p>
            <p>{emptyText}</p>
          </div>
        ) : (
          <ol className="messages">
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
        )}
      </div>
    </div>
  );
}

export function SlackSlide({ data }: { data: DisplayData['slack'] }) {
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
        <Channel label={first.label} messages={data[first.key]} status={data.channelStates?.[first.key].status ?? data.status} />
        <Channel label={second.label} messages={data[second.key]} status={data.channelStates?.[second.key].status ?? data.status} />
      </div>
    </section>
  );
}
