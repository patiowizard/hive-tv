const formatter = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Indiana/Indianapolis', hour: 'numeric', minute: '2-digit', hour12: true });
export function ClockSlide({ now }: { now: number }) {
  return <section className="slide clock-slide" aria-label="Current Purdue local time">
    <svg className="clock-honeycomb" viewBox="0 0 3840 2160" aria-hidden="true"><g fill="none" stroke="#CFB991" strokeWidth="10" opacity=".17"><path d="M3100 -140 3273 -40 3273 160 3100 260 2927 160 2927 -40Z"/><path d="M600 1900 773 2000 773 2200 600 2300 427 2200 427 2000Z"/></g></svg>
    <i className="clock-band clock-band--left" aria-hidden="true"/><i className="clock-band clock-band--right" aria-hidden="true"/><i className="clock-band clock-band--line" aria-hidden="true"/>
    <time dateTime={new Date(now).toISOString()}>{formatter.format(now)}</time>
  </section>;
}
