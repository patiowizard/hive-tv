/**
 * How an Outlook event's free text becomes what the TV shows. The server
 * applies these once per sync so the browser only receives display-ready
 * fields. Approved in the calendar mockups (brief, 2026-11-10).
 */

/** Labels that say nothing on a HIVE screen ("Purdue HIVE Event: Coffee with Coach"). */
const GENERIC_LABELS = new Set(['event', 'hive event', 'purdue hive event', 'purdue hive']);

/** The room most events use; the slide leaves it implied. */
export const DEFAULT_ROOM = 'BHEE 270';

export interface EventText {
  /** Small label above the title, from "Label: Title". */
  kicker?: string;
  title: string;
  /** Trailing "(...)" detail, e.g. "Optional · Weekly". */
  detail?: string;
}

function squash(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * "Fireside Chat: Prady Modukuru (Co-Founder/CEO of Sync.co)" →
 * kicker "Fireside Chat", title "Prady Modukuru", detail "Co-Founder/CEO of Sync.co".
 * A colon between digits ("1:1", "6:30") is not a label separator.
 */
export function splitSubject(subject: string): EventText {
  let text = squash(subject) || 'Untitled event';
  let detail: string | undefined;
  const trailing = /\s*\(([^()]*)\)\s*$/.exec(text);
  if (trailing && trailing.index > 0) {
    detail = squash(trailing[1]!.replace(/;/g, ' ·')) || undefined;
    text = text.slice(0, trailing.index).trim();
  }
  const colon = /(?<!\d):(?!\d)/.exec(text);
  if (colon) {
    const label = text.slice(0, colon.index).trim();
    const title = text.slice(colon.index + 1).trim();
    if (label && title) {
      return { ...(GENERIC_LABELS.has(label.toLowerCase()) ? {} : { kicker: label }), title, ...(detail ? { detail } : {}) };
    }
  }
  return { title: text, ...(detail ? { detail } : {}) };
}

/**
 * Normalises the many ways people type the room. Online meetings never show;
 * the default room is returned as-is so the slide can hide it.
 */
export function cleanPlace(location: string | null | undefined): string | undefined {
  const text = squash(location ?? '');
  if (!text) return undefined;
  if (/teams|zoom|webex|online/i.test(text)) return undefined;
  const bhee = /BHEE\s*(\d{3}[A-Z]?(?:\s*\/\s*\d{3}[A-Z]?)?)/i.exec(text) ?? /HIVE\s+(\d{3})\b/i.exec(text);
  if (bhee) return `BHEE ${bhee[1]!.replace(/\s*\/\s*/g, ' & ').toUpperCase()}`;
  return text;
}

/** Same start and end, and one title contains the other: keep the longer one. */
export function mergeDuplicates<T extends { start: string; end: string; title: string }>(events: readonly T[]): T[] {
  const kept: T[] = [];
  for (const event of events) {
    const index = kept.findIndex((other) => other.start === event.start && other.end === event.end
      && (other.title.toLowerCase().includes(event.title.toLowerCase()) || event.title.toLowerCase().includes(other.title.toLowerCase())));
    if (index === -1) kept.push(event);
    else if (event.title.length > kept[index]!.title.length) kept[index] = event;
  }
  return kept;
}

const timeFormatters = new Map<string, Intl.DateTimeFormat>();
function parts(instant: number, timeZone: string) {
  let formatter = timeFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit', hour12: true });
    timeFormatters.set(timeZone, formatter);
  }
  const values = Object.fromEntries(formatter.formatToParts(instant).map((part) => [part.type, part.value]));
  return { clock: `${values.hour}:${values.minute}`, period: String(values.dayPeriod).toUpperCase() };
}

/** "6:00 – 7:00 PM", "11:00 AM – 12:30 PM", "6:00 PM – 2:30 AM". */
export function formatSpan(start: string, end: string, timeZone: string): string {
  const a = parts(Date.parse(start), timeZone);
  const b = parts(Date.parse(end), timeZone);
  const sameDay = Date.parse(end) - Date.parse(start) < 24 * 3_600_000 && a.period === b.period
    && new Date(Date.parse(start)).toLocaleDateString('en-US', { timeZone }) === new Date(Date.parse(end)).toLocaleDateString('en-US', { timeZone });
  return sameDay ? `${a.clock} – ${b.clock} ${b.period}` : `${a.clock} ${a.period} – ${b.clock} ${b.period}`;
}
