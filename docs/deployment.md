# Portable production deployment

Deployed on 2026-10-23 after the user's explicit approval of the hostname, NPM route, host 4174 and /mnt/user/appdata/hive-tv state directory. Public display: https://hive.andresmakes.net/display. Protected admin: https://hive.andresmakes.net/admin.

The running image was updated on 2026-10-24 from app commit `74455ab` on `feature/social-automation` (verified API/webhook account identifiers and private webhook setup). Its local image ID is `sha256:1845a2bdd17fdc88d38f83e2860348323e17b21466a0565f323b2d14a7845c3d`. HIVE-TV is healthy, UID 99/GID 100 and dockerman-managed. NPM, ports and the Unraid template are unchanged.

Protected state backup: `/mnt/user/appdata/hive-tv-state-backup-20261024-webhook-74455ab.tgz` (mode 600). Previous runtime is retained as stopped `HIVE-TV-previous-before-webhook-74455ab`, with image tag `hive-tv:rollback-before-webhook-74455ab`. Rollback: stop and rename the new HIVE-TV, rename that previous container to HIVE-TV, then start it. Do not delete the new container or the state backup.

The app secret was supplied through hidden local entry; the setup added verified API ID `39304344829209849`, webhook user ID `17841427007360632`, a generated private verify token and the disabled send gate. The adjacent config backup is `/mnt/user/appdata/hive-tv/server.env.bak-20261024235541911-webhook-setup` (mode 600). No secrets were printed or committed. Template and player settings SHA256 values were unchanged through rollout; private configuration and SQLite state are mode 600, UID99/GID100.

All 126 tests and the production build pass. HTTPS health/admin return 200, anonymous Social API returns 401, callback without verification returns 403, the correct local challenge returns its value, signed empty HIVE notifications return 200 and unsigned notifications return 403. The signed empty notification was an operator check, not a real Meta delivery. Account identity and comment-read access pass. Subscription is still missing; Meta callback verification, app publication/access requirements and actual delivery testing remain pending. Global delivery is paused, rules count is zero, and the server send gate is false. Startup refresh completed with clean logs. Interactive Unraid GUI editability and physical Windows/TV commissioning remain pending.

Verified: real nonroot Chromium and media/QR tools, both Slack channels, both social sources, initial/restart social refresh, MP4 ranges, public playerAPI, anonymous admin denial, authenticated remote selection/resume, and settings surviving restart. The old laptop social timer was disabled after production refresh succeeded. Actual hourly elapsed-time operation, physical-TV/Windows/overnight behavior and the interactive Unraid GUI still need commissioning. Template, labels and registration are verified; its GUI redirects to a login screen.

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

The production runner loads validated configuration, passes the resulting state directory to the social worker, and starts the API plus an immediate refresh. Further attempts run every hour; a running attempt blocks another. A ten-minute timeout bounds hung workers. Worker stdout/stderr are suppressed because upstream request errors may contain sensitive details; only fixed lifecycle messages are logged. A source failure retains its cache according to the fetcher's rules; process exit0 means an attempt finished, not that every upstream source succeeded. SIGTERM stops scheduling and terminates both process groups; an API exit shuts down the worker so Docker's restart policy can recover the full service.

The deployed worker completed its initial refresh and another after restart. The old laptop timer is now disabled to avoid duplicate refresh/token rotation. For future migrations, disable the old worker only after the replacement is verified.

## Unraid installation and rollback

Use `deploy/my-HIVE-TV.xml`; install its reviewed copy at `/boot/config/plugins/dockerMan/templates-user/my-HIVE-TV.xml`. Apply it through Unraid's **Docker → Add Container → User Templates → HIVE-TV**, after building/loading `hive-tv:production` on that server and preparing approved state. Do not replace this with an untracked bare `docker run`. Confirm the container is visible and editable in the Docker GUI; if GUI access is unavailable, report that limitation and have the owner confirm it.

Before modifying existing server configuration, create adjacent timestamped backups as required by the homelab instructions. Before replacing the image, preserve its existing image ID/tag and make a protected timestamped backup of state. Backups contain secrets and require the same restrictive permissions. Do not delete existing images, state or backups during rollout. Rollback restores the prior image/template and compatible state; do not overwrite the only backup.

NPM maintenance examples live in the sibling homelab workspace's `cloud-storage/prepare-npm.mjs` and `cloud-storage/enable-https.mjs`. They contain another service's hostname/port/host ID and must be adapted. Always run NPM maintenance with `docker exec -u app`; running as root can produce unreadable certificates/configs. Discover a proxy host by its exact domain and refuse conflicting existing configuration before creating/updating it.

## Verification before handoff

Run the application tests/build plus `node --test deploy/production.test.mjs` and `xmllint --noout deploy/my-HIVE-TV.xml`. Then on the approved Docker host, build the image and confirm Node, Playwright's actual browser, ffprobe, qrencode and yt-dlp work as UID 99. Verify `/healthz`, the public `/display`, protected `/admin` and writes, image upload/playback and per-slide timing changes from the separate admin browser. Verify startup refresh and a later hourly refresh, cached content after an upstream failure, container restart recovery and persistent uploads/settings. Check HTTPS, response cache headers, video ranges and live Slack status without printing tokens/messages. Verify the physical TV, HDMI, browser startup and QR readability separately.

## Domain migration and a future HIVE website

Change `HIVE_PUBLIC_ORIGIN` and the template's WebUI alongside new DNS, NPM host and certificate. Keep existing state; do not rebuild application code merely to change a hostname. Browser cookies are host-specific, so administrators must unlock at the new origin.

For a website on the same origin, reserve `/display`, `/admin`, `/api/*` and app-generated asset routes. Current Vite assets use root-relative `/assets/*`; forwarding only `/display` will break the app. Either forward the complete required route set, keeping website asset names separate, or implement/test an explicit Vite base-path change before prefix mounting. The HIVE website owns surrounding navigation; this app owns display/admin behavior and its state.


## Rollout backups and maintenance

The Cloudflare pre-change record snapshot is on the laptop under `~/.local/state/t0mmy/cloudflare-backups/andresmakes.net-20261024-023922.json`. NPM's SQLite backup was made with its backup interface at `/config/database.sqlite.bak-20261024-023953-hive-tv` before host creation. Unraid autostart and Folder View registration have adjacent `.bak-20261024-024233-hive-tv` backups. These files stay on their owning systems, outside the application repository.

`hive.andresmakes.net` is an A record, not an alias of another service. The existing DDNS container does not update it. If the ISP changes50.90.120.99, update this record through the scoped DNS helper/Cloudflare before the site will be reachable again. A dedicated updater is future infrastructure work; no other domain's DDNS behavior was altered in this rollout.
