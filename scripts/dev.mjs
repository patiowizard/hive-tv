import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../server/config.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const config = loadConfig();
const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill('SIGTERM');
  setTimeout(() => {
    for (const child of children) if (child.exitCode === null) child.kill('SIGKILL');
    process.exit(code);
  }, 1500);
}
const uiEnv = { ...process.env, HIVE_API_PROXY_TARGET: `http://127.0.0.1:${config.port}` };
for (const name of Object.keys(uiEnv)) if (name.startsWith('SLACK_') || name.startsWith('MICROSOFT_') || name === 'HIVE_DISPLAY_ACCESS_KEY' || name === 'HIVE_ADMIN_ACCESS_KEY') delete uiEnv[name];
for (const [file, env] of [['server/index.ts', process.env], ['node_modules/vite/bin/vite.js', uiEnv]]) {
  const child = spawn(process.execPath, [file], { cwd: root, stdio: 'inherit', env });
  children.push(child);
  child.once('error', () => { console.error('A HIVE TV development process could not start.'); stop(1); });
  child.once('exit', code => { if (!stopping) stop(code || 0); });
}
process.once('SIGINT', () => stop());
process.once('SIGTERM', () => stop());
