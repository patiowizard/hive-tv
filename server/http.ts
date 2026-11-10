import { SocialStore } from './social/store.ts';
import type { SocialSnapshot } from '../src/data/automation.ts';
import { InstagramClient } from './social/meta.ts';
import { SocialService, validSignature, parseEvents } from './social/service.ts';
import { UnifiedLogin, CALLBACK, UNIFIED_WEBHOOK, readUnified } from './social/unified.ts';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import type { ServerConfig } from './config.ts';
import { createSession, equalSecret, sessionCookie, validSession, clearAdminCookie } from './session.ts';
import { ApiError, MAX_UPLOAD_BYTES, PlayerStore, UPLOAD_NAME } from './player.ts';
import type { DisplayData, SocialPost } from '../src/data/types.ts';

export interface Feed {
  snapshot(): DisplayData['slack'];
  diagnostics(): object;
}

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8' };

/** Written on each social refresh by scripts/fetch-social.mjs. */
const STATE_DIR = join(process.env.XDG_STATE_HOME || join(homedir(), '.local', 'state'), 'hive-tv');
const SOCIAL_FILE = join(STATE_DIR, 'social.json');
type FetchedPost = { url: string; publishedAt: string; qr: string; embed?: string; embedHeight?: number; embedMediaType?: SocialPost['embedMediaType']; embedVideoTop?: number; caption?: string; media?: string; mediaType?: 'image' | 'video'; mediaItems?: { id: string; media: string; mediaType: 'image' | 'video' }[] } | null;

export function socialData(file = SOCIAL_FILE): DisplayData['social'] {
  let raw: Record<string, FetchedPost>;
  try { raw = JSON.parse(readFileSync(file, 'utf8')); } catch { return { status: 'not-configured', latest: { instagram: null, linkedin: null } }; }
  const post = (platform: 'instagram' | 'linkedin'): SocialPost | null => {
    const p = raw[platform];
    if (!p?.url || !(p.embed || p.media)) return null;
    return {
      platform, id: p.url, permalink: p.url, publishedAt: p.publishedAt, caption: p.caption || '',
      mediaUrl: p.media ? `/api/media/${p.media}` : '', mediaType: p.mediaType || 'image', mediaAlt: `Latest ${platform} post`,
      embedUrl: p.embed, embedHeight: p.embedHeight, qrImageUrl: p.qr,
      embedMediaType: p.embedMediaType, embedVideoTop: p.embedVideoTop,
      mediaItems: p.mediaItems?.map((item, index) => ({ id: item.id, mediaUrl: `/api/media/${item.media}`,
        mediaType: item.mediaType, mediaAlt: `Instagram carousel page ${index + 1} of ${p.mediaItems!.length}` })),
    };
  };
  return { status: 'ok', latest: { instagram: post('instagram'), linkedin: post('linkedin') } };
}

export interface CalendarFeed { snapshot(): DisplayData['calendar'] }

export function displayData(feed: Feed | null, socialFile = SOCIAL_FILE, calendar: CalendarFeed | null = null): DisplayData {
  return {
    social: socialData(socialFile),
    calendar: calendar?.snapshot() || { status: 'not-configured', events: [] },
    slack: feed?.snapshot() || { status: 'not-configured', announcements: [], socialEvents: [] },
  };
}

/** Serves a downloaded post file, with byte ranges so the TV browser can loop video. */
async function sendMedia(req: IncomingMessage, res: ServerResponse, file: string) {
  let content: Buffer;
  try { content = await readFile(file); } catch { res.writeHead(404).end(); return; }
  const type = file.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg';
  const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600' };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range && (range[1] || range[2])) {
    const size = content.length;
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end || start >= size) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end(); return; }
    res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
    res.end(req.method === 'HEAD' ? undefined : content.subarray(start, end + 1));
    return;
  }
  res.writeHead(200, { ...headers, 'Content-Length': content.length });
  res.end(req.method === 'HEAD' ? undefined : content);
}

export function createDisplayServer(config: ServerConfig, feed: Feed | null, distPath: string, now = Date.now, calendar: CalendarFeed | null = null) {
  const failures = new Map<string, { count: number; until: number }>();
  const allowedHosts = new Set([`localhost:${config.port}`, `127.0.0.1:${config.port}`, `[::1]:${config.port}`, 'localhost:5173', '127.0.0.1:5173', 'localhost:4173', '127.0.0.1:4173']);
  if (config.publicOrigin) allowedHosts.add(new URL(config.publicOrigin).host);
  const root = resolve(distPath);
  const store = new PlayerStore(config.stateDir, now);
  const socialStore = new SocialStore(config.stateDir, now);
  const instagram = new InstagramClient(config.social || { accountId: '', appSecret: '', verifyToken: '', sendsAllowed: false, version: 'v26.0' }, config.stateDir);
  const social = new SocialService(socialStore, instagram);
  const unified = config.unified && config.publicOrigin ? new UnifiedLogin(config.unified, config.publicOrigin, config.stateDir, instagram.config.version, fetch, now) : null;
  const adminConfigured = config.adminKey.length >= 12;

  function json(res: ServerResponse, code: number, body: object) {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Cookie' });
    res.end(JSON.stringify(body));
  }
  function originAllowed(req: IncomingMessage): boolean {
    if (req.headers['sec-fetch-site'] === 'cross-site') return false;
    const origin = req.headers.origin;
    return !!origin && (origin === config.publicOrigin || origin === `http://${req.headers.host}`);
  }
  function readBody(req: IncomingMessage, limit: number): Promise<Buffer> {
    return new Promise((resolveBody, reject) => {
      const chunks: Buffer[] = []; let length = 0, failed = false;
      req.on('data', (chunk: Buffer) => {
        length += chunk.length;
        if (length > limit) {
          if (!failed) reject(new ApiError(413, 'body_too_large'));
          failed = true; chunks.length = 0;
        } else if (!failed) chunks.push(chunk);
      });
      req.on('end', () => { if (!failed) resolveBody(Buffer.concat(chunks)); });
      req.on('error', reject);
      req.on('aborted', () => reject(new ApiError(400, 'request_aborted')));
    });
  }
  async function readJson(req: IncomingMessage, limit = 32768): Promise<unknown> {
    if (req.headers['content-type']?.split(';')[0]?.trim() !== 'application/json') throw new ApiError(415, 'json_required');
    const bytes = await readBody(req, limit);
    try { return JSON.parse(bytes.toString('utf8')); } catch { throw new ApiError(400, 'invalid_json'); }
  }
  async function login(req: IncomingMessage, res: ServerResponse, realm: 'display' | 'admin') {
    if (realm === 'admin' && !adminConfigured) return json(res, 503, { error: 'admin_not_configured' });
    if (realm === 'display' && !config.requireAuth) return json(res, 400, { error: 'not_required' });
    const address = `${realm}:${req.socket.remoteAddress || 'unknown'}`;
    for (const [id, entry] of failures) if (entry.until <= now()) failures.delete(id);
    const failure = failures.get(address);
    if (failure && failure.count >= 5) {
      res.setHeader('Retry-After', Math.ceil((failure.until - now()) / 1000));
      return json(res, 429, { error: 'try_later' });
    }
    const body = await readJson(req, 2048);
    // Another request from this address may have failed while this body arrived.
    const currentFailure = failures.get(address);
    if (currentFailure && currentFailure.until > now() && currentFailure.count >= 5) {
      res.setHeader('Retry-After', Math.ceil((currentFailure.until - now()) / 1000));
      return json(res, 429, { error: 'try_later' });
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400, 'invalid_json');
    const accessKey = (body as { accessKey?: unknown }).accessKey;
    const key = realm === 'admin' ? config.adminKey : config.displayKey;
    if (typeof accessKey !== 'string' || !equalSecret(accessKey, key)) {
      const previous = failures.get(address);
      if (failures.size >= 4096 && !previous) failures.delete(failures.keys().next().value!);
      failures.set(address, { count: (previous?.count || 0) + 1, until: previous?.until || now() + 10 * 60_000 });
      return json(res, 401, { error: 'invalid_code' });
    }
    failures.delete(address);
    res.setHeader('Set-Cookie', sessionCookie(createSession(key, now(), realm), !!config.publicOrigin, realm));
    return json(res, 200, { ok: true });
  }
  const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    try {
      if (!req.headers.host || !allowedHosts.has(req.headers.host)) return json(res, 403, { error: 'host_not_allowed' });
      const path = new URL(req.url || '/', 'http://local.invalid').pathname;
      if (path === '/healthz' && req.method === 'GET') return json(res, 200, { ok: true });
      if (path === CALLBACK && req.method === 'GET') {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('Set-Cookie', `hive_instagram_oauth=; Path=${CALLBACK}; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
        let result = 'failed';
        let finishing = false;
        let callbackStage = 'validate_state';
        try {
          if (!unified) throw new ApiError(503, 'instagram_unified_not_configured');
          unified.report('callback_received', 'started');
          const query = new URL(req.url!, 'http://local.invalid').searchParams;
          unified.consume(query.get('state') || '', req.headers.cookie);
          if (query.has('error')) { result = 'cancelled'; unified.report('callback_received', 'cancelled'); }
          else {
            callbackStage = 'delivery_gate';
            if (instagram.config.sendsAllowed || !socialStore.snapshot().paused) throw new ApiError(409, 'pause_delivery_before_connecting');
            finishing = true;
            await unified.finish(query.get('code') || ''); result = 'connected';
          }
        } catch (e) {
          if (!finishing) unified?.report(callbackStage, 'failed');
          result = e instanceof ApiError ? e.message : 'instagram_unified_setup_failed';
        }
        // Fixed same-origin destination. No code/token or upstream error goes to the UI.
        res.writeHead(303, { Location: '/admin/social?instagram=' + encodeURIComponent(result) }); return res.end();
      }
      if (path === '/api/webhooks/instagram' || path === UNIFIED_WEBHOOK) {
        const settings = instagram.config;
        const isUnified = path === UNIFIED_WEBHOOK;
        const credential = isUnified ? readUnified(config.stateDir, config.unified) : null;
        const secret = isUnified ? config.unified?.appSecret : settings.appSecret;
        const accountId = isUnified ? credential?.accountId : settings.webhookAccountId || settings.accountId;
        if (!settings.verifyToken || !secret || (!isUnified && !accountId)) return json(res, 503, { error: 'webhook_not_configured' });
        if (req.method === 'GET') {
          const query = new URL(req.url!, 'http://local.invalid').searchParams;
          if (query.get('hub.mode') !== 'subscribe' || !equalSecret(query.get('hub.verify_token') || '', settings.verifyToken)) return json(res, 403, { error: 'verification_failed' });
          const challenge = query.get('hub.challenge');
          if (!challenge || !/^\d{1,100}$/.test(challenge)) throw new ApiError(400, 'invalid_challenge');
          res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); return res.end(challenge);
        }
        if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
        const raw = await readBody(req, 256*1024);
        if (!validSignature(raw, typeof req.headers['x-hub-signature-256'] === 'string' ? req.headers['x-hub-signature-256'] : undefined, secret)) return json(res, 403, { error: 'invalid_signature' });
        let payload: unknown;
        try { payload = JSON.parse(raw.toString('utf8')); } catch { throw new ApiError(400, 'invalid_json'); }
        if (!accountId) return json(res, 503, { error: 'instagram_account_not_connected' });
        const events = parseEvents(payload, accountId, now());
        // Retain the old callback during migration, but don't process old authorization traffic.
        if (isUnified || !instagram.unified()) socialStore.ingest(events);
        return json(res, 200, { ok: true });
      }
      if (path.startsWith('/api/')) {
        const mutating = !['GET', 'HEAD', 'OPTIONS'].includes(req.method || '');
        if ((mutating && !originAllowed(req)) || req.headers['sec-fetch-site'] === 'cross-site' || (req.headers.origin && !originAllowed(req))) return json(res, 403, { error: 'origin_not_allowed' });
        if (path === '/api/session' && req.method === 'POST') return await login(req, res, 'display');
        if (path === '/api/admin/session' && req.method === 'POST') return await login(req, res, 'admin');
        const isAdmin = adminConfigured && validSession(req.headers.cookie, config.adminKey, now(), 'admin');
        if (path.startsWith('/api/admin/')) {
          if (!adminConfigured) return json(res, 503, { error: 'admin_not_configured' });
          if (!isAdmin) return json(res, 401, { error: 'admin_locked' });
          if (path === '/api/admin/session' && req.method === 'GET') return json(res, 200, { ok: true });
          if (path === '/api/admin/session' && req.method === 'DELETE') {
            res.setHeader('Set-Cookie', clearAdminCookie(!!config.publicOrigin));
            return json(res, 200, { ok: true });
          }
          if (path.startsWith('/api/admin/social/')) {
            if (path === '/api/admin/social/login' && req.method === 'GET') {
              let connected = false;
              try { connected = !!instagram.unified(); } catch { /* Reconnection must remain available for invalid/reconfigured credentials. */ }
              return json(res, 200, { configured: !!unified, connected, lastAttempt: unified?.lastAttempt() || null, redirectUrl: config.publicOrigin ? config.publicOrigin + CALLBACK : null, webhookUrl: config.publicOrigin ? config.publicOrigin + UNIFIED_WEBHOOK : null });
            }
            if (path === '/api/admin/social/login' && req.method === 'POST') {
              if (!unified) throw new ApiError(503, 'instagram_unified_not_configured');
              if (instagram.config.sendsAllowed || !socialStore.snapshot().paused) throw new ApiError(409, 'pause_delivery_before_connecting');
              const login = unified.start();
              res.setHeader('Set-Cookie', `hive_instagram_oauth=${login.state}; Path=${CALLBACK}; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
              return json(res, 200, { url: login.url });
            }
            // The send gate is server configuration, reported with every state so the panel never implies a rule alone can send.
            const state = (snapshot: SocialSnapshot): SocialSnapshot => ({ ...snapshot, sendsAllowed: instagram.config.sendsAllowed });
            if (path === '/api/admin/social/state' && req.method === 'GET') return json(res, 200, state(socialStore.snapshot()));
            if (path === '/api/admin/social/connection' && req.method === 'GET') return json(res, 200, await instagram.connection(config.publicOrigin));
            if (path === '/api/admin/social/media' && req.method === 'GET') return json(res, 200, { media: await instagram.media() });
            if (path === '/api/admin/social/rules' && req.method === 'PUT') return json(res, 200, state(socialStore.save(await readJson(req))));
            if (path === '/api/admin/social/pause' && req.method === 'PUT') {
              const body = await readJson(req) as any;
              if (typeof body?.paused !== 'boolean') throw new ApiError(400, 'invalid_pause');
              if (!body.paused) {
                const connection = await instagram.connection(config.publicOrigin);
                if (!connection.sendsAllowed || !connection.webhookConfigured || !connection.verifiedAccount || connection.subscription !== 'subscribed' || connection.commentAccess !== 'verified') throw new ApiError(400, 'social_setup_incomplete');
              }
              return json(res, 200, state(socialStore.pause(body.revision, body.paused)));
            }
            if (path === '/api/admin/social/simulate' && req.method === 'POST') {
              const body = await readJson(req) as any;
              if (typeof body?.mediaId !== 'string' || !/^\d{1,40}$/.test(body.mediaId) || typeof body.text !== 'string' || body.text.length > 10000) throw new ApiError(400, 'invalid_simulation');
              return json(res, 200, socialStore.simulate(body.mediaId,body.text));
            }
            return json(res, 404, { error: 'not_found_or_method' });
          }
          if (path === '/api/admin/settings' && req.method === 'GET') return json(res, 200, { settings: await store.snapshot(), serverTime: now() });
          if (path === '/api/admin/settings' && req.method === 'PUT') return json(res, 200, { settings: await store.update(await readJson(req)), serverTime: now() });
          if (path === '/api/admin/control' && req.method === 'POST') return json(res, 200, { settings: await store.control(await readJson(req)), serverTime: now() });
          if (path === '/api/admin/uploads' && req.method === 'POST') {
            const type = req.headers['content-type']?.split(';')[0]?.trim() || '';
            if (!['image/png', 'image/jpeg', 'image/webp'].includes(type)) throw new ApiError(415, 'image_type_required');
            if (Number(req.headers['content-length']) > MAX_UPLOAD_BYTES) throw new ApiError(413, 'body_too_large');
            return json(res, 201, { url: await store.upload(await readBody(req, MAX_UPLOAD_BYTES), type) });
          }
          return json(res, ['/api/admin/settings', '/api/admin/control', '/api/admin/uploads', '/api/admin/session'].includes(path) ? 405 : 404, { error: 'not_found_or_method' });
        }
        const isDisplay = config.publicDisplay || !config.requireAuth || validSession(req.headers.cookie, config.displayKey, now());
        if (!isDisplay && !isAdmin) return json(res, 401, { error: 'display_locked' });
        if (req.method === 'GET' && path === '/api/player') return json(res, 200, { settings: await store.snapshot(), serverTime: now() });
        if (req.method === 'GET' && path === '/api/display') return json(res, 200, displayData(feed, join(config.stateDir, 'social.json'), calendar));
        if (req.method === 'GET' && path === '/api/status') return json(res, 200, { slack: feed?.diagnostics() || { configured: false }, missingFields: config.missingSlackFields });
        if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'method_not_allowed' });
        if (path.startsWith('/api/uploads/')) {
          const filename = path.slice('/api/uploads/'.length);
          if (!UPLOAD_NAME.test(filename)) return json(res, 404, { error: 'not_found' });
          let content: Buffer;
          try { content = await readFile(join(store.uploadsDir, filename)); } catch { return json(res, 404, { error: 'not_found' }); }
          res.writeHead(200, { 'Content-Type': MIME[extname(filename)]!, 'Content-Length': content.length, 'Cache-Control': 'private, no-store', Vary: 'Cookie' });
          return res.end(req.method === 'HEAD' ? undefined : content);
        }
        const media = /^\/api\/media\/(ig-\d+(?:-\d+)?\.(mp4|jpg))$/.exec(path);
        if (media) return await sendMedia(req, res, join(config.stateDir, 'media', media[1]!));
        return json(res, 404, { error: 'not_found' });
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'method_not_allowed' });
      if (path === '/') { res.writeHead(302, { Location: '/display', 'Cache-Control': 'no-store' }); return res.end('Player moved to /display'); }
      const decoded = decodeURIComponent(path);
      if (decoded.includes('\\') || decoded.includes('\0') || decoded.split('/').some(part => part.startsWith('.'))) return json(res, 404, { error: 'not_found' });
      const file = resolve(root, ['/display', '/admin', '/admin/av', '/admin/social'].includes(decoded) ? 'index.html' : decoded.slice(1));
      if (!file.startsWith(root + sep) || !MIME[extname(file)]) return json(res, 404, { error: 'not_found' });
      let content: Buffer;
      try { content = await readFile(file); } catch { return json(res, 404, { error: 'not_found' }); }
      res.writeHead(200, { 'Content-Type': MIME[extname(file)]!, 'Cache-Control': extname(file) === '.html' ? 'no-cache' : 'public, max-age=3600' });
      res.end(req.method === 'HEAD' ? undefined : content);
    } catch (error) {
      if (!res.headersSent) json(res, error instanceof ApiError ? error.status : 500, { error: error instanceof ApiError ? error.message : 'request_failed' });
      else res.end();
    }
  });
  server.once('listening', () => social.start());
  server.once('close', () => { void social.close(); });
  server.requestTimeout = 30_000;
  server.headersTimeout = 10_000;
  server.maxRequestsPerSocket = 1000;
  return server;
}
