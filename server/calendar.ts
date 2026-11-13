import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { DisplayData } from '../src/data/types.ts';
import type { CalendarEvent } from '../src/lib/calendar.ts';
import { civilDateOf, startOfCivilDay, zonedParts } from '../src/lib/calendar.ts';
import { cleanPlace, mergeDuplicates, splitSubject } from '../src/lib/calendar-text.ts';

/**
 * Reads one Outlook mailbox calendar through Microsoft Graph with the
 * app-only "HIVE Calendar Integration" registration (client credentials).
 * Exchange RBAC limits that app to the configured mailbox. This module only
 * reads; it never creates, edits or deletes events, even though the grant
 * allows it. Secrets and raw Graph payloads never leave this file.
 */
export interface CalendarPollerConfig {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  mailbox: string;
  pollIntervalMs: number;
  timeZone: string;
  /** Days fetched from local midnight today; the slide shows up to eight. */
  windowDays: number;
}

export type CalendarCode = 'waiting' | 'stopped' | 'auth_failed' | 'access_denied' | 'mailbox_not_found'
  | 'rate_limited' | 'timeout' | 'request_failed' | 'invalid_response' | 'cache_read_failed' | 'cache_write_failed';

type Fetch = typeof fetch;
export interface CalendarPollerOptions { fetch?: Fetch; now?: () => number; log?: (code: CalendarCode) => void; cachePath?: string }
type ObjectValue = Record<string, unknown>;
const GRAPH = 'https://graph.microsoft.com/v1.0';
const MAX_PAGES = 5;

class CalendarError extends Error {
  readonly code: CalendarCode;
  readonly retryAfterMs: number;
  constructor(code: CalendarCode, retryAfterMs = 0) { super(code); this.code = code; this.retryAfterMs = retryAfterMs; }
}

const isObject = (value: unknown): value is ObjectValue => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Graph wall-clock "2026-11-10T18:00:00.0000000" in `timeZone` → ISO instant (daylight-saving safe). */
export function wallTimeToIso(wall: string, timeZone: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(wall);
  if (!match) throw new CalendarError('invalid_response');
  const [y, mo, d, h, mi, s] = match.slice(1).map((part) => Number(part ?? 0)) as [number, number, number, number, number, number];
  const target = Date.UTC(y, mo - 1, d, h, mi, s);
  let guess = target;
  for (let i = 0; i < 3; i++) {
    const p = zonedParts(guess, timeZone);
    guess -= Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - target;
  }
  return new Date(guess).toISOString();
}

/** One Graph event → the display contract, or null if it should not show. */
export function toCalendarEvent(raw: unknown, timeZone: string): CalendarEvent | null {
  if (!isObject(raw) || typeof raw.id !== 'string' || !isObject(raw.start) || !isObject(raw.end)) throw new CalendarError('invalid_response');
  if (raw.isCancelled === true) return null;
  const startWall = raw.start.dateTime, endWall = raw.end.dateTime;
  if (typeof startWall !== 'string' || typeof endWall !== 'string') throw new CalendarError('invalid_response');
  const allDay = raw.isAllDay === true;
  const text = splitSubject(typeof raw.subject === 'string' ? raw.subject : '');
  const location = cleanPlace(isObject(raw.location) && typeof raw.location.displayName === 'string' ? raw.location.displayName : '');
  return {
    id: raw.id,
    ...text,
    allDay,
    // All-day events are calendar dates with an exclusive end, as the shared contract expects.
    start: allDay ? startWall.slice(0, 10) : wallTimeToIso(startWall, timeZone),
    end: allDay ? endWall.slice(0, 10) : wallTimeToIso(endWall, timeZone),
    ...(location ? { location } : {}),
  };
}

export class CalendarPoller {
  private events: CalendarEvent[] = [];
  private lastSyncedAt: number | null = null;
  private error: CalendarCode = 'waiting';
  private token: { value: string; expiresAt: number } | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;

  private readonly config: CalendarPollerConfig;
  private readonly options: CalendarPollerOptions;

  constructor(config: CalendarPollerConfig, options: CalendarPollerOptions = {}) {
    this.config = config;
    this.options = options;
    this.restoreCache();
  }

  private get now() { return this.options.now?.() ?? Date.now(); }

  snapshot(): DisplayData['calendar'] {
    return this.lastSyncedAt !== null ? { status: 'ok', events: this.events.map((event) => ({ ...event })) } : { status: 'unavailable', events: [] };
  }

  private get cacheIdentity() {
    return `${this.config.tenantId}/${this.config.clientId}/${this.config.mailbox.toLowerCase()}`;
  }

  /** Restore only normalized display fields from the same configured mailbox/app. */
  private restoreCache(): void {
    if (!this.options.cachePath) return;
    try {
      const saved: unknown = JSON.parse(readFileSync(this.options.cachePath, 'utf8'));
      if (!isObject(saved) || saved.version !== 1 || saved.identity !== this.cacheIdentity
        || typeof saved.lastSyncedAt !== 'number' || !Number.isFinite(saved.lastSyncedAt)
        || saved.lastSyncedAt < 0 || saved.lastSyncedAt > this.now
        || !Array.isArray(saved.events) || saved.events.length > MAX_PAGES * 200) throw new Error('Invalid cache');
      const events = saved.events.map((event): CalendarEvent => {
        if (!isObject(event) || typeof event.id !== 'string' || typeof event.title !== 'string'
          || typeof event.allDay !== 'boolean' || typeof event.start !== 'string' || typeof event.end !== 'string'
          || !Number.isFinite(Date.parse(event.start)) || !Number.isFinite(Date.parse(event.end))
          || ['kicker', 'detail', 'location'].some(key => event[key] !== undefined && typeof event[key] !== 'string')) throw new Error('Invalid event');
        return { id: event.id, title: event.title, allDay: event.allDay, start: event.start, end: event.end,
          ...(typeof event.kicker === 'string' ? { kicker: event.kicker } : {}),
          ...(typeof event.detail === 'string' ? { detail: event.detail } : {}),
          ...(typeof event.location === 'string' ? { location: event.location } : {}) };
      });
      this.events = events;
      this.lastSyncedAt = saved.lastSyncedAt;
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) this.options.log?.('cache_read_failed');
    }
  }

  private saveCache(): void {
    if (!this.options.cachePath) return;
    try {
      mkdirSync(dirname(this.options.cachePath), { recursive: true, mode: 0o700 });
      const temporary = `${this.options.cachePath}.${process.pid}.tmp`;
      writeFileSync(temporary, JSON.stringify({ version: 1, identity: this.cacheIdentity,
        lastSyncedAt: this.lastSyncedAt, events: this.events }), { mode: 0o600 });
      renameSync(temporary, this.options.cachePath);
    } catch {
      // A disk failure must not discard a successful live read or expose filesystem details.
      this.options.log?.('cache_write_failed');
    }
  }

  /** Sanitized state for logs and status checks; never contains upstream text. */
  diagnostic() {
    return { lastSyncedAt: this.lastSyncedAt === null ? null : new Date(this.lastSyncedAt).toISOString(), error: this.error === 'waiting' && this.lastSyncedAt ? null : this.error };
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    void this.loop();
  }

  stop(): void {
    this.running = false;
    this.error = 'stopped';
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private async loop() {
    let delay = this.config.pollIntervalMs;
    try {
      await this.sync();
    } catch (error) {
      const failure = error instanceof CalendarError ? error : new CalendarError('request_failed');
      this.error = failure.code;
      if (failure.code === 'auth_failed') this.token = null;
      delay = Math.max(delay, failure.retryAfterMs);
      this.options.log?.(failure.code);
    }
    if (this.running) this.timer = setTimeout(() => void this.loop(), delay);
  }

  /** One full read. Public for tests and one-off checks. */
  async sync(): Promise<void> {
    const startMs = startOfCivilDay(civilDateOf(this.now, this.config.timeZone), this.config.timeZone);
    const query = new URLSearchParams({
      startDateTime: new Date(startMs).toISOString(),
      endDateTime: new Date(startMs + (this.config.windowDays + 1) * 86_400_000).toISOString(),
      $select: 'subject,start,end,isAllDay,location,isCancelled',
      $orderby: 'start/dateTime',
      $top: '200',
    });
    let url: string | null = `${GRAPH}/users/${encodeURIComponent(this.config.mailbox)}/calendarView?${query}`;
    const collected: CalendarEvent[] = [];
    for (let page = 0; url && page < MAX_PAGES; page++) {
      const body = await this.graph(url);
      if (!Array.isArray(body.value)) throw new CalendarError('invalid_response');
      for (const raw of body.value) {
        const event = toCalendarEvent(raw, this.config.timeZone);
        if (event) collected.push(event);
      }
      const next = body['@odata.nextLink'];
      url = typeof next === 'string' && next.startsWith(`${GRAPH}/`) ? next : null;
    }
    // Keep the previous complete snapshot if the bounded read could not finish.
    if (url) throw new CalendarError('invalid_response');
    collected.sort((a, b) => a.start.localeCompare(b.start));
    this.events = mergeDuplicates(collected);
    this.lastSyncedAt = this.now;
    this.error = 'waiting';
    this.saveCache();
  }

  private async graph(url: string, retried = false): Promise<ObjectValue> {
    const response = await this.request(url, {
      headers: { Authorization: `Bearer ${await this.accessToken()}`, Prefer: `outlook.timezone="${this.config.timeZone}"` },
    });
    if (response.status === 401 && !retried) { this.token = null; return this.graph(url, true); }
    if (!response.ok) throw this.statusError(response);
    const body: unknown = await response.json().catch(() => null);
    if (!isObject(body)) throw new CalendarError('invalid_response');
    return body;
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > this.now + 5 * 60_000) return this.token.value;
    const response = await this.request(`https://login.microsoftonline.com/${encodeURIComponent(this.config.tenantId)}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        scope: 'https://graph.microsoft.com/.default',
        grant_type: 'client_credentials',
      }),
    });
    if (response.status === 400 || response.status === 401) throw new CalendarError('auth_failed');
    if (!response.ok) throw this.statusError(response);
    const body: unknown = await response.json().catch(() => null);
    if (!isObject(body) || typeof body.access_token !== 'string' || typeof body.expires_in !== 'number') throw new CalendarError('invalid_response');
    this.token = { value: body.access_token, expiresAt: this.now + body.expires_in * 1000 };
    return this.token.value;
  }

  private async request(url: string, init: RequestInit): Promise<Response> {
    try {
      return await (this.options.fetch ?? fetch)(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(20_000) });
    } catch (error) {
      throw new CalendarError(error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'request_failed');
    }
  }

  private statusError(response: Response): CalendarError {
    if (response.status === 429 || response.status === 503) {
      const seconds = Number(response.headers.get('retry-after'));
      return new CalendarError('rate_limited', Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 3600) * 1000 : 0);
    }
    if (response.status === 401) return new CalendarError('auth_failed');
    if (response.status === 403) return new CalendarError('access_denied');
    if (response.status === 404) return new CalendarError('mailbox_not_found');
    return new CalendarError('request_failed');
  }
}
