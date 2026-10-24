#!/usr/bin/env python3
"""Save the Meta app secret directly over SSH; no secret enters argv or output."""
import getpass
import json
import re
import shlex
import subprocess
import sys

REMOTE = r'''
import { readFileSync, copyFileSync, chmodSync, writeFileSync, renameSync, statSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { parseEnv } from 'node:util';
let input = '';
for await (const chunk of process.stdin) input += chunk;
try {
  const {secret} = JSON.parse(input);
  if (typeof secret !== 'string' || !/^[a-fA-F0-9]{32}$/.test(secret)) throw new Error('invalid_input');
  const file = process.env.HIVE_TV_CONFIG;
  if (!file || !file.startsWith('/state/hive-tv/')) throw new Error('unexpected_config');
  if ((statSync(file).mode & 0o077) !== 0) throw new Error('unsafe_config_permissions');
  const text = readFileSync(file,'utf8');
  const existing = parseEnv(text);
  if (existing.HIVE_META_APP_SECRET === secret) { console.log('App secret is already saved. No change made.'); process.exit(0); }
  const stamp = new Date().toISOString().replace(/[-:.TZ]/g,'');
  const backup = `${file}.bak-${stamp}-instagram-secret`;
  copyFileSync(file,backup); chmodSync(backup,0o600);
  const kept = text.split('\n').filter(line => !/^\s*(?:export\s+)?HIVE_META_APP_SECRET\s*=/.test(line)).join('\n');
  const temporary = `${file}.${randomBytes(8).toString('hex')}.tmp`;
  writeFileSync(temporary,`${kept}${kept.endsWith('\n')?'':'\n'}HIVE_META_APP_SECRET=${secret}\n`,{mode:0o600,flag:'wx'});
  renameSync(temporary,file);
  console.log('App secret saved privately; the previous config was backed up. No restart or live delivery was triggered.');
} catch { console.error('Could not save the secret. No secret value was printed. Check the private config and SSH connection.'); process.exitCode=1; }
'''

def main():
    if not sys.stdin.isatty():
        print('Run this command in your own interactive terminal.',file=sys.stderr)
        return 1
    secret = getpass.getpass('Meta app secret (hidden): ').strip()
    if not re.fullmatch(r'[a-fA-F0-9]{32}',secret):
        print('Expected a 32-character hexadecimal Meta app secret. Nothing was saved.',file=sys.stderr)
        return 1
    command = 'docker exec -i HIVE-TV node --input-type=module -e ' + shlex.quote(REMOTE)
    result = subprocess.run(['ssh','-o','ConnectTimeout=10','tommypurdue',command],input=json.dumps({'secret':secret}),text=True,check=False)
    return result.returncode

if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except (KeyboardInterrupt,EOFError):
        print('\nCancelled. No secret was sent.',file=sys.stderr)
        raise SystemExit(1)
