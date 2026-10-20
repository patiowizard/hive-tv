# Slack setup for the HIVE TV

Researched 2026-10-20 using official Slack documentation. Status: setup guide only; the local skeleton contains empty placeholders for `#announcements` and `#social-events`. No Slack app or live connection has been created.

## Access to request

Ask a workspace owner/app manager to approve a **custom internal app with a bot**, installed only in the intended HIVE workspace. The bot should be invited only to the two selected channels. The display reads Slack; it does not post replies or modify source messages.

| Required capability | Scope or subscription | When needed |
| --- | --- | --- |
| Public-channel history | Bot scope `channels:history` | If either selected channel is public. |
| Public-channel new/changed/deleted messages | Bot event `message.channels` | With the public history scope. [Public-channel event](https://docs.slack.dev/reference/events/message.channels/). |
| Private-channel history | Bot scope `groups:history` | Only if a selected channel is private and its contents are approved for room display. |
| Private-channel messages | Bot event `message.groups` | With the private history scope and explicit membership. [Private-channel event](https://docs.slack.dev/reference/events/message.groups/). |
| Outbound Socket Mode connection | **App-level** token scope `connections:write` | Required for Socket Mode; this is not a bot message-writing scope. [Socket connection scope](https://docs.slack.dev/reference/scopes/connections.write/). |
| Readable author/mention names | Bot scope `users:read` | Optional if resolving user IDs through `users.info`; does not require `users:read.email`. [User-read scope](https://docs.slack.dev/reference/scopes/users.read/). |
| Channel lookup/metadata | Bot `channels:read`, or `groups:read` for private metadata | Optional; stable IDs can be configured manually instead. [Public metadata scope](https://docs.slack.dev/reference/scopes/channels.read/). |

Do not add `chat:write`, incoming webhooks, DMs, private-message scopes, channel-management permissions, or user tokens for this use case. App membership plus the backend's explicit channel-ID allowlist must both be enforced; OAuth scopes alone do not identify the intended pair of channels.

## Create and configure the app later

1. In [Slack app management](https://api.slack.com/apps), create an app for the selected workspace, provisionally named `HIVE TV Display`. Record its app ID and an accountable owner.
2. Enable **Socket Mode**. This uses an outbound WebSocket from the future backend and avoids a public Slack event webhook URL. Create an app-level `xapp-…` token with only `connections:write`. [Socket Mode setup](https://docs.slack.dev/apis/events-api/using-socket-mode/).
3. Add the minimum bot scopes from the table and the corresponding **bot event subscriptions**. Enable event subscriptions. Request installation/approval under the workspace's actual policy and obtain the `xoxb-…` bot token. Reinstall when permission changes require renewed authorization.
4. Invite the bot to `#announcements` and `#social-events`. Capture each channel's exact ID from Slack's channel details/copy-link workflow, and record the workspace/team ID. Use IDs rather than channel-name matching; deliberately update the allowlist if a migration changes an ID.
5. Implement a backend connector, preferably using Slack's JavaScript Bolt/SDK Socket Mode support. Store tokens only in backend secrets. These are future setup steps: the frontend-only skeleton cannot safely use these tokens. [Socket Mode SDK guidance](https://docs.slack.dev/apis/events-api/using-socket-mode/).
6. Verify the bot can read only the allowed display channels through the connector. Do not test by exporting unrelated workspace history. Confirm the channels' owners permit their messages on a room TV.

## Proposed connector behavior

- **Startup:** fetch a bounded recent history from each allowlisted channel, suggested last seven days. Bot history access is limited to conversations the bot belongs to. Follow pagination and use time boundaries; do not treat a partial page as a complete channel snapshot. [History API](https://docs.slack.dev/reference/methods/conversations.history/).
- **New events:** acknowledge each Socket Mode envelope promptly, then queue processing. Socket acknowledgments use `envelope_id`. Reconnect when Slack refreshes the socket. [Socket acknowledgment and reconnect behavior](https://docs.slack.dev/apis/events-api/using-socket-mode/).
- **Duplicates:** deduplicate Events API payloads by `event_id`; key stored messages by workspace, channel ID, and message timestamp. Keep timestamps as strings to avoid precision loss. The event pipeline must be idempotent. [Events API event wrapper](https://docs.slack.dev/apis/events-api/).
- **Edits:** upsert the replacement object using `event.message.ts`, rather than the edit event's own timestamp. [Edited messages](https://docs.slack.dev/reference/events/message/message_changed/).
- **Deletions:** remove the message identified by channel and `deleted_ts` from the stored snapshot and browser display, including cached copies. [Deleted messages](https://docs.slack.dev/reference/events/message/message_deleted/).
- **Recovery:** after an outage, backfill new messages and reconcile the full bounded display window, including older visible items, because replaying only timestamps after the cursor can miss edits/deletions to earlier messages. Apply a completed window snapshot atomically; never delete entries merely because a rate-limited or failed page was absent.
- **Limits:** honor API rate-limit responses and `Retry-After`; use backoff. Confirm the rate tier for this actual internal installation when connecting rather than hardcoding limits from older commercial-app announcements. [Slack rate limits](https://docs.slack.dev/apis/web-api/rate-limits/).
- **TV data:** initial proposal is top-level text messages only, newest first, with display names and local times. Exclude thread replies, attachments, arbitrary HTML, and rich external previews. Escape text, use a controlled formatting subset, and make broadcast mentions plain text. Nothing should execute or notify anyone from the display.

The backend should provide only sanitized display data behind the future display's authentication. A public hostname must not make Slack messages anonymously downloadable. Proposed behavior: show connection/last-sync status; after 15 minutes disconnected, replace cards with an unavailable state. These are implementation targets, not existing skeleton features.

## Values needed later

- Workspace URL and team ID, app ID, app owner, and installation approver.
- Stable IDs for `#announcements` and `#social-events`, public/private status, and room-display approval.
- Backend-secret references for `SLACK_BOT_TOKEN` and `SLACK_APP_TOKEN`; never paste their values into public configuration or GitHub issues.
- Approved bot scopes/event subscriptions, retention window, and whether author names should be resolved.
- A decision on attachments/threads and a display-only moderation/hide control, if desired.

Socket Mode does not require a signing secret for its pre-authenticated socket events. If switching to an HTTP event endpoint later, implement Slack's HTTP signature verification and add the signing secret to backend configuration at that time. [Socket Mode validation distinction](https://docs.slack.dev/apis/events-api/using-socket-mode/).

## Connection acceptance check

After the connector exists, have an authorized person post, edit, and delete a test message in each channel. Confirm readable names, no duplicate cards after retries, no unrelated-channel content, and removal of deleted cards. Disconnect/reconnect the backend and verify missed updates reconcile correctly. Validate a revoked token shows a connection error without breaking other slides. Do not call the feed live until these checks pass.
