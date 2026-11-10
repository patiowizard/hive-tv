import { rotationVariants } from '../data/settings.ts';
import type { PlayerSettings, SlideConfig } from '../data/settings.ts';
import { PLATFORMS, SLACK_CHANNELS } from './schedule.ts';
import type { Platform, SlackChannel } from './schedule.ts';

export const PLAYER_FADE_MS = 1_000;

export function enabledSlides(settings: PlayerSettings): SlideConfig[] {
  return settings.slides.filter(slide => slide.enabled &&
    ['logo', 'social', 'slack', 'image', 'clock', 'calendar'].includes(slide.kind) &&
    Number.isFinite(slide.durationSeconds) && slide.durationSeconds > 0);
}

/** Clock correction from one response, using the request midpoint to allow for latency. */
export function serverClockOffset(serverTime: number, sentAt: number, receivedAt: number): number {
  return serverTime - (sentAt + receivedAt) / 2;
}

export interface PlayerPosition {
  slides: SlideConfig[];
  slide: SlideConfig;
  nextSlide: SlideConfig;
  loop: number;
  nextLoop: number;
  slideIndex: number;
  nextIndex: number;
  durationMs: number;
  slotElapsedMs: number;
  fadeMs: number;
  fadeProgress: number | null;
  platform: Platform;
  nextPlatform: Platform;
  channel: SlackChannel;
  nextChannel: SlackChannel;
}

/** Variable slots include their outgoing fade. Holds never advance or fade. */
export function playerPositionAt(settings: PlayerSettings, serverNow: number, reducedMotion = false): PlayerPosition | null {
  const enabled = enabledSlides(settings);
  if (!enabled.length) return null;
  const requestedIndex = enabled.findIndex(slide => slide.id === settings.playback.slideId);
  const startIndex = Math.max(0, requestedIndex);
  const slides = [...enabled.slice(startIndex), ...enabled.slice(0, startIndex)];
  const cycle = slides.reduce((sum, slide) => sum + slide.durationSeconds * 1000, 0);
  const hold = settings.playback.mode === 'hold';
  const elapsed = hold ? 0 : Math.max(0, Number.isFinite(serverNow) ? serverNow - settings.playback.startedAt : 0);
  const loop = Math.floor(elapsed / cycle);
  let slotElapsedMs = elapsed % cycle;
  let slideIndex = 0;
  while (slideIndex < slides.length - 1 && slotElapsedMs >= slides[slideIndex]!.durationSeconds * 1000) {
    slotElapsedMs -= slides[slideIndex]!.durationSeconds * 1000;
    slideIndex += 1;
  }
  const slide = slides[slideIndex]!;
  const nextIndex = hold ? slideIndex : (slideIndex + 1) % slides.length;
  const nextLoop = loop + (!hold && nextIndex === 0 ? 1 : 0);
  const durationMs = slide.durationSeconds * 1000;
  const fadeMs = hold || reducedMotion || slides.length === 1 ? 0 : Math.min(PLAYER_FADE_MS, durationMs / 2);
  const fadeProgress = fadeMs > 0 && slotElapsedMs >= durationMs - fadeMs
    ? (slotElapsedMs - (durationMs - fadeMs)) / fadeMs : null;
  // Automatic loops cycle only through the saved choices; manual holds can show any variant.
  const social = settings.slides.find(item => item.kind === 'social');
  const slack = settings.slides.find(item => item.kind === 'slack');
  const platforms = social ? rotationVariants(social) : PLATFORMS;
  const channels = slack ? rotationVariants(slack) : SLACK_CHANNELS;
  const platformAt = (index: number) => platforms[index % platforms.length] as Platform;
  const channelAt = (index: number) => channels[index % channels.length] as SlackChannel;
  const held = hold ? settings.playback.platform : null;
  const platform = (PLATFORMS as readonly unknown[]).includes(held) ? held as Platform : platformAt(loop);
  const channel = (SLACK_CHANNELS as readonly unknown[]).includes(held) ? held as SlackChannel : channelAt(loop);
  return { slides, slide, nextSlide: slides[nextIndex]!, loop, nextLoop, slideIndex, nextIndex,
    durationMs, slotElapsedMs, fadeMs, fadeProgress, platform,
    nextPlatform: hold ? platform : platformAt(nextLoop),
    channel, nextChannel: hold ? channel : channelAt(nextLoop) };
}
