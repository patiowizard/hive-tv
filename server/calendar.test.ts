import { mkdtempSync, readFileSync, writeFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CalendarPoller, toCalendarEvent, wallTimeToIso } from './calendar.ts';
import type { CalendarCode } from './calendar.ts';
import { parseConfig } from './config.ts';

const TZ = 'America/Indiana/Indianapolis';
const CONFIG = {
  tenantId: '4130bd39-7c53-419c-b1e5-8758d6d63f21', clientId: '75d8064e-052c-4d1d-9c90-ab2f6afea97a',
  clientSecret: 'test-secret', mailbox: 'HIVE@purdue.edu', pollIntervalMs: 60_000, timeZone: TZ, windowDays: 8,
};

test('wall-clock times convert to instants on both sides of daylight saving', () => {
  assert.equal(wallTimeToIso('2026-11-10T18:00:00.0000000', TZ), '2026-11-10T23:00:00.000Z');
  assert.equal(wallTimeToIso('2026-07-10T18:00:00.0000000', TZ), '2026-07-10T22:00:00.000Z');
  assert.equal(wallTimeToIso('2026-11-01T03:00:00.0000000', TZ), '2026-11-01T08:00:00.000Z');
});

test('Graph events map to display fields; cancelled events are skipped', () => {
  const raw = { id: 'a', subject: 'Fireside Chat: Prady Modukuru', isAllDay: false, isCancelled: false,
    start: { dateTime: '2026-11-10T18:00:00.0000000' }, end: { dateTime: '2026-11-10T19:00:00.0000000' }, location: { displayName: 'BHEE 270 (Purdue HIVE)' } };
  assert.deepEqual(toCalendarEvent(raw, TZ), { id: 'a', kicker: 'Fireside Chat', title: 'Prady Modukuru', allDay: false,
    start: '2026-11-10T23:00:00.000Z', end: '2026-11-11T00:00:00.000Z', location: 'BHEE 270' });
  assert.equal(toCalendarEvent({ ...raw, isCancelled: true }, TZ), null);
  const allDay = toCalendarEvent({ ...raw, isAllDay: true, start: { dateTime: '2026-11-12T00:00:00.0000000' }, end: { dateTime: '2026-11-13T00:00:00.0000000' } }, TZ)!;
  assert.equal(allDay.start, '2026-11-12');
  assert.equal(allDay.end, '2026-11-13');
  assert.throws(() => toCalendarEvent({ id: 'x' }, TZ));
});

function fakeGraph(responses: Array<(url: string, init?: RequestInit) => Response>) {
  const calls: string[] = [];
  const fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push(String(url));
    const next = responses.shift();
    if (!next) throw new Error('unexpected request');
    return next(String(url), init);
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}
const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const token = json({ access_token: 't', expires_in: 3600 });
const event = { id: 'e1', subject: 'Hack Night', isAllDay: false, start: { dateTime: '2026-11-13T20:00:00' }, end: { dateTime: '2026-11-13T23:00:00' }, location: { displayName: 'BHEE 270' } };

test('a sync reads one mailbox, reuses its token and retains its last snapshot throughout an outage', async () => {
  let now = Date.parse('2026-11-10T15:00:00Z');
  const graph = fakeGraph([token, json({ value: [event] }), json({ value: [event, { ...event, id: 'e2', subject: 'Coffee with Coach' }] })]);
  const poller = new CalendarPoller(CONFIG, { fetch: graph.fetch, now: () => now });
  assert.equal(poller.snapshot().status, 'unavailable');
  await poller.sync();
  assert.deepEqual(poller.snapshot().events.map(e => e.id), ['e1']);
  assert.match(graph.calls[1]!, /\/users\/HIVE%40purdue\.edu\/calendarView\?/);
  await poller.sync();
  assert.equal(graph.calls.length, 3, 'token is cached between syncs');
  assert.equal(poller.snapshot().events.length, 2);
  now += 3 * 24 * 60 * 60_000;
  await assert.rejects(poller.sync());
  assert.equal(poller.snapshot().status, 'ok');
  assert.equal(poller.snapshot().events.length, 2);
  assert.equal(poller.diagnostic().lastSyncedAt, '2026-11-10T15:00:00.000Z');
});

test('failures report sanitized codes and never upstream text', async () => {
  const cases: Array<[Array<(url: string) => Response>, CalendarCode]> = [
    [[json({ error: 'invalid_client', error_description: 'secret value abc' }, 401)], 'auth_failed'],
    [[token, json({ error: { message: 'nope' } }, 403)], 'access_denied'],
    [[token, json({}, 404)], 'mailbox_not_found'],
    [[token, json({ nope: true })], 'invalid_response'],
  ];
  for (const [responses, code] of cases) {
    const logged: CalendarCode[] = [];
    const poller = new CalendarPoller({ ...CONFIG, pollIntervalMs: 3_600_000 }, { fetch: fakeGraph(responses).fetch, log: c => logged.push(c) });
    poller.start();
    await new Promise(resolve => setTimeout(resolve, 20));
    poller.stop();
    assert.deepEqual(logged, [code]);
    assert.equal(JSON.stringify(poller.snapshot()).includes('secret'), false);
  }
});

test('Microsoft settings are all-or-nothing and validated', () => {
  const base = { HIVE_SERVER_HOST: '127.0.0.1' };
  assert.equal(parseConfig(base).calendar, null);
  const full = { ...base, MICROSOFT_TENANT_ID: CONFIG.tenantId, MICROSOFT_CLIENT_ID: CONFIG.clientId, MICROSOFT_CLIENT_SECRET: 's', MICROSOFT_CALENDAR_MAILBOX: 'HIVE@purdue.edu' };
  const parsed = parseConfig(full).calendar!;
  assert.equal(parsed.mailbox, 'HIVE@purdue.edu');
  assert.equal(parsed.pollIntervalMs, 60_000);
  assert.throws(() => parseConfig({ ...full, MICROSOFT_CLIENT_SECRET: '' }), /MICROSOFT_CLIENT_SECRET/);
  assert.throws(() => parseConfig({ ...full, MICROSOFT_TENANT_ID: 'purdue' }), /GUID/);
  assert.throws(() => parseConfig({ ...full, CALENDAR_POLL_SECONDS: '5' }), /CALENDAR_POLL_SECONDS/);
});


test('calendar cache survives restart, rejects a different mailbox and replaces on a successful empty read', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'hive-calendar-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cachePath = join(dir, 'calendar.json');
  const now = () => Date.parse('2026-11-12T15:00:00Z');
  const first = new CalendarPoller(CONFIG, { cachePath, now, fetch: fakeGraph([token, json({ value: [event] })]).fetch });
  await first.sync();
  assert.equal(statSync(cachePath).mode & 0o777, 0o600);
  const saved = readFileSync(cachePath, 'utf8');
  assert.equal(saved.includes('test-secret'), false);
  const restarted = new CalendarPoller(CONFIG, { cachePath, now, fetch: fakeGraph([token, json({}, 503)]).fetch });
  await assert.rejects(restarted.sync(), /rate_limited/);
  assert.deepEqual(restarted.snapshot(), first.snapshot());
  assert.equal(readFileSync(cachePath, 'utf8'), saved, 'failed reads preserve the on-disk snapshot');
  assert.equal(new CalendarPoller({ ...CONFIG, mailbox: 'other@purdue.edu' }, { cachePath, now }).snapshot().status, 'unavailable');
  const recovered = new CalendarPoller(CONFIG, { cachePath, now, fetch: fakeGraph([token, json({ value: [] })]).fetch });
  await recovered.sync();
  assert.deepEqual(new CalendarPoller(CONFIG, { cachePath, now }).snapshot(), { status: 'ok', events: [] });
  writeFileSync(cachePath, '{broken');
  assert.equal(new CalendarPoller(CONFIG, { cachePath, now }).snapshot().status, 'unavailable');
});

test('cache write failure keeps live events available', async () => {
  const codes: CalendarCode[] = [];
  const poller = new CalendarPoller(CONFIG, { cachePath: '/dev/null/calendar.json', log: code => codes.push(code),
    fetch: fakeGraph([token, json({ value: [event] })]).fetch });
  await poller.sync();
  assert.equal(poller.snapshot().events.length, 1);
  assert.ok(codes.includes('cache_write_failed'));
});
