import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { parseEnv } from 'node:util';
import type { SocialConfig } from './social/meta.ts';
import type { SlackPollerConfig } from './slack.ts';
import type { CalendarPollerConfig } from './calendar.ts';
import type { UnifiedConfig } from './social/unified.ts';

export interface ServerConfig {
  host: string;
  port: number;
  publicOrigin: string | null;
  displayKey: string;
  adminKey: string;
  publicDisplay: boolean;
  stateDir: string;
  requireAuth: boolean;
  slack: SlackPollerConfig | null;
  missingSlackFields: string[];
  calendar: CalendarPollerConfig | null;
  configPath: string;
  social?: SocialConfig;
  unified?: UnifiedConfig;
}

export function defaultConfigPath(env: NodeJS.ProcessEnv = process.env): string {
  const state = env.XDG_STATE_HOME && isAbsolute(env.XDG_STATE_HOME) ? env.XDG_STATE_HOME : join(homedir(), '.local', 'state');
  return env.HIVE_TV_CONFIG || join(state, 'hive-tv', 'server.env');
}

function integer(value: string | undefined, fallback: number, min: number, max: number, name: string): number {
  if (!value) return fallback;
  if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max) throw new Error(`Invalid ${name}`);
  return Number(value);
}

export function parseConfig(env: NodeJS.ProcessEnv, configPath = '(environment)'): ServerConfig {
  const host = env.HIVE_SERVER_HOST || '127.0.0.1';
  if (!['127.0.0.1', 'localhost', '::1', '0.0.0.0', '::'].includes(host)) throw new Error('Invalid HIVE_SERVER_HOST');
  const loopback = ['127.0.0.1', 'localhost', '::1'].includes(host);
  const port = integer(env.HIVE_SERVER_PORT, 4174, 1024, 65535, 'HIVE_SERVER_PORT');
  let publicOrigin: string | null = null;
  if (env.HIVE_PUBLIC_ORIGIN) {
    const url = new URL(env.HIVE_PUBLIC_ORIGIN);
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
      throw new Error('HIVE_PUBLIC_ORIGIN must be an HTTPS origin without a path');
    }
    publicOrigin = url.origin;
  }
  const fields = ['SLACK_BOT_TOKEN', 'SLACK_ANNOUNCEMENTS_CHANNEL_ID'];
  const missingSlackFields = fields.filter(name => !env[name]?.trim());
  if (!env.SLACK_TEAM_ID?.trim() && !env.SLACK_WORKSPACE_URL?.trim()) missingSlackFields.push('SLACK_WORKSPACE_URL');
  const token = env.SLACK_BOT_TOKEN?.trim() || '';
  if (token && !/^xoxb-[A-Za-z0-9-]+$/.test(token)) throw new Error('SLACK_BOT_TOKEN must be a bot token');
  const teamId = env.SLACK_TEAM_ID?.trim() || '';
  if (teamId && !/^T[A-Z0-9]{5,}$/.test(teamId)) throw new Error('Invalid SLACK_TEAM_ID');
  const workspaceUrl = env.SLACK_WORKSPACE_URL?.trim() || '';
  if (workspaceUrl && !/^https:\/\/[a-z0-9-]+\.slack\.com\/?$/.test(workspaceUrl)) throw new Error('Invalid SLACK_WORKSPACE_URL');
  const announcements = env.SLACK_ANNOUNCEMENTS_CHANNEL_ID?.trim() || '';
  const socialEvents = env.SLACK_SOCIAL_EVENTS_CHANNEL_ID?.trim() || '';
  for (const id of [announcements, socialEvents]) {
    if (id && !/^[CG][A-Z0-9]{5,}$/.test(id)) throw new Error('Invalid Slack channel ID');
  }
  if (announcements && announcements === socialEvents) throw new Error('Configure two distinct Slack channel IDs');
  if (env.HIVE_PUBLIC_DISPLAY && !['true', 'false'].includes(env.HIVE_PUBLIC_DISPLAY)) throw new Error('HIVE_PUBLIC_DISPLAY must be true or false');
  const publicDisplay = env.HIVE_PUBLIC_DISPLAY === 'true';
  const adminKey = env.HIVE_ADMIN_ACCESS_KEY?.trim() || '';
  if (adminKey && adminKey.length < 12) throw new Error('Set HIVE_ADMIN_ACCESS_KEY to at least 12 characters');
  const stateDir = env.HIVE_TV_STATE_DIR || join(env.XDG_STATE_HOME && isAbsolute(env.XDG_STATE_HOME) ? env.XDG_STATE_HOME : join(homedir(), '.local', 'state'), 'hive-tv');
  if (!isAbsolute(stateDir)) throw new Error('HIVE_TV_STATE_DIR must be an absolute path');
  const displayKey = env.HIVE_DISPLAY_ACCESS_KEY?.trim() || '';
  const requireAuth = missingSlackFields.length === 0 || !loopback;
  if (requireAuth && displayKey.length < 12) throw new Error('Set HIVE_DISPLAY_ACCESS_KEY to at least 12 characters');
  if (!loopback && !publicOrigin) throw new Error('Set HIVE_PUBLIC_ORIGIN before listening beyond loopback');
  if (env.SLACK_RESOLVE_NAMES && !['true', 'false'].includes(env.SLACK_RESOLVE_NAMES)) throw new Error('SLACK_RESOLVE_NAMES must be true or false');
  const slack: SlackPollerConfig | null = missingSlackFields.length ? null : {
    token, teamId: teamId || undefined, workspaceUrl: workspaceUrl || undefined,
    channels: { announcements, socialEvents: socialEvents || undefined },
    pollIntervalMs: integer(env.SLACK_POLL_SECONDS, 60, 60, 3600, 'SLACK_POLL_SECONDS') * 1000,
    staleAfterMs: 15 * 60 * 1000,
    windowDays: integer(env.SLACK_WINDOW_DAYS, 7, 1, 30, 'SLACK_WINDOW_DAYS'),
    maxMessages: 12,
    resolveNames: env.SLACK_RESOLVE_NAMES !== 'false',
  };
  // Outlook calendar (Microsoft Graph, app-only). All four values or none.
  const microsoft = ['MICROSOFT_TENANT_ID', 'MICROSOFT_CLIENT_ID', 'MICROSOFT_CLIENT_SECRET', 'MICROSOFT_CALENDAR_MAILBOX'].map(name => env[name]?.trim() || '');
  let calendar: CalendarPollerConfig | null = null;
  if (microsoft.some(Boolean)) {
    const [tenantId, clientId, clientSecret, mailbox] = microsoft as [string, string, string, string];
    const guid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!guid.test(tenantId) || !guid.test(clientId)) throw new Error('MICROSOFT_TENANT_ID and MICROSOFT_CLIENT_ID must be GUIDs');
    if (!clientSecret) throw new Error('Set MICROSOFT_CLIENT_SECRET');
    if (!/^[^\s@/]+@[^\s@/]+\.[a-z]{2,}$/i.test(mailbox)) throw new Error('Invalid MICROSOFT_CALENDAR_MAILBOX');
    calendar = {
      tenantId, clientId, clientSecret, mailbox,
      pollIntervalMs: integer(env.CALENDAR_POLL_SECONDS, 60, 30, 3600, 'CALENDAR_POLL_SECONDS') * 1000,
      staleAfterMs: 30 * 60 * 1000,
      timeZone: 'America/Indiana/Indianapolis',
      windowDays: 8,
    };
  }
  const accountId = env.HIVE_INSTAGRAM_ACCOUNT_ID?.trim() || '';
  if (accountId && !/^\d{1,40}$/.test(accountId)) throw new Error('Invalid HIVE_INSTAGRAM_ACCOUNT_ID');
  const webhookAccountId = env.HIVE_INSTAGRAM_WEBHOOK_ACCOUNT_ID?.trim() || accountId;
  if (webhookAccountId && !/^\d{1,40}$/.test(webhookAccountId)) throw new Error('Invalid HIVE_INSTAGRAM_WEBHOOK_ACCOUNT_ID');
  const version = env.HIVE_META_API_VERSION || 'v26.0';
  if (!/^v\d+\.0$/.test(version)) throw new Error('Invalid HIVE_META_API_VERSION');
  if (env.HIVE_SOCIAL_SEND_ENABLED && !['true','false'].includes(env.HIVE_SOCIAL_SEND_ENABLED)) throw new Error('Invalid HIVE_SOCIAL_SEND_ENABLED');
  const social: SocialConfig = { accountId, webhookAccountId, version, appSecret: env.HIVE_META_APP_SECRET?.trim() || '', verifyToken: env.HIVE_META_VERIFY_TOKEN?.trim() || '', sendsAllowed: env.HIVE_SOCIAL_SEND_ENABLED === 'true' };
  const unifiedValues = [env.HIVE_META_APP_ID, env.HIVE_META_LOGIN_CONFIG_ID, env.HIVE_META_UNIFIED_APP_SECRET].map(x => x?.trim() || '');
  let unified: UnifiedConfig | undefined;
  if (unifiedValues.some(Boolean)) {
    const [appId, configId, appSecret] = unifiedValues;
    if (!/^\d+$/.test(appId!) || !/^\d+$/.test(configId!) || !appSecret || !publicOrigin || !adminKey) throw new Error('Unified Login requires Meta app ID, configuration ID, parent app secret, HTTPS origin and admin key');
    unified = { appId: appId!, configId: configId!, appSecret, ...(webhookAccountId ? { expectedAccountId: webhookAccountId } : {}) };
    social.unified = unified;
  }
  return { social, unified, host, port, publicOrigin, displayKey, adminKey, publicDisplay, stateDir, requireAuth, slack, missingSlackFields, calendar, configPath };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const path = defaultConfigPath(env);
  let file: NodeJS.ProcessEnv = {};
  try {
    const stat = statSync(path);
    if (process.platform !== 'win32' && (stat.mode & 0o077)) throw new Error('The HIVE TV secret file must have mode 600');
    file = parseEnv(readFileSync(path, 'utf8'));
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
  }
  return parseConfig({ ...file, ...env }, path);
}
