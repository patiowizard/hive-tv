import test from 'node:test';
import assert from 'node:assert/strict';
import { groupMessageDays } from '../src/lib/slack-days.ts';

const zone = 'America/Indiana/Indianapolis';
const message = (id: string, postedAt: string) => ({ id, postedAt, authorName: 'Synthetic', text: 'Synthetic test' });

test('day dividers group chronological messages and Today follows Purdue midnight, not UTC', () => {
  const data = [message('new', '2026-10-22T04:01:00Z'), message('late', '2026-10-22T03:59:00Z'), message('early', '2026-10-21T16:00:00Z')];
  const groups = groupMessageDays(data, Date.parse('2026-10-22T04:05:00Z'), zone);
  assert.deepEqual(groups.map(group => [group.key, group.label, group.messages.map(m => m.id)]), [
    ['2026-10-21', 'Wednesday, October 21', ['early', 'late']],
    ['2026-10-22', 'Today', ['new']],
  ]);
  const nextDay = groupMessageDays(data, Date.parse('2026-10-23T04:01:00Z'), zone);
  assert.equal(nextDay[1]!.label, 'Thursday, October 22');
  assert.deepEqual(groupMessageDays([], Date.now(), zone), []);
});

test('DST fallback keeps both 1:30 AM occurrences in one day; old-year dividers include the year', () => {
  const repeated = [message('second', '2026-11-01T06:30:00Z'), message('first', '2026-11-01T05:30:00Z')];
  assert.equal(groupMessageDays(repeated, Date.parse('2026-11-01T12:00:00Z'), zone).length, 1);
  const old = groupMessageDays([message('old', '2025-12-31T17:00:00Z')], Date.parse('2026-01-01T17:00:00Z'), zone);
  assert.match(old[0]!.label, /2025/);
});
