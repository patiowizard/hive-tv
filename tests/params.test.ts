import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseParams, timingFor } from '../src/lib/params.ts';
import { DEFAULT_TIMING } from '../src/lib/schedule.ts';

test('a normal display URL has no preview and default timing', () => {
  const params = parseParams('');
  assert.equal(params.preview, false);
  assert.equal(params.slide, null);
  assert.deepEqual(timingFor(params, DEFAULT_TIMING), DEFAULT_TIMING);
});

test('preview mode is only enabled by preview=1', () => {
  assert.equal(parseParams('?preview=1').preview, true);
  for (const value of ['0', 'true', 'yes', '']) assert.equal(parseParams(`?preview=${value}`).preview, false);
});

test('slide selects a known slide, case-insensitively, in any mode', () => {
  assert.equal(parseParams('?slide=social').slide, 'social');
  assert.equal(parseParams('?preview=1&slide=SLACK').slide, 'slack');
  assert.equal(parseParams('?slide=nope').slide, null);
  assert.equal(parseParams('?slide=2').slide, null);
  assert.deepEqual(parseParams('?slide=nope').warnings, []);
  assert.equal(parseParams('?preview=1&slide=nope').warnings.length, 1);
});

test('old calendar links fall back to normal playback instead of holding an empty slot', () => {
  assert.equal(parseParams('?slide=calendar').slide, null);
  assert.deepEqual(parseParams('?slide=calendar').warnings, []);
  const preview = parseParams('?preview=1&slide=calendar');
  assert.equal(preview.slide, null);
  assert.deepEqual(preview.warnings, ['slide "calendar" ignored; use logo, social, slack']);
});

test('duration is honoured only in preview and only from 3 to 120 seconds', () => {
  assert.equal(parseParams('?duration=10').durationSeconds, null);
  const ok = (value: string) => parseParams(`?preview=1&duration=${value}`).durationSeconds;
  assert.equal(ok('3'), 3);
  assert.equal(ok('120'), 120);
  assert.equal(ok('7.5'), 7.5);
  for (const bad of ['2.9', '2', '0', '-5', '120.1', '121', '9999', 'abc', '', '1e2', '0x10', ' 10', 'Infinity', 'NaN']) {
    assert.equal(ok(bad), null, `duration=${bad} must be ignored`);
  }
  assert.equal(parseParams('?preview=1&duration=1').warnings.length, 1);
});

test('shortened playback keeps the 1 s fade and leaves the default untouched', () => {
  const timing = timingFor(parseParams('?preview=1&duration=5'), DEFAULT_TIMING);
  assert.deepEqual(timing, { slotMs: 5000, fadeMs: 1000 });
  assert.equal(DEFAULT_TIMING.slotMs, 120_000);
});

test('platform override is preview-only and validated', () => {
  assert.equal(parseParams('?platform=linkedin').platform, null);
  assert.equal(parseParams('?preview=1&platform=LinkedIn').platform, 'linkedin');
  assert.equal(parseParams('?preview=1&platform=instagram').platform, 'instagram');
  assert.equal(parseParams('?preview=1&platform=tiktok').platform, null);
});
