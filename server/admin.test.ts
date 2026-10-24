import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import { parseConfig } from './config.ts';
import { createDisplayServer } from './http.ts';
import { createSession } from './session.ts';
import { DEFAULT_SETTINGS } from '../src/data/settings.ts';
import type { PlayerResponse } from '../src/data/settings.ts';
import { inspectImage, PlayerStore } from './player.ts';

const DISPLAY_KEY = 'synthetic-display-key';
const ADMIN_KEY = 'synthetic-admin-key';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const ORIGIN = 'http://localhost:4174';

async function fixture(env: NodeJS.ProcessEnv = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'hive-admin-'));
  await writeFile(join(directory, 'index.html'), '<h1>TV</h1>');
  let timestamp = 1_800_000_000_000;
  const config = parseConfig({
    SLACK_BOT_TOKEN: 'xoxb-synthetic-test-only', SLACK_TEAM_ID: 'T0123456789',
    SLACK_ANNOUNCEMENTS_CHANNEL_ID: 'C0123456789', HIVE_DISPLAY_ACCESS_KEY: DISPLAY_KEY,
    HIVE_ADMIN_ACCESS_KEY: ADMIN_KEY, HIVE_TV_STATE_DIR: join(directory, 'state'), ...env,
  });
  const server = createDisplayServer(config, null, directory, () => timestamp);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const request = (path: string, method = 'GET', body?: unknown, headers: Record<string, string> = {}) => new Promise<Response>((resolve, reject) => {
    const bytes = body === undefined ? undefined : Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
    const req = httpRequest(base + path, {
      method, headers: { Host: 'localhost:4174', ...(bytes ? { 'Content-Type': 'application/json', 'Content-Length': String(bytes.length) } : {}), ...headers },
    }, res => {
      const chunks: Buffer[] = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve(new Response(Buffer.concat(chunks), { status: res.statusCode, headers: res.headers as Record<string, string> })));
    });
    req.on('error', reject); req.end(bytes);
  });
  const adminCookie = `hive_admin=${createSession(ADMIN_KEY, timestamp, 'admin')}`;
  const displayCookie = `hive_display=${createSession(DISPLAY_KEY, timestamp)}`;
  const adminHeaders = { Cookie: adminCookie, Origin: ORIGIN };
  return {
    directory, config, request, adminCookie, displayCookie, adminHeaders,
    advance(ms: number) { timestamp += ms; },
    async close() {
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      await rm(directory, { recursive: true, force: true });
    },
  };
}

test('admin auth is separate, origin-protected and independently rate limited', async () => {
  const f = await fixture();
  try {
    assert.equal((await f.request('/api/admin/settings')).status, 401);
    assert.equal((await f.request('/api/player')).status, 401);
    assert.equal((await f.request('/api/admin/settings', 'GET', undefined, { Cookie: f.displayCookie })).status, 401);
    const displayAsAdmin = `hive_admin=${createSession(ADMIN_KEY, 1_800_000_000_000, 'display')}`;
    assert.equal((await f.request('/api/admin/settings', 'GET', undefined, { Cookie: displayAsAdmin })).status, 401);
    for (const cookie of [f.displayCookie, f.adminCookie]) assert.equal((await f.request('/api/player', 'GET', undefined, { Cookie: cookie })).status, 200);
    for (const [path, method, body] of [
      ['/api/admin/session', 'POST', { accessKey: ADMIN_KEY }],
      ['/api/admin/session', 'DELETE', undefined],
      ['/api/admin/settings', 'PUT', { revision: 0, slides: DEFAULT_SETTINGS.slides }],
      ['/api/admin/control', 'POST', { action: 'show', slideId: 'social' }],
      ['/api/admin/uploads', 'POST', PNG],
    ] as const) {
      assert.equal((await f.request(path, method, body, { Cookie: f.adminCookie })).status, 403);
      assert.equal((await f.request(path, method, body, { ...f.adminHeaders, Origin: 'https://attacker.example' })).status, 403);
      assert.equal((await f.request(path, method, body, { ...f.adminHeaders, 'Sec-Fetch-Site': 'cross-site' })).status, 403);
    }
    for (let i = 0; i < 5; i++) assert.equal((await f.request('/api/session', 'POST', { accessKey: 'wrong' }, { Origin: ORIGIN })).status, 401);
    assert.equal((await f.request('/api/session', 'POST', { accessKey: DISPLAY_KEY }, { Origin: ORIGIN })).status, 429);
    const login = await f.request('/api/admin/session', 'POST', { accessKey: ADMIN_KEY }, { Origin: ORIGIN });
    assert.equal(login.status, 200);
    assert.match(login.headers.get('set-cookie')!, /^hive_admin=.*HttpOnly; SameSite=Strict/);
    assert.equal((await f.request('/api/admin/session', 'POST', { accessKey: DISPLAY_KEY }, { Origin: ORIGIN })).status, 401);
    for (let i = 0; i < 4; i++) await f.request('/api/admin/session', 'POST', { accessKey: 'wrong' }, { Origin: ORIGIN });
    assert.equal((await f.request('/api/admin/session', 'POST', { accessKey: ADMIN_KEY }, { Origin: ORIGIN })).status, 429);
    f.advance(10 * 60_000);
    assert.equal((await f.request('/api/admin/session', 'POST', { accessKey: ADMIN_KEY }, { Origin: ORIGIN })).status, 200);
    const logout = await f.request('/api/admin/session', 'DELETE', undefined, f.adminHeaders);
    assert.equal(logout.status, 200); assert.match(logout.headers.get('set-cookie')!, /Max-Age=0/);
    assert.equal((await f.request('/api/admin/settings', 'GET', undefined, { ...f.adminHeaders, Host: 'evil.example' })).status, 403);
  } finally { await f.close(); }
});

test('admin remains disabled without a strong independent key, including loopback', async () => {
  const f = await fixture({ HIVE_ADMIN_ACCESS_KEY: '', SLACK_BOT_TOKEN: '' });
  try {
    assert.equal((await f.request('/api/admin/session', 'POST', { accessKey: DISPLAY_KEY }, { Origin: ORIGIN })).status, 503);
    assert.equal((await f.request('/api/admin/control', 'POST', { action: 'resume' }, f.adminHeaders)).status, 503);
    assert.equal((await f.request('/api/admin/settings')).status, 503);
  } finally { await f.close(); }
  assert.throws(() => parseConfig({ HIVE_ADMIN_ACCESS_KEY: 'short' }), /HIVE_ADMIN_ACCESS_KEY/);
});

test('settings persist, validate all schedule rules and reject racing revisions', async () => {
  const f = await fixture();
  try {
    const initial = await (await f.request('/api/admin/settings', 'GET', undefined, f.adminHeaders)).json() as PlayerResponse;
    assert.deepEqual(initial.settings.slides, DEFAULT_SETTINGS.slides);
    assert.equal(initial.serverTime, initial.settings.playback.startedAt);
    const badSlides = [
      DEFAULT_SETTINGS.slides.slice(0, 2),
      [...DEFAULT_SETTINGS.slides, DEFAULT_SETTINGS.slides[0]],
      DEFAULT_SETTINGS.slides.map(slide => ({ ...slide, enabled: false })),
      DEFAULT_SETTINGS.slides.map(slide => ({ ...slide, durationSeconds: 2 })),
      DEFAULT_SETTINGS.slides.map(slide => ({ ...slide, durationSeconds: 3601 })),
      DEFAULT_SETTINGS.slides.map(slide => ({ ...slide, durationSeconds: 3.5 })),
      [...DEFAULT_SETTINGS.slides, { id: 'image', kind: 'image', title: 'Image', durationSeconds: 3, enabled: true }],
      DEFAULT_SETTINGS.slides.map(slide => ({ ...slide, imageUrl: 'https://evil.example/image.png' })),
      [...DEFAULT_SETTINGS.slides, ...Array.from({ length: 18 }, (_, n) => ({ id: `img${n}`, kind: 'image', title: 'Image', durationSeconds: 3, enabled: true }))],
      DEFAULT_SETTINGS.slides.map(slide => ({ ...slide, title: 'x'.repeat(121) })),
      DEFAULT_SETTINGS.slides.map(slide => ({ ...slide, kind: { toString: null } })),
    ];
    for (const slides of badSlides) assert.equal((await f.request('/api/admin/settings', 'PUT', { revision: 0, slides }, f.adminHeaders)).status, 400);
    const slides = DEFAULT_SETTINGS.slides.map(slide => ({ ...slide, durationSeconds: 3 }));
    const results = await Promise.all([1, 2].map(() => f.request('/api/admin/settings', 'PUT', { revision: 0, slides }, f.adminHeaders)));
    assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
    const store = new PlayerStore(f.config.stateDir);
    const restored = await store.snapshot();
    assert.equal(restored.revision, 1); assert.deepEqual(restored.slides, slides);
    const persisted = JSON.parse(await readFile(join(f.config.stateDir, 'player.json'), 'utf8'));
    assert.deepEqual(persisted, restored);
    assert.deepEqual((await readdir(f.config.stateDir)).sort(), ['automations.sqlite', 'player.json', 'uploads']);
  } finally { await f.close(); }
});

test('manual show holds an enabled slide and resume restarts there at server time', async () => {
  const f = await fixture();
  try {
    f.advance(1000);
    const shown = await (await f.request('/api/admin/control', 'POST', { action: 'show', slideId: 'social', platform: 'linkedin' }, f.adminHeaders)).json() as PlayerResponse;
    assert.deepEqual(shown.settings.playback, { mode: 'hold', slideId: 'social', platform: 'linkedin', startedAt: shown.serverTime });
    f.advance(2000);
    const resumed = await (await f.request('/api/admin/control', 'POST', { action: 'resume' }, f.adminHeaders)).json() as PlayerResponse;
    assert.deepEqual(resumed.settings.playback, { mode: 'auto', slideId: 'social', platform: null, startedAt: resumed.serverTime });
    assert.ok(resumed.serverTime > shown.serverTime);
    for (const body of [{ action: 'show', slideId: 'missing' }, { action: 'show', slideId: 'logo', platform: 'instagram' }, { action: 'show', slideId: 'social', platform: 'other' }, { action: 'resume', slideId: 'logo' }, { action: { toString: null } }, { action: 'show', slideId: 'social', platform: { toString: null } }]) {
      assert.equal((await f.request('/api/admin/control', 'POST', body, f.adminHeaders)).status, 400);
    }
    const changed = await (await f.request('/api/admin/settings', 'PUT', {
      revision: resumed.settings.revision,
      slides: resumed.settings.slides.map(slide => ({ ...slide, enabled: slide.id !== 'social' })),
    }, f.adminHeaders)).json() as PlayerResponse;
    assert.deepEqual(changed.settings.playback, { mode: 'auto', slideId: null, platform: null, startedAt: changed.serverTime });
    assert.equal((await f.request('/api/admin/control', 'POST', { action: 'show', slideId: 'social' }, f.adminHeaders)).status, 400);
  } finally { await f.close(); }
});

test('uploads accept only bounded raster files and persist only server-owned image URLs', async () => {
  const f = await fixture();
  try {
    const upload = await f.request('/api/admin/uploads', 'POST', PNG, { ...f.adminHeaders, 'Content-Type': 'image/png' });
    assert.equal(upload.status, 201);
    const { url } = await upload.json() as { url: string };
    assert.match(url, /^\/api\/uploads\/[0-9a-f-]+\.png$/);
    assert.equal((await f.request(url)).status, 401);
    const downloaded = await f.request(url, 'GET', undefined, { Cookie: f.displayCookie });
    assert.equal(downloaded.status, 200); assert.equal(downloaded.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), PNG);
    const head = await f.request(url, 'HEAD', undefined, f.adminHeaders);
    assert.equal(head.status, 200); assert.equal(head.headers.get('content-length'), String(PNG.length)); assert.equal(await head.text(), '');
    const slides = [...DEFAULT_SETTINGS.slides, { id: 'announcement', kind: 'image', title: 'Uploaded announcement', durationSeconds: 15, enabled: true, imageUrl: url }];
    assert.equal((await f.request('/api/admin/settings', 'PUT', { revision: 0, slides }, f.adminHeaders)).status, 200);
    assert.equal((await new PlayerStore(f.config.stateDir).snapshot()).slides.at(-1)?.imageUrl, url);
    for (const [bytes, type, status] of [[Buffer.from('<svg/>'), 'image/svg+xml', 415], [Buffer.from('not PNG'), 'image/png', 400], [PNG, 'image/jpeg', 400], [Buffer.alloc(15 * 1024 * 1024 + 1), 'image/png', 413]] as const) {
      assert.equal((await f.request('/api/admin/uploads', 'POST', bytes, { ...f.adminHeaders, 'Content-Type': type })).status, status);
    }
    for (const path of ['/api/uploads/anything.png', '/api/uploads/%2e%2e%2fplayer.json', '/api/uploads/../player.json', '/api/uploads/' + url.split('/').at(-1) + '.svg']) assert.equal((await f.request(path, 'GET', undefined, f.adminHeaders)).status, 404);
    const missing = '/api/uploads/00000000-0000-4000-8000-000000000000.png';
    assert.equal((await f.request('/api/admin/settings', 'PUT', { revision: 1, slides: slides.map(slide => slide.kind === 'image' ? { ...slide, imageUrl: missing } : slide) }, f.adminHeaders)).status, 400);
    assert.equal((await new PlayerStore(f.config.stateDir).snapshot()).revision, 1);
    assert.equal((await readdir(join(f.config.stateDir, 'uploads'))).length, 1);
  } finally { await f.close(); }
});

test('explicit public display allows feed and uploaded slides while administration stays locked', async () => {
  const f = await fixture({ HIVE_PUBLIC_DISPLAY: 'true' });
  try {
    assert.equal((await f.request('/api/display')).status, 200);
    const player = await f.request('/api/player'); assert.equal(player.status, 200); assert.equal(player.headers.get('cache-control'), 'no-store');
    const upload = await f.request('/api/admin/uploads', 'POST', PNG, { ...f.adminHeaders, 'Content-Type': 'image/png' });
    const { url } = await upload.json() as { url: string };
    assert.equal((await f.request(url)).status, 200);
    assert.equal((await f.request('/api/admin/settings')).status, 401);
    assert.equal((await f.request('/api/admin/control', 'POST', { action: 'resume' }, { Origin: ORIGIN })).status, 401);
  } finally { await f.close(); }
});

test('image parser rejects excessive dimensions and corrupt raster containers', () => {
  assert.equal(inspectImage(PNG, 'image/png'), 'png');
  assert.equal(inspectImage(Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AP7//2Q==', 'base64'), 'image/jpeg'), 'jpg');
  assert.equal(inspectImage(Buffer.from('UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v02aAA=', 'base64'), 'image/webp'), 'webp');
  const huge = Buffer.from(PNG); huge.writeUInt32BE(20000, 16);
  assert.throws(() => inspectImage(huge, 'image/png'));
  assert.throws(() => inspectImage(PNG.subarray(0, 32), 'image/png'));
  const fake = Buffer.alloc(40); fake.write('RIFF'); fake.writeUInt32LE(32, 4); fake.write('WEBP', 8);
  assert.throws(() => inspectImage(fake, 'image/webp'));
});


test('corrupt persistent settings fail closed without replacing the saved file', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'hive-corrupt-'));
  try {
    const file = join(directory, 'player.json');
    await writeFile(file, '{broken JSON');
    const store = new PlayerStore(directory);
    await assert.rejects(store.snapshot());
    await assert.rejects(store.control({ action: 'resume' }));
    assert.equal(await readFile(file, 'utf8'), '{broken JSON');
    assert.equal((await readdir(directory)).some(name => name.endsWith('.tmp')), false);
  } finally { await rm(directory, { recursive: true, force: true }); }
});


test('rotation choices round-trip through admin, public playback and a fresh store', async () => {
  const f = await fixture({ HIVE_PUBLIC_DISPLAY: 'true' });
  try {
    const slides = structuredClone(DEFAULT_SETTINGS.slides);
    slides[1]!.variants = ['linkedin'];
    slides[2]!.variants = ['announcements'];
    const saved = await f.request('/api/admin/settings', 'PUT', { revision: 0, slides }, f.adminHeaders);
    assert.equal(saved.status, 200);
    const response = await saved.json() as PlayerResponse;
    assert.deepEqual(response.settings.slides, slides);
    const publicPlayer = await (await f.request('/api/player')).json() as PlayerResponse;
    assert.deepEqual(publicPlayer.settings.slides, slides);
    assert.deepEqual((await new PlayerStore(f.config.stateDir).snapshot()).slides, slides);
    // Exclusion affects automatic playback; explicit show-and-hold remains available.
    assert.equal((await f.request('/api/admin/control', 'POST', { action: 'show', slideId: 'slack', platform: 'socialEvents' }, f.adminHeaders)).status, 200);
    for (const [index, variants] of [[2, []], [2, ['linkedin']], [1, ['announcements']], [2, ['announcements', 'announcements']], [2, 'announcements'], [2, null], [0, ['instagram']]] as const) {
      const invalid = structuredClone(slides);
      Object.assign(invalid[index]!, { variants });
      assert.equal((await f.request('/api/admin/settings', 'PUT', { revision: 2, slides: invalid }, f.adminHeaders)).status, 400);
    }
    assert.deepEqual((await new PlayerStore(f.config.stateDir).snapshot()).slides, slides);
  } finally { await f.close(); }
});
