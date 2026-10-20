import { PLATFORMS, SLIDE_IDS } from './schedule.ts';
import type { Platform, SlideId, Timing } from './schedule.ts';

export const MIN_PREVIEW_SECONDS = 3;
export const MAX_PREVIEW_SECONDS = 120;

export interface DisplayParams {
  /** ?preview=1 shows the control bar and enables the other preview-only options. */
  preview: boolean;
  /** ?slide=logo|social|calendar|slack starts on that slide and holds it. Works in any mode. */
  slide: SlideId | null;
  /** ?duration=3..120 shortens each slot. Preview only. */
  durationSeconds: number | null;
  /** ?platform=instagram|linkedin forces the social slide's platform. Preview only. */
  platform: Platform | null;
  /** Rejected values, reported in the preview help panel. Always empty outside preview. */
  warnings: string[];
}

const DURATION_PATTERN = /^\d{1,3}(\.\d{1,3})?$/;

/** Reads and validates the URL query. Unknown or invalid values are ignored, never trusted. */
export function parseParams(search: string): DisplayParams {
  const query = new URLSearchParams(search);
  const preview = query.get('preview') === '1';
  const warnings: string[] = [];

  const rawSlide = query.get('slide');
  let slide: SlideId | null = null;
  if (rawSlide !== null) {
    const match = SLIDE_IDS.find((id) => id === rawSlide.toLowerCase());
    if (match) slide = match;
    else if (preview) warnings.push(`slide "${rawSlide}" ignored; use ${SLIDE_IDS.join(', ')}`);
  }

  let durationSeconds: number | null = null;
  let platform: Platform | null = null;
  if (preview) {
    const rawDuration = query.get('duration');
    if (rawDuration !== null) {
      const seconds = DURATION_PATTERN.test(rawDuration) ? Number(rawDuration) : NaN;
      if (seconds >= MIN_PREVIEW_SECONDS && seconds <= MAX_PREVIEW_SECONDS) durationSeconds = seconds;
      else warnings.push(`duration "${rawDuration}" ignored; use ${MIN_PREVIEW_SECONDS} to ${MAX_PREVIEW_SECONDS} seconds`);
    }
    const rawPlatform = query.get('platform');
    if (rawPlatform !== null) {
      const match = PLATFORMS.find((p) => p === rawPlatform.toLowerCase());
      if (match) platform = match;
      else warnings.push(`platform "${rawPlatform}" ignored; use ${PLATFORMS.join(', ')}`);
    }
  }

  return { preview, slide, durationSeconds, platform, warnings };
}

/** Production timing unless a validated preview duration was supplied. `fadeMs` stays 1 s even for short slots. */
export function timingFor(params: DisplayParams, base: Timing): Timing {
  return params.durationSeconds === null ? base : { ...base, slotMs: params.durationSeconds * 1000 };
}
