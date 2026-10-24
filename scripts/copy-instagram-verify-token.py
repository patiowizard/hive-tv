#!/usr/bin/env python3
"""Copy the server's webhook verify token privately; never print its value."""
import shutil
import subprocess
import sys

remote = '''docker exec HIVE-TV node --input-type=module -e 'import {loadConfig} from "./server/config.ts"; const token=loadConfig().social?.verifyToken; if(!token) process.exit(2); process.stdout.write(token);' '''
try:
    if not shutil.which('wl-copy'):
        raise RuntimeError('clipboard_unavailable')
    token = subprocess.check_output(['ssh', '-o', 'ConnectTimeout=10', 'tommypurdue', remote], stderr=subprocess.DEVNULL)
    if not 24 <= len(token) <= 256:
        raise RuntimeError('unexpected_token')
    subprocess.run(['wl-copy'], input=token, check=True)
    print('Verify token copied. Paste it into Meta’s Verify token field.')
except Exception:
    print('Could not copy the verify token. Check SSH, server setup and the Wayland clipboard.', file=sys.stderr)
    raise SystemExit(1)
