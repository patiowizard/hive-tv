import { DEFAULT_TIMING } from './lib/schedule.ts';
import type { Platform } from './lib/schedule.ts';

/** Everything an operator might reasonably change lives here. No secrets: the browser never holds tokens. */
export const displayConfig = {
  /** All "today" and "this week" maths use this zone, never the TV's own clock zone. */
  timeZone: 'America/Indiana/Indianapolis',
  /** 120 s per slide including the outgoing 1 s slant wipe = fixed 6 minute v1 loop. */
  timing: DEFAULT_TIMING,
  /** How often the player asks its data source for a fresh snapshot. */
  dataRefreshMs: 10_000,
  /** Public account identities from brand/voice/facts.md. */
  accounts: {
    instagram: { label: 'Instagram', handle: '@hive.purdue' },
    linkedin: { label: 'LinkedIn', handle: 'Purdue HIVE' },
  } satisfies Record<Platform, { label: string; handle: string }>,
  /** Display names only. Stable Slack channel IDs are supplied server-side once the app is installed. */
  slackChannels: [
    { key: 'announcements', label: '#announcements' },
    { key: 'socialEvents', label: '#social-events' },
  ],
} as const;
