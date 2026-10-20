import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  eventDayRange,
  eventsByDay,
  formatClock,
  formatWeekRange,
  msUntilNextLocalMidnight,
  startOfCivilDay,
  weekOf,
} from '../src/lib/calendar.ts';
import type { CalendarEvent } from '../src/lib/calendar.ts';

const TZ = 'America/Indiana/Indianapolis';
const at = (iso: string) => Date.parse(iso);
const keys = (iso: string) => weekOf(at(iso), TZ).map((d) => d.key);
const today = (iso: string) => weekOf(at(iso), TZ).find((d) => d.isToday)!.key;

test('a Tuesday gives a Monday to Sunday week with only today flagged', () => {
  const week = weekOf(at('2026-10-20T16:00:00Z'), TZ);
  assert.deepEqual(week.map((d) => d.key), [
    '2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24', '2026-10-25',
  ]);
  assert.equal(week.filter((d) => d.isToday).length, 1);
  assert.equal(week[1]!.isToday, true);
  assert.equal(week[1]!.weekdayIndex, 1);
});

test('Sunday stays in its week and Monday starts the next one', () => {
  assert.equal(keys('2026-10-25T16:00:00Z')[0], '2026-10-19');
  assert.equal(today('2026-10-25T16:00:00Z'), '2026-10-25');
  assert.equal(keys('2026-10-26T16:00:00Z')[0], '2026-10-26');
  assert.equal(weekOf(at('2026-10-26T16:00:00Z'), TZ)[0]!.isToday, true);
});

test('the day follows Indianapolis, not UTC, around local midnight', () => {
  // 2026-10-21T03:59:59Z is 23:59:59 EDT on the 20th; one second later is the 21st.
  assert.equal(today('2026-10-21T03:59:59Z'), '2026-10-20');
  assert.equal(today('2026-10-21T04:00:00Z'), '2026-10-21');
  // Early UTC morning is still the previous evening in Indiana.
  assert.equal(today('2026-10-26T02:00:00Z'), '2026-10-25');
  assert.equal(keys('2026-10-26T02:00:00Z')[0], '2026-10-19');
});

test('results do not depend on the machine time zone', () => {
  const original = process.env.TZ;
  try {
    for (const machineZone of ['Pacific/Auckland', 'America/Los_Angeles', 'UTC']) {
      process.env.TZ = machineZone;
      assert.equal(today('2026-10-21T03:59:59Z'), '2026-10-20', machineZone);
    }
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});

test('daylight saving: spring forward 2026-03-08 and fall back 2026-11-01', () => {
  assert.equal(today('2026-03-09T03:59:59Z'), '2026-03-08');
  assert.equal(today('2026-03-09T04:00:00Z'), '2026-03-09');
  assert.deepEqual(keys('2026-03-08T12:00:00Z').slice(0, 1), ['2026-03-02']);
  // After the fall back Indiana is on EST (UTC-5).
  assert.equal(today('2026-11-02T04:59:59Z'), '2026-11-01');
  assert.equal(today('2026-11-02T05:00:00Z'), '2026-11-02');
  assert.equal(weekOf(at('2026-11-01T12:00:00Z'), TZ).length, 7);
});

test('month, year and leap-day boundaries', () => {
  assert.deepEqual(keys('2026-12-31T17:00:00Z').filter((k, i) => i === 0 || i === 6), ['2026-12-28', '2027-01-03']);
  assert.deepEqual(keys('2028-02-29T17:00:00Z').filter((k, i) => i === 0 || i === 6), ['2028-02-28', '2028-03-05']);
  assert.equal(today('2028-02-29T17:00:00Z'), '2028-02-29');
  assert.equal(keys('2026-03-01T17:00:00Z')[0], '2026-02-23');
});

test('week range labels', () => {
  assert.equal(formatWeekRange(weekOf(at('2026-10-20T16:00:00Z'), TZ)), 'OCT 19 – 25');
  assert.equal(formatWeekRange(weekOf(at('2026-10-28T16:00:00Z'), TZ)), 'OCT 26 – NOV 1');
  assert.equal(formatWeekRange(weekOf(at('2026-12-31T17:00:00Z'), TZ)), 'DEC 28, 2026 – JAN 3, 2027');
});

test('local midnight is found correctly, including on 23 and 25 hour days', () => {
  const hour = 3_600_000;
  assert.equal(startOfCivilDay({ year: 2026, month: 10, day: 21 }, TZ), at('2026-10-21T04:00:00Z'));
  assert.equal(startOfCivilDay({ year: 2026, month: 11, day: 2 }, TZ), at('2026-11-02T05:00:00Z'));
  assert.equal(msUntilNextLocalMidnight(at('2026-10-20T23:00:00Z'), TZ), at('2026-10-21T04:00:00Z') - at('2026-10-20T23:00:00Z'));
  // Fall back: 00:30 EDT on Nov 1 has 24.5 hours left because the day is 25 hours long.
  assert.equal(msUntilNextLocalMidnight(at('2026-11-01T04:30:00Z'), TZ), 24.5 * hour);
  // Spring forward: the day is 23 hours, so 00:30 EST has 22.5 hours left.
  assert.equal(msUntilNextLocalMidnight(at('2026-03-08T05:30:00Z'), TZ), 22.5 * hour);
});

const timed = (id: string, start: string, end: string): CalendarEvent => ({ id, title: id, allDay: false, start, end });

test('events land on the local day they occupy', () => {
  const week = weekOf(at('2026-10-20T16:00:00Z'), TZ);
  const events: CalendarEvent[] = [
    timed('late', '2026-10-20T14:00:00-04:00', '2026-10-20T15:00:00-04:00'),
    timed('early', '2026-10-20T09:00:00-04:00', '2026-10-20T10:00:00-04:00'),
    timed('overnight', '2026-10-21T22:00:00-04:00', '2026-10-22T01:00:00-04:00'),
    timed('ends-at-midnight', '2026-10-23T20:00:00-04:00', '2026-10-24T00:00:00-04:00'),
    timed('other-week', '2026-10-28T10:00:00-04:00', '2026-10-28T11:00:00-04:00'),
    { id: 'all-day', title: 'all-day', allDay: true, start: '2026-10-24', end: '2026-10-25' },
    { id: 'multi', title: 'multi', allDay: true, start: '2026-10-24', end: '2026-10-27' },
  ];
  const grouped = eventsByDay(events, week, TZ);
  const ids = (key: string) => grouped.get(key)!.map((e) => e.id);
  assert.deepEqual(ids('2026-10-20'), ['early', 'late']);
  assert.deepEqual(ids('2026-10-21'), ['overnight']);
  assert.deepEqual(ids('2026-10-22'), ['overnight']);
  assert.deepEqual(ids('2026-10-23'), ['ends-at-midnight']);
  assert.deepEqual(ids('2026-10-24'), ['all-day', 'multi']);
  assert.deepEqual(ids('2026-10-25'), ['multi']);
  assert.ok(![...grouped.values()].flat().some((e) => e.id === 'other-week'));
});

test('late evening UTC events use the Indianapolis date', () => {
  const range = eventDayRange(timed('x', '2026-10-21T02:30:00Z', '2026-10-21T03:30:00Z'), TZ);
  assert.deepEqual(range, { first: '2026-10-20', last: '2026-10-20' });
});

test('an empty event list still yields seven empty days', () => {
  const grouped = eventsByDay([], weekOf(at('2026-10-20T16:00:00Z'), TZ), TZ);
  assert.equal(grouped.size, 7);
  assert.ok([...grouped.values()].every((list) => list.length === 0));
});

test('clock times are shown in the display zone', () => {
  assert.equal(formatClock('2026-10-20T13:30:00Z', TZ), '9:30 AM');
  assert.equal(formatClock('2026-11-02T05:00:00Z', TZ), '12:00 AM');
});

test('an unknown time zone is rejected rather than silently using local time', () => {
  assert.throws(() => weekOf(0, 'Not/AZone'), RangeError);
});
