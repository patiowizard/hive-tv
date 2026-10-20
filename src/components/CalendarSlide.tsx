import { EdgeDecor } from './Decor.tsx';
import { displayConfig } from '../config.ts';
import type { DisplayData } from '../data/types.ts';
import { WEEKDAY_SHORT, eventsByDay, formatClock, formatWeekRange, weekOf } from '../lib/calendar.ts';

const MAX_EVENTS_PER_DAY = 5;

function emptyMessage(status: DisplayData['calendar']['status'], eventCount: number): string | null {
  if (status === 'not-configured') return 'Outlook calendar pending';
  if (status === 'unavailable') return 'Calendar temporarily unavailable';
  return eventCount === 0 ? 'No events scheduled this week' : null;
}

export function CalendarSlide({ data, now }: { data: DisplayData['calendar']; now: number }) {
  const { timeZone } = displayConfig;
  const week = weekOf(now, timeZone);
  const crossesYear = week[0]!.year !== week[6]!.year;
  const showEvents = data.status === 'ok';
  const grouped = eventsByDay(showEvents ? data.events : [], week, timeZone);
  const visibleEvents = [...grouped.values()].reduce((count, list) => count + list.length, 0);
  const message = emptyMessage(data.status, visibleEvents);

  return (
    <section className="slide slide--calendar">
      <EdgeDecor />
      <header className="slide-head">
        <span className="tab">This week</span>
        <h2 className={`headline${crossesYear ? ' headline--year-range' : ''}`}>
          {formatWeekRange(week)} {!crossesYear && <span className="gold">{week[0]!.year}</span>}
        </h2>
      </header>

      <div className="week">
        {week.map((day) => {
          const events = grouped.get(day.key) ?? [];
          return (
            <div key={day.key} className={day.isToday ? 'day day--today' : 'day'} aria-current={day.isToday ? 'date' : undefined}>
              {day.isToday && <span className="day__flag">Today</span>}
              <p className="day__name">{WEEKDAY_SHORT[day.weekdayIndex]}</p>
              <p className="day__number">{day.day}</p>
              <ul className="day__events">
                {events.slice(0, MAX_EVENTS_PER_DAY).map((event) => (
                  <li key={event.id}>
                    <span className="event__time">{event.allDay ? 'All day' : formatClock(event.start, timeZone)}</span>
                    <span className="event__title">{event.title}</span>
                  </li>
                ))}
                {events.length > MAX_EVENTS_PER_DAY && <li className="event__more">+{events.length - MAX_EVENTS_PER_DAY} more</li>}
              </ul>
            </div>
          );
        })}
      </div>

      {message && <p className="cal-note">{message}</p>}
    </section>
  );
}
