import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keepScreenAwake } from '../src/lib/screen-wake-lock.ts';
import type { ScreenWakeLockStatus } from '../src/lib/screen-wake-lock.ts';

class Lock extends EventTarget {
  released = false;
  async release() {
    this.released = true;
    this.dispatchEvent(new Event('release'));
  }
}

function environment() {
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const intervals = new Map<number, () => void>();
  const browser = Object.assign(new EventTarget(), {
    setInterval(callback: () => void) { intervals.set(1, callback); return 1; },
    clearInterval(id: number) { intervals.delete(id); },
  });
  const locks: Lock[] = [];
  let requests = 0;
  let request: () => Promise<Lock> = async () => {
    const lock = new Lock();
    locks.push(lock);
    return lock;
  };
  const wakeLock = { request: async (type?: 'screen') => {
    assert.equal(type, 'screen');
    requests++;
    return await request() as WakeLockSentinel;
  } };
  return {
    page, browser, intervals, locks,
    get requests() { return requests; },
    setRequest(next: () => Promise<Lock>) { request = next; },
    start(onStatus?: (status: ScreenWakeLockStatus) => void) {
      return keepScreenAwake(page as unknown as Document, browser as unknown as Window, wakeLock, onStatus);
    },
    visibility(value: string) {
      page.visibilityState = value;
      page.dispatchEvent(new Event('visibilitychange'));
    },
    tick() { for (const callback of intervals.values()) callback(); },
  };
}

const settle = () => new Promise<void>(resolve => setImmediate(resolve));

test('display acquires once; repeated activation and timer events do not duplicate locks', async () => {
  const env = environment();
  const stop = env.start();
  env.browser.dispatchEvent(new Event('focus'));
  await settle();
  env.page.dispatchEvent(new Event('pointerdown'));
  env.tick();
  assert.equal(env.requests, 1);
  stop();
  assert.equal(env.locks[0]!.released, true);
  assert.equal(env.intervals.size, 0);
});

test('hidden tabs release the lock and acquire a fresh one when visible', async () => {
  const env = environment();
  const stop = env.start();
  await settle();
  env.visibility('hidden');
  assert.equal(env.locks[0]!.released, true);
  env.tick();
  assert.equal(env.requests, 1);
  env.visibility('visible');
  await settle();
  assert.equal(env.requests, 2);
  assert.equal(env.locks[1]!.released, false);
  stop();
});

test('a system release while visible is recovered by the next retry', async () => {
  const env = environment();
  const stop = env.start();
  await settle();
  await env.locks[0]!.release();
  env.tick();
  await settle();
  assert.equal(env.requests, 2);
  stop();
});

test('denial does not interrupt playback and later activation can retry', async () => {
  const env = environment();
  env.setRequest(async () => { throw new Error('NotAllowedError'); });
  const stop = env.start();
  await settle();
  env.setRequest(async () => new Lock());
  env.page.dispatchEvent(new Event('keydown'));
  await settle();
  assert.equal(env.requests, 2);
  stop();
});

test('cleanup releases an in-flight result and removes all activation listeners', async () => {
  const env = environment();
  let resolve!: (lock: Lock) => void;
  env.setRequest(() => new Promise<Lock>(done => { resolve = done; }));
  const stop = env.start();
  stop();
  const late = new Lock();
  resolve(late);
  await settle();
  assert.equal(late.released, true);
  for (const name of ['focus', 'pageshow']) env.browser.dispatchEvent(new Event(name));
  for (const name of ['visibilitychange', 'pointerdown', 'keydown']) env.page.dispatchEvent(new Event(name));
  env.tick();
  assert.equal(env.requests, 1);
});

test('a request finishing while hidden is released immediately', async () => {
  const env = environment();
  let resolve!: (lock: Lock) => void;
  env.setRequest(() => new Promise<Lock>(done => { resolve = done; }));
  const stop = env.start();
  env.visibility('hidden');
  const late = new Lock();
  resolve(late);
  await settle();
  assert.equal(late.released, true);
  stop();
});

test('unsupported browsers do not start timers or prevent playback', () => {
  const env = environment();
  const stop = keepScreenAwake(env.page as unknown as Document, env.browser as unknown as Window, undefined);
  assert.equal(env.requests, 0);
  assert.equal(env.intervals.size, 0);
  stop();
});

test('diagnostics distinguish denied requests from a granted lock and system release', async () => {
  const env = environment();
  const statuses: ScreenWakeLockStatus[] = [];
  env.setRequest(async () => { throw new Error('Wake Lock permission request denied'); });
  const stop = env.start(status => statuses.push(status));
  await settle();
  assert.equal(statuses.at(-1)?.state, 'denied');
  assert.equal(statuses.at(-1)?.message, 'Wake Lock permission request denied');
  assert.equal(statuses.some(status => status.state === 'active'), false);
  const granted = new Lock();
  env.setRequest(async () => granted);
  env.browser.dispatchEvent(new Event('focus'));
  await settle();
  assert.equal(statuses.at(-1)?.state, 'active');
  await granted.release();
  assert.equal(statuses.at(-1)?.state, 'released');
  stop();
});

test('late rejection after cleanup never publishes a stale diagnostic', async () => {
  const env = environment();
  let reject!: (error: Error) => void;
  env.setRequest(() => new Promise<Lock>((_, fail) => { reject = fail; }));
  const statuses: ScreenWakeLockStatus[] = [];
  const stop = env.start(status => statuses.push(status));
  stop();
  const count = statuses.length;
  reject(new Error('NotAllowedError'));
  await settle();
  assert.equal(statuses.length, count);
});
