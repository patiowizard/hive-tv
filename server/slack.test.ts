import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SlackPoller } from './slack.ts';
import type { SlackPollerConfig } from './slack.ts';

// Every ID, credential, name and message below is an explicitly synthetic test
// fixture. Fetch is always injected: no test contacts a real Slack account.
const BASE = Date.parse('2026-10-21T16:00:00Z');
const TOKEN = 'xoxb-synthetic-test-credential';
const ANNOUNCEMENTS = 'CANNOUNCE';
const SOCIAL = 'CSOCIAL';
const TEAM = 'TTEST';
const config = (overrides: Partial<SlackPollerConfig> = {}): SlackPollerConfig => ({
  token: TOKEN, teamId: TEAM, channels: { announcements: ANNOUNCEMENTS, socialEvents: SOCIAL },
  pollIntervalMs: 60_000, staleAfterMs: 15 * 60_000, windowDays: 7,
  maxMessages: 12, resolveNames: false, ...overrides,
});
const timestamp = (offsetSeconds: number) => `${Math.floor(BASE / 1000) + offsetSeconds}.000001`;
const message = (offsetSeconds: number, content = `synthetic message ${offsetSeconds}`, extra: Record<string, unknown> = {}) => ({
  type: 'message', ts: timestamp(offsetSeconds), text: content, user: 'USYNTH', ...extra,
});
const json = (value: unknown, status = 200, headers: HeadersInit = {}) => new Response(JSON.stringify(value), {
  status, headers: { 'Content-Type': 'application/json', ...headers },
});
const history = (messages: unknown[] = [], extra: Record<string, unknown> = {}) => json({ ok: true, messages, has_more: false, ...extra });
const identity = () => json({ ok: true, team_id: TEAM, url: 'https://synthetic-hive.slack.com/', user_id: 'UBOT', bot_id: 'BSYNTH' });

interface Call { method: string; params: URLSearchParams; init: RequestInit; url: URL }
function setup(
  handler: (call: Call) => Response | Promise<Response>,
  overrides: Partial<SlackPollerConfig> = {},
) {
  const calls: Call[] = [];
  const logs: string[] = [];
  const clock = { value: BASE };
  const fetcher = (async (input: URL | RequestInfo, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const call = { url, method: url.pathname.split('/').at(-1)!, params: url.searchParams, init };
    calls.push(call);
    return handler(call);
  }) as typeof globalThis.fetch;
  const poller = new SlackPoller(config(overrides), { fetch: fetcher, now: () => clock.value, log: (code) => logs.push(code) });
  return { poller, calls, clock, logs };
}
const historyCalls = (calls: Call[]) => calls.filter((call) => call.method === 'conversations.history');
const authCalls = (calls: Call[]) => calls.filter((call) => call.method === 'auth.test');

test('full paragraph text survives beyond the old cutoff and Slack emoji render in the snapshot', async () => {
  const content = 'Synthetic paragraph.\n\n'.repeat(700) + 'END :tada: :melting_face:';
  const { poller } = setup(({ method }) => method === 'auth.test' ? identity() : history([message(-10, content)]));
  await poller.refresh();
  assert.equal(poller.snapshot().announcements[0]!.text, content.replace(':tada:', '🎉').replace(':melting_face:', '🫠'));
});

test('starts unavailable, authenticates bot/workspace, and reads only the exact two configured channels', async () => {
  const { poller, calls } = setup(({ method }) => method === 'auth.test' ? identity() : history());
  assert.equal(poller.snapshot().status, 'unavailable');
  assert.equal(poller.snapshot().channelStates!.announcements.error, 'waiting');
  await poller.refresh();
  assert.deepEqual(calls.map((call) => call.method), ['auth.test', 'conversations.history', 'conversations.history']);
  assert.deepEqual(historyCalls(calls).map((call) => call.params.get('channel')), [ANNOUNCEMENTS, SOCIAL]);
  for (const call of calls) {
    assert.equal(call.url.origin, 'https://slack.com');
    assert.equal(String(call.url).includes(TOKEN), false);
    assert.equal(new Headers(call.init.headers).get('Authorization'), `Bearer ${TOKEN}`);
    assert.equal(call.init.redirect, 'error');
    assert.equal(call.init.signal instanceof AbortSignal, true);
    assert.equal(String(call.init.body ?? '').includes(TOKEN), false);
  }
  assert.equal(poller.snapshot().status, 'ok');
  assert.equal(poller.snapshot().channelStates!.announcements.lastSyncedAt, new Date(BASE).toISOString());
});

test('rejects the wrong workspace and non-bot identities before any history calls', async () => {
  for (const [body, code] of [
    [{ ok: true, team_id: 'TOTHER', bot_id: 'BOTHER' }, 'workspace_mismatch'],
    [{ ok: true, team_id: TEAM, user_id: 'UHUMAN' }, 'bot_required'],
  ] as const) {
    const { poller, calls } = setup(() => json(body));
    await poller.refresh();
    assert.equal(historyCalls(calls).length, 0);
    assert.equal(poller.snapshot().status, 'unavailable');
    assert.equal(poller.snapshot().channelStates!.announcements.error, code);
  }
});

test('an unset social-events channel stays empty and unconfigured and is never queried', async () => {
  const { poller, calls } = setup(({ method }) => method === 'auth.test' ? identity() : history([message(-10)]), {
    channels: { announcements: ANNOUNCEMENTS },
  });
  assert.equal(poller.snapshot().channelStates!.socialEvents.status, 'not-configured');
  assert.equal(poller.snapshot().channelStates!.socialEvents.error, 'not_configured');
  await poller.refresh();
  assert.deepEqual(historyCalls(calls).map((call) => call.params.get('channel')), [ANNOUNCEMENTS]);
  assert.equal(poller.snapshot().status, 'ok');
  assert.deepEqual(poller.snapshot().socialEvents, []);
  assert.equal(poller.snapshot().channelStates!.socialEvents.status, 'not-configured');
});

test('a workspace HTTPS URL pins auth.test without requiring a team ID', async () => {
  const { poller } = setup(({ method }) => method === 'auth.test' ? identity() : history(), {
    teamId: undefined, workspaceUrl: 'https://SYNTHETIC-HIVE.slack.com/',
  });
  await poller.refresh();
  assert.equal(poller.snapshot().status, 'ok');
  assert.equal((poller.diagnostics() as { verifiedTeamId: string }).verifiedTeamId, TEAM);
});

test('wrong workspace URLs and missing/unsafe workspace pins are rejected', async () => {
  const { poller, calls } = setup(({ method }) => method === 'auth.test' ? identity() : history(), {
    teamId: undefined, workspaceUrl: 'https://different-synthetic.slack.com',
  });
  await poller.refresh();
  assert.equal(poller.snapshot().channelStates!.announcements.error, 'workspace_mismatch');
  assert.equal(historyCalls(calls).length, 0);
  assert.throws(() => new SlackPoller(config({ teamId: undefined, workspaceUrl: undefined })), /Invalid Slack poller configuration/);
  for (const workspaceUrl of ['http://synthetic-hive.slack.com', 'https://synthetic-hive.slack.com.evil.test', 'https://user:password@synthetic-hive.slack.com', 'https://slack.com', 'not a URL']) {
    assert.throws(() => new SlackPoller(config({ teamId: undefined, workspaceUrl })), /Invalid Slack poller configuration/);
  }
});

test('identity is reused during normal polls and revalidated hourly', async () => {
  const { poller, calls, clock } = setup(({ method }) => method === 'auth.test' ? identity() : history());
  await poller.refresh();
  clock.value += 60_000;
  await poller.refresh();
  assert.equal(authCalls(calls).length, 1);
  clock.value += 60 * 60_000;
  await poller.refresh();
  assert.equal(authCalls(calls).length, 2);
});

test('configuration is copied; duplicate or malformed channel allowlists are rejected safely', async () => {
  const original = config();
  const channels: string[] = [];
  const poller = new SlackPoller(original, { now: () => BASE, fetch: (async (input: URL | RequestInfo) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('auth.test')) return identity();
    channels.push(url.searchParams.get('channel')!);
    return history();
  }) as typeof globalThis.fetch });
  original.channels.announcements = 'COTHER';
  original.token = 'different';
  await poller.refresh();
  assert.deepEqual(channels, [ANNOUNCEMENTS, SOCIAL]);
  assert.throws(() => new SlackPoller(config({ channels: { announcements: SOCIAL, socialEvents: SOCIAL } })), /Invalid Slack poller configuration/);
  assert.throws(() => new SlackPoller(config({ channels: { announcements: 'https://example.test', socialEvents: SOCIAL } })), /Invalid Slack poller configuration/);
});

test('keeps newest text-bearing top-level messages; excludes replies, system/hidden/invalid/out-of-window content', async () => {
  const root = message(-50, 'synthetic root');
  const fixtures = [
    message(-90, 'synthetic older'),
    message(-10, 'synthetic newest'),
    { ...root, thread_ts: root.ts },
    message(-1, 'synthetic reply', { thread_ts: timestamp(-50) }),
    message(-2, 'synthetic join', { subtype: 'channel_join' }),
    message(-3, 'synthetic deletion', { subtype: 'message_deleted' }),
    message(-4, 'synthetic hidden', { hidden: true }),
    message(-5, '', { attachments: [{ text: 'synthetic attachment' }] }),
    message(-6, 'synthetic wrong channel', { channel: 'COTHER' }),
    message(-7, 'synthetic bad timestamp', { ts: '1e30' }),
    message(-8 * 86400, 'synthetic expired'),
    message(10, 'synthetic future'),
    message(-20, 'synthetic app', { subtype: 'bot_message', bot_id: 'BSYNTH', user: undefined }),
  ];
  const { poller } = setup(({ method, params }) => method === 'auth.test' ? identity()
    : history(params.get('channel') === ANNOUNCEMENTS ? fixtures : []));
  await poller.refresh();
  const result = poller.snapshot().announcements;
  assert.deepEqual(result.map((entry) => entry.text), ['synthetic newest', 'synthetic app', 'synthetic root', 'synthetic older']);
  assert.equal(result[0]!.id, `${ANNOUNCEMENTS}:${timestamp(-10)}`);
  assert.equal(result[0]!.postedAt, new Date(BASE - 10_000).toISOString());
  assert.equal(result[0]!.authorName, 'Slack member');
  assert.equal(result[1]!.authorName, 'Slack app');
});

test('timestamp ordering retains microseconds and handles fractional timestamp lengths safely', async () => {
  const seconds = String(BASE / 1000 - 1);
  const { poller } = setup(({ method }) => method === 'auth.test' ? identity() : history([
    message(-1, 'synthetic a', { ts: `${seconds}.1` }),
    message(-1, 'synthetic b', { ts: `${seconds}.100001` }),
    message(-1, 'synthetic c', { ts: `${seconds}.099999` }),
  ]));
  await poller.refresh();
  assert.deepEqual(poller.snapshot().announcements.map((entry) => entry.text), ['synthetic b', 'synthetic a', 'synthetic c']);
});

test('paginates with the fixed page size until enough eligible messages; deduplicates repeated IDs', async () => {
  const { poller, calls } = setup(({ method, params }) => {
    if (method === 'auth.test') return identity();
    if (params.get('channel') === SOCIAL) return history();
    if (!params.has('cursor')) return history([
      message(-1, 'synthetic reply', { thread_ts: timestamp(-99) }), message(-2, 'synthetic recent'),
    ], { has_more: true, response_metadata: { next_cursor: 'synthetic-cursor' } });
    assert.equal(params.get('cursor'), 'synthetic-cursor');
    return history([message(-2, 'synthetic duplicate'), message(-3, 'synthetic next')], {
      has_more: true, response_metadata: { next_cursor: 'not-needed-after-top-n' },
    });
  }, { maxMessages: 2 });
  await poller.refresh();
  assert.deepEqual(poller.snapshot().announcements.map((entry) => entry.text), ['synthetic recent', 'synthetic next']);
  assert.equal(historyCalls(calls).length, 3);
  assert.ok(historyCalls(calls).every((call) => call.params.get('limit') === '100'));
});

test('failed later pages retain the complete prior channel snapshot, while the other channel can succeed', async () => {
  let round = 0;
  const { poller } = setup(({ method, params }) => {
    if (method === 'auth.test') return identity();
    if (round === 0) return history([message(-30, 'synthetic original')]);
    if (params.get('channel') === SOCIAL) return history([message(-10, 'synthetic healthy channel')]);
    if (!params.has('cursor')) return history([message(-1, 'synthetic partial')], { has_more: true, response_metadata: { next_cursor: 'synthetic-next' } });
    return json({ error: TOKEN, private_data: 'synthetic private body' }, 500);
  }, { maxMessages: 2 });
  await poller.refresh();
  round++;
  await poller.refresh();
  const result = poller.snapshot();
  assert.deepEqual(result.announcements.map((entry) => entry.text), ['synthetic original']);
  assert.equal(result.socialEvents[0]!.text, 'synthetic healthy channel');
  assert.equal(result.status, 'ok');
  assert.equal(result.channelStates!.announcements.error, 'upstream_error');
});

test('pagination budget and cursor loops never publish an incomplete window', async () => {
  for (const mode of ['budget', 'loop', 'missing-cursor'] as const) {
    let round = 0;
    let pages = 0;
    const { poller } = setup(({ method, params }) => {
      if (method === 'auth.test') return identity();
      if (round === 0 || params.get('channel') === SOCIAL) return history([message(-20, 'synthetic retained')]);
      pages++;
      return history([], { has_more: true, response_metadata: {
        next_cursor: mode === 'missing-cursor' ? '' : mode === 'loop' ? 'same-synthetic-cursor' : `synthetic-${pages}`,
      } });
    });
    await poller.refresh();
    round++;
    await poller.refresh();
    assert.equal(poller.snapshot().announcements[0]!.text, 'synthetic retained', mode);
    assert.equal(poller.snapshot().channelStates!.announcements.error, 'pagination_incomplete', mode);
    assert.equal(pages, mode === 'budget' ? 5 : mode === 'loop' ? 2 : 1);
  }
});

test('each successful window replaces prior messages so edits and deletions reach the display', async () => {
  let round = 0;
  const { poller } = setup(({ method }) => method === 'auth.test' ? identity() : history(round === 0
    ? [message(-10, 'synthetic original'), message(-20, 'synthetic later deleted')]
    : [message(-10, 'synthetic edited')]));
  await poller.refresh();
  assert.equal(poller.snapshot().announcements.length, 2);
  round++;
  await poller.refresh();
  assert.equal(poller.snapshot().announcements.length, 1);
  assert.equal(poller.snapshot().announcements[0]!.text, 'synthetic edited');
});

test('history Retry-After is shared across both channels and recovers only after its deadline', async () => {
  let limited = false;
  const { poller, calls, clock } = setup(({ method }) => {
    if (method === 'auth.test') return identity();
    return limited ? json({ ok: false, error: 'ratelimited' }, 429, { 'Retry-After': '120' }) : history([message(-10)]);
  });
  await poller.refresh();
  limited = true;
  await poller.refresh();
  assert.equal(historyCalls(calls).length, 3, '429 in the first channel prevents a request to the second');
  assert.equal(poller.snapshot().announcements.length, 1, 'transient errors retain fresh cached data');
  limited = false;
  clock.value += 119_999;
  await poller.refresh();
  assert.equal(historyCalls(calls).length, 3);
  clock.value++;
  await poller.refresh();
  assert.equal(historyCalls(calls).length, 5);
  assert.equal(poller.snapshot().channelStates!.announcements.error, null);
});

test('auth.test rate limits block history and honor the auth method cooldown', async () => {
  let limited = true;
  const { poller, calls, clock } = setup(({ method }) => method === 'auth.test'
    ? limited ? json({ ok: false }, 429, { 'Retry-After': '90' }) : identity() : history());
  await poller.refresh();
  limited = false;
  clock.value += 60_000;
  await poller.refresh();
  assert.equal(calls.length, 1);
  clock.value += 30_000;
  await poller.refresh();
  assert.equal(authCalls(calls).length, 2);
  assert.equal(historyCalls(calls).length, 2);
});

test('permanent channel access loss clears that channel immediately and preserves the healthy channel', async () => {
  let inaccessible = false;
  const { poller } = setup(({ method, params }) => method === 'auth.test' ? identity()
    : inaccessible && params.get('channel') === ANNOUNCEMENTS ? json({ ok: false, error: 'not_in_channel' }) : history([message(-10)]));
  await poller.refresh();
  inaccessible = true;
  await poller.refresh();
  const result = poller.snapshot();
  assert.equal(result.status, 'ok');
  assert.deepEqual(result.announcements, []);
  assert.equal(result.channelStates!.announcements.status, 'unavailable');
  assert.equal(result.socialEvents.length, 1);
});

test('invalid/revoked credentials purge both channels and force identity revalidation', async () => {
  for (const code of ['invalid_auth', 'token_revoked', 'token_expired', 'account_inactive']) {
    let revoked = false;
    const { poller, calls } = setup(({ method }) => method === 'auth.test' ? identity()
      : revoked ? json({ ok: false, error: code }) : history([message(-10)]));
    await poller.refresh();
    revoked = true;
    await poller.refresh();
    assert.equal(poller.snapshot().status, 'unavailable', code);
    assert.deepEqual(poller.snapshot().announcements, []);
    assert.deepEqual(poller.snapshot().socialEvents, []);
    assert.equal(historyCalls(calls).length, 3, 'stop the refresh after credential failure');
    revoked = false;
    await poller.refresh();
    assert.equal(authCalls(calls).length, 2);
    assert.equal(poller.snapshot().status, 'ok');
  }
});

test('hourly identity mismatch purges cached messages before another history read', async () => {
  let wrong = false;
  const { poller, calls, clock } = setup(({ method }) => method === 'auth.test'
    ? wrong ? json({ ok: true, team_id: 'TOTHER', bot_id: 'BOTHER' }) : identity()
    : history([message(-10)]));
  await poller.refresh();
  wrong = true;
  clock.value += 60 * 60_000;
  await poller.refresh();
  assert.equal(historyCalls(calls).length, 2);
  assert.deepEqual(poller.snapshot().announcements, []);
  assert.deepEqual(poller.snapshot().socialEvents, []);
});

test('stale cached content expires from snapshot even without any later refresh', async () => {
  const { poller, clock } = setup(({ method }) => method === 'auth.test' ? identity() : history([message(-10)]));
  await poller.refresh();
  clock.value += 15 * 60_000 - 1;
  assert.equal(poller.snapshot().status, 'ok');
  clock.value++;
  const result = poller.snapshot();
  assert.equal(result.status, 'unavailable');
  assert.deepEqual(result.announcements, []);
  assert.deepEqual(result.socialEvents, []);
  assert.equal(result.channelStates!.announcements.error, 'stale');
});

test('hides here/channel broadcasts without removing ordinary words, member mentions or addresses', async () => {
  const content = '<!here> @channel\n\nCome here and use this channel. (@here) @channelname user@here.example <@USYNTH>';
  const { poller } = setup(({ method }) => method === 'auth.test' ? identity() : history([message(-10, content), message(-20, '<!channel> @here')]));
  await poller.refresh();
  assert.equal(poller.snapshot().announcements.length, 1);
  assert.equal(poller.snapshot().announcements[0]!.text, 'Come here and use this channel. () @channelname user@here.example @Slack member');
});

test('resolves optional names once per 24 hours and produces display-only plain text', async () => {
  const content = '<@USYNTH> <#CANNOUNCE|untrusted-label> <#COTHER|private-label> <!here> <!channel> <!everyone> '
    + '<https://example.test/target|synthetic link> <https://example.test/plain> <javascript:alert(1)> '
    + '<!date^123456789^{date_short}|synthetic date> &amp; &lt;literal&gt; &quot; '
    + '<script>synthetic plain content</script> ' + TOKEN;
  const { poller, calls, clock } = setup(({ method, params }) => {
    if (method === 'auth.test') return identity();
    if (method === 'users.info') return json({ ok: true, user: { id: params.get('user'), profile: { display_name: 'Synthetic &amp; Member' } } });
    return history([message(-10, content)]);
  }, { resolveNames: true });
  await poller.refresh();
  const entry = poller.snapshot().announcements[0]!;
  assert.equal(entry.authorName, 'Synthetic & Member');
  assert.equal(entry.text, '@Synthetic & Member #announcements #channel everyone synthetic link https://example.test/plain  synthetic date & <literal> &quot; synthetic plain content [redacted]');
  assert.equal(calls.filter((call) => call.method === 'users.info').length, 1);
  clock.value += 60_000;
  await poller.refresh();
  assert.equal(calls.filter((call) => call.method === 'users.info').length, 1);
  clock.value += 24 * 60 * 60_000;
  await poller.refresh();
  assert.equal(calls.filter((call) => call.method === 'users.info').length, 2);
});

test('optional missing users scope degrades gracefully and avoids repeated users.info calls', async () => {
  const resolved = setup(({ method }) => method === 'auth.test' ? identity()
    : method === 'users.info' ? json({ ok: false, error: 'missing_scope' }) : history([message(-10, 'synthetic <@USYNTH>')]), { resolveNames: true });
  await resolved.poller.refresh();
  await resolved.poller.refresh();
  assert.equal(resolved.poller.snapshot().status, 'ok');
  assert.equal(resolved.poller.snapshot().announcements[0]!.authorName, 'Slack member');
  assert.equal(resolved.poller.snapshot().announcements[0]!.text, 'synthetic @Slack member');
  assert.equal(resolved.calls.filter((call) => call.method === 'users.info').length, 1);
});

test('users.info cooldown is shared and optional lookup failures do not fail channel synchronization', async () => {
  let limited = true;
  const { poller, calls, clock } = setup(({ method, params }) => {
    if (method === 'auth.test') return identity();
    if (method === 'users.info') return limited ? json({ ok: false }, 429, { 'Retry-After': '120' })
      : json({ ok: true, user: { id: params.get('user'), profile: { display_name: 'Synthetic Name' } } });
    return history([message(-10)]);
  }, { resolveNames: true });
  await poller.refresh();
  assert.equal(poller.snapshot().status, 'ok');
  assert.equal(calls.filter((call) => call.method === 'users.info').length, 1);
  limited = false;
  clock.value += 60_000;
  await poller.refresh();
  assert.equal(calls.filter((call) => call.method === 'users.info').length, 1);
  clock.value += 60_000;
  await poller.refresh();
  assert.equal(calls.filter((call) => call.method === 'users.info').length, 2);
  assert.equal(poller.snapshot().announcements[0]!.authorName, 'Synthetic Name');
});

test('revocation discovered by optional user lookup still purges both feeds', async () => {
  let revoked = false;
  const { poller, clock } = setup(({ method, params }) => {
    if (method === 'auth.test') return identity();
    if (method === 'users.info') return revoked ? json({ ok: false, error: 'invalid_auth' })
      : json({ ok: true, user: { id: params.get('user'), profile: { display_name: 'Synthetic Name' } } });
    return history([message(-10)]);
  }, { resolveNames: true });
  await poller.refresh();
  revoked = true;
  clock.value += 24 * 60 * 60_000;
  await poller.refresh();
  assert.deepEqual(poller.snapshot().announcements, []);
  assert.deepEqual(poller.snapshot().socialEvents, []);
  assert.equal(poller.snapshot().status, 'unavailable');
});

test('snapshots and diagnostics are detached and never expose credentials or upstream bodies', async () => {
  const { poller, logs } = setup(({ method }) => method === 'auth.test' ? identity()
    : history([message(-10, `synthetic ${TOKEN}`)], { credential: TOKEN, private_data: 'synthetic raw body' }));
  await poller.refresh();
  const first = poller.snapshot();
  first.announcements[0]!.text = 'locally mutated';
  first.announcements.length = 0;
  first.channelStates!.announcements.error = 'locally mutated';
  assert.notEqual(poller.snapshot().announcements[0]!.text, 'locally mutated');
  assert.equal(poller.snapshot().channelStates!.announcements.error, null);
  for (const output of [poller.snapshot(), poller.diagnostics(), logs]) {
    const serialized = JSON.stringify(output);
    assert.equal(serialized.includes(TOKEN), false);
    assert.equal(serialized.includes('synthetic raw body'), false);
  }
});

test('rejects redirects and sanitizes parse errors and unknown API error strings', async () => {
  for (const response of [
    () => new Response('', { status: 302, headers: { Location: `https://example.test/${TOKEN}` } }),
    () => new Response('synthetic invalid JSON ' + TOKEN),
    () => json({ ok: false, error: TOKEN, raw_body: 'synthetic raw body' }),
  ]) {
    const { poller, calls, logs } = setup(({ method }) => method === 'auth.test' ? identity() : response());
    await poller.refresh();
    assert.equal(poller.snapshot().status, 'unavailable');
    assert.ok(calls.every((call) => call.url.origin === 'https://slack.com'));
    assert.equal(JSON.stringify([poller.snapshot(), poller.diagnostics(), logs]).includes(TOKEN), false);
  }
});

test('concurrent refresh requests share one operation; stop aborts requests and prevents late commits', async () => {
  let resolveFetch!: (response: Response) => void;
  let signal: AbortSignal | undefined;
  const { poller, calls } = setup((call) => {
    signal = call.init.signal ?? undefined;
    return new Promise<Response>((resolve) => { resolveFetch = resolve; });
  });
  const first = poller.refresh();
  const second = poller.refresh();
  assert.equal(first, second);
  assert.equal(calls.length, 1);
  poller.stop();
  assert.equal(signal!.aborted, true);
  resolveFetch(identity());
  await first;
  assert.equal(calls.length, 1);
  assert.equal(poller.snapshot().status, 'unavailable');
  assert.equal(poller.snapshot().channelStates!.announcements.error, 'waiting');
  await poller.refresh();
  assert.equal(calls.length, 1, 'stopped pollers do not restart from manual refresh');
});

test('automatic polling waits for completion and stop cancels the next timer', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { poller, calls } = setup(({ method }) => method === 'auth.test' ? identity() : history());
  poller.start();
  await poller.refresh();
  assert.equal(historyCalls(calls).length, 2);
  t.mock.timers.tick(59_999);
  assert.equal(historyCalls(calls).length, 2);
  t.mock.timers.tick(1);
  await poller.refresh();
  assert.equal(historyCalls(calls).length, 4);
  poller.stop();
  t.mock.timers.tick(120_000);
  assert.equal(historyCalls(calls).length, 4);
});

test('a hung upstream request times out after ten seconds without a leaked raw error', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { poller } = setup(() => new Promise<Response>(() => {}));
  const refresh = poller.refresh();
  t.mock.timers.tick(10_000);
  await refresh;
  assert.equal(poller.snapshot().channelStates!.announcements.error, 'timeout');
  assert.equal(poller.snapshot().status, 'unavailable');
});
