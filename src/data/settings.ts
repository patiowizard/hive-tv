/** Shared, durable TV schedule and remote-control API contract. */
export interface SlideConfig {
  id: string;
  kind: 'logo' | 'social' | 'slack' | 'image';
  title: string;
  durationSeconds: number;
  enabled: boolean;
  imageUrl?: string;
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
  ],
  playback: { mode: 'auto', slideId: null, platform: null, startedAt: 0 },
};
