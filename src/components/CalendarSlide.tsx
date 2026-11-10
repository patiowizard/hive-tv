import { EdgeDecor } from './Decor.tsx';
import { displayConfig } from '../config.ts';
import type { DisplayData } from '../data/types.ts';
import { useColumnScroll } from '../hooks/useColumnScroll.ts';
import type { CalendarEvent, WeekDay } from '../lib/calendar.ts';
import { WEEKDAY_SHORT, dayColumns, formatWeekRange, rollingDays, upcomingByDay } from '../lib/calendar.ts';
import { DEFAULT_ROOM, formatSpan } from '../lib/calendar-text.ts';

/**
 * Rolling week from the HIVE Outlook calendar (approved concept A, 2026-11-10):
 * today first and wider in gold, the next six days after it, Saturday and
 * Sunday stacked in one narrower column. Busy days scroll like the Slack feed.
 */

const WIDTH = { today: '1.25fr', weekend: '.6fr', day: '1fr' };

function statusNote(status: DisplayData['calendar']['status']): string | null {
  if (status === 'not-configured') return 'Outlook calendar not connected';
  if (status === 'unavailable') return 'Calendar temporarily unavailable';
  return null;
}

function EventItem({ event, now }: { event: CalendarEvent; now: number }) {
  const { timeZone } = displayConfig;
  const live = !event.allDay && Date.parse(event.start) <= now && now < Date.parse(event.end);
  const place = event.location && event.location !== DEFAULT_ROOM ? event.location : null;
  const sub = [place, event.detail].filter(Boolean).join(' · ');
  return (
    <li className={`cal-ev${live ? ' cal-ev--now' : ''}`}>
      {live && <p className="cal-ev__live">Happening now</p>}
      <p className="cal-ev__time">{event.allDay ? 'All day' : formatSpan(event.start, event.end, timeZone)}</p>
      {event.kicker && <p className="cal-ev__kicker">{event.kicker}</p>}
      <p className="cal-ev__title">{event.title}</p>
      {sub && <p className="cal-ev__sub">{sub}</p>}
    </li>
  );
}

function DaySection({ day, events, stacked, ok, active, now }: {
  day: WeekDay; events: CalendarEvent[]; stacked: boolean; ok: boolean; active: boolean; now: number;
}) {
  // Restart scrolling only when the day's events change, not on every clock tick.
  const contentKey = `${day.key}|${JSON.stringify(events)}|${events.filter(event => !event.allDay && Date.parse(event.start) <= now && now < Date.parse(event.end)).map(event => event.id).join(',')}`;
  const { ref, fade } = useColumnScroll(contentKey, active);
  const name = WEEKDAY_SHORT[day.weekdayIndex];
  return (
    <div className={`cal-sec${day.isToday ? ' cal-sec--today' : ''}`} aria-current={day.isToday ? 'date' : undefined}>
      {stacked
        ? <p className="cal-sec__name">{name} <span className="cal-sec__num-inline">{day.day}</span></p>
        : <><p className="cal-sec__name">{name}</p><p className="cal-sec__num">{day.day}</p></>}
      <div ref={ref} className={`cal-sec__events${fade.top ? ' fade-top' : ''}${fade.bottom ? ' fade-bottom' : ''}`}>
        {ok && (events.length
          ? <ul>{events.map((event) => <EventItem key={event.id} event={event} now={now} />)}</ul>
          : <p className="cal-sec__open">Open</p>)}
      </div>
    </div>
  );
}

export function CalendarSlide({ data, now, active = true }: { data: DisplayData['calendar']; now: number; active?: boolean }) {
  const { timeZone } = displayConfig;
  const days = rollingDays(now, timeZone);
  const columns = dayColumns(days);
  const ok = data.status === 'ok';
  const grouped = upcomingByDay(ok ? data.events : [], days, now, timeZone);
  const crossesYear = days[0]!.year !== days[days.length - 1]!.year;
  const note = statusNote(data.status);
  const widths = columns.map((column) => column.some((day) => day.isToday) ? WIDTH.today : column.length === 2 ? WIDTH.weekend : WIDTH.day);

  return (
    <section className="slide slide--calendar">
      <EdgeDecor />
      <header className="slide-head">
        <span className="tab">Coming up</span>
        <h2 className={`headline${crossesYear ? ' headline--year-range' : ''}`}>
          {formatWeekRange(days)} {!crossesYear && <span className="gold">{days[days.length - 1]!.year}</span>}
        </h2>
        {note && <p className="cal-note">{note}</p>}
      </header>
      <div className="cal-grid" style={{ gridTemplateColumns: widths.join(' ') }}>
        {columns.map((column) => {
          const today = column.some((day) => day.isToday);
          return (
            <div key={column[0]!.key} className={`cal-col${today ? ' cal-col--today' : ''}${column.length === 2 ? ' cal-col--pair' : ''}`}>
              {today && <span className="cal-col__flag">Today</span>}
              {column.map((day) => (
                <DaySection key={day.key} day={day} events={grouped.get(day.key) ?? []} stacked={column.length === 2} ok={ok} active={active} now={now} />
              ))}
            </div>
          );
        })}
      </div>
    </section>
  );
}
