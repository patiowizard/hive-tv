// Copy through stdin; never print the access code or put it in process arguments.
import { spawnSync } from 'node:child_process';
import { loadConfig } from '../server/config.ts';

const { adminKey } = loadConfig();
if (adminKey.length < 12) throw new Error('Admin is not configured. Run node scripts/setup-admin.mjs first.');
const commands = process.platform === 'darwin' ? [['pbcopy']]
  : process.platform === 'win32' ? [['clip.exe']]
  : [['wl-copy'], ['xclip', '-selection', 'clipboard']];
let copied = false;
for (const [command, ...args] of commands) {
  const result = spawnSync(command, args, { input: adminKey, stdio: ['pipe', 'ignore', 'ignore'], timeout: 5000 });
  if (result.status === 0) { copied = true; break; }
}
if (!copied) throw new Error('Clipboard unavailable. Open the private server configuration in your local editor to retrieve HIVE_ADMIN_ACCESS_KEY.');
console.log('Admin access code copied. Paste it into /admin.');
