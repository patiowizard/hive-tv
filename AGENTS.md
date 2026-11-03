# HIVE TV application

Read the parent HIVE workspace's `AGENTS.md` and `brand/BRAND.md` for brand work. This independent app owns its server, frontend, production package and portable integration guides. Generated media and credentials remain outside git.

The display laptop opens `/display` in a persistent browser and sends its picture to the room TV over HDMI. A separate admin laptop opens `/admin`. Both use the same remote server; changing settings on the admin laptop changes what the display laptop receives. The TV is not the server, and the administrator does not need to be connected to its HDMI cable.

`HIVE_PUBLIC_DISPLAY=true` is explicitly user-authorized: anyone who can open the display can see its configured Slack content and public social posts. `/admin` and write APIs require a separate `HIVE_ADMIN_ACCESS_KEY`, distinct from the display key and all source credentials. Never place keys in URLs, frontend variables, templates, screenshots or logs.

Player settings, per-slide durations, uploaded image metadata/files, cached social data/media and protected credentials live beneath `HIVE_TV_STATE_DIR` (default `${XDG_STATE_HOME}/hive-tv`). Keep the state writable by the nonroot runtime user and preserve it across image/container replacements. Slack messages remain in-memory only. Runtime source polling belongs to the deployed server/container; a laptop timer is not production infrastructure.

`HIVE_PUBLIC_ORIGIN` owns the public HTTPS origin. Domain migration changes this deployment value, DNS and the reverse proxy; do not hardcode production hostnames in application code. The Unraid template contains a proposed starting hostname, not application behavior. Keep API responses and administration out of shared caches.

For later integration into HIVE's full website, reserve `/display`, `/admin`, `/api/*` and the generated assets. Vite currently emits root-relative `/assets/*` references: forwarding only `/display` to the app will break loading. Route its assets as well or implement and verify an explicit Vite base path before mounting beneath a website prefix.

See `docs/deployment.md` and `deploy/my-HIVE-TV.xml` for packaging and proposed host configuration. Infrastructure changes follow `/home/patio/Projects/t0mmy/AGENTS.md`, including exact route/port/storage approval, backups, editable Unraid templates and verification. Never publish, alter DNS or mutate the remote server merely because packaging exists.

Every deployment must complete the [container retention protocol](docs/deployment.md#required-container-retention-for-every-deployment), including its final inventory and cleanup checks, before handoff.

Instagram automation is owned by `server/social/`, `src/admin/SocialPanel.tsx` (status/validation helpers in `src/admin/social-status.ts`; matching and message text shared with the server in `src/lib/automation.ts`) and [docs/social-automation.md](docs/social-automation.md). Its private SQLite state and comment/message data never enter public display APIs or TV caches. Keep the existing media worker as the sole Instagram token-refresh owner. The shared AV/Social shell authenticates independently of player settings; preserve unsaved drafts when switching sections. Automation delivery defaults off at both the server gate and global pause. Implementation does not authorize live sends or deployment.

Unified Login OAuth and its protected business-integration credential are owned by `server/social/unified.ts`. Keep the separate `instagram-unified.json` token out of the legacy media refresher: Unified Login uses Facebook Graph and explicit assigned Instagram IDs, while `/me` represents its system user. Use the parent Meta app secret for the separate Unified webhook. Reconnecting requires delivery paused and the server send gate false. Keep authorization-code callback queries out of proxy access logs; see the migration inventory before deploying.

For every subsequent feature/setup change, maintain the migration inventory in [docs/deployment.md → Domain migration and a future HIVE website](docs/deployment.md#domain-migration-and-a-future-hive-website): record anything tied to the temporary hostname, homelab server, callbacks, credential/state location, workers or operator tools that must change when HIVE adopts its official domain and website server. That section owns migration details; other guides link to it.
