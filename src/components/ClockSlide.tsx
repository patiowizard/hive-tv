const formatter = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Indiana/Indianapolis', hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true });
export function ClockSlide({ now }: { now: number }) {
  return <section className="slide clock-slide" aria-label="Current Purdue local time">
    <svg className="clock-honeycomb" viewBox="0 0 3840 2160" aria-hidden="true"><g fill="none" stroke="#CFB991" strokeWidth="28" opacity=".17"><path d="M3100 -500 3620 -200 3620 400 3100 700 2580 400 2580 -200Z"/><path d="M600 1460 1120 1760 1120 2360 600 2660 80 2360 80 1760Z"/></g></svg>
    <i className="clock-band clock-band--left" aria-hidden="true"/><i className="clock-band clock-band--right" aria-hidden="true"/><i className="clock-band clock-band--line" aria-hidden="true"/>
    <time dateTime={new Date(now).toISOString()}>{formatter.format(now).replace(/\s[AP]M$/, '')}</time>
  </section>;
}
