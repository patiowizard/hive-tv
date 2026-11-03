import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createHmac } from 'node:crypto';
import { UnifiedLogin, readUnified, CALLBACK, UNIFIED_WEBHOOK } from './social/unified.ts';
import { InstagramClient } from './social/meta.ts';
import { SocialService } from './social/service.ts';
import { SocialStore } from './social/store.ts';
import { parseConfig } from './config.ts';
import { createDisplayServer } from './http.ts';
import { createSession } from './session.ts';

const config = { appId: '100', configId: '200', appSecret: 'parent-synthetic-secret' };
const saved = { token: 'synthetic-bisu-token', accountId: '300', username: 'hive.purdue', businessId: '400', appId: '100', configId: '200', connectedAt: 123 };
const env = { HIVE_META_APP_ID: config.appId, HIVE_META_LOGIN_CONFIG_ID: config.configId, HIVE_META_UNIFIED_APP_SECRET: config.appSecret, HIVE_PUBLIC_ORIGIN: 'https://example.com', HIVE_ADMIN_ACCESS_KEY: 'synthetic-admin-key' };
const temp = () => mkdtempSync(join(tmpdir(), 'hive-unified-'));
const cleanup = (dir: string) => rmSync(dir, { recursive: true, force: true });
const seed = (dir: string) => writeFileSync(join(dir, 'instagram-unified.json'), JSON.stringify(saved), { mode: 0o600 });

test('Unified Login configuration is optional but rejects partial or unsafe setup', () => {
  assert.equal(parseConfig({}).unified, undefined);
  assert.deepEqual(parseConfig(env).unified, config);
  for (const patch of [{ HIVE_META_LOGIN_CONFIG_ID: '' }, { HIVE_META_APP_ID: 'abc' }, { HIVE_META_UNIFIED_APP_SECRET: '' }, { HIVE_ADMIN_ACCESS_KEY: '' }, { HIVE_PUBLIC_ORIGIN: '' }]) assert.throws(() => parseConfig({ ...env, ...patch }));
});
test('OAuth state is browser-bound, expires and cannot be replayed', () => {
  const dir = temp(); let now = 1000;
  try {
    const login = new UnifiedLogin(config, env.HIVE_PUBLIC_ORIGIN, dir, 'v26.0', fetch, () => now);
    const a = login.start(); const url = new URL(a.url);
    assert.equal(url.searchParams.get('config_id'), '200'); assert.equal(url.searchParams.get('client_id'), '100');
    assert.equal(url.searchParams.get('redirect_uri'), env.HIVE_PUBLIC_ORIGIN + CALLBACK);
    assert.equal(url.searchParams.get('override_default_response_type'), 'true');
    assert.equal(url.searchParams.get('response_type'), 'code');
    assert.equal(url.searchParams.get('prompt'), 'login'); assert.ok(!a.url.includes(config.appSecret));
    assert.throws(() => login.consume(a.state, 'hive_instagram_oauth=wrong'), /state_invalid/);
    login.consume(a.state, 'hive_instagram_oauth=' + a.state);
    assert.throws(() => login.consume(a.state, 'hive_instagram_oauth=' + a.state), /expired/);
    const b = login.start(); now += 601000;
    assert.throws(() => login.consume(b.state, 'hive_instagram_oauth=' + b.state), /expired/);
  } finally { cleanup(dir); }
});
test('OAuth exchanges with parent credentials, discovers HIVE, subscribes and stores separately', async () => {
  const dir = temp(); const seen: string[] = [];
  try {
    writeFileSync(join(dir, 'ig_token'), 'legacy-working-tv-token', { mode: 0o600 });
    const request: typeof fetch = async (input, init) => {
      const u = new URL(String(input)); seen.push(u.pathname);
      if (u.pathname.endsWith('/oauth/access_token')) {
        assert.equal(u.searchParams.get('client_secret'), config.appSecret);
        assert.equal(u.searchParams.get('client_id'), config.appId);
        assert.equal(u.searchParams.get('redirect_uri'), env.HIVE_PUBLIC_ORIGIN + CALLBACK);
        return Response.json({ access_token: saved.token });
      }
      assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer ' + saved.token);
      assert.ok(!u.href.includes(saved.token));
      if (u.pathname.endsWith('/assigned_instagram_accounts')) return Response.json({ data: [{ id: '900', username: 'another_account' }, { id: saved.accountId, username: saved.username }] });
      if (u.pathname.endsWith('/subscribed_apps')) return Response.json(init?.method === 'POST' ? { success: true } : { data: [{ id: config.appId, subscribed_fields: ['comments'] }] });
      return Response.json({ id: '999', client_business_id: saved.businessId });
    };
    const login = new UnifiedLogin(config, env.HIVE_PUBLIC_ORIGIN, dir, 'v26.0', request);
    await login.finish('synthetic-code');
    assert.equal(readUnified(dir, config)?.accountId, saved.accountId);
    assert.equal(readFileSync(join(dir, 'ig_token'), 'utf8'), 'legacy-working-tv-token');
    assert.equal(statSync(join(dir, 'instagram-unified.json')).mode & 0o777, 0o600);
    assert.ok(seen.includes('/v26.0/me/assigned_instagram_accounts'));
  } finally { cleanup(dir); }
});
test('failed or wrong-account onboarding never replaces the previous credential and sanitizes upstream errors', async () => {
  const dir = temp();
  try {
    seed(dir); const before = readFileSync(join(dir, 'instagram-unified.json'), 'utf8');
    const rejected = new UnifiedLogin(config, env.HIVE_PUBLIC_ORIGIN, dir, 'v26.0', async () => Response.json({ error: { message: 'sensitive upstream details', code: 190, error_subcode: 123 } }, { status: 400 }));
    await assert.rejects(rejected.finish('code'), /^Error: instagram_code_exchange_failed$/);
    assert.equal(rejected.lastAttempt()?.stage, 'code_exchange');
    assert.equal(rejected.lastAttempt()?.metaCode, 190);
    assert.equal(rejected.lastAttempt()?.metaSubcode, 123);
    assert.equal(rejected.lastAttempt()?.httpStatus, 400);
    const diagnostic = readFileSync(join(dir, 'instagram-login-status.json'), 'utf8');
    assert.ok(!diagnostic.includes('sensitive upstream details'));
    assert.ok(!diagnostic.includes(saved.token));
    assert.ok(!diagnostic.includes(config.appSecret));
    const wrong = new UnifiedLogin(config, env.HIVE_PUBLIC_ORIGIN, dir, 'v26.0', async input => {
      const u = String(input);
      return Response.json(u.includes('/oauth/access_token') ? { access_token: 'other-token' } : u.includes('assigned_instagram_accounts') ? { data: [{ id: '987', username: 'wrong_account' }] } : { client_business_id: '400' });
    });
    await assert.rejects(wrong.finish('code'), /hive_instagram_account_not_shared/);
    assert.equal(readFileSync(join(dir, 'instagram-unified.json'), 'utf8'), before);
    const candidate = JSON.parse(readFileSync(join(dir, 'instagram-unified-candidate.json'), 'utf8'));
    assert.equal(candidate.token, 'other-token');
    assert.equal(candidate.appId, config.appId);
    assert.equal(statSync(join(dir, 'instagram-unified-candidate.json')).mode & 0o777, 0o600);
    assert.equal(readUnified(dir, config)?.token, saved.token);
  } finally { cleanup(dir); }
});
test('a saved authorization resolves the pinned HIVE account when assigned accounts is empty', async () => {
  const dir = temp();
  try {
    const scoped = { ...config, expectedAccountId: '300' };
    const seen: string[] = [];
    const login = new UnifiedLogin(scoped, env.HIVE_PUBLIC_ORIGIN, dir, 'v26.0', async (input, init) => {
      const u = new URL(String(input)); seen.push(u.pathname);
      assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer saved-private-authorization');
      assert.ok(!u.href.includes('saved-private-authorization'));
      if (u.pathname.endsWith('/assigned_instagram_accounts')) return Response.json({ data: [] });
      if (u.pathname === '/v26.0/300') return Response.json({ id: '300', username: 'hive.purdue' });
      if (u.pathname.endsWith('/subscribed_apps')) return Response.json(init?.method === 'POST' ? { success: true } : { data: [{ app_id: '100', subscribed_fields: ['comments'] }] });
      return Response.json({ client_business_id: '400' });
    });
    await login.complete('saved-private-authorization');
    assert.equal(readUnified(dir, scoped)?.accountId, '300');
    assert.equal(login.lastAttempt()?.result, 'connected');
    assert.ok(!seen.some(p => p.includes('/oauth/')));
    assert.ok(!seen.some(p => p.endsWith('/messages') || p.endsWith('/replies')));
  } finally { cleanup(dir); }
});
test('pinned-account fallback requires the HIVE profile and this parent app comments subscription', async () => {
  for (const scenario of ['wrong_profile', 'wrong_app']) {
    const dir = temp();
    try {
      const login = new UnifiedLogin({ ...config, expectedAccountId: '300' }, env.HIVE_PUBLIC_ORIGIN, dir, 'v26.0', async (input, init) => {
        const u = new URL(String(input));
        if (u.pathname.endsWith('/assigned_instagram_accounts')) return Response.json({ data: [] });
        if (u.pathname === '/v26.0/300') return Response.json({ id: '300', username: scenario === 'wrong_profile' ? 'another_account' : 'hive.purdue' });
        if (u.pathname.endsWith('/subscribed_apps')) return Response.json(init?.method === 'POST' ? { success: true } : { data: [{ app_id: '999', subscribed_fields: ['comments'] }] });
        return Response.json({ client_business_id: '400' });
      });
      await assert.rejects(login.complete('candidate-authorization'), scenario === 'wrong_profile' ? /account_not_shared/ : /subscription_unverified/);
      assert.equal(existsSync(join(dir, 'instagram-unified.json')), false);
      assert.equal(existsSync(join(dir, 'instagram-unified-candidate.json')), true);
    } finally { cleanup(dir); }
  }
});
test('Unified Login fails closed on configuration mismatch instead of falling back to legacy', () => {
  const dir = temp(); try { seed(dir); assert.throws(() => readUnified(dir, { ...config, configId: '201' }), /reconnect/); } finally { cleanup(dir); }
});
test('login progress survives closing a tab and diagnostics expose only allowlisted fields', () => {
  const dir = temp();
  try {
    const first = new UnifiedLogin(config, env.HIVE_PUBLIC_ORIGIN, dir, 'v26.0'); first.start();
    const next = new UnifiedLogin(config, env.HIVE_PUBLIC_ORIGIN, dir, 'v26.0');
    assert.equal(next.lastAttempt()?.stage, 'login_started');
    assert.equal(next.lastAttempt()?.result, 'started');
    writeFileSync(join(dir, 'instagram-login-status.json'), JSON.stringify({ at: 123, stage: 'code_exchange', result: 'failed', metaCode: 190, rawToken: 'never-return-this', httpStatus: 'not-a-number' }));
    assert.deepEqual(next.lastAttempt(), { at: 123, stage: 'code_exchange', result: 'failed', metaCode: 190 });
    assert.equal(statSync(join(dir, 'instagram-login-status.json')).mode & 0o777, 0o600);
  } finally { cleanup(dir); }
});
test('Unified client uses explicit account paths on Facebook Graph, never /me as Instagram', async () => {
  const dir = temp(); const seen: string[] = [];
  try {
    seed(dir);
    const client = new InstagramClient({ accountId: 'legacy', appSecret: 'legacy-secret', verifyToken: 'verify', sendsAllowed: false, version: 'v26.0', unified: config }, dir, async (input, init) => {
      const u = new URL(String(input)); seen.push(u.pathname);
      assert.equal(u.host, 'graph.facebook.com'); assert.ok(!/\/me(?:\/|$)/.test(u.pathname));
      assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer ' + saved.token);
      const data = u.pathname.endsWith('/subscribed_apps') ? { data: [{ app_id: '100', subscribed_fields: ['comments'] }] } : u.pathname.endsWith('/comments') ? { data: [] } : u.pathname.endsWith('/media') ? { data: [{ id: '500' }] } : { id: '300', username: 'hive.purdue' };
      return Response.json(data);
    });
    const connection = await client.connection(env.HIVE_PUBLIC_ORIGIN);
    assert.equal(connection.verifiedAccount, true); assert.equal(connection.commentAccess, 'unverified');
    assert.equal(connection.subscription, 'subscribed'); assert.equal(connection.callbackUrl, env.HIVE_PUBLIC_ORIGIN + UNIFIED_WEBHOOK);
    assert.equal(JSON.stringify(connection).includes(saved.token), false);
    await client.media(); assert.ok(seen.includes('/v26.0/300/media'));
  } finally { cleanup(dir); }
});
test('Unified worker ignores old-authorization events and queued messages after migration', async () => {
  const dir = temp(); const store = new SocialStore(dir);
  try {
    writeFileSync(join(dir, 'instagram-unified.json'), JSON.stringify({ ...saved, connectedAt: Date.now() + 1000 }), { mode: 0o600 });
    const client = new InstagramClient({ accountId: '123', appSecret: 'legacy', verifyToken: 'verify', sendsAllowed: true, version: 'v26.0', unified: config }, dir);
    client.identity = async () => ({ id: '300', username: 'hive.purdue' });
    client.comment = async () => { throw new Error('Must not fetch an old-authorization comment'); };
    client.send = async () => { throw new Error('Must not send an old-authorization message'); };
    // Even when both routes use the same account ID, old work must not replay.
    const e = { id: '600', accountId: '300', mediaId: '500', authorId: '700', text: 'guide', createdAt: Date.now() };
    store.save({ revision: 0, rule: { name: 'Guide', mediaId: '500', keywords: ['guide'], privateText: 'hello', link: '', publicText: '', enabled: true, priority: 0, startsAt: null, endsAt: null } });
    store.ingest([e]); store.queue(e, store.rules()[0]!); store.pause(1, false);
    const service = new SocialService(store, client); await service.tick();
    assert.equal(store.db.prepare('select status from inbox').get()?.status, 'done');
    assert.equal(store.snapshot().activity[0]?.status, 'skipped');
  } finally { store.close(); cleanup(dir); }
});
test('HTTP login requires admin and origin; callback strips code; Unified webhook uses parent secret', async () => {
  const dir = temp(); const state = join(dir, 'state'); const now = Date.now();
  const c = parseConfig({ ...env, HIVE_TV_STATE_DIR: state, HIVE_META_VERIFY_TOKEN: 'verify', HIVE_META_APP_SECRET: 'legacy-secret', HIVE_INSTAGRAM_ACCOUNT_ID: '123' });
  const server = createDisplayServer(c, null, dir, () => now);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const req = (path: string, method = 'GET', cookie = '', body = '', headers: Record<string,string> = {}) => new Promise<{ status: number; body: string; cookie: string; location: string }>((resolve, reject) => {
    const r = httpRequest(base + path, { method, headers: { Host: 'localhost:4174', Cookie: cookie, ...headers } }, res => { let body = ''; res.on('data', x => body += x); res.on('end', () => resolve({ status: res.statusCode!, body, cookie: res.headers['set-cookie']?.[0] || '', location: res.headers.location || '' })); }); r.on('error', reject); r.end(body);
  });
  try {
    const admin = 'hive_admin=' + createSession(env.HIVE_ADMIN_ACCESS_KEY, now, 'admin');
    assert.equal((await req('/api/admin/social/login')).status, 401);
    assert.equal((await req('/api/admin/social/login', 'POST', admin)).status, 403);
    const start = await req('/api/admin/social/login', 'POST', admin, '{}', { Origin: 'https://example.com', 'Content-Type': 'application/json' });
    assert.equal(start.status, 200); assert.match(start.cookie, /HttpOnly; Secure; SameSite=Lax/);
    const login = new URL(JSON.parse(start.body).url); const oauthCookie = start.cookie.split(';')[0]!;
    const cancelled = await req(CALLBACK + '?state=' + login.searchParams.get('state') + '&error=access_denied&code=never-show-this', 'GET', oauthCookie);
    assert.equal(cancelled.status, 303); assert.equal(cancelled.location, '/admin/social?instagram=cancelled');
    assert.ok(!JSON.stringify(cancelled).includes('never-show-this'));
    const readiness = JSON.parse((await req('/api/admin/social/login', 'GET', admin)).body);
    assert.equal(readiness.lastAttempt.result, 'cancelled');
    assert.equal(readiness.lastAttempt.stage, 'callback_received');
    assert.ok(!JSON.stringify(readiness).includes('never-show-this'));
    assert.equal((await req(UNIFIED_WEBHOOK + '?hub.mode=subscribe&hub.verify_token=verify&hub.challenge=123')).body, '123');
    seed(state);
    const body = JSON.stringify({ object: 'instagram', entry: [{ id: '300', changes: [{ field: 'comments', value: { id: '600', from: { id: '700' }, media: { id: '500' }, text: 'guide' } }] }] });
    const sig = (secret: string) => 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');
    assert.equal((await req(UNIFIED_WEBHOOK, 'POST', '', body, { 'X-Hub-Signature-256': sig('legacy-secret') })).status, 403);
    assert.equal((await req(UNIFIED_WEBHOOK, 'POST', '', body, { 'X-Hub-Signature-256': sig(config.appSecret) })).status, 200);
    const snapshot = JSON.parse((await req('/api/admin/social/state', 'GET', admin)).body);
    assert.equal(snapshot.paused, true); assert.equal(snapshot.lastWebhookAt, now);
    assert.equal(existsSync(join(state, 'ig_token')), false);
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); await new Promise(r => setTimeout(r, 30)); cleanup(dir); }
});
