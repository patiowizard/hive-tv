import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PlayerSettings } from '../src/data/settings.ts';
import { DEFAULT_SETTINGS } from '../src/data/settings.ts';
import { enabledSlides, playerPositionAt, serverClockOffset } from '../src/lib/player-schedule.ts';

function settings(): PlayerSettings {
  const result = structuredClone(DEFAULT_SETTINGS);
  // These timing fixtures exercise the original three-slot schedule.
  result.slides = result.slides.filter(slide => slide.kind !== 'clock' && slide.kind !== 'calendar');
  result.slides[0]!.durationSeconds = 10;
  result.slides[1]!.durationSeconds = 20;
  result.slides[2]!.durationSeconds = 30;
  result.playback.startedAt = 100_000;
  return result;
}

test('unequal slots include the one second fade and wrap at the exact cycle boundary', () => {
  const s = settings();
  assert.equal(playerPositionAt(s, 109_000)!.fadeProgress, 0);
  assert.equal(playerPositionAt(s, 109_500)!.fadeProgress, 0.5);
  assert.equal(playerPositionAt(s, 110_000)!.slide.id, 'social');
  assert.equal(playerPositionAt(s, 129_999)!.slide.id, 'social');
  assert.equal(playerPositionAt(s, 130_000)!.slide.id, 'slack');
  assert.equal(playerPositionAt(s, 159_500)!.nextSlide.id, 'logo');
  const wrapped = playerPositionAt(s, 160_000)!;
  assert.equal(wrapped.slide.id, 'logo');
  assert.equal(wrapped.loop, 1);
  assert.equal(wrapped.slotElapsedMs, 0);
});

test('disabled slides are excluded; uploaded image slides join the ordered schedule', () => {
  const s = settings();
  s.slides[1]!.enabled = false;
  s.slides.push({ id: 'event-poster', kind: 'image', title: 'Event poster', durationSeconds: 7, enabled: true, imageUrl: '/api/media/poster.png' });
  assert.deepEqual(enabledSlides(s).map(slide => slide.id), ['logo', 'slack', 'event-poster']);
  assert.equal(playerPositionAt(s, 140_000)!.slide.id, 'event-poster');
  assert.equal(playerPositionAt(s, 147_000)!.slide.id, 'logo');
});

test('a manual hold stays on the selected slide and platform over an overnight gap', () => {
  const s = settings();
  s.playback = { mode: 'hold', slideId: 'social', platform: 'linkedin', startedAt: 100_000 };
  for (const now of [100_000, 130_000, 100_000 + 12 * 60 * 60_000]) {
    const position = playerPositionAt(s, now)!;
    assert.equal(position.slide.id, 'social');
    assert.equal(position.platform, 'linkedin');
    assert.equal(position.fadeProgress, null);
    assert.equal(position.nextSlide.id, 'social');
  }
});

test('resume starts at its selected slide then follows the configured order', () => {
  const s = settings();
  s.playback.slideId = 'social';
  assert.equal(playerPositionAt(s, 100_000)!.slide.id, 'social');
  assert.equal(playerPositionAt(s, 120_000)!.slide.id, 'slack');
  assert.equal(playerPositionAt(s, 150_000)!.slide.id, 'logo');
  assert.equal(playerPositionAt(s, 160_000)!.slide.id, 'social');
  assert.equal(playerPositionAt(s, 160_000)!.platform, 'linkedin');
  const fading = playerPositionAt(s, 159_500)!;
  assert.equal(fading.platform, 'instagram');
  assert.equal(fading.nextPlatform, 'linkedin');
});

test('server clock correction yields the same TV position on clients with different clocks', () => {
  const s = settings();
  const earlyClockOffset = serverClockOffset(115_000, 64_980, 65_020);
  const lateClockOffset = serverClockOffset(115_000, 164_980, 165_020);
  assert.equal(earlyClockOffset, 50_000);
  assert.equal(lateClockOffset, -50_000);
  const a = playerPositionAt(s, 65_000 + earlyClockOffset)!;
  const b = playerPositionAt(s, 165_000 + lateClockOffset)!;
  assert.equal(a.slide.id, b.slide.id);
  assert.equal(a.slotElapsedMs, 5000);
  assert.equal(a.slotElapsedMs, b.slotElapsedMs);
});

test('reduced motion removes fades without changing timing or platform', () => {
  const s = settings();
  const normal = playerPositionAt(s, 129_500)!;
  const reduced = playerPositionAt(s, 129_500, true)!;
  assert.equal(normal.fadeProgress, 0.5);
  assert.equal(reduced.fadeProgress, null);
  assert.equal(reduced.fadeMs, 0);
  assert.equal(reduced.slide.id, normal.slide.id);
  assert.equal(reduced.slotElapsedMs, normal.slotElapsedMs);
  assert.equal(reduced.platform, normal.platform);
});

test('missing hold selections fall back safely; an empty schedule has no position', () => {
  const s = settings();
  s.playback = { mode: 'hold', slideId: 'removed-slide', platform: null, startedAt: 100_000 };
  assert.equal(playerPositionAt(s, 120_000)!.slide.id, 'logo');
  s.slides.forEach(slide => { slide.enabled = false; });
  assert.equal(playerPositionAt(s, 120_000), null);
});

test('one enabled slide has no fade and never fades over itself', () => {
  const s = settings();
  s.slides = s.slides.slice(0, 1);
  assert.equal(playerPositionAt(s, 109_500)!.fadeProgress, null);
  assert.equal(playerPositionAt(s, 110_000)!.slide.id, 'logo');
});

test('future starts clamp to the beginning; suspended clients catch up from timestamps', () => {
  const s = settings();
  assert.equal(playerPositionAt(s, 95_000)!.slotElapsedMs, 0);
  const position = playerPositionAt(s, 100_000 + 12 * 60 * 60_000 + 10_000)!;
  assert.equal(position.slide.id, 'social');
  assert.equal(position.loop, 720);
});

test('the Slack slide alternates channels per loop, like the social platforms', () => {
  const s = settings();
  assert.equal(playerPositionAt(s, 130_000)!.channel, 'announcements');
  const fading = playerPositionAt(s, 159_500)!;
  assert.equal(fading.channel, 'announcements');
  assert.equal(fading.nextChannel, 'socialEvents');
  assert.equal(playerPositionAt(s, 190_000)!.channel, 'socialEvents');
  assert.equal(playerPositionAt(s, 250_000)!.channel, 'announcements');
});

test('a held Slack channel stays put and leaves the social platform on its loop default', () => {
  const s = settings();
  s.playback = { mode: 'hold', slideId: 'slack', platform: 'socialEvents', startedAt: 100_000 };
  for (const now of [100_000, 100_000 + 86_400_000]) {
    const position = playerPositionAt(s, now)!;
    assert.equal(position.slide.id, 'slack');
    assert.equal(position.channel, 'socialEvents');
    assert.equal(position.nextChannel, 'socialEvents');
    assert.equal(position.platform, 'instagram');
  }
});


test('automatic rotation skips unchecked sources, including the incoming fade and later loops', () => {
  for (const platform of ['instagram', 'linkedin'] as const) {
    for (const channel of ['announcements', 'socialEvents'] as const) {
      const s = settings();
      s.slides[1]!.variants = [platform];
      s.slides[2]!.variants = [channel];
      for (const elapsed of [0, 29_500, 59_500, 60_000, 119_500, 180_000, 86_400_000]) {
        const position = playerPositionAt(s, 100_000 + elapsed)!;
        assert.equal(position.platform, platform);
        assert.equal(position.nextPlatform, platform);
        assert.equal(position.channel, channel);
        assert.equal(position.nextChannel, channel);
      }
    }
  }
});

test('manual holds can show a source excluded from automatic rotation', () => {
  const s = settings();
  s.slides[2]!.variants = ['announcements'];
  s.playback = { mode: 'hold', slideId: 'slack', platform: 'socialEvents', startedAt: 100_000 };
  assert.equal(playerPositionAt(s, 190_000)!.channel, 'socialEvents');
  s.playback = { mode: 'auto', slideId: 'slack', platform: null, startedAt: 190_000 };
  assert.equal(playerPositionAt(s, 190_000)!.channel, 'announcements');
  assert.equal(playerPositionAt(s, 250_000)!.channel, 'announcements');
});

 test('clock hold selects the clock instead of falling back to HIVE', () => {
  const settings = structuredClone(DEFAULT_SETTINGS);
  settings.playback = { mode: 'hold', slideId: 'clock', platform: null, startedAt: 1000 };
  for (const now of [1000, 61000, 3601000]) {
    const position = playerPositionAt(settings, now);
    assert.equal(position?.slide.kind, 'clock');
    assert.equal(position?.nextSlide.kind, 'clock');
    assert.equal(position?.fadeProgress, null);
  }
});
