# Slack setup for the HIVE TV

Verified against official Slack documentation on 2026-10-21. The polling backend is implemented. **Live announcements access verified 2026-10-21** after the user installed/invited the app and saved its bot token privately. The checker passed for workspace `T0BTET3QAG7`; the running authenticated API returned ten recent messages with resolved names. Social-events is now configured and its live read is verified too. No token or message body is included in this guide.

## Confirmed destination

- Workspace: https://purduehivefou-wfl5726.slack.com
- Announcements: https://purduehivefou-wfl5726.slack.com/archives/C0BTUAA2NVC
- Announcements channel ID: `C0BTUAA2NVC`.
- Social-events: https://purduehivefou-wfl5726.slack.com/archives/C0CAWJHR7L4 — configured as `C0CAWJHR7L4`. Initial read returned `not_in_channel`, then automatic polling verified successful access after membership was granted. Both channels now report `ok`.

The screenshot and URL identify the workspace. They do not establish public/private channel status or your installation privileges. Check for a lock icon beside the channel name. A `C` channel ID alone does not establish its privacy.

## Click-by-click app setup

1. Sign in to the HIVE Slack account, then open [Slack app management](https://api.slack.com/apps).
2. Choose **Create New App → Blank app** (some interfaces say **From scratch**). Name it **HIVE TV Display**, select the HIVE workspace above, and create it. [Official app-creation guide](https://docs.slack.dev/app-management/quickstart-app-settings/).
3. Open **OAuth & Permissions**, scroll to **Scopes → Bot Token Scopes**, and add the relevant history scope plus `users:read`:

   | Bot scope | Purpose |
   | --- | --- |
   | `channels:history` | Read announcements if it is public. |
   | `groups:history` | Use instead for a private announcements channel; explicit membership is still required. |
   | `users:read` | Recommended: resolve author and mention names. Optional; without it the TV uses generic member labels. |

   Only add both history scopes if the channels you eventually enable need both types. No user-token scopes or email scope are needed. [History access rules](https://docs.slack.dev/reference/methods/conversations.history/), [user lookup](https://docs.slack.dev/reference/methods/users.info/).
4. At the top of **OAuth & Permissions**, select **Install to Workspace**, then **Allow**. If Slack requires approval, submit its request to a workspace owner/app manager. Suggested request: “Install the internal HIVE TV Display bot to read announcements for the room TV. It needs channel history and optional member-name lookup, with no message-writing permission.” Do not assume creating an app grants installation rights. Reinstall after changing granted scopes. [Installation instructions](https://docs.slack.dev/app-management/quickstart-app-settings/), [Slack app approval](https://slack.com/help/articles/222386767-Manage-app-approval-for-your-workspace).
5. In `#announcements`, run `/invite @HIVE TV Display`. Alternatively, open the channel details and use **Integrations → Add apps**. Use channel-member/admin assistance if your role cannot add it. Bot history access requires channel membership. [Bot membership](https://docs.slack.dev/reference/methods/conversations.history/).
6. Back on **OAuth & Permissions**, find **Bot User OAuth Token**, beginning `xoxb-`. Put it directly in the private local file described below. Do not copy it into chat, source code, screenshots, URLs, or GitHub. No client secret, signing secret, or app-level token is needed.

For this connector leave **Socket Mode**, **Event Subscriptions**, and **Incoming Webhooks** off. The server makes outbound Web API requests; Slack does not call a webhook on the homelab. No domain, OAuth redirect URL, public callback, or Slack Marketplace listing is needed for this single-workspace installation.

## Private local configuration

From the app checkout:

```sh
npm run setup:slack
```

This creates `~/.local/state/hive-tv/server.env` with owner-only permissions, outside git. On this machine the exact path is `/home/patio/.local/state/hive-tv/server.env`. It never overwrites an existing file. `HIVE_TV_CONFIG` can select another private file; `XDG_STATE_HOME` can change the default state directory. On Windows, protect the file with account ACLs; the POSIX mode check applies on Linux/macOS.

The prepared file already includes these non-secret values:

```dotenv
SLACK_WORKSPACE_URL=https://purduehivefou-wfl5726.slack.com
SLACK_ANNOUNCEMENTS_CHANNEL_ID=C0BTUAA2NVC
SLACK_SOCIAL_EVENTS_CHANNEL_ID=C0CAWJHR7L4
```

Fill **only `SLACK_BOT_TOKEN`** to enable the current connection. Keep `SLACK_TEAM_ID` blank unless you want an additional known team-ID pin. The server verifies the configured workspace URL and bot identity through `auth.test` before reading history; a different workspace is rejected. The `HIVE_DISPLAY_ACCESS_KEY` is a separate display code for unlocking the TV browser. Setup generates a random value; you can replace it privately with a custom code of at least twelve characters. Do not replace it with the Slack token.

Restart `npm run dev` after changes, then run:

```sh
npm run check:slack
```

This performs real read-only requests only when configuration is complete. It prints sanitized per-channel status and verified team ID, never tokens or message bodies. With both IDs configured, success means both channels are `ok`. The initial social-events check returned `not_in_channel`, requiring channel membership. If the optional ID is deliberately cleared, its `not-configured` status is expected. Stop any running duplicate checker after validation; the normal backend owns ongoing polling.

Open http://localhost:5173/?slide=slack&preview=1 and unlock with the **display access code** from the private file. The browser receives a signed HttpOnly session cookie valid for 30 days. Re-enter the code after expiry; rotating the display code invalidates old cookies. The browser never receives the bot token. Use the same persistent browser profile on the Windows player.

## What the implementation does

- One backend poll roughly every 60 seconds after the preceding refresh completes, independently of which slide is visible. Browser refreshes the same-origin snapshot roughly every ten seconds. This is polling, not instant event delivery.
- Fetches recent top-level text messages from the last seven days. Up to twelve recent eligible messages are held in memory. The TV renders them oldest to newest at natural paragraph heights, each post in its own chamfered Steel-tinted card, 58 px body text and the newest at the bottom. The newest post in each channel is a Boilermaker Gold card with black 64 px text and a “Most recent” flag. No message is line-clamped or shortened by the connector; the scroll viewport determines which older posts are currently visible. A soft top fade indicates older content above. A newest post taller than the column scrolls slowly through its full text while the slide is visible; wheel/touch interaction stops the automatic movement, and reduced-motion mode uses manual scrolling. Set `SLACK_WINDOW_DAYS` between 1 and 30 if the channel is quieter.
- Uses only the configured channel IDs. It never searches the workspace, reads DMs, joins channels automatically, or writes messages. The token's scope may permit more if a human adds the bot elsewhere; the connector still only queries its configured IDs.
- Replaces successful recent snapshots so edits and deletions are reflected. Handles cursor pagination within a bounded budget; failed/incomplete refreshes preserve the prior complete snapshot temporarily.
- Honors per-method `Retry-After` cooldowns. Slack currently distinguishes internal customer-built apps from commercially distributed non-Marketplace apps; the connector still obeys actual rate-limit responses. [Rate limits](https://docs.slack.dev/apis/web-api/rate-limits/), [history limits](https://docs.slack.dev/reference/methods/conversations.history/).
- Groups posts by Purdue-local day. The current group says Today; other groups show their date, with a single Boilermaker Gold line underneath. Labels refresh across local midnight.
- Removes encoded/literal here/channel broadcasts entirely while preserving ordinary words and member mentions. Converts Slack markup into safe React-rendered text, with `*bold*` and `**bold**` spans supported. Code literals stay literal; arbitrary HTML is never executed. Resolves names through a bounded 24-hour in-memory cache when permitted. Converts standard Slack colon shortcodes, aliases and supported skin tones to native Unicode emoji using a local MIT-licensed mapping from Slack's documented [emoji dataset](https://github.com/iamcal/emoji-data); code literals stay literal. Unknown workspace-custom emoji stay readable shortcodes and would need separate authorized custom-media support. No third-party image/CDN request is made. Does not download avatars, attachments, previews, or thread replies.
- Removes cached messages on permanent access/token failures and on workspace mismatch. Temporary outages can retain the last good snapshot for at most fifteen minutes. The browser also clears cached display content after fifteen minutes without a successful API response, or immediately on authorization loss.
- Stores no message bodies on disk and prints no message bodies in logs. Restart clears the in-memory feed. Social and calendar sources remain blank.

## Troubleshooting

| Safe status code / symptom | Action |
| --- | --- |
| Missing `SLACK_BOT_TOKEN` | Install the app and enter its bot token in the private file, then restart. |
| `not_in_channel` / `channel_not_found` | Add the app to announcements and verify the configured channel link/ID. |
| `missing_scope` | Grant the appropriate public/private history scope and reinstall. Names alone can fall back without `users:read`. |
| `workspace_mismatch` | Install in the supplied HIVE workspace and verify the configured URL; do not bypass the pin to accept an unknown token. |
| `invalid_auth` / `token_revoked` / `token_expired` | Replace/reinstall the bot credential privately and restart. |
| `rate_limited` | Wait for cooldown; avoid parallel production instances or manual polling loops. |
| `ok` with no messages | Check whether there are eligible top-level text posts in the configured time window. Attachments-only posts and replies are excluded. |
| Browser shows Unlock | Enter `HIVE_DISPLAY_ACCESS_KEY`, not a Slack credential. Five failed attempts temporarily block further attempts for ten minutes. |

## Social-events activation

The user supplied social-events `C0CAWJHR7L4`, overriding the earlier request to keep it empty. The ID is saved in private configuration and the backend was restarted. Slack's first read returned `not_in_channel`; in that channel run `/invite @Hive` (select the actual app), or add it through channel details → Integrations. The existing backend retried on its normal polling interval and both channels now report `ok`; the invitation is no longer outstanding. For future membership changes, rerun the checker or inspect protected status. No additional token is needed for another public channel with the already-granted history permission. If access reports `missing_scope` instead, review the appropriate channel history scope and reinstall before rechecking.

## Deployment boundary

Local development binds to loopback. Production has an explicit HTTPS origin and protected state mount; see [deployment](deployment.md). The user authorized `HIVE_PUBLIC_DISPLAY=true`, so the configured Slack text is public on the deployed display. When this flag is absent/false, the display-code flow above remains available. A separate protected admin panel is implemented; see [operator guide](admin.md). Keep source credentials outside browsers and `/api/*` outside shared caches. Per-device identities remain later work.
