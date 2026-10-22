import type { DisplayData, SlackMessage, SourceStatus } from '../src/data/types.ts';
import { renderEmoji } from './emoji.ts';

export interface SlackPollerConfig {
  token: string;
  teamId?: string;
  workspaceUrl?: string;
  channels: { announcements: string; socialEvents?: string };
  pollIntervalMs: number;
  staleAfterMs: number;
  windowDays: number;
  maxMessages: number;
  resolveNames: boolean;
}

type ChannelKey = keyof SlackPollerConfig['channels'];
type Method = 'auth.test' | 'conversations.history' | 'users.info';
type SafeCode =
  | 'waiting' | 'not_configured' | 'stale' | 'stopped' | 'timeout' | 'request_failed' | 'invalid_response'
  | 'upstream_error' | 'rate_limited' | 'redirect_rejected' | 'pagination_incomplete'
  | 'invalid_auth' | 'token_revoked' | 'token_expired' | 'not_authed' | 'account_inactive'
  | 'workspace_mismatch' | 'bot_required' | 'channel_not_found' | 'not_in_channel'
  | 'missing_scope' | 'access_denied' | 'not_allowed_token_type';

interface ChannelState {
  messages: SlackMessage[];
  lastSyncedAt: number | null;
  usable: boolean;
  error: SafeCode | null;
}

interface ChannelDiagnostic {
  status: SourceStatus;
  lastSyncedAt: string | null;
  error: SafeCode | null;
}

type SlackSnapshot = DisplayData['slack'] & {
  channelStates: Record<ChannelKey, ChannelDiagnostic>;
};

type ObjectValue = Record<string, unknown>;
interface Candidate {
  ts: string;
  micros: bigint;
  postedAt: string;
  text: string;
  user: string | null;
  isApp: boolean;
}

const CHANNEL_KEYS: readonly ChannelKey[] = ['announcements', 'socialEvents'];
const AUTH_ERRORS = new Set<SafeCode>([
  'invalid_auth', 'token_revoked', 'token_expired', 'not_authed', 'account_inactive',
  'workspace_mismatch', 'bot_required',
]);
const CHANNEL_ERRORS = new Set<SafeCode>([
  'channel_not_found', 'not_in_channel', 'missing_scope', 'access_denied', 'not_allowed_token_type',
]);
const SAFE_UPSTREAM_CODES = new Set<SafeCode>([...AUTH_ERRORS, ...CHANNEL_ERRORS, 'rate_limited']);
const REQUEST_TIMEOUT_MS = 10_000;
const IDENTITY_TTL_MS = 60 * 60 * 1000;
const NAME_TTL_MS = 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const HISTORY_PAGE_LIMIT = 100;
const MAX_HISTORY_PAGES = 5;
const MAX_NAME_LOOKUPS_PER_REFRESH = 30;
const USER_ID = /^[UW][A-Z0-9]+$/;
const CHANNEL_ID = /^[CG][A-Z0-9]+$/;

class SafeFailure extends Error {
  readonly code: SafeCode;
  constructor(code: SafeCode) {
    super(code);
    this.name = 'SlackPollerFailure';
    this.code = code;
  }
}

function record(value: unknown): ObjectValue | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as ObjectValue : null;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function safeFailure(error: unknown): SafeFailure {
  return error instanceof SafeFailure ? error : new SafeFailure('request_failed');
}

function stamp(ts: unknown): { micros: bigint; postedAt: string } | null {
  if (typeof ts !== 'string' || !/^\d{1,13}\.\d{1,6}$/.test(ts)) return null;
  const [seconds, fraction] = ts.split('.') as [string, string];
  const micros = BigInt(seconds) * 1_000_000n + BigInt(fraction.padEnd(6, '0'));
  const millis = Number(micros / 1000n);
  if (!Number.isSafeInteger(millis) || millis > 8_640_000_000_000_000) return null;
  return { micros, postedAt: new Date(millis).toISOString() };
}

function decodeSlackEntities(value: string): string {
  return value.replace(/&(amp|lt|gt);/g, (_, entity: string) => ({ amp: '&', lt: '<', gt: '>' })[entity]!);
}

function cleanText(value: string): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, '').trim();
}

function workspaceOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password
      && /^https:\/\/[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.slack\.com$/.test(url.origin) ? url.origin : null;
  } catch { return null; }
}

/**
 * Read-only, two-channel polling adapter. Only this backend class sees the bot
 * credential. Every API URL is fixed to slack.com, and redirects are rejected.
 * The injected fetch/clock make tests independent of Slack accounts and tokens.
 */
export class SlackPoller {
  private readonly config: SlackPollerConfig;
  private readonly fetcher: typeof globalThis.fetch;
  private readonly now: () => number;
  private readonly log: (code: string) => void;
  private readonly states: Record<ChannelKey, ChannelState> = {
    announcements: { messages: [], lastSyncedAt: null, usable: false, error: 'waiting' },
    socialEvents: { messages: [], lastSyncedAt: null, usable: false, error: 'waiting' },
  };
  private readonly cooldown: Record<Method, number> = { 'auth.test': 0, 'conversations.history': 0, 'users.info': 0 };
  private readonly names = new Map<string, { name: string; expiresAt: number }>();
  private identityCheckedAt: number | null = null;
  private verifiedTeamId: string | null = null;
  private namesUnavailable = false;
  private nameLookups = 0;
  private started = false;
  private stopped = false;
  private generation = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private controller: AbortController | null = null;
  private inFlight: Promise<void> | null = null;

  constructor(config: SlackPollerConfig, dependencies: {
    fetch?: typeof globalThis.fetch;
    now?: () => number;
    log?: (code: string) => void;
  } = {}) {
    // These checks protect the fixed API allowlist even when used without the
    // parent's environment parser. No credential is ever included in an error.
    if (!config.token || /[\r\n]/.test(config.token)
      || (config.teamId !== undefined && !/^T[A-Z0-9]+$/.test(config.teamId))
      || (config.workspaceUrl !== undefined && workspaceOrigin(config.workspaceUrl) === null)
      || (!config.teamId && !config.workspaceUrl)
      || !CHANNEL_ID.test(config.channels.announcements)
      || (config.channels.socialEvents !== undefined && !CHANNEL_ID.test(config.channels.socialEvents))
      || config.channels.announcements === config.channels.socialEvents
      || ![config.pollIntervalMs, config.staleAfterMs, config.windowDays, config.maxMessages].every((n) => Number.isFinite(n) && n > 0)
      || !Number.isInteger(config.maxMessages) || config.maxMessages > HISTORY_PAGE_LIMIT * MAX_HISTORY_PAGES) {
      throw new Error('Invalid Slack poller configuration');
    }
    this.config = { ...config, channels: { ...config.channels } };
    if (!config.channels.socialEvents) this.states.socialEvents.error = 'not_configured';
    this.fetcher = dependencies.fetch ?? globalThis.fetch;
    this.now = dependencies.now ?? Date.now;
    this.log = dependencies.log ?? (() => {});
  }

  start(): void {
    if (this.started && !this.stopped) return;
    this.started = true;
    this.stopped = false;
    void this.refresh();
  }

  stop(): void {
    this.started = false;
    this.stopped = true;
    this.generation++;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.controller?.abort();
  }

  /** Concurrent callers share one refresh; the next automatic poll starts only after completion. */
  refresh(): Promise<void> {
    if (this.stopped) return Promise.resolve();
    if (this.inFlight) return this.inFlight;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    const generation = this.generation;
    const controller = new AbortController();
    this.controller = controller;
    const operation = this.poll(controller.signal, generation).catch((error: unknown) => {
      // poll handles upstream failures; this is a final safe boundary for a
      // malformed dependency, never a reason to log raw exceptions or bodies.
      if (this.isCurrent(generation)) this.report(safeFailure(error).code);
    }).finally(() => {
      if (this.inFlight === operation) this.inFlight = null;
      if (this.controller === controller) this.controller = null;
      if (this.started && !this.stopped) {
        this.timer = setTimeout(() => { this.timer = null; void this.refresh(); }, this.config.pollIntervalMs);
        this.timer.unref?.();
      }
    });
    this.inFlight = operation;
    return operation;
  }

  snapshot(): DisplayData['slack'] {
    const now = this.now();
    const channelStates = {} as Record<ChannelKey, ChannelDiagnostic>;
    for (const key of CHANNEL_KEYS) {
      const state = this.states[key];
      if (state.usable && state.lastSyncedAt !== null && now - state.lastSyncedAt >= this.config.staleAfterMs) {
        state.messages = [];
        state.usable = false;
        state.error = 'stale';
      }
      channelStates[key] = {
        status: !this.config.channels[key] ? 'not-configured' : state.usable ? 'ok' : 'unavailable',
        lastSyncedAt: state.lastSyncedAt === null ? null : new Date(state.lastSyncedAt).toISOString(),
        error: state.error,
      };
    }
    const snapshot: SlackSnapshot = {
      status: CHANNEL_KEYS.some((key) => this.states[key].usable) ? 'ok' : 'unavailable',
      announcements: this.states.announcements.messages.map((message) => ({ ...message })),
      socialEvents: this.states.socialEvents.messages.map((message) => ({ ...message })),
      channelStates,
    };
    return snapshot;
  }

  diagnostics(): object {
    const snapshot = this.snapshot() as SlackSnapshot;
    return {
      status: snapshot.status,
      channelStates: snapshot.channelStates,
      lastIdentityCheckAt: this.identityCheckedAt === null ? null : new Date(this.identityCheckedAt).toISOString(),
      verifiedTeamId: this.verifiedTeamId,
    };
  }

  private isCurrent(generation: number): boolean {
    return !this.stopped && generation === this.generation;
  }

  private report(code: SafeCode): void {
    // Diagnostics consumers are not allowed to break polling.
    try { this.log(code); } catch { /* no raw error reporting */ }
  }

  private purgeAuthentication(code: SafeCode): void {
    this.identityCheckedAt = null;
    this.verifiedTeamId = null;
    this.names.clear();
    for (const key of CHANNEL_KEYS) {
      if (!this.config.channels[key]) continue;
      this.states[key].messages = [];
      this.states[key].usable = false;
      this.states[key].error = code;
    }
  }

  private failed(key: ChannelKey, code: SafeCode): void {
    const state = this.states[key];
    state.error = code;
    if (CHANNEL_ERRORS.has(code)) {
      state.messages = [];
      state.usable = false;
    }
    this.report(code);
  }

  private async poll(signal: AbortSignal, generation: number): Promise<void> {
    this.nameLookups = 0;
    if (this.identityCheckedAt === null || this.now() - this.identityCheckedAt >= IDENTITY_TTL_MS) {
      try {
        const identity = await this.api('auth.test', {}, signal);
        const teamId = text(identity.team_id);
        if (!/^T[A-Z0-9]+$/.test(teamId)
          || (this.config.teamId !== undefined && teamId !== this.config.teamId)
          || (this.config.workspaceUrl !== undefined && workspaceOrigin(text(identity.url)) !== workspaceOrigin(this.config.workspaceUrl))) {
          throw new SafeFailure('workspace_mismatch');
        }
        if (!/^B[A-Z0-9]+$/.test(text(identity.bot_id))) throw new SafeFailure('bot_required');
        if (!this.isCurrent(generation)) return;
        this.identityCheckedAt = this.now();
        this.verifiedTeamId = teamId;
      } catch (error) {
        if (!this.isCurrent(generation)) return;
        const { code } = safeFailure(error);
        if (AUTH_ERRORS.has(code)) this.purgeAuthentication(code);
        else for (const key of CHANNEL_KEYS) if (this.config.channels[key]) this.failed(key, code);
        this.report(code);
        return;
      }
    }
    for (const key of CHANNEL_KEYS) {
      if (!this.config.channels[key]) continue;
      if (!this.isCurrent(generation)) return;
      try {
        const messages = await this.channelMessages(key, signal);
        if (!this.isCurrent(generation)) return;
        this.states[key] = { messages, lastSyncedAt: this.now(), usable: true, error: null };
      } catch (error) {
        if (!this.isCurrent(generation)) return;
        const { code } = safeFailure(error);
        if (AUTH_ERRORS.has(code)) {
          this.purgeAuthentication(code);
          this.report(code);
          return;
        }
        this.failed(key, code);
      }
    }
  }

  private async channelMessages(key: ChannelKey, signal: AbortSignal): Promise<SlackMessage[]> {
    const channelId = this.config.channels[key]!;
    const at = this.now();
    const cutoff = at - this.config.windowDays * DAY_MS;
    const candidates = new Map<string, Candidate>();
    const cursors = new Set<string>();
    let cursor = '';
    let completed = false;
    for (let page = 0; page < MAX_HISTORY_PAGES; page++) {
      const params: Record<string, string> = {
        channel: channelId, limit: String(HISTORY_PAGE_LIMIT),
        oldest: (cutoff / 1000).toFixed(6), latest: (at / 1000).toFixed(6), inclusive: 'true',
      };
      if (cursor) params.cursor = cursor;
      const result = await this.api('conversations.history', params, signal);
      if (!Array.isArray(result.messages)) throw new SafeFailure('invalid_response');
      for (const value of result.messages) {
        const candidate = this.candidate(value, channelId, cutoff, at);
        if (candidate && !candidates.has(candidate.ts)) candidates.set(candidate.ts, candidate);
      }
      // Slack history pages are newest first. Once N eligible items are read,
      // older pages cannot alter the displayed top N and are not required.
      if (candidates.size >= this.config.maxMessages) { completed = true; break; }
      const next = text(record(result.response_metadata)?.next_cursor);
      if (!result.has_more && !next) { completed = true; break; }
      if (!next || next.length > 2000 || cursors.has(next)) throw new SafeFailure('pagination_incomplete');
      cursors.add(next);
      cursor = next;
    }
    if (!completed) throw new SafeFailure('pagination_incomplete');
    const selected = [...candidates.values()]
      .sort((a, b) => a.micros === b.micros ? 0 : a.micros > b.micros ? -1 : 1)
      .slice(0, this.config.maxMessages);
    const messages: SlackMessage[] = [];
    for (const candidate of selected) {
      const resolvedAuthor = candidate.user ? await this.userName(candidate.user, signal) : 'Slack member';
      const authorName = candidate.isApp && resolvedAuthor === 'Slack member' ? 'Slack app' : resolvedAuthor;
      const content = await this.renderText(candidate.text, signal);
      if (content) messages.push({ id: `${channelId}:${candidate.ts}`, authorName, postedAt: candidate.postedAt, text: content });
    }
    return messages;
  }

  private candidate(value: unknown, channelId: string, cutoff: number, at: number): Candidate | null {
    const message = record(value);
    if (!message || message.type !== 'message' || message.hidden === true || message.is_deleted === true) return null;
    if (message.channel !== undefined && message.channel !== channelId) return null;
    if (message.subtype !== undefined && !['bot_message', 'me_message', 'file_share'].includes(text(message.subtype))) return null;
    const ts = text(message.ts);
    const parsed = stamp(ts);
    if (!parsed || parsed.micros < BigInt(Math.floor(cutoff)) * 1000n || parsed.micros > BigInt(Math.floor(at)) * 1000n) return null;
    if (message.thread_ts !== undefined && message.thread_ts !== ts) return null;
    const content = text(message.text).trim();
    // Controls-only or unsupported-markup-only payloads are not text-bearing
    // display messages and must not consume one of the requested top N slots.
    if (!content || !this.renderMarkup(content, new Map())) return null;
    const user = text(message.user);
    return { ts, ...parsed, text: content, user: USER_ID.test(user) ? user : null, isApp: Boolean(message.bot_id) || message.subtype === 'bot_message' };
  }

  private plain(value: string): string {
    return cleanText(decodeSlackEntities(value)).split(this.config.token).join('[redacted]');
  }

  private async userName(id: string, signal: AbortSignal): Promise<string> {
    if (!this.config.resolveNames || this.namesUnavailable || !USER_ID.test(id)) return 'Slack member';
    const cached = this.names.get(id);
    if (cached && cached.expiresAt > this.now()) return cached.name;
    if (this.nameLookups >= MAX_NAME_LOOKUPS_PER_REFRESH || this.cooldown['users.info'] > this.now()) return 'Slack member';
    this.nameLookups++;
    try {
      const result = await this.api('users.info', { user: id }, signal);
      const user = record(result.user);
      if (!user || user.id !== id) return 'Slack member';
      const profile = record(user.profile);
      const rawName = [profile?.display_name, profile?.real_name, user.real_name, user.name].find((value) => text(value).trim());
      const name = this.plain(text(rawName)).replace(/\s+/g, ' ').slice(0, 100) || 'Slack member';
      if (this.names.size >= 500) this.names.delete(this.names.keys().next().value!);
      this.names.set(id, { name, expiresAt: this.now() + NAME_TTL_MS });
      return name;
    } catch (error) {
      const { code } = safeFailure(error);
      if (AUTH_ERRORS.has(code) || signal.aborted) throw error;
      if (code === 'missing_scope') this.namesUnavailable = true;
      this.report(code);
      return 'Slack member';
    }
  }

  private async renderText(raw: string, signal: AbortSignal): Promise<string> {
    const mentions = [...raw.matchAll(/<@([UW][A-Z0-9]+)(?:\|[^<>]*)?>/g)];
    const resolved = new Map<string, string>();
    for (const match of mentions) {
      const id = match[1]!;
      if (!resolved.has(id)) resolved.set(id, await this.userName(id, signal));
    }
    return this.renderMarkup(raw, resolved);
  }

  private renderMarkup(raw: string, resolved: ReadonlyMap<string, string>): string {
    const withoutBroadcasts = raw.replace(/<!(?:here|channel)>[ \t]*/g, '')
      .replace(/(^|[\s([{])@(?:here|channel)(?![\p{L}\p{N}_])[ \t]*/gu, '$1');
    const rendered = withoutBroadcasts.replace(/<([^<>]*)>/g, (_, inner: string): string => {
      const mention = /^@([UW][A-Z0-9]+)(?:\|.*)?$/.exec(inner);
      if (mention) return `@${resolved.get(mention[1]!) ?? 'Slack member'}`;
      const channel = /^#([CG][A-Z0-9]+)(?:\|.*)?$/.exec(inner);
      if (channel) {
        if (channel[1] === this.config.channels.announcements) return '#announcements';
        if (channel[1] === this.config.channels.socialEvents) return '#social-events';
        return '#channel';
      }
      if (inner === '!everyone') return 'everyone';
      if (inner.startsWith('!date^')) return inner.includes('|') ? inner.slice(inner.indexOf('|') + 1) : 'date';
      if (inner.startsWith('!subteam^')) return inner.includes('|') ? inner.slice(inner.indexOf('|') + 1) : 'Slack group';
      const [url, ...label] = inner.split('|');
      if (/^https?:\/\//i.test(url!)) return label.join('|') || url!;
      if (/^mailto:/i.test(url!)) return label.join('|') || url!.slice(7);
      return '';
    });
    return renderEmoji(this.plain(rendered));
  }

  private async api(method: Method, params: Record<string, string>, parentSignal: AbortSignal): Promise<ObjectValue> {
    if (parentSignal.aborted) throw new SafeFailure('stopped');
    if (this.cooldown[method] > this.now()) throw new SafeFailure('rate_limited');
    const url = new URL(`https://slack.com/api/${method}`);
    const headers = { Authorization: `Bearer ${this.config.token}` };
    const post = method === 'auth.test';
    if (!post) url.search = new URLSearchParams(params).toString();
    const controller = new AbortController();
    let timeout = false;
    const abort = () => controller.abort();
    parentSignal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => { timeout = true; controller.abort(); }, REQUEST_TIMEOUT_MS);
    let rejectAbort: (() => void) | null = null;
    const aborted = new Promise<never>((_, reject) => {
      rejectAbort = () => reject(new SafeFailure(timeout ? 'timeout' : 'stopped'));
      controller.signal.addEventListener('abort', rejectAbort, { once: true });
    });
    try {
      const response = await Promise.race([this.fetcher(url, {
        method: post ? 'POST' : 'GET', headers, redirect: 'error', signal: controller.signal,
      }), aborted]);
      if (response.redirected || (response.status >= 300 && response.status < 400)) throw new SafeFailure('redirect_rejected');
      if (response.status === 429) {
        const header = response.headers.get('Retry-After');
        const seconds = header !== null && /^\d+(?:\.\d+)?$/.test(header) ? Number(header) : NaN;
        const delay = Number.isFinite(seconds) ? Math.max(1000, seconds * 1000) : 60_000;
        this.cooldown[method] = this.now() + delay;
        throw new SafeFailure('rate_limited');
      }
      if (response.status === 401) throw new SafeFailure('invalid_auth');
      if (response.status === 403) throw new SafeFailure('access_denied');
      if (!response.ok) throw new SafeFailure('upstream_error');
      let body: ObjectValue | null;
      try { body = record(await Promise.race([response.json(), aborted])); }
      catch (error) {
        if (error instanceof SafeFailure) throw error;
        throw new SafeFailure('invalid_response');
      }
      if (!body || typeof body.ok !== 'boolean') throw new SafeFailure('invalid_response');
      if (!body.ok) {
        const rawCode = text(body.error) as SafeCode;
        const code = SAFE_UPSTREAM_CODES.has(rawCode) ? rawCode : 'upstream_error';
        if (code === 'rate_limited') this.cooldown[method] = this.now() + 60_000;
        throw new SafeFailure(code);
      }
      return body;
    } catch (error) {
      if (controller.signal.aborted) throw new SafeFailure(timeout ? 'timeout' : 'stopped');
      throw safeFailure(error);
    } finally {
      clearTimeout(timer);
      parentSignal.removeEventListener('abort', abort);
      if (rejectAbort) controller.signal.removeEventListener('abort', rejectAbort);
    }
  }
}
