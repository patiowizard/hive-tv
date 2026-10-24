/**
 * Slideshow timing. Pure functions only: the player turns a single "elapsed
 * milliseconds since the loop started" number into what should be on screen.
 */

// v1 excludes the calendar until Microsoft access and its connector are ready.
export const SLIDE_IDS = ['logo', 'social', 'slack'] as const;
export type SlideId = (typeof SLIDE_IDS)[number];

export const PLATFORMS = ['instagram', 'linkedin'] as const;
export type Platform = (typeof PLATFORMS)[number];

/** The Slack slide shows one channel per pass, alternating like the social platforms. */
export const SLACK_CHANNELS = ['announcements', 'socialEvents'] as const;
export type SlackChannel = (typeof SLACK_CHANNELS)[number];

export interface Timing {
  /** Length of one slide's slot, including its outgoing transition. */
  slotMs: number;
  /** Transition (slant wipe) length; it runs at the very end of each slot. */
  fadeMs: number;
}

export const DEFAULT_TIMING: Timing = { slotMs: 120_000, fadeMs: 1_000 };

export function cycleMs(timing: Timing = DEFAULT_TIMING): number {
  return SLIDE_IDS.length * timing.slotMs;
}

export interface Position {
  /** Completed full loops so far (0-based). Drives platform alternation. */
  loop: number;
  slideIndex: number;
  slideId: SlideId;
  nextIndex: number;
  nextId: SlideId;
  /** Milliseconds into the current slot. */
  slotElapsedMs: number;
  /** null while the slide is simply showing; otherwise 0..1 progress of the transition into the next slide. */
  fadeProgress: number | null;
}

export function assertTiming(timing: Timing): void {
  const { slotMs, fadeMs } = timing;
  if (!Number.isFinite(slotMs) || slotMs <= 0) throw new RangeError('slotMs must be a positive number');
  if (!Number.isFinite(fadeMs) || fadeMs < 0 || fadeMs >= slotMs) {
    throw new RangeError('fadeMs must be at least 0 and shorter than slotMs');
  }
}

export function positionAt(elapsedMs: number, timing: Timing = DEFAULT_TIMING): Position {
  assertTiming(timing);
  const elapsed = Number.isFinite(elapsedMs) && elapsedMs > 0 ? elapsedMs : 0;
  const slotNumber = Math.floor(elapsed / timing.slotMs);
  const count = SLIDE_IDS.length;
  const slideIndex = slotNumber % count;
  const nextIndex = (slideIndex + 1) % count;
  const slotElapsedMs = elapsed - slotNumber * timing.slotMs;
  const fadeStart = timing.slotMs - timing.fadeMs;
  const fadeProgress =
    timing.fadeMs > 0 && slotElapsedMs >= fadeStart ? (slotElapsedMs - fadeStart) / timing.fadeMs : null;
  return {
    loop: Math.floor(slotNumber / count),
    slideIndex,
    slideId: SLIDE_IDS[slideIndex]!,
    nextIndex,
    nextId: SLIDE_IDS[nextIndex]!,
    slotElapsedMs,
    fadeProgress,
  };
}

/** Elapsed time at the start of the slot `delta` slots away. Never goes before the first slide. */
export function stepSlide(elapsedMs: number, delta: number, timing: Timing = DEFAULT_TIMING): number {
  const slotNumber = Math.floor(Math.max(0, elapsedMs) / timing.slotMs);
  return Math.max(0, slotNumber + delta) * timing.slotMs;
}

/** Elapsed time at the start of `slide` within the current loop. */
export function jumpToSlide(elapsedMs: number, slide: SlideId, timing: Timing = DEFAULT_TIMING): number {
  const { loop } = positionAt(elapsedMs, timing);
  return loop * cycleMs(timing) + SLIDE_IDS.indexOf(slide) * timing.slotMs;
}

/** Instagram on the first loop, LinkedIn on the second, and so on. */
export function platformForLoop(loop: number): Platform {
  return PLATFORMS[Math.abs(Math.trunc(loop)) % PLATFORMS.length]!;
}

/** #announcements on the first loop, #social-events on the second, and so on. */
export function slackChannelForLoop(loop: number): SlackChannel {
  return SLACK_CHANNELS[Math.abs(Math.trunc(loop)) % SLACK_CHANNELS.length]!;
}

export function otherPlatform(platform: Platform): Platform {
  return platform === 'instagram' ? 'linkedin' : 'instagram';
}
