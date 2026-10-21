import { loadConfig } from '../server/config.ts';
import { SlackPoller } from '../server/slack.ts';

const config = loadConfig();
if (!config.slack) {
  console.log(`Slack configuration is incomplete. Missing: ${config.missingSlackFields.join(', ')}`);
  process.exitCode = 2;
} else {
  const poller = new SlackPoller(config.slack);
  try {
    await poller.refresh();
    console.log(JSON.stringify(poller.diagnostics(), null, 2));
    const state = poller.snapshot();
    if (!state.channelStates || state.channelStates.announcements.status !== 'ok' ||
        (config.slack.channels.socialEvents && state.channelStates.socialEvents.status !== 'ok')) process.exitCode = 1;
  } finally { poller.stop(); }
}
