import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultConfigPath } from '../server/config.ts';

const path = defaultConfigPath();
await mkdir(dirname(path), { recursive: true, mode: 0o700 });
const template = await readFile(resolve(dirname(fileURLToPath(import.meta.url)), '../.env.example'), 'utf8');
try {
  await writeFile(path, template.replace('HIVE_DISPLAY_ACCESS_KEY=', `HIVE_DISPLAY_ACCESS_KEY=${randomBytes(32).toString('base64url')}`), { mode: 0o600, flag: 'wx' });
  console.log(`Created private backend configuration: ${path}`);
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log(`Existing configuration was left unchanged: ${path}`);
}
console.log('Set SLACK_BOT_TOKEN privately; verify the workspace URL and announcements ID, then restart npm run dev.');
console.log('The generated HIVE_DISPLAY_ACCESS_KEY unlocks the TV browser; it is not your Slack token.');
