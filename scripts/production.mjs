#!/usr/bin/env node
// One API and one bounded, non-overlapping ten-minute social worker per container.
import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function signalGroup(child, signal) {
  if (!child?.pid) return;
  try { process.kill(-child.pid, signal); }
  catch (error) { if (error.code !== 'ESRCH') child.kill(signal); }
}

export function supervise({
  env = process.env,
  cwd = appRoot,
  spawnChild = spawn,
  killChild = signalGroup,
  intervalMs = 10 * 60 * 1000,
  refreshTimeoutMs = 10 * 60 * 1000,
  shutdownTimeoutMs = 8000,
  log = message => console.log(message),
  onExit = code => { process.exitCode = code; },
} = {}) {
  let stopping = false;
  let worker = null;
  let refreshDeadline;
  let forceWorker;
  let forceShutdown;
  let ticker;
  let exitCode = 0;
  const children = new Set();
  const options = { cwd, env, detached: true };

  function finished(child) {
    children.delete(child);
    if (stopping && children.size === 0) {
      clearTimeout(forceShutdown);
      onExit(exitCode);
    }
  }

  function stop(code = 0) {
    if (stopping) return;
    stopping = true;
    exitCode = code;
    clearInterval(ticker);
    clearTimeout(refreshDeadline);
    clearTimeout(forceWorker);
    for (const child of children) killChild(child, 'SIGTERM');
    if (!children.size) return onExit(code);
    forceShutdown = setTimeout(() => {
      for (const child of children) killChild(child, 'SIGKILL');
    }, shutdownTimeoutMs);
    forceShutdown.unref?.();
  }

  const api = spawnChild(process.execPath, ['server/index.ts'], { ...options, stdio: 'inherit' });
  children.add(api);
  api.once('error', () => { log('HIVE TV API failed to start.'); stop(1); });
  api.once('close', (code, signal) => {
    finished(api);
    if (!stopping) { log('HIVE TV API stopped; shutting down refresh worker.'); stop(code || (signal ? 1 : 0)); }
  });

  function refresh() {
    if (stopping || worker) return false;
    // Upstream errors may contain request details. Never forward worker output.
    const child = spawnChild(process.execPath, ['scripts/fetch-social.mjs'], { ...options, stdio: 'ignore' });
    worker = child;
    children.add(child);
    child.once('error', () => log('HIVE TV social worker failed to start.'));
    child.once('close', (code, signal) => {
      clearTimeout(refreshDeadline);
      clearTimeout(forceWorker);
      worker = null;
      finished(child);
      if (!stopping) log(code === 0 && !signal
        ? 'HIVE TV social refresh attempt finished; source status is available in the app.'
        : 'HIVE TV social refresh failed; retained cached content and will retry at the next scheduled refresh.');
    });
    refreshDeadline = setTimeout(() => {
      log('HIVE TV social refresh timed out.');
      killChild(child, 'SIGTERM');
      forceWorker = setTimeout(() => killChild(child, 'SIGKILL'), 5000);
      forceWorker.unref?.();
    }, refreshTimeoutMs);
    refreshDeadline.unref?.();
    return true;
  }

  ticker = setInterval(refresh, intervalMs);
  refresh();
  return { stop, refresh };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { loadConfig } = await import('../server/config.ts');
    const config = loadConfig();
    const runtime = supervise({ env: { ...process.env, HIVE_TV_STATE_DIR: config.stateDir } });
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => runtime.stop());
  } catch {
    console.error('HIVE TV production configuration is invalid; check the protected configuration file.');
    process.exitCode = 1;
  }
}
