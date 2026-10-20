import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DEFAULT_TIMING,
  cycleMs,
  jumpToSlide,
  platformForLoop,
  positionAt,
  stepSlide,
} from '../src/lib/schedule.ts';

const SLOT = 120_000;

test('four 120 s slots make a fixed 8 minute loop', () => {
  assert.equal(cycleMs(), 480_000);
});

test('slides run logo, social, calendar, slack and then repeat', () => {
  const ids = [0, 1, 2, 3, 4].map((n) => positionAt(n * SLOT).slideId);
  assert.deepEqual(ids, ['logo', 'social', 'calendar', 'slack', 'logo']);
});

test('the one second crossfade sits at the end of each slot, inside the 120 s', () => {
  assert.equal(positionAt(118_999).fadeProgress, null);
  assert.equal(positionAt(119_000).fadeProgress, 0);
  assert.equal(positionAt(119_500).fadeProgress, 0.5);
  const justBefore = positionAt(119_999);
  assert.equal(justBefore.slideId, 'logo');
  assert.equal(justBefore.nextId, 'social');
  assert.ok(justBefore.fadeProgress! > 0.99);
  const after = positionAt(120_000);
  assert.equal(after.slideId, 'social');
  assert.equal(after.fadeProgress, null);
});

test('the last slide fades into the first and a new loop begins', () => {
  const fading = positionAt(479_500);
  assert.equal(fading.slideId, 'slack');
  assert.equal(fading.nextId, 'logo');
  assert.equal(fading.loop, 0);
  const next = positionAt(480_000);
  assert.equal(next.slideId, 'logo');
  assert.equal(next.loop, 1);
});

test('a zero length fade never reports a crossfade', () => {
  const timing = { slotMs: SLOT, fadeMs: 0 };
  assert.equal(positionAt(119_999, timing).fadeProgress, null);
});

test('bad elapsed values fall back to the start; bad timing throws', () => {
  for (const bad of [-5, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(positionAt(bad).slideIndex, 0);
  assert.throws(() => positionAt(0, { slotMs: 0, fadeMs: 0 }));
  assert.throws(() => positionAt(0, { slotMs: 3000, fadeMs: 3000 }));
  assert.throws(() => positionAt(0, { slotMs: 3000, fadeMs: -1 }));
});

test('a long suspended gap lands on the right slot of the right loop', () => {
  const twelveHours = 12 * 60 * 60 * 1000 + 3 * SLOT + 5000;
  const p = positionAt(twelveHours);
  assert.equal(p.slideId, 'slack');
  assert.equal(p.loop, 12 * 60 * 60 * 1000 / 480_000);
});

test('latest social platform alternates on successive loops, Instagram first', () => {
  assert.deepEqual([0, 1, 2, 3].map(platformForLoop), ['instagram', 'linkedin', 'instagram', 'linkedin']);
  // The social slide is slot 1 of every loop, so the platform is fixed for the whole visit.
  const during = [SLOT, SLOT + 60_000, 2 * SLOT - 1].map((t) => platformForLoop(positionAt(t).loop));
  assert.deepEqual(during, ['instagram', 'instagram', 'instagram']);
  assert.equal(platformForLoop(positionAt(480_000 + SLOT).loop), 'linkedin');
});

test('preview stepping moves by whole slots and never before the first slide', () => {
  assert.equal(stepSlide(150_000, 1), 2 * SLOT);
  assert.equal(stepSlide(150_000, -1), 0);
  assert.equal(stepSlide(10, -1), 0);
  assert.equal(stepSlide(0, -1), 0);
  assert.equal(stepSlide(480_000, -1), 3 * SLOT);
});

test('jumping to a slide stays in the current loop', () => {
  assert.equal(jumpToSlide(0, 'calendar'), 2 * SLOT);
  assert.equal(jumpToSlide(500_000, 'logo'), 480_000);
  assert.equal(jumpToSlide(500_000, 'slack'), 480_000 + 3 * SLOT);
  assert.equal(positionAt(jumpToSlide(0, 'social', { slotMs: 5000, fadeMs: 1000 }), { slotMs: 5000, fadeMs: 1000 }).slideId, 'social');
});

test('default timing is the confirmed 120 s slot and 1 s fade', () => {
  assert.deepEqual(DEFAULT_TIMING, { slotMs: 120_000, fadeMs: 1_000 });
});
