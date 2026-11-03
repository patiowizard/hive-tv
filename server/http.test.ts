import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { request as httpRequest } from 'node:http';
import { parseConfig } from './config.ts';
import { createDisplayServer } from './http.ts';
import { createSession, validSession, COOKIE_NAME, sessionCookie } from './session.ts';

const key = 'test-access01';

test('public media serves carousel children and legacy posts while rejecting invalid filenames', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'hive-carousel-http-'));
  const config = parseConfig({ HIVE_PUBLIC_DISPLAY: 'true', HIVE_TV_STATE_DIR: directory });
  const mediaDir = join(directory, 'media');
  await mkdir(mediaDir);
  const files = ['ig-100.jpg', 'ig-100.mp4', 'ig-100-200.jpg', 'ig-100-201.mp4'];
  for (const file of files) await writeFile(join(mediaDir, file), 'media-bytes');
  const server = createDisplayServer(config, null, directory);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const request = (file: string, range?: string) => new Promise<{ status: number; type: string; body: string }>((resolve, reject) => {
    const req = httpRequest(`${base}/api/media/${file}`, { headers: { Host: 'localhost:4174', ...(range ? { Range: range } : {}) } }, res => {
      const chunks: Buffer[] = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode!, type: String(res.headers['content-type']), body: Buffer.concat(chunks).toString() }));
    });
    req.on('error', reject);
    req.end();
  });
  try {
    for (const file of files) {
      const result = await request(file);
      assert.equal(result.status, 200, file);
      assert.equal(result.body, 'media-bytes');
      assert.equal(result.type, file.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg');
    }
    const range = await request('ig-100-201.mp4', 'bytes=0-4');
    assert.equal(range.status, 206);
    assert.equal(range.body, 'media');
    for (const file of ['ig-100-202.jpg', 'ig-100-200-300.jpg', 'ig-100-secret.jpg', 'ig-100-200.svg', '%2e%2e%2fserver.env']) {
      assert.equal((await request(file)).status, 404, file);
    }
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await rm(directory, { recursive: true, force: true });
  }
});

test('session cookies expire, reject tampering, and rotate with the display key', () => {
  const now = 1_800_000_000_000;
  const token = createSession(key, now);
  const cookie = `${COOKIE_NAME}=${token}`;
  assert.equal(validSession(cookie, key, now), true);
  assert.equal(validSession(cookie, 'different', now), false);
  assert.equal(validSession(cookie + 'tampered', key, now), false);
  assert.equal(validSession(cookie, key, now + 31 * 86400_000), false);
  assert.match(sessionCookie(token, true), /HttpOnly; SameSite=Strict.*; Secure/);
});

test('HTTP display protects feed and diagnostics, validates login, and isolates static files', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'hive-http-'));
  await writeFile(join(directory, 'index.html'), '<h1>Player</h1>');
  await writeFile(join(directory, '.env'), 'NOT_PUBLIC=1');
  let now = 1_800_000_000_000;
  const config = parseConfig({
    SLACK_BOT_TOKEN: 'xoxb-synthetic-test-only', SLACK_TEAM_ID: 'T0123456789',
    SLACK_ANNOUNCEMENTS_CHANNEL_ID: 'C0123456789', HIVE_DISPLAY_ACCESS_KEY: key, HIVE_TV_STATE_DIR: join(directory, 'state'),
  });
  const server = createDisplayServer(config, {
    snapshot: () => ({ status: 'ok', announcements: [{ id: '1', authorName: 'Synthetic', text: 'PRIVATE_TEST_PAYLOAD', postedAt: new Date(now).toISOString() }], socialEvents: [] }),
    diagnostics: () => ({ status: 'ok' }),
  }, directory, () => now);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const request = (path: string, options: RequestInit = {}) => new Promise<Response>((resolve, reject) => {
    const req = httpRequest(base + path, {
      method: options.method || 'GET', headers: { Host: 'localhost:4174', ...options.headers as Record<string, string> },
    }, res => {
      const chunks: Buffer[] = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve(new Response(Buffer.concat(chunks), {
        status: res.statusCode, headers: res.headers as Record<string, string>,
      })));
    });
    req.on('error', reject);
    req.end(options.body || undefined);
  });
  const login = (accessKey: unknown, origin = 'http://localhost:4174') => request('/api/session', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ accessKey }),
  });
  try {
    for (const path of ['/api/display', '/api/status']) {
      const result = await request(path);
      assert.equal(result.status, 401);
      assert.doesNotMatch(await result.text(), /PRIVATE_TEST_PAYLOAD|xoxb/);
    }
    assert.equal((await request('/healthz')).status, 200);
    assert.equal((await login(key, 'https://evil.example')).status, 403);
    assert.equal((await request('/api/session', { method: 'POST', headers: { Origin: 'http://localhost:4174', 'Content-Type': 'application/json' }, body: 'null' })).status, 400);
    assert.equal((await login('wrong')).status, 401);
    const auth = await login(key);
    assert.equal(auth.status, 200);
    const cookie = auth.headers.get('set-cookie')!.split(';')[0]!;
    assert.match(auth.headers.get('set-cookie')!, /HttpOnly/);
    const display = await request('/api/display', { headers: { Cookie: cookie } });
    assert.equal(display.status, 200);
    assert.equal(display.headers.get('cache-control'), 'no-store');
    assert.match(await display.text(), /PRIVATE_TEST_PAYLOAD/);
    assert.equal((await request('/api/display', { headers: { Cookie: cookie, 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
    assert.equal((await request('/api/display', { headers: { Host: 'untrusted.example', Cookie: cookie } })).status, 403);
    for (const path of ['/.env', '/server/config.ts', '/%2eenv', '/api/unknown']) {
      const response = await request(path, { headers: { Cookie: cookie } });
      assert.equal(response.status, 404);
      assert.doesNotMatch(await response.text(), /NOT_PUBLIC/);
    }
    assert.equal((await request('/')).status, 302);
    assert.equal((await request('/')).headers.get('location'), '/display');
    for (const path of ['/display', '/admin']) assert.match(await (await request(path)).text(), /Player/);
    assert.equal((await request('/unknown')).status, 404);
    now += 31 * 86400_000;
    assert.equal((await request('/api/display', { headers: { Cookie: cookie } })).status, 401);
    for (let i = 0; i < 5; i++) assert.equal((await login('wrong')).status, 401);
    assert.equal((await login(key)).status, 429);
    now += 10 * 60_000;
    assert.equal((await login(key)).status, 200);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await rm(directory, { recursive: true, force: true });
  }
});
