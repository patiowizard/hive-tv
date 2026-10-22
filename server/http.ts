import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import type { ServerConfig } from './config.ts';
import { createSession, equalSecret, sessionCookie, validSession } from './session.ts';
import type { DisplayData, SocialPost } from '../src/data/types.ts';

export interface Feed {
  snapshot(): DisplayData['slack'];
  diagnostics(): object;
}

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8' };

/** Written hourly by scripts/fetch-social.mjs. */
const STATE_DIR = join(process.env.XDG_STATE_HOME || join(homedir(), '.local', 'state'), 'hive-tv');
const SOCIAL_FILE = join(STATE_DIR, 'social.json');
const MEDIA_DIR = join(STATE_DIR, 'media');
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

export function displayData(feed: Feed | null): DisplayData {
  return {
    social: socialData(),
    calendar: { status: 'not-configured', events: [] },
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

export function createDisplayServer(config: ServerConfig, feed: Feed | null, distPath: string, now = Date.now) {
  const failures = new Map<string, { count: number; until: number }>();
  const allowedHosts = new Set([`localhost:${config.port}`, `127.0.0.1:${config.port}`, `[::1]:${config.port}`, 'localhost:5173', '127.0.0.1:5173', 'localhost:4173', '127.0.0.1:4173']);
  if (config.publicOrigin) allowedHosts.add(new URL(config.publicOrigin).host);
  const root = resolve(distPath);

  function json(res: ServerResponse, code: number, body: object) {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Cookie' });
    res.end(JSON.stringify(body));
  }
  function originAllowed(req: IncomingMessage): boolean {
    if (req.headers['sec-fetch-site'] === 'cross-site') return false;
    const origin = req.headers.origin;
    return !!origin && (origin === config.publicOrigin || origin === `http://${req.headers.host}`);
  }

  const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    try {
      if (!req.headers.host || !allowedHosts.has(req.headers.host)) return json(res, 403, { error: 'host_not_allowed' });
      const path = new URL(req.url || '/', 'http://local.invalid').pathname;
      if (path === '/healthz' && req.method === 'GET') return json(res, 200, { ok: true });
      if (path === '/api/session' && req.method === 'POST') {
        if (!originAllowed(req)) return json(res, 403, { error: 'origin_not_allowed' });
        if (!config.requireAuth) return json(res, 400, { error: 'not_required' });
        if (req.headers['content-type']?.split(';')[0] !== 'application/json') return json(res, 415, { error: 'json_required' });
        const address = req.socket.remoteAddress || 'unknown';
        for (const [id, entry] of failures) if (entry.until <= now()) failures.delete(id);
        const failure = failures.get(address);
        if (failure && failure.count >= 5) {
          res.setHeader('Retry-After', Math.ceil((failure.until - now()) / 1000));
          return json(res, 429, { error: 'try_later' });
        }
        let body = '';
        for await (const chunk of req) {
          body += chunk.toString();
          if (Buffer.byteLength(body) > 2048) return json(res, 413, { error: 'body_too_large' });
        }
        let accessKey: unknown;
        try { accessKey = (JSON.parse(body) as { accessKey?: unknown }).accessKey; } catch { return json(res, 400, { error: 'invalid_json' }); }
        if (typeof accessKey !== 'string' || !equalSecret(accessKey, config.displayKey)) {
          const previous = failures.get(address);
          failures.set(address, { count: (previous?.count || 0) + 1, until: previous?.until || now() + 10 * 60_000 });
          return json(res, 401, { error: 'invalid_code' });
        }
        failures.delete(address);
        res.setHeader('Set-Cookie', sessionCookie(createSession(config.displayKey, now()), !!config.publicOrigin));
        return json(res, 200, { ok: true });
      }
      if (path.startsWith('/api/')) {
        if (req.method !== 'GET') return json(res, 405, { error: 'method_not_allowed' });
        if (req.headers['sec-fetch-site'] === 'cross-site' || (req.headers.origin && !originAllowed(req))) return json(res, 403, { error: 'origin_not_allowed' });
        if (config.requireAuth && !validSession(req.headers.cookie, config.displayKey, now())) return json(res, 401, { error: 'display_locked' });
        if (path === '/api/display') return json(res, 200, displayData(feed));
        const media = /^\/api\/media\/(ig-\d+\.(mp4|jpg))$/.exec(path);
        if (media) return sendMedia(req, res, join(MEDIA_DIR, media[1]!));
        if (path === '/api/status') return json(res, 200, { slack: feed?.diagnostics() || { configured: false }, missingFields: config.missingSlackFields });
        return json(res, 404, { error: 'not_found' });
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'method_not_allowed' });
      const decoded = decodeURIComponent(path);
      if (decoded.includes('\\') || decoded.includes('\0') || decoded.split('/').some(part => part.startsWith('.'))) return json(res, 404, { error: 'not_found' });
      const file = resolve(root, decoded === '/' ? 'index.html' : decoded.slice(1));
      if (!file.startsWith(root + sep) || !MIME[extname(file)]) return json(res, 404, { error: 'not_found' });
      let content: Buffer;
      try { content = await readFile(file); } catch { return json(res, 404, { error: 'not_found' }); }
      res.writeHead(200, { 'Content-Type': MIME[extname(file)]!, 'Cache-Control': extname(file) === '.html' ? 'no-cache' : 'public, max-age=3600' });
      res.end(req.method === 'HEAD' ? undefined : content);
    } catch {
      if (!res.headersSent) json(res, 500, { error: 'request_failed' });
      else res.end();
    }
  });
  server.requestTimeout = 15_000;
  server.headersTimeout = 10_000;
  server.maxRequestsPerSocket = 1000;
  return server;
}
