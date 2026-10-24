// Run locally. The generated access code stays in the private server configuration.
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseEnv } from 'node:util';
import { defaultConfigPath } from '../server/config.ts';

const file = defaultConfigPath();
mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
let text = '';
if (existsSync(file)) {
  if (process.platform !== 'win32' && (statSync(file).mode & 0o077)) throw new Error('Private server configuration must have mode 600.');
  text = readFileSync(file, 'utf8');
}
const existing = parseEnv(text).HIVE_ADMIN_ACCESS_KEY;
if (existing) {
  if (existing.length < 12) throw new Error('The existing admin access code needs at least 12 characters.');
  console.log('Admin access is already configured. No changes made.');
} else {
  if (existsSync(file)) copyFileSync(file, `${file}.bak-${Date.now()}`);
  const temporary = `${file}.${randomBytes(8).toString('hex')}.tmp`;
  writeFileSync(temporary, `${text}${text.endsWith('\n') || !text ? '' : '\n'}HIVE_ADMIN_ACCESS_KEY=${randomBytes(24).toString('base64url')}\n`, { mode: 0o600, flag: 'wx' });
  renameSync(temporary, file);
  console.log('Admin access configured in the private server configuration. Restart the server to apply.');
}
console.log('Run node scripts/copy-admin-code.mjs to copy the code to your clipboard.');
