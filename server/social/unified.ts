import { randomBytes } from 'node:crypto';
import { readFileSync, statSync, mkdirSync, writeFileSync, renameSync, copyFileSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { ApiError } from '../player.ts';

export interface UnifiedConfig { appId: string; configId: string; appSecret: string; expectedAccountId?: string; }
export interface UnifiedCredential { token: string; accountId: string; username: string; businessId: string; configId: string; appId: string; connectedAt: number; }
export interface LoginAttempt { at: number; stage: string; result: 'started' | 'failed' | 'cancelled' | 'connected'; httpStatus?: number; metaCode?: number; metaSubcode?: number; }
export const CALLBACK = '/api/social/instagram/callback';
export const UNIFIED_WEBHOOK = '/api/webhooks/instagram/unified';
const FILE = 'instagram-unified.json';
const STATUS_FILE = 'instagram-login-status.json';
export function readUnified(dir: string, config?: UnifiedConfig): UnifiedCredential | null {
  if (!config) return null;
  const file = join(dir, FILE);
  try {
    if (statSync(file).mode & 0o077) throw new Error('Unsafe Unified Login credential permissions');
    const c = JSON.parse(readFileSync(file, 'utf8')) as UnifiedCredential;
    if (typeof c.token !== 'string' || !c.token || !/^\d+$/.test(c.accountId) || !/^\d+$/.test(c.businessId) || !Number.isSafeInteger(c.connectedAt) || c.connectedAt < 0 || c.username !== 'hive.purdue' || c.appId !== config.appId || c.configId !== config.configId) throw new Error('Unified Login credential does not match configuration');
    return c;
  } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw new Error('Unified Login credential unavailable; reconnect Instagram'); }
}

export class UnifiedLogin {
  config: UnifiedConfig; origin: string; dir: string; version: string; request: typeof fetch; now: () => number;
  pending = new Map<string, number>();
  constructor(config: UnifiedConfig, origin: string, dir: string, version: string, request = fetch, now = Date.now) {
    this.config = config; this.origin = origin; this.dir = dir; this.version = version; this.request = request; this.now = now;
  }
  report(stage: string, result: LoginAttempt['result'], details: Partial<Pick<LoginAttempt, 'httpStatus' | 'metaCode' | 'metaSubcode'>> = {}) {
    // Only fixed stages and numeric codes: never persist callback URLs, state, codes,
    // tokens, upstream error messages or full responses.
    const attempt: LoginAttempt = { at: this.now(), stage, result };
    for (const key of ['httpStatus', 'metaCode', 'metaSubcode'] as const) if (Number.isSafeInteger(details[key])) attempt[key] = details[key];
    try {
      mkdirSync(this.dir, { recursive: true, mode: 0o700 });
      const tmp = join(this.dir, STATUS_FILE + '.' + randomBytes(8).toString('hex') + '.tmp');
      writeFileSync(tmp, JSON.stringify(attempt), { mode: 0o600, flag: 'wx' }); renameSync(tmp, join(this.dir, STATUS_FILE));
    } catch { /* Diagnostics must not replace the actual login result. */ }
  }
  lastAttempt(): LoginAttempt | null {
    try {
      const d = JSON.parse(readFileSync(join(this.dir, STATUS_FILE), 'utf8'));
      const stages = ['login_started', 'callback_received', 'validate_state', 'delivery_gate', 'code_exchange', 'save_candidate', 'business_discovery', 'account_discovery', 'subscribe_comments', 'verify_subscription', 'save_credential', 'complete'];
      if (!Number.isSafeInteger(d.at) || !stages.includes(d.stage) || !['started','failed','cancelled','connected'].includes(d.result)) return null;
      const out: LoginAttempt = { at: d.at, stage: d.stage, result: d.result };
      for (const key of ['httpStatus','metaCode','metaSubcode'] as const) if (Number.isSafeInteger(d[key])) out[key] = d[key];
      return out;
    } catch { return null; }
  }
  start() {
    for (const [key, expires] of this.pending) if (expires <= this.now()) this.pending.delete(key);
    if (this.pending.size >= 20) throw new ApiError(429, 'too_many_login_attempts');
    const state = randomBytes(32).toString('base64url'); this.pending.set(state, this.now() + 10 * 60_000);
    const url = new URL('https://www.facebook.com/dialog/oauth');
    url.search = new URLSearchParams({ client_id: this.config.appId, config_id: this.config.configId, redirect_uri: this.origin + CALLBACK, response_type: 'code', override_default_response_type: 'true', prompt: 'login', state }).toString();
    this.report('login_started', 'started');
    return { url: url.href, state };
  }
  consume(state: string, cookie: string | undefined) {
    const browser = cookie?.split(';').map(x => x.trim()).find(x => x.startsWith('hive_instagram_oauth='))?.slice('hive_instagram_oauth='.length);
    if (!state || browser !== state) throw new ApiError(400, 'instagram_login_state_invalid');
    const expires = this.pending.get(state); this.pending.delete(state);
    if (!expires || expires <= this.now()) throw new ApiError(400, 'instagram_login_expired');
  }
  async finish(code: string) { await this.authorize({ code }); }
  async complete(token: string) { await this.authorize({ token }); }
  private async authorize(input: { code?: string; token?: string }) {
    let stage = input.token ? 'save_candidate' : 'code_exchange';
    let numeric: Partial<Pick<LoginAttempt, 'httpStatus' | 'metaCode' | 'metaSubcode'>> = {};
    try {
    this.report(stage, 'started');
    let token = input.token;
    if (!token) {
    const code = input.code;
    if (!code || code.length > 8192) throw new ApiError(400, 'instagram_login_code_missing');
    // Server-to-server only. Never return upstream errors: they may echo credentials.
    const exchange = new URL(`https://graph.facebook.com/${this.version}/oauth/access_token`);
    exchange.search = new URLSearchParams({ client_id: this.config.appId, client_secret: this.config.appSecret, code, redirect_uri: this.origin + CALLBACK }).toString();
    try {
      const r = await this.request(exchange, { signal: AbortSignal.timeout(15000) }); const d = await r.json();
      numeric = { httpStatus: r.status, metaCode: d.error?.code, metaSubcode: d.error?.error_subcode };
      if (!r.ok || typeof d.access_token !== 'string' || !d.access_token) throw 0;
      token = d.access_token;
    } catch { throw new ApiError(502, 'instagram_code_exchange_failed'); }
    }
    if (typeof token !== 'string' || !token) throw new ApiError(400, 'instagram_authorization_missing');
    // Keep a failed-onboarding token as an inactive, private diagnostic candidate.
    // Neither the Social client nor the TV refresher reads this file. A discovery
    // failure must not require another authorization just to inspect its grants.
    stage = 'save_candidate'; numeric = {};
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    const candidateTmp = join(this.dir, 'instagram-unified-candidate.' + randomBytes(8).toString('hex') + '.tmp');
    writeFileSync(candidateTmp, JSON.stringify({ token, appId: this.config.appId, configId: this.config.configId, receivedAt: this.now() }), { mode: 0o600, flag: 'wx' });
    renameSync(candidateTmp, join(this.dir, 'instagram-unified-candidate.json'));
    const call = async (phase: string, path: string, body?: object): Promise<any> => {
      stage = phase; numeric = {}; this.report(stage, 'started');
      try {
        const r = await this.request(`https://graph.facebook.com/${this.version}/${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000) });
        const d = await r.json(); numeric = { httpStatus: r.status, metaCode: d.error?.code, metaSubcode: d.error?.error_subcode }; if (!r.ok || d.error) throw 0; return d;
      } catch { throw new ApiError(502, 'instagram_unified_setup_failed'); }
    };
    const business = await call('business_discovery', 'me?fields=client_business_id');
    if (!/^\d+$/.test(String(business.client_business_id || ''))) throw new ApiError(400, 'instagram_business_missing');
    let account: any;
    let after = '';
    for (let page = 0; page < 10; page++) {
      const d = await call('account_discovery', 'me/assigned_instagram_accounts?fields=id,username&limit=100' + (after ? '&after=' + encodeURIComponent(after) : ''));
      account = d.data?.find((a: any) => a.username === 'hive.purdue' && /^\d+$/.test(String(a.id)) && (!this.config.expectedAccountId || String(a.id) === this.config.expectedAccountId));
      if (account || !d.paging?.next || !d.paging?.cursors?.after) break;
      after = d.paging.cursors.after;
    }
    // Unified Login can return an empty assigned-account edge while the explicitly
    // granted account is accessible. Validate the previously verified HIVE ID,
    // never choose the first account or trust a public profile alone: subscription
    // permission and this parent app's subscription are checked below as well.
    if (!account && /^\d+$/.test(this.config.expectedAccountId || '')) {
      const expected = await call('account_discovery', `${this.config.expectedAccountId}?fields=id,username`);
      if (String(expected.id) === this.config.expectedAccountId && expected.username === 'hive.purdue') account = expected;
    }
    if (!account) throw new ApiError(400, 'hive_instagram_account_not_shared');
    // Separate subscription: the legacy Instagram Login subscription does not migrate.
    const subscribed = await call('subscribe_comments', `${account.id}/subscribed_apps`, { subscribed_fields: 'comments' });
    if (subscribed.success !== true) throw new ApiError(502, 'instagram_subscription_failed');
    const verified = await call('verify_subscription', `${account.id}/subscribed_apps`);
    if (!verified.data?.some((a: any) => String(a.app_id || a.id) === this.config.appId && a.subscribed_fields?.includes('comments'))) throw new ApiError(502, 'instagram_subscription_unverified');
    stage = 'save_credential'; numeric = {};
    const credential: UnifiedCredential = { token, accountId: String(account.id), username: account.username, businessId: String(business.client_business_id), appId: this.config.appId, configId: this.config.configId, connectedAt: this.now() };
    mkdirSync(this.dir, { recursive: true, mode: 0o700 }); const file = join(this.dir, FILE);
    try { const backup = file + '.bak-' + randomBytes(8).toString('hex'); copyFileSync(file, backup); chmodSync(backup, 0o600); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
    const tmp = file + '.' + randomBytes(8).toString('hex') + '.tmp';
    writeFileSync(tmp, JSON.stringify(credential), { mode: 0o600, flag: 'wx' }); chmodSync(tmp, 0o600); renameSync(tmp, file);
    this.report('complete', 'connected');
    } catch (e) { this.report(stage, 'failed', numeric); throw e; }
  }
}
