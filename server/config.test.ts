import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseConfig, loadConfig } from './config.ts';

const configured = {
  SLACK_BOT_TOKEN: 'xoxb-synthetic-test-only', SLACK_WORKSPACE_URL: 'https://test-workspace.slack.com',
  SLACK_ANNOUNCEMENTS_CHANNEL_ID: 'C0123456789', HIVE_DISPLAY_ACCESS_KEY: 'a'.repeat(43),
};

test('blank setup serves placeholders; announcements alone enables authenticated connector', () => {
  assert.equal(parseConfig({}).slack, null);
  const result = parseConfig(configured);
  assert.equal(result.requireAuth, true);
  assert.equal(result.slack?.channels.announcements, configured.SLACK_ANNOUNCEMENTS_CHANNEL_ID);
  assert.equal(result.slack?.channels.socialEvents, undefined);
  assert.deepEqual(result.missingSlackFields, []);
  assert.equal(result.slack?.pollIntervalMs, 60_000);
  assert.equal(parseConfig({ ...configured, HIVE_DISPLAY_ACCESS_KEY: 'sample-code01' }).requireAuth, true);
});

test('invalid credentials, workspace pins, duplicate IDs and public listeners fail safely', () => {
  for (const changes of [
    { SLACK_BOT_TOKEN: 'xoxp-not-a-bot' }, { SLACK_WORKSPACE_URL: 'https://other.example' },
    { SLACK_WORKSPACE_URL: 'https://test-workspace.slack.com/archives/C01234' },
    { SLACK_SOCIAL_EVENTS_CHANNEL_ID: configured.SLACK_ANNOUNCEMENTS_CHANNEL_ID },
    { HIVE_DISPLAY_ACCESS_KEY: '' }, { HIVE_DISPLAY_ACCESS_KEY: 'too-short' }, { HIVE_SERVER_HOST: '0.0.0.0' },
    { SLACK_POLL_SECONDS: '1' },
  ]) assert.throws(() => parseConfig({ ...configured, ...changes }));
  const remote = parseConfig({ ...configured, HIVE_SERVER_HOST: '0.0.0.0', HIVE_PUBLIC_ORIGIN: 'https://display.example' });
  assert.equal(remote.publicOrigin, 'https://display.example');
});

test('private config permissions and explicit environment overrides are enforced', () => {
  const directory = mkdtempSync(join(tmpdir(), 'hive-config-'));
  const path = join(directory, 'server.env');
  try {
    writeFileSync(path, 'HIVE_SERVER_PORT=4180\n', { mode: 0o600 });
    assert.equal(loadConfig({ HIVE_TV_CONFIG: path, HIVE_SERVER_PORT: '4181' }).port, 4181);
    if (process.platform !== 'win32') {
      const unsafe = join(directory, 'unsafe.env');
      writeFileSync(unsafe, '', { mode: 0o644 });
      assert.throws(() => loadConfig({ HIVE_TV_CONFIG: unsafe }), /mode 600/);
    }
  } finally { rmSync(directory, { recursive: true, force: true }); }
});


test('public display is explicit and admin authentication never falls back to display credentials', () => {
  const defaults = parseConfig(configured);
  assert.equal(defaults.adminKey, '');
  assert.equal(defaults.publicDisplay, false);
  assert.equal(parseConfig({ ...configured, HIVE_PUBLIC_DISPLAY: 'true' }).publicDisplay, true);
  assert.throws(() => parseConfig({ HIVE_PUBLIC_DISPLAY: 'yes' }), /HIVE_PUBLIC_DISPLAY/);
  assert.throws(() => parseConfig({ HIVE_ADMIN_ACCESS_KEY: 'short' }), /HIVE_ADMIN_ACCESS_KEY/);
  assert.throws(() => parseConfig({ HIVE_TV_STATE_DIR: 'relative/path' }), /absolute path/);
  assert.equal(parseConfig({ HIVE_TV_STATE_DIR: '/tmp/hive-test-state' }).stateDir, '/tmp/hive-test-state');
});
