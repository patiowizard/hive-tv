import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanPlace, formatSpan, mergeDuplicates, splitSubject } from '../src/lib/calendar-text.ts';
import { dayColumns, rollingDays, upcomingByDay } from '../src/lib/calendar.ts';
import type { CalendarEvent } from '../src/lib/calendar.ts';

const TZ = 'America/Indiana/Indianapolis';

test('"Label: Title (detail)" splits into kicker, title and detail', () => {
  assert.deepEqual(splitSubject('Fireside Chat:  Prady Modukuru (Co-Founder/CEO of Sync.co)'),
    { kicker: 'Fireside Chat', title: 'Prady Modukuru', detail: 'Co-Founder/CEO of Sync.co' });
  assert.deepEqual(splitSubject('Purdue Hackers: Hack Night '), { kicker: 'Purdue Hackers', title: 'Hack Night' });
});

test('generic HIVE labels are dropped and semicolons in details become dots', () => {
  assert.deepEqual(splitSubject('Purdue HIVE Event: Coffee with Coach (Optional; Weekly)'), { title: 'Coffee with Coach', detail: 'Optional · Weekly' });
});

test('a colon between digits is not a label separator', () => {
  assert.deepEqual(splitSubject('1:1 Sessions:  Tom Burns'), { kicker: '1:1 Sessions', title: 'Tom Burns' });
  assert.deepEqual(splitSubject('Standup at 9:30'), { title: 'Standup at 9:30' });
  assert.deepEqual(splitSubject('buildPurdue Nightshift'), { title: 'buildPurdue Nightshift' });
  assert.deepEqual(splitSubject('   '), { title: 'Untitled event' });
});

test('rooms are normalised and online meetings never show', () => {
  assert.equal(cleanPlace('BHEE 270 (Purdue HIVE)'), 'BHEE 270');
  assert.equal(cleanPlace('Purdue HIVE - BHEE 270'), 'BHEE 270');
  assert.equal(cleanPlace('Purdue HIVE 270'), 'BHEE 270');
  assert.equal(cleanPlace('HIVE (BHEE 270/280)'), 'BHEE 270 & 280');
  assert.equal(cleanPlace('BHEE 280F'), 'BHEE 280F');
  assert.equal(cleanPlace('Microsoft Teams Meeting'), undefined);
  assert.equal(cleanPlace(''), undefined);
  assert.equal(cleanPlace('Armory'), 'Armory');
});

test('same-time duplicates keep the longer title; different times both stay', () => {
  const a = { start: 's', end: 'e', title: 'HIVE Accelerator' };
  const b = { start: 's', end: 'e', title: 'HIVE Accelerator presentation session' };
  const c = { start: 's2', end: 'e2', title: 'HIVE Accelerator' };
  assert.deepEqual(mergeDuplicates([a, b, c]), [b, c]);
});

test('time spans share AM/PM when they can and show both across noon or midnight', () => {
  assert.equal(formatSpan('2026-11-10T23:00:00Z', '2026-11-11T00:00:00Z', TZ), '6:00 – 7:00 PM');
  assert.equal(formatSpan('2026-11-12T16:00:00Z', '2026-11-12T17:30:00Z', TZ), '11:00 AM – 12:30 PM');
  assert.equal(formatSpan('2026-11-10T23:00:00Z', '2026-11-11T07:30:00Z', TZ), '6:00 PM – 2:30 AM');
});

const days = (iso: string) => rollingDays(Date.parse(iso), TZ);

test('the window starts today and keeps Saturday with its Sunday', () => {
  const tue = days('2026-11-10T15:00:00Z');
  assert.equal(tue[0]!.key, '2026-11-10');
  assert.equal(tue[0]!.isToday, true);
  assert.equal(tue.length, 7);
  assert.deepEqual(dayColumns(tue).map(c => c.map(d => d.day)), [[10], [11], [12], [13], [14, 15], [16]]);
  // Sunday + 6 lands on Saturday, so the following Sunday joins it.
  const sun = days('2026-11-15T15:00:00Z');
  assert.equal(sun.length, 8);
  assert.deepEqual(dayColumns(sun).map(c => c.map(d => d.day)), [[15], [16], [17], [18], [19], [20], [21, 22]]);
  // Saturday: today and Sunday share the first column.
  assert.deepEqual(dayColumns(days('2026-11-14T15:00:00Z'))[0]!.map(d => d.day), [14, 15]);
});

const ev = (id: string, start: string, end: string, allDay = false): CalendarEvent => ({ id, title: id, allDay, start, end });

test('overnight events stay on their start day, finished events drop off, all-day spans every day', () => {
  const now = Date.parse('2026-11-10T20:00:00Z'); // 3 PM local Tuesday
  const window = rollingDays(now, TZ);
  const grouped = upcomingByDay([
    ev('done', '2026-11-10T14:00:00Z', '2026-11-10T15:00:00Z'),
    ev('overnight', '2026-11-10T23:00:00Z', '2026-11-11T07:30:00Z'),
    ev('trip', '2026-11-11', '2026-11-13', true),
  ], window, now, TZ);
  assert.deepEqual(grouped.get('2026-11-10')!.map(e => e.id), ['overnight']);
  assert.deepEqual(grouped.get('2026-11-11')!.map(e => e.id), ['trip']);
  assert.deepEqual(grouped.get('2026-11-12')!.map(e => e.id), ['trip']);
  assert.deepEqual(grouped.get('2026-11-13')!.map(e => e.id), []);
});
