# Portable production deployment

Production packaging is prepared; **this guide does not mean the server or DNS has been deployed**. The proposed hostname, host port and state location below require the user's exact approval under the homelab instructions before remote changes.

## Architecture and approved scope

The display laptop loads `https://hive.andresmakes.net/display` and sends the browser picture to the room TV over HDMI. A separate laptop loads `/admin`; both use the same server and persistent settings. Public display mode was explicitly requested and includes the configured Slack feed. Administration uses its own private code.

Proposed network path:

```text
hive.andresmakes.net (DNS-only A → 50.90.120.99)
  → existing router 443 → 192.168.1.89:18443
  → existing NginxProxyManager, HTTPS certificate + Force SSL
  → http://192.168.1.89:4174
  → HIVE-TV container :4174
```

The IP was verified on 2026-10-23; verify it again immediately before DNS changes. DNS proposal: type A, name `hive.andresmakes.net`, content `50.90.120.99`, proxied `false`, TTL 300. Existing router port80 forwarding supplies HTTP validation and redirects; no new router forward is required. The existing DDNS container does not maintain this record. Establish an approved update mechanism or update it whenever the ISP changes the IP.

NPM should forward the original Host header, disable caching, and provide a valid certificate for this hostname. Do not enable a shared cache for `/api/*`, administration or uploaded display assets. Keep HTTP origin port4174 private to the LAN; expose only HTTPS through NPM.

Use NPM/DNS-only for this video-serving app. [Cloudflare's Tunnel routing documentation](https://developers.cloudflare.com/tunnel/concepts/routing/) requires a specific paid service for video/large-file delivery on ordinary plans. The existing cloudflared connector is remotely managed; the local documented token is for DNS, not tunnel changes.

## Image and dependencies

The Dockerfile pins the verified official Node24.22.1 LTS Bookworm image by digest. Build with the lockfile, compile the frontend and prune development dependencies. The final image installs Chromium using the installed Playwright1.64.0 package, which selects Chromium156.0.8078.4/revision1248. It also includes Python3, FFmpeg/ffprobe and qrencode. yt-dlp2026.10.21 is downloaded from its official release and checked against its fixed SHA256. Updating yt-dlp means reviewing a new official version/checksum and rebuilding; runtime containers do not self-update binaries.

References: [official Node image tag](https://hub.docker.com/_/node), [Playwright Docker guide](https://playwright.dev/docs/docker), [yt-dlp release](https://github.com/yt-dlp/yt-dlp/releases/tag/2026.10.21).

Run from the app checkout on a Docker-capable build host:

```sh
docker build --pull -t hive-tv:production .
```

No Docker daemon is installed on the development laptop as of this audit. Full container build/runtime validation therefore remains pending; run it on the approved server or another Docker-capable machine. Keep build context free of credentials and state; `.dockerignore` excludes them, and the Dockerfile copies only named application paths.

The image switches permanently to UID 99/GID 100. Tini reaps orphaned browser processes. The Unraid template limits memory to 2 GiB, CPU to 2 and shared memory to 512 MiB. No privileged mode, Docker socket or host filesystem access is needed. Browser sandboxing is not enabled by the existing fetch script: nonroot execution is retained, but do not describe it as a sandboxed browser. If enabling Chromium's sandbox later, explicitly test the required namespace/seccomp configuration against the [Playwright guidance](https://playwright.dev/docs/docker); do not solve browser startup by granting privileged mode or SYS_ADMIN.

## Protected persistent state

Proposed bind mount: `/mnt/user/appdata/hive-tv` → `/state/hive-tv`, read/write. Set:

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

After verifying the deployed hourly worker, disable the old laptop timer to avoid duplicate refresh/token rotation. Do not disable the laptop timer before production verification.

## Unraid installation and rollback

Use `deploy/my-HIVE-TV.xml`; install its reviewed copy at `/boot/config/plugins/dockerMan/templates-user/my-HIVE-TV.xml`. Apply it through Unraid's **Docker → Add Container → User Templates → HIVE-TV**, after building/loading `hive-tv:production` on that server and preparing approved state. Do not replace this with an untracked bare `docker run`. Confirm the container is visible and editable in the Docker GUI; if GUI access is unavailable, report that limitation and have the owner confirm it.

Before modifying existing server configuration, create adjacent timestamped backups as required by the homelab instructions. Before replacing the image, preserve its existing image ID/tag and make a protected timestamped backup of state. Backups contain secrets and require the same restrictive permissions. Do not delete existing images, state or backups during rollout. Rollback restores the prior image/template and compatible state; do not overwrite the only backup.

NPM maintenance examples live in the sibling homelab workspace's `cloud-storage/prepare-npm.mjs` and `cloud-storage/enable-https.mjs`. They contain another service's hostname/port/host ID and must be adapted. Always run NPM maintenance with `docker exec -u app`; running as root can produce unreadable certificates/configs. Discover a proxy host by its exact domain and refuse conflicting existing configuration before creating/updating it.

## Verification before handoff

Run the application tests/build plus `node --test deploy/production.test.mjs` and `xmllint --noout deploy/my-HIVE-TV.xml`. Then on the approved Docker host, build the image and confirm Node, Playwright's actual browser, ffprobe, qrencode and yt-dlp work as UID99. Verify `/healthz`, the public `/display`, protected `/admin` and writes, image upload/playback and per-slide timing changes from the separate admin browser. Verify startup refresh and a later hourly refresh, cached content after an upstream failure, container restart recovery and persistent uploads/settings. Check HTTPS, response cache headers, video ranges and live Slack status without printing tokens/messages. Verify the physical TV, HDMI, browser startup and QR readability separately.

## Domain migration and a future HIVE website

Change `HIVE_PUBLIC_ORIGIN` and the template's WebUI alongside new DNS, NPM host and certificate. Keep existing state; do not rebuild application code merely to change a hostname. Browser cookies are host-specific, so administrators must unlock at the new origin.

For a website on the same origin, reserve `/display`, `/admin`, `/api/*` and app-generated asset routes. Current Vite assets use root-relative `/assets/*`; forwarding only `/display` will break the app. Either forward the complete required route set, keeping website asset names separate, or implement/test an explicit Vite base-path change before prefix mounting. The HIVE website owns surrounding navigation; this app owns display/admin behavior and its state.
