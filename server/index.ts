import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.ts';
import { createDisplayServer } from './http.ts';
import { SlackPoller } from './slack.ts';
import { CalendarPoller } from './calendar.ts';

try {
  const config = loadConfig();
  const feed = config.slack ? new SlackPoller(config.slack, { log: code => console.warn(`Slack status: ${code}`) }) : null;
  const calendar = config.calendar ? new CalendarPoller(config.calendar, { cachePath: join(config.stateDir, 'calendar.json'), log: code => console.warn(`Calendar status: ${code}`) }) : null;
  const server = createDisplayServer(config, feed, resolve(dirname(fileURLToPath(import.meta.url)), '../dist'), Date.now, calendar);
  server.on('error', () => { console.error('HIVE TV server could not start; check host and port.'); process.exitCode = 1; feed?.stop(); calendar?.stop(); });
  server.listen(config.port, config.host, () => {
    console.log(`HIVE TV backend ready on ${config.host}:${config.port}`);
    console.log(config.slack ? 'Slack polling configured; check /api/status after unlocking the display.' : `Slack not configured. Missing: ${config.missingSlackFields.join(', ')}`);
    console.log(config.calendar ? `Outlook calendar polling every ${config.calendar.pollIntervalMs / 1000} s.` : 'Outlook calendar not configured.');
    console.log(config.publicDisplay ? 'Display content is public; administration requires its separate key.' : 'Display uses the configured access policy.');
    console.log(config.adminKey ? 'Administration configured at /admin.' : 'Administration disabled; configure HIVE_ADMIN_ACCESS_KEY to enable it.');
    feed?.start();
    calendar?.start();
  });
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => { feed?.stop(); calendar?.stop(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); });
  }
} catch (error) {
  // Configuration validation errors contain field names only, not values.
  console.error(error instanceof Error ? error.message : 'HIVE TV configuration could not be loaded');
  process.exitCode = 1;
}
