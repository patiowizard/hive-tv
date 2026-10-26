# HIVE TV architecture

The shared admin shell routes `/admin/av` and `/admin/social` independently of player availability. `server/social/` adds durable SQLite comment ingress/outbox and a serial worker in the API process. Automation state is private and distinct from public TV social caches. The existing media script remains the sole token-refresh owner. See [automation architecture and operation](social-automation.md).

The display laptop opens `/display`, sending one browser picture through HDMI to the TVs. Another laptop opens authenticated `/admin`. The server stores the common schedule and control state; both browsers read it. Neither laptop needs to host the app. The calendar remains outside v1.

## Runtime and ownership

The production container serves compiled React assets and the Node API on port 4174. `scripts/production.mjs` supervises that API and a non-overlapping initial/ten-minute social refresh. Slack polling runs in the API about once per minute; the display reads its snapshot every ten seconds. `src/display/` owns TV presentation, `src/admin/` owns the panel and `src/data/settings.ts` defines their shared contract.

`/api/player` returns durable settings plus server time. Browsers poll every two seconds and correct their clock using response timing. Playback is computed from a timestamp, variable durations and an ordered enabled playlist. Manual show holds a chosen slide/platform; resume starts at that slide and continues. Settings changes restart automatic rotation. A reload/restart retains the common anchor. Schedule polls do not restart videos, captions or carousels when the revision is unchanged.

## Visibility and roles

This installation explicitly uses public display mode. Anyone reaching `/display` or the display APIs can see the configured Slack content and display media. The default configuration retains the earlier protected-display option; production enables public visibility with `HIVE_PUBLIC_DISPLAY=true` at the user's request.

Administration always requires its own `HIVE_ADMIN_ACCESS_KEY` and realm-specific signed HttpOnly cookie. A display session cannot authorize writes. Admin sessions last thirty days, have SameSite Strict, use Secure with a configured HTTPS origin, and are invalidated by key rotation. All mutations enforce same-origin requests, bounded bodies and separate login rate limiting. Credentials never enter frontend variables or responses.

The HTTP shell/static files are public. Static serving is limited to compiled dist files. JSON uses no-store; media is private-cacheable and uploaded artwork no-store, keeping private-mode responses outside shared CDN caches. Host validation uses the configured public origin and local development ports. [API details](admin-api.md).

## Persistence and images

`HIVE_TV_STATE_DIR` holds `player.json`, `uploads/`, social cache/media and protected source credentials. Settings and images are written through atomic rename; settings revisions reject competing saves. The store serializes writes and supports one process. Invalid stored state fails without overwriting it with defaults. Back up settings and referenced uploads together. Removed/replaced images are retained until deliberate maintenance so active clients are not broken.

Uploads accept bounded PNG/JPEG/still WebP rasters, inspect dimensions and reject arbitrary paths/SVG. Images are shown whole on black. Each slide's duration includes the final one-second fade. The native stage is3840×2160. Admin code is loaded separately; the ordinary display has no controls. Legacy local preview is separate from the remotely controlled schedule.

## Sources

Slack verifies a fixed bot/workspace and channel allowlist before reading top-level text. Successful reads replace snapshots; permanent permission failures purge them and temporary outages retain them for at most fifteen minutes. Browser authorization loss clears content; extended network failure also clears stale source data. No Slack messages are persisted. [Slack contract](slack.md).

Instagram/LinkedIn refresh every ten minutes in the production container with protected source credentials, cached media and matching QR artwork. Instagram carousels/captions and LinkedIn non-video scrolling use the configured slide budget. Failures retain complete prior content according to source rules. [Social operation](social.md).

## Deployment and migration

The approved route is DNS-only `hive.andresmakes.net` → existing NginxProxyManager HTTPS → HIVE-TV on LAN port 4174. The nonroot container and editable Unraid template mount `/mnt/user/appdata/hive-tv` at `/state/hive-tv`. No new router forwarding is needed. Live rollout evidence and remaining DNS-IP maintenance are recorded in [deployment](deployment.md).

`HIVE_PUBLIC_ORIGIN` owns the hostname. Preserve state while changing it, DNS and the proxy/certificate. On HIVE's future website, route `/display`, `/admin`, `/api/*` and the app's asset paths together, or implement/test a coordinated base-path change. Host-specific admin cookies require a new sign-in. See [app agent instructions](../AGENTS.md) and [operator guide](admin.md).

The parent creative workspace owns HIVE brand rules and original artwork. This independent GitHub checkout owns application code, deployment and its portable guides. Physical-TV startup, HDMI, viewing distance and overnight recovery need commissioning; browser QA does not establish them.
