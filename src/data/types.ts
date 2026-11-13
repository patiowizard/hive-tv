import type { CalendarEvent } from '../lib/calendar.ts';
import type { Platform } from '../lib/schedule.ts';

/**
 * Adapter contract between the player and whatever supplies its content.
 * The browser only ever receives display-ready fields; tokens, secrets and
 * raw API payloads stay on the server (see docs/architecture.md).
 */

/** not-configured: no source wired up yet. ok: usable snapshot (may be empty; calendar retains its last successful read during outages). unavailable: no usable snapshot under the source’s retention policy. */
export type SourceStatus = 'not-configured' | 'ok' | 'unavailable';

export interface SocialMediaItem {
  id: string;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  mediaAlt: string;
}

export interface SocialPost {
  platform: Platform;
  id: string;
  /** Public URL of the post; the QR code points here. */
  permalink: string;
  /** ISO 8601 instant. */
  publishedAt: string;
  /** Full verbatim caption, including the source's line breaks and blank lines. */
  caption: string;
  mediaUrl: string;
  /** video plays muted and looping; image is a still. */
  mediaType?: 'image' | 'video';
  /** Carousel children in the source's original order. */
  mediaItems?: SocialMediaItem[];
  /** Platform embed (iframe) URL, used for LinkedIn, which has no media API. */
  embedUrl?: string;
  /** Full LinkedIn card height measured by the social fetch at 520px wide. */
  embedHeight?: number;
  /** Non-video posts scroll. Video posts keep the caption at the top. */
  embedMediaType?: 'video' | 'image' | 'none' | 'unknown';
  embedVideoTop?: number;
  mediaAlt: string;
  /** Server-generated QR image for `permalink` (black on a white quiet zone). Never generated in the browser. */
  qrImageUrl: string;
}

export interface SlackMessage {
  id: string;
  authorName: string;
  /** ISO 8601 instant. */
  postedAt: string;
  /** Full plain text, with resolved mentions and standard Unicode emoji. Never HTML. */
  text: string;
}

export interface SlackChannelState {
  status: SourceStatus;
  lastSyncedAt: string | null;
  /** Sanitized state code; never an upstream response or credential. */
  error?: string | null;
}

export interface DisplayData {
  social: { status: SourceStatus; latest: Record<Platform, SocialPost | null> };
  calendar: { status: SourceStatus; events: CalendarEvent[] };
  slack: {
    status: SourceStatus;
    announcements: SlackMessage[];
    socialEvents: SlackMessage[];
    channelStates?: { announcements: SlackChannelState; socialEvents: SlackChannelState };
  };
}

export interface DisplayDataSource {
  load(signal: AbortSignal): Promise<DisplayData>;
}
