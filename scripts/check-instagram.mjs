// Read-only connection audit. Never prints tokens, secrets, comments or upstream errors.
import { loadConfig } from '../server/config.ts';
import { InstagramClient } from '../server/social/meta.ts';
try {
  const config=loadConfig();
  const client=new InstagramClient(config.social,config.stateDir);
  console.log(JSON.stringify(await client.connection(config.publicOrigin),null,2));
} catch { console.error('Instagram audit unavailable. Check private server configuration.');process.exitCode=1; }
