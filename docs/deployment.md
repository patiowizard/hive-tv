# Portable production deployment

Ten-minute social polling was pushed and deployed on 2026-10-26 from `9c02dc0`. The deployed worker default and successful startup refresh attempt are verified; a full subsequent ten-minute elapsed interval was not observed during rollout. Browser data polling remains every ten seconds and needs no manual reload for content updates.

Deployed on 2026-10-23 after the user's explicit approval of the hostname, NPM route, host 4174 and /mnt/user/appdata/hive-tv state directory. Public display: https://hive.andresmakes.net/display. Protected admin: https://hive.andresmakes.net/admin.

The running image was updated on 2026-10-26 from app commit `9c02dc0` on `feature/social-automation` (ten-minute Instagram/LinkedIn polling). Image: `sha256:06015669aa4d38e9779aaf5f4147e5f1c3e6fcd1dc450f2bec2db92b30244d57`. HIVE-TV is healthy, UID99/GID100 and dockerman-managed. NPM, ports and the Unraid template are unchanged. Live `/display` serves verified frontend `/assets/index-BbaxXXJz.js`; HTTPS health/display/admin return 200 and anonymous admin settings return 401. Startup social refresh completed with clean lifecycle logs. Template, private configuration and player settings SHA256 checks pass unchanged.

Protected consistent state backup: `/mnt/user/appdata/hive-tv-state-backup-20261026-ten-minute-9c02dc0.tgz` (mode600). Previous runtime retained stopped as `HIVE-TV-previous-before-ten-minute-9c02dc0`, image tag `hive-tv:rollback-before-ten-minute-9c02dc0`. Rollback: stop and rename the new HIVE-TV, rename the previous container to HIVE-TV, then start it. Container retention follows the bounded protocol below; state-backup and image retention are separate. The rollback image is the 2026-10-25 runtime `sha256:63c39c1a146b675ad4b3acdfc34d05b23aea56b2231ee46d09317633243071aa`.

Rollout used Unraid's `xmlToCommand` from the unchanged template. The CLI helper requires DockerClient/custom/subnet/CPU initialization; its generated command creates the container, which must then be explicitly started. The 2026-10-26 rollout completed without rollback. Initial helper/start failures during the earlier 2026-10-25 rollout rolled back before its successful retry. The unstarted candidate `HIVE-TV-failed-scroll-cbf893f` was removed during the owner-approved 2026-11-02 cleanup, together with seven superseded rollback containers. Only production and `HIVE-TV-previous-before-ten-minute-9c02dc0` remain. Production was not restarted by this cleanup; its image, appdata, template and existing images/state backups were preserved.

On 2026-10-26, all 126 tests, the production build and XML validation passed before rollout. HTTPS health/display/admin and public display/player APIs return 200; anonymous admin settings return 401. Both social posts and Slack are present. Template, private configuration and player settings hashes match the pre-rollout values. The frontend JS checksum is unchanged. A collaborative browser page opened before deployment retained its document and completed three automatic data polls afterwards without reloading; post QR and artwork images loaded. The physical HIVE laptop was not remotely inspected.

The user confirmed Firefox scrolling was fixed after reduced-motion troubleshooting. For the display profile, `ui.prefersReducedMotion=0` permits automatic movement; reload after changing the preference. The application intentionally respects reduced motion. Physical TV verification of this latest-day change remains an operator check.

The app secret was supplied through hidden local entry; the setup added verified API ID `39304344829209849`, webhook user ID `17841427007360632`, a generated private verify token and the disabled send gate. The adjacent config backup is `/mnt/user/appdata/hive-tv/server.env.bak-20261024235541911-webhook-setup` (mode 600). No secrets were printed or committed. Template and player settings SHA256 values were unchanged through rollout; private configuration and SQLite state are mode 600, UID99/GID100.

All 126 tests and the production build pass. HTTPS health/admin return 200, anonymous Social API returns 401, callback without verification returns 403, the correct local challenge returns its value, signed empty HIVE notifications return 200 and unsigned notifications return 403. The signed empty notification was an operator check, not a real Meta delivery. Account identity and comment-read access pass. The user subsequently reported Meta callback verification completed, and the HIVE account `comments` subscription was saved and verified through the API. App publication/access requirements and actual Meta event delivery testing remain pending. Global delivery is paused, rules count is zero, and the server send gate is false. Startup refresh completed with clean logs. Interactive Unraid GUI editability and physical Windows/TV commissioning remain pending.

Verified: real nonroot Chromium and media/QR tools, both Slack channels, both social sources, initial/restart social refresh, MP4 ranges, public playerAPI, anonymous admin denial, authenticated remote selection/resume, and settings surviving restart. The old laptop social timer was disabled after production refresh succeeded. Actual periodic elapsed-time operation, physical-TV/Windows/overnight behavior and the interactive Unraid GUI still need commissioning. Template, labels and registration are verified; its GUI redirects to a login screen.

Cloudflare's authoritative nameservers and public resolvers 1.1.1.1/8.8.8.8 return the correct A record. The collaborative browser and hostname HTTPS succeeded during rollout, but the user's Firefox later reported Server Not Found. Both configured Purdue DNS servers (128.210.11.57 and 128.210.11.5) still held an earlier NXDOMAIN for A and AAAA, while direct public-IP HTTPS returned 200. One successful lookup did not establish that every active resolver had expired its negative cache. Verify both record types through the user's actual resolvers before declaring a DNS-cache problem resolved. An empty successful AAAA response is expected for this IPv4-only deployment; NXDOMAIN is not.

When a newly created hostname has an earlier NXDOMAIN cached upstream, local cache clearing cannot purge the upstream copy. Its remaining SOA TTL indicates the cache interval. Prefer allowing that bounded interval to expire; do not change the user's global DNS settings or add a false IPv6 address as a workaround. Firefox may also retain its own cached answer and need a reload after DNS recovers. On a home network without NAT loopback, use an approved split-DNS route when required; do not change public DNS to a LAN address.

## Architecture and approved scope

The display laptop loads `https://hive.andresmakes.net/display` and sends the browser picture to the room TV over HDMI. A separate laptop loads `/admin`; both use the same server and persistent settings. Public display mode was explicitly requested and includes the configured Slack feed. Administration uses its own private code.

Approved network path:

```text
hive.andresmakes.net (DNS-only A → 50.90.120.99)
  → existing router 443 → 192.168.1.89:18443
  → existing NginxProxyManager, HTTPS certificate + Force SSL
  → http://192.168.1.89:4174
  → HIVE-TV container :4174
```

The IP was verified on 2026-10-23; verify it again immediately before DNS changes. DNS record: type A, name `hive.andresmakes.net`, content `50.90.120.99`, proxied `false`, TTL 300. Existing router port 80 forwarding supplies HTTP validation and redirects; no new router forward is required. The existing DDNS container does not maintain this record. Establish an approved update mechanism or update it whenever the ISP changes the IP.

NPM should forward the original Host header, disable caching, and provide a valid certificate for this hostname. Do not enable a shared cache for `/api/*`, administration or uploaded display assets. Keep HTTP origin port 4174 private to the LAN; expose only HTTPS through NPM.

Use NPM/DNS-only for this video-serving app. [Cloudflare's Tunnel routing documentation](https://developers.cloudflare.com/tunnel/concepts/routing/) requires a specific paid service for video/large-file delivery on ordinary plans. The existing cloudflared connector is remotely managed; the local documented token is for DNS, not tunnel changes.

## Image and dependencies

The Dockerfile pins the verified official Node 24.22.1 LTS Bookworm image by digest. Build with the lockfile, compile the frontend and prune development dependencies. The final image installs Chromium using the installed Playwright 1.64.0 package, which selects Chromium 156.0.8078.4/revision 1248. It also includes Python 3, FFmpeg/ffprobe and qrencode. yt-dlp2026.10.21 is downloaded from its official release and checked against its fixed SHA256. Updating yt-dlp means reviewing a new official version/checksum and rebuilding; runtime containers do not self-update binaries.

Rollout lifecycle references: [Docker graceful stop](https://docs.docker.com/reference/cli/docker/container/stop/) and [Unraid container management](https://docs.unraid.net/unraid-os/using-unraid-to/run-docker-containers/managing-and-customizing-containers/).

References: [official Node image tag](https://hub.docker.com/_/node), [Playwright Docker guide](https://playwright.dev/docs/docker), [yt-dlp release](https://github.com/yt-dlp/yt-dlp/releases/tag/2026.10.21).

Run from the app checkout on a Docker-capable build host:

```sh
docker build --pull -t hive-tv:production .
```

No Docker daemon is installed on the development laptop. The image was built and runtime-tested on the approved Unraid server. Keep build context free of credentials and state; `.dockerignore` excludes them, and the Dockerfile copies only named application paths.

The image switches permanently to UID 99/GID 100. Tini reaps orphaned browser processes. The Unraid template limits memory to 2 GiB, CPU to 2 and shared memory to 512 MiB. No privileged mode, Docker socket or host filesystem access is needed. Browser sandboxing is not enabled by the existing fetch script: nonroot execution is retained, but do not describe it as a sandboxed browser. If enabling Chromium's sandbox later, explicitly test the required namespace/seccomp configuration against the [Playwright guidance](https://playwright.dev/docs/docker); do not solve browser startup by granting privileged mode or SYS_ADMIN.

## Protected persistent state

Approved bind mount: `/mnt/user/appdata/hive-tv` → `/state/hive-tv`, read/write. Set:

```dotenv
XDG_STATE_HOME=/state
HIVE_TV_STATE_DIR=/state/hive-tv
HIVE_TV_CONFIG=/state/hive-tv/server.env
HIVE_SERVER_HOST=0.0.0.0
HIVE_SERVER_PORT=4174
HIVE_PUBLIC_ORIGIN=https://hive.andresmakes.net
HIVE_PUBLIC_DISPLAY=true
```

Keep Slack credentials, the separate display code and distinct administrator code in `server.env` only. It must be mode600, owned by99:100; protect the parent directory with mode700. Do not embed secrets in the template or image. Configure `HIVE_ADMIN_ACCESS_KEY` before exposing administration. Preserve `ig_token`, `social.json`, `media/`, player settings and uploaded assets beneath the same state directory. The mount must allow atomic token replacement and media cleanup. No source token goes to browsers.

The production runner loads validated configuration, passes the resulting state directory to the social worker, and starts the API plus an immediate refresh. Further attempts run every ten minutes; a running attempt blocks another. A ten-minute timeout bounds hung workers. Worker stdout/stderr are suppressed because upstream request errors may contain sensitive details; only fixed lifecycle messages are logged. A source failure retains its cache according to the fetcher's rules; process exit0 means an attempt finished, not that every upstream source succeeded. SIGTERM stops scheduling and terminates both process groups; an API exit shuts down the worker so Docker's restart policy can recover the full service.

The deployed worker completed its initial refresh and another after restart. The old laptop timer is now disabled to avoid duplicate refresh/token rotation. For future migrations, disable the old worker only after the replacement is verified.

## Unraid installation and rollback

Use `deploy/my-HIVE-TV.xml`; install its reviewed copy at `/boot/config/plugins/dockerMan/templates-user/my-HIVE-TV.xml`. Apply it through Unraid's **Docker → Add Container → User Templates → HIVE-TV**, after building/loading `hive-tv:production` on that server and preparing approved state. Do not replace this with an untracked bare `docker run`. Confirm the container is visible and editable in the Docker GUI; if GUI access is unavailable, report that limitation and have the owner confirm it.

Before modifying existing server configuration, create adjacent timestamped backups as required by the homelab instructions. Before replacing the image, preserve its existing image ID/tag and make a protected timestamped backup of state. Backups contain secrets and require the same restrictive permissions. Preserve images, state and backups during rollout. Superseded stopped containers are retired only after verification under the protocol below. Rollback restores the prior image/template and compatible state; do not overwrite the only backup.

### Required container retention for every deployment

Owner-approved on 2026-11-02: the completed deployment must leave **one running `HIVE-TV` plus at most one stopped rollback container**. Keeping a container for every commit is prohibited. This section supersedes historical instructions to retain all prior containers. A stopped rollback container shares production's appdata; it preserves the prior runtime, not an independent backup of its state.

1. **Inspect before deploying.** Record exact production and rollback names, IDs and image IDs. Confirm cache/Docker are writable and check recent kernel logs for storage errors. If storage is read-only or errors recur, stop deployment and diagnose first. Keep production's existing template, ports, mounts, autostart and Folder View group unless separately authorized.
2. **Preserve compatible state.** Make a protected, consistent state backup with production stopped (or a supported database backup procedure). Preserve the current image and template before replacement. State archives and credentials stay outside git. Container cleanup never deletes these backups or `/mnt/user/appdata/hive-tv`.
3. **Replace through the Unraid template.** Stop and retain the outgoing production container under an identifiable rollback-candidate name, then create the replacement from `my-HIVE-TV.xml` as described above. Keep the existing older rollback until the replacement is verified. A rollout may temporarily have three HIVE-TV containers; never run two against the shared state, and never autostart rollback/candidate containers.
4. **Verify before retiring anything.** Apply the verification checklist below: running/healthy status, clean application lifecycle, HTTP health/display/admin, anonymous admin denial, expected content and persistence. Only after the new production passes may the outgoing production become the sole retained rollback. If it fails, stop the replacement, restore the previous runtime and compatible state, then verify service recovery; retain diagnostic evidence privately before removing the failed candidate.
5. **Complete cleanup in the same deployment.** List exact superseded HIVE-TV container IDs and confirm they are `exited` or `created`. Under this owner's standing authorization, remove only those obsolete stopped HIVE-TV containers with plain `docker rm <exact-id> ...`. Keep the newly verified production and its immediate known-good predecessor. Do not use force removal, volume removal, wildcard deletion or any Docker prune command. Do not remove unrelated containers, images, appdata, state archives or Unraid templates. If verification or cleanup fails, report the deployment as incomplete with its remaining inventory.
6. **Check the final inventory.** Run `docker ps -a --filter name=HIVE-TV` and inspect names, states and image IDs. Require exactly one running production and zero or one stopped rollback, with no failed candidates left. Recheck production health and verify the retained template, autostart and group registration still describe production. Report the kept/removed names and update this guide's current rollback record. Do not call the rollout finished with extra historical containers.
7. **Keep backup selection separate.** Appdata Backup should back up the shared HIVE state once, through production, rather than once per historical runtime. Inspect its current selection before proposing changes; editing backup configuration or rotating state archives/images requires its own scoped authorization. This protocol authorizes only the bounded stopped-container cleanup above, not broader storage deletion or configuration changes.

The 2026-11-02 cleanup left `HIVE-TV` (image `06015669aa4d`) and stopped rollback `HIVE-TV-previous-before-ten-minute-9c02dc0` (image `63c39c1a146b`). HTTP `/healthz` returned 200 after removal. This cleanup addresses container accumulation; it does not establish or repair the cause of the separate cache filesystem incident.

NPM maintenance examples live in the sibling homelab workspace's `cloud-storage/prepare-npm.mjs` and `cloud-storage/enable-https.mjs`. They contain another service's hostname/port/host ID and must be adapted. Always run NPM maintenance with `docker exec -u app`; running as root can produce unreadable certificates/configs. Discover a proxy host by its exact domain and refuse conflicting existing configuration before creating/updating it.

## Verification before handoff

Run the application tests/build plus `node --test deploy/production.test.mjs` and `xmllint --noout deploy/my-HIVE-TV.xml`. Then on the approved Docker host, build the image and confirm Node, Playwright's actual browser, ffprobe, qrencode and yt-dlp work as UID 99. Verify `/healthz`, the public `/display`, protected `/admin` and writes, image upload/playback and per-slide timing changes from the separate admin browser. Verify startup refresh and a later ten-minute refresh, cached content after an upstream failure, container restart recovery and persistent uploads/settings. Check HTTPS, response cache headers, video ranges and live Slack status without printing tokens/messages. Verify the physical TV, HDMI, browser startup and QR readability separately.

## Domain migration and a future HIVE website

This section is the maintained migration inventory for the running installation. Update it whenever a feature adds a hostname, callback, runtime dependency, credential, persistent file, scheduled job or host-specific operation. The future official HIVE hostname, hosting provider, deployment method and owning team are not selected here; record their approved values before cutover. Do not assume Purdue will provide Unraid, SSH, persistent disk or a background worker.

### Change inventory

Latest-day Slack scrolling runs entirely in the display browser. It adds no hostname, credentials, persisted settings or worker; carry the frontend build to the new server.

| Area | Current installation | Required action on the official HIVE domain/server |
| --- | --- | --- |
| Public origin | `HIVE_PUBLIC_ORIGIN=https://hive.andresmakes.net` | Set the approved HTTPS origin on the new server. Restart/redeploy; this value controls Host/Origin checks, secure cookies and generated callback diagnostics. A different origin requires a new admin sign-in. |
| DNS and HTTPS | DNS-only A for `hive.andresmakes.net`, existing NPM host 6/certificate 6, LAN backend `192.168.1.89:4174` | Configure the official domain's approved DNS/proxy and certificate on the new platform. Verify A/AAAA and actual campus resolvers. Old host IDs, public IP and certificate are specific to the homelab. Do not copy them as production defaults. |
| Container/hosting configuration | Unraid `my-HIVE-TV.xml`, `HIVE-TV`, port 4174, UID99/GID100, Media Frontend/autostart | Translate Dockerfile/runtime, health checks, resource limits, startup/restart policy and filesystem ownership to the target platform. If retaining Unraid, update its template WebUI and public-origin value. Do not assume the target exposes port 4174 publicly. |
| App routing | `/display`, `/admin`, `/admin/av`, `/admin/social`, `/api/*` | Route these to the Node app, including the webhook. Do not let the surrounding website's catch-all serve HTML for API requests. Keep admin cookies and same-origin writes functional. |
| Assets | Root-relative `/assets/*`, `/fonts/*`, supplied public artwork, `/api/media/*`, `/api/uploads/*` | Route assets to the same app or coordinate and test a Vite base-path change. A `/display`-only proxy is insufficient. Inventory the official site's own `/admin`, `/api`, `/assets` and `/fonts` collisions before choosing a subpath; configure all frontend URLs, cookie paths and webhook routes together if relocating them. |
| Meta comment callback | `https://hive.andresmakes.net/api/webhooks/instagram` in the existing HIVE Social Feed app | Update **Instagram → Configure webhooks → Callback URL** to the official origin plus `/api/webhooks/instagram`. Verify and save against the new server using its matching private verify token. Update Meta directly; do not rely on a redirect from the old callback. Test both the GET handshake and a real Meta-signed comment delivery. |
| Meta subscriptions and access | HIVE account subscription to `comments`; other fields are outside this implementation | Preserve the same app/account and `comments` subscription. Re-read `/subscribed_apps` after cutover and restore only if missing. Confirm the app-level callback fields, publication state and required access/business verification. A domain change does not itself complete App Review or demonstrate ordinary-account delivery. |
| Other Meta URLs | 2026-10-26 live audit: privacy-policy and deletion-instructions URL fields are empty; Business Login/OAuth settings remain uninventoried | Before moving, inspect **App settings → Basic**, Instagram Business Login and any Facebook Login configuration for App Domains, website URL, valid OAuth redirect URIs, deauthorization callback, privacy-policy URL, data-deletion URL and review instructions. Replace every configured old-domain URL and test the corresponding flow. This app currently has no implemented OAuth callback/deauthorization/deletion web endpoint; do not register a fabricated route. |
| Credentials and account IDs | Private `server.env`, `ig_token`; API account ID `39304344829209849`, webhook user ID `17841427007360632` | Transfer privately to the target secret store or protected writable state directory. Retain both verified identifiers for the same account, the existing Meta app secret, verify token, Slack credentials, and separate display/admin keys. Account/app IDs and tokens do not change solely because the hostname changes. Slack workspace/channel IDs and the configured Instagram/LinkedIn source accounts also remain tied to their services rather than the temporary website domain. Rotation or app/business ownership changes require a separate verified credential/authorization migration. |
| Persistent state | Host `/mnt/user/appdata/hive-tv` mounted at `/state/hive-tv`; `HIVE_TV_STATE_DIR`, `HIVE_TV_CONFIG`, `XDG_STATE_HOME` | Set approved new persistent paths and mounts. Keep state outside ephemeral image/serverless filesystems, writable by the runtime and preserved on deploy, with SQLite-compatible locking/journaling and atomic file replacement. Protect private files with mode 600 and their parent with mode 700 or equivalent controls. |
| Files to transfer | `server.env`, `ig_token`, `automations.sqlite`, `player.json`, `uploads/`, `social.json`, `media/` and any intentionally retained private helper tools | Move a consistent protected backup. The automation database contains rules, pause state, event/action history and deduplication tombstones; never start with a blank database over an active installation. Preserve player settings/holds and uploads. Cached social files can refresh but keep them together for immediate TV continuity. |
| Workers and dependencies | One Node API/automation worker and one media/token-refresh owner scheduled every ten minutes in `scripts/production.mjs`; Slack polling in the API | Reproduce the persistent runtime with the documented Node version, SQLite support, Chromium/Playwright, Python, FFmpeg, qrencode and yt-dlp, outbound access and timezone. Disable the old processes before the new ones can send or refresh tokens. Do not deploy this design as stateless request-only functions without implementing a durable queue/store and scheduler replacement first. |
| Public/private boundary | Public display includes Slack by explicit current authorization; admin and Social state remain private | Have the official server owner acknowledge this existing public-display policy. Keep `HIVE_PUBLIC_DISPLAY` intentional, preserve separate admin authorization and prohibit shared caching of API/admin responses. Ensure WAF/CDN rules accept signed Meta POSTs without browser login or a JS challenge. Keep request bodies intact for HMAC verification and prevent private tokens/callback verification queries entering retained access logs. |
| Laptop/TV entry points | `/display` in the Windows browser profile/startup configuration; admin bookmarks, operator links and optional `/display?awake=1` | Update the TV launch URL, browser shortcuts/kiosk task, admin bookmarks and any published operator instructions. Verify automatic playback, wake-lock status and preserved schedule on the physical TV after changing origin. |
| Saved links and QR artwork | Rule `link`/message text, uploaded event artwork and QR destinations may contain absolute URLs | Review saved automation copy/links, website links and printed/uploaded QR artwork for the old hostname. Relative app URLs follow the new origin; text and flattened artwork do not rewrite themselves. Approve updated public copy/artwork before replacing it. |
| Candidate credential used during access testing | `ig_token_candidate` and any adjacent backups beneath the private state directory, produced by `scripts/check-instagram-candidate.py` | This is not the production token and no worker reads it. Do not promote or migrate it as active credentials by accident. Assess whether a candidate is still valid/needed; handle any transfer or owner-approved retirement as a separate private credential operation. The checker also uses `tommypurdue`/`HIVE-TV` and must be adapted or retired at cutover. |
| Operator helpers | `scripts/save-instagram-secret.py` and `scripts/copy-instagram-verify-token.py` use SSH alias `tommypurdue`, container `HIVE-TV`, `/state/hive-tv/` assumptions and local Wayland `wl-copy` | Adapt these helpers to the approved new host/container/path, or replace them with the target's private secret-entry workflow. Do not run the existing helpers after cutover and accidentally update the homelab. Also retire the old laptop service/timer copies if no longer used. |
| Documentation and operations | App README, deployment/operation guides, Windows guide, project handoff and Unraid template contain the temporary domain | Update current operational links and supported commands in the same migration. Keep dated rollout evidence labeled historical. Establish institutional repo/deployment access, backup owner, credential owner, DNS/certificate renewal ownership and incident handoff rather than depending on Andres's laptop/SSH alias. |

### Safe cutover sequence

1. Record the approved official origin, server, route layout, state/secret locations and operators. Inventory existing Meta configuration and all URLs before changing anything. Back up DNS/proxy configuration and the private state with restricted access.
2. Pause Social delivery and set the server send gate false. Stop the old API and media/token-refresh processes for the final consistent copy; in-flight sends require reconciliation. Do not run old and new automation workers or token refreshers simultaneously.
3. Transfer protected state, credentials and the reviewed build; configure the new origin/routes/runtime. Start only the new instance, with delivery paused and the send gate false. Preserve the existing verify token for a straightforward callback change; if rotating it, coordinate the private change on both sides.
4. Verify the new HTTPS host, assets, public display policy, admin login/Origin protections, restored schedule/uploads, API errors and cache headers. Confirm both account identifiers and comment reads. Check worker and token-refresh ownership. Do not send DMs to prove a server is healthy.
5. Change the Meta callback to the new URL, complete Verify and save, and check account/app field subscriptions. Update any configured login/policy/deletion URLs and run their implemented flows. Test a genuine comment webhook while delivery remains disabled; an operator-signed payload alone is insufficient. Preserve Meta's signed raw body through the new proxy.
6. Update the TV laptop/startup and operator URLs, check physical playback, and review absolute links in saved rule copy/QR artwork. Enable approved rule delivery only after explicit launch authorization and verified eligibility; changing domains is not authorization to resume.
7. Keep the old installation stopped with rollback backups retained until cutover is accepted. DNS/certificate and old-host retirement need their own approved changes; do not delete them during migration.

### Rollback

Pause/stop the new dispatcher and media refresher first. Restore the old callback/origin/routing and compatible state only after reconciling actions accepted since the final copy. Restoring an older automation database can erase deduplication evidence and resend messages; preserve the newest event/action records or reconcile them explicitly before resuming. Start exactly one API/worker/token-refresh owner, initially with delivery disabled. Confirm the old callback handshake and actual signed delivery again. Never reactivate two installations as a rollback shortcut.

## Rollout backups and maintenance

The Cloudflare pre-change record snapshot is on the laptop under `~/.local/state/t0mmy/cloudflare-backups/andresmakes.net-20261024-023922.json`. NPM's SQLite backup was made with its backup interface at `/config/database.sqlite.bak-20261024-023953-hive-tv` before host creation. Unraid autostart and Folder View registration have adjacent `.bak-20261024-024233-hive-tv` backups. These files stay on their owning systems, outside the application repository.

`hive.andresmakes.net` is an A record, not an alias of another service. The existing DDNS container does not update it. If the ISP changes50.90.120.99, update this record through the scoped DNS helper/Cloudflare before the site will be reachable again. A dedicated updater is future infrastructure work; no other domain's DDNS behavior was altered in this rollout.
