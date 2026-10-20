/**
 * Week and day maths in one named IANA time zone. Nothing here reads the
 * machine's local zone, so the TV laptop's clock settings cannot shift a day.
 */

export interface CivilDate {
  year: number;
  /** 1-12 */
  month: number;
  day: number;
}

export interface WeekDay extends CivilDate {
  /** YYYY-MM-DD */
  key: string;
  /** 0 = Monday ... 6 = Sunday */
  weekdayIndex: number;
  isToday: boolean;
}

export const WEEKDAY_SHORT = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;
const MONTH_SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'] as const;

const formatters = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/** Wall-clock fields of an instant as seen in `timeZone`. Throws RangeError for an unknown zone. */
export function zonedParts(instantMs: number, timeZone: string) {
  const values: Record<string, number> = {};
  for (const part of partsFormatter(timeZone).formatToParts(instantMs)) {
    if (part.type !== 'literal') values[part.type] = Number(part.value);
  }
  return {
    year: values.year!,
    month: values.month!,
    day: values.day!,
    hour: values.hour!,
    minute: values.minute!,
    second: values.second!,
  };
}

export function civilDateOf(instantMs: number, timeZone: string): CivilDate {
  const { year, month, day } = zonedParts(instantMs, timeZone);
  return { year, month, day };
}

export function dateKey({ year, month, day }: CivilDate): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Calendar arithmetic on civil dates via UTC, which has no daylight-saving gaps. */
function addDays(date: CivilDate, days: number): CivilDate {
  const shifted = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate() };
}

function weekdayIndexOf(date: CivilDate): number {
  const sundayFirst = new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay();
  return (sundayFirst + 6) % 7;
}

/** The Monday-to-Sunday week containing `instantMs`, with today flagged. */
export function weekOf(instantMs: number, timeZone: string): WeekDay[] {
  const today = civilDateOf(instantMs, timeZone);
  const monday = addDays(today, -weekdayIndexOf(today));
  const todayKey = dateKey(today);
  return Array.from({ length: 7 }, (_, weekdayIndex) => {
    const date = addDays(monday, weekdayIndex);
    const key = dateKey(date);
    return { ...date, key, weekdayIndex, isToday: key === todayKey };
  });
}

/** "OCT 19 – 25", "OCT 26 – NOV 1", or with years when the week crosses New Year. */
export function formatWeekRange(week: readonly WeekDay[]): string {
  const first = week[0]!;
  const last = week[week.length - 1]!;
  const start = `${MONTH_SHORT[first.month - 1]} ${first.day}`;
  if (first.year !== last.year) {
    return `${start}, ${first.year} – ${MONTH_SHORT[last.month - 1]} ${last.day}, ${last.year}`;
  }
  if (first.month === last.month) return `${start} – ${last.day}`;
  return `${start} – ${MONTH_SHORT[last.month - 1]} ${last.day}`;
}

/** The instant a civil date begins in `timeZone` (its local midnight). */
export function startOfCivilDay(date: CivilDate, timeZone: string): number {
  const target = Date.UTC(date.year, date.month - 1, date.day);
  let guess = target;
  // Two corrections settle on the right offset around daylight-saving changes.
  for (let i = 0; i < 3; i++) {
    const p = zonedParts(guess, timeZone);
    const shownAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    guess -= shownAsUtc - target;
  }
  return guess;
}

export function msUntilNextLocalMidnight(instantMs: number, timeZone: string): number {
  const tomorrow = addDays(civilDateOf(instantMs, timeZone), 1);
  return startOfCivilDay(tomorrow, timeZone) - instantMs;
}

/**
 * Events as a future Outlook adapter should supply them. Timed events carry
 * ISO 8601 instants with an offset; all-day events carry plain YYYY-MM-DD
 * dates and an exclusive end, which is how calendars store them.
 */
export interface CalendarEvent {
  id: string;
  title: string;
  allDay: boolean;
  start: string;
  end: string;
  location?: string;
}

function parseKey(key: string): CivilDate {
  const [year, month, day] = key.split('-').map(Number);
  return { year: year!, month: month!, day: day! };
}

/** First and last local day (inclusive) an event touches. An event ending exactly at midnight does not spill into that day. */
export function eventDayRange(event: CalendarEvent, timeZone: string): { first: string; last: string } {
  if (event.allDay) {
    const lastDay = addDays(parseKey(event.end), -1);
    const first = event.start;
    const last = dateKey(lastDay);
    return { first, last: last < first ? first : last };
  }
  const start = Date.parse(event.start);
  const end = Date.parse(event.end);
  const first = dateKey(civilDateOf(start, timeZone));
  const lastInstant = end > start ? end - 1 : start;
  return { first, last: dateKey(civilDateOf(lastInstant, timeZone)) };
}

/** Events grouped under each visible day (a multi-day event appears on every day it covers), earliest first. */
export function eventsByDay(
  events: readonly CalendarEvent[],
  week: readonly WeekDay[],
  timeZone: string,
): Map<string, CalendarEvent[]> {
  const grouped = new Map<string, CalendarEvent[]>(week.map((day) => [day.key, []]));
  for (const event of events) {
    const { first, last } = eventDayRange(event, timeZone);
    for (const day of week) {
      if (day.key >= first && day.key <= last) grouped.get(day.key)!.push(event);
    }
  }
  for (const list of grouped.values()) {
    list.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start));
  }
  return grouped;
}

/** "9:30 AM" in the display zone. */
export function formatClock(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }).format(Date.parse(instant));
}
