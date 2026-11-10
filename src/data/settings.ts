import { PLATFORMS, SLACK_CHANNELS } from '../lib/schedule.ts';
import type { Platform, SlackChannel } from '../lib/schedule.ts';

export type SlideVariant = Platform | SlackChannel;
export const SLIDE_VARIANTS = { social: PLATFORMS, slack: SLACK_CHANNELS } as const;

/** Shared, durable TV schedule and remote-control API contract. */
export interface SlideConfig {
  id: string;
  kind: 'logo' | 'social' | 'slack' | 'image' | 'clock' | 'calendar';
  title: string;
  durationSeconds: number;
  enabled: boolean;
  imageUrl?: string;
  /** Automatic rotation only. Omitted on older schedules means all variants. */
  variants?: SlideVariant[];
}

export interface PlayerSettings {
  revision: number;
  updatedAt: string;
  slides: SlideConfig[];
  playback: {
    mode: 'auto' | 'hold';
    /** In auto mode, the enabled slide where the loop starts at startedAt. */
    slideId: string | null;
    /** Held variant: a social platform for a social slide, or a Slack channel for the Slack slide. Null in auto mode. */
    platform: 'instagram' | 'linkedin' | 'announcements' | 'socialEvents' | null;
    startedAt: number;
  };
}

export interface PlayerResponse {
  settings: PlayerSettings;
  serverTime: number;
}

export const DEFAULT_SETTINGS: PlayerSettings = {
  revision: 0,
  updatedAt: new Date(0).toISOString(),
  slides: [
    { id: 'logo', kind: 'logo', title: 'HIVE', durationSeconds: 120, enabled: true },
    { id: 'social', kind: 'social', title: 'Social', durationSeconds: 120, enabled: true },
    { id: 'slack', kind: 'slack', title: 'Slack', durationSeconds: 120, enabled: true },
    { id: 'clock', kind: 'clock', title: 'Clock', durationSeconds: 120, enabled: true },
    { id: 'calendar', kind: 'calendar', title: 'Calendar', durationSeconds: 120, enabled: true },
  ],
  playback: { mode: 'auto', slideId: null, platform: null, startedAt: 0 },
};

export function rotationVariants(slide: SlideConfig): readonly SlideVariant[] {
  if (slide.kind !== 'social' && slide.kind !== 'slack') return [];
  return slide.variants ?? SLIDE_VARIANTS[slide.kind];
}
