import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { supervise } from '../scripts/production.mjs';

test('runtime Docker sources include modules needed by Social and calendar services', () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const staged = mkdtempSync(join(tmpdir(), 'hive-runtime-'));
  try {
    const runtime = readFileSync(join(root, 'Dockerfile'), 'utf8').split(' AS runtime')[1];
    // Stage exactly the local source COPY instructions from the runtime image, without build-tree files.
    for (const line of runtime.split('\n')) {
      const match = /^COPY (?!-)(\S+) (\S+)$/.exec(line);
      if (!match) continue;
      const target = join(staged, match[2]);
      mkdirSync(dirname(target), { recursive: true });
      cpSync(join(root, match[1]), target, { recursive: true });
    }
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', "await import('./server/social/service.ts'); await import('./server/calendar.ts'); await import('./server/config.ts')"], { cwd: staged, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  } finally { rmSync(staged, { recursive: true, force: true }); }
});

function harness(overrides = {}) {
  const children = [];
  const signals = [];
  const exits = [];
  const logs = [];
  const runtime = supervise({
    spawnChild: (_node, args, options) => {
      const child = new EventEmitter();
      children.push({ child, args, options });
      return child;
    },
    killChild: (child, signal) => signals.push({ child, signal }),
    onExit: code => exits.push(code),
    log: message => logs.push(message),
    ...overrides,
  });
  return { runtime, children, signals, exits, logs };
}

test('starts API and initial refresh; prevents overlap and suppresses upstream output', () => {
  const h = harness();
  assert.deepEqual(h.children.map(c => c.args), [['server/index.ts'], ['scripts/fetch-social.mjs']]);
  assert.equal(h.children[1].options.stdio, 'ignore');
  assert.equal(h.runtime.refresh(), false);
  h.children[1].child.emit('close', 0, null);
  assert.equal(h.runtime.refresh(), true);
  assert.equal(h.children.length, 3);
  h.runtime.stop();
  h.children[0].child.emit('close', 0, null);
  h.children[2].child.emit('close', 0, null);
  assert.deepEqual(h.exits, [0]);
  assert.equal(h.runtime.refresh(), false);
});

test('an API crash terminates the worker and preserves failing exit code', () => {
  const h = harness();
  h.children[0].child.emit('close', 7, null);
  assert.deepEqual(h.signals, [{ child: h.children[1].child, signal: 'SIGTERM' }]);
  h.children[1].child.emit('close', null, 'SIGTERM');
  assert.deepEqual(h.exits, [7]);
});

test('worker failure permits the next refresh without stopping the API', () => {
  const h = harness();
  h.children[1].child.emit('error', new Error('private upstream details'));
  h.children[1].child.emit('close', 1, null);
  assert.equal(h.logs.some(line => line.includes('private upstream details')), false);
  assert.equal(h.runtime.refresh(), true);
  h.runtime.stop();
  h.children[0].child.emit('close', 0, null);
  h.children[2].child.emit('close', 0, null);
});

test('hung workers time out; shutdown stops the API and does not spawn again', async () => {
  const h = harness({ refreshTimeoutMs: 5 });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(h.signals[0].signal, 'SIGTERM');
  assert.equal(h.signals[0].child, h.children[1].child);
  assert.equal(h.runtime.refresh(), false);
  h.runtime.stop();
  h.children[0].child.emit('close', 0, null);
  h.children[1].child.emit('close', null, 'SIGTERM');
  assert.deepEqual(h.exits, [0]);
});

test('periodic refresh waits for the prior attempt and ceases after shutdown', async () => {
  const h = harness({ intervalMs: 5 });
  try {
    await new Promise(resolve => setTimeout(resolve, 16));
    assert.equal(h.children.length, 2);
    h.children[1].child.emit('close', 0, null);
    await new Promise(resolve => setTimeout(resolve, 16));
    assert.equal(h.children.length, 3);
    h.runtime.stop();
    h.children[0].child.emit('close', 0, null);
    h.children[2].child.emit('close', 0, null);
    await new Promise(resolve => setTimeout(resolve, 16));
    assert.equal(h.children.length, 3);
  } finally { h.runtime.stop(); }
});
