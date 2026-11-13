# Purdue HIVE TV

A 4K signage player with a separate remote control panel. React + TypeScript + Vite, a Node backend, read-only Slack polling, and Instagram/LinkedIn refresh every ten minutes.

- **`/display`** is the TV surface. One laptop opens it full screen and sends the picture to the TVs through HDMI.
- **`/admin`** opens the shared **AV | Social** administration shell. `/admin/av` runs on another laptop. After signing in, choose and hold any saved slide, resume rotation, edit each slide's duration, replace logo artwork, or upload event images.
- Both talk to the same server. Changes reach open displays within about two seconds; they do not depend on the admin laptop being connected to the TVs.
- `/display` automatically requests a screen wake lock and recovers it after returning to the tab. See [Windows playback](docs/windows-player.md) for media-playback research, managed sign-in locks and on-device verification.
- Open `/display?awake=1` on the TV laptop to see whether its browser grants or denies the wake lock. The normal display has no diagnostic overlay.

The current rollout uses `https://hive.andresmakes.net`. Display content, including the configured Slack feed, is public at the user's request. Admin changes require a separate code. [Operation guide](docs/admin.md) · [Deployment and domain migration](docs/deployment.md) · [Agent instructions](AGENTS.md).

Instagram comment automation is deployed with delivery paused and the server send gate off. `/admin/social` contains draft rules, dry-run matching, account diagnostics and activity. To test fresh comment access while preserving the active TV token, use `python3 scripts/check-instagram-candidate.py`; see the [access test notes](docs/social-automation.md#retest-on-2026-10-26). Use `python3 scripts/save-instagram-secret.py` in your own terminal for hidden private app-secret entry over the existing SSH connection. Complete the [Meta setup and operation guide](docs/social-automation.md) before enabling any outbound delivery. The [Wingchat live-dashboard audit](docs/social-automation.md#wingchat-live-dashboard-audit--2026-10-26) confirms the Instagram webhook publication warning and records the currently unmet Publish requirements. The guide also records the live Institution option, contact-verification alternatives and Meta's general role-only verification exemption. Its login-route notes distinguish the deployed Instagram Login integration from Facebook Login and Unified Login.

## Run locally

Unified Login is connected on the 2026-11-02 c266078 rollout. HIVE identity, real comment reads and the parent app comments subscription are verified; a fresh real comment webhook was accepted on 2026-11-02. Outbound replies/DMs remain disabled and untested. Follow [the Unified Login setup](docs/social-automation.md#unified-login-migration--2026-11-02). Social stores its new business-integration token separately; the TV feed keeps its existing token and refresh owner. An empty comment response no longer counts as verified comment access. The connection panel retains a sanitized last-login stage across reloads.

Node 22.18 or newer; production pins Node 24 LTS.

```sh
npm ci
node scripts/setup-admin.mjs    # generate the separate admin code in private configuration
node scripts/copy-admin-code.mjs # copy it without printing it
npm run dev                    # loopback UI :5173 and backend :4174
npm test                       # API, auth, storage, timing, connectors and supervisor
npm run build                  # TypeScript + Vite production build
npm start                      # compiled UI and API on :4174
node scripts/production.mjs     # API plus initial/ten-minute social refresh
```

`npm start` serves the app only; use the production runner/container for unattended social updates. Setup/connector details: [Slack](docs/slack.md), [social](docs/social.md), [Outlook calendar](docs/microsoft-outlook.md). Source credentials and admin codes stay in private configuration outside git. Defaults require a display login when Slack is configured; production explicitly sets `HIVE_PUBLIC_DISPLAY=true`. `HIVE_ADMIN_ACCESS_KEY` is always separate.

## Carousel media fix — 2026-11-03 (deployed)

Live inspection confirmed all three Instagram carousel image URLs returned404. The feed already contained the ordered children; the server media route only accepted single-post filenames. The route now accepts the optional numeric child ID while preserving strict filename validation. HTTP regression coverage verifies legacy images/video, carousel images/video, byte ranges and invalid filenames. All149 tests and the production build pass. Deployed from bf6b308; live image requests return200 and browser playback advanced through pages1,2,3. No new state, credential, worker or domain dependency is introduced.

## Display and schedule

The initial schedule is HIVE artwork → social → Slack, each 120 seconds, with the final second used for the fade. The admin panel saves per-slide durations of 3–3,600 whole seconds, enable/disable choices, order and up to twenty slides including uploaded images. Social and Slack cycle through their checked sources on successive automatic loops. In **Slides & timing**, choose Instagram/LinkedIn and #announcements/#social-events independently, then save the schedule. Manual selections hold until an admin resumes; resume begins at the selected slide.

The player uses a shared server-time anchor, so reloads and suspended clients catch up to the same schedule. Settings and holds survive server restarts. Unchanged settings polling does not remount the content. Image replacement waits for decoding and retains the previous working image if replacement fails. Images use contain sizing on black without cropping/stretching.

The native stage is 3840 × 2160, uniformly scaled and letterboxed. The supplied default HIVE artwork remains unmodified. Reduced motion uses cuts. The deployed calendar implementation adds a rolling Outlook week with today first, stacked weekends and scrolling busy days. Deployed from 860e38e on 2026-11-10. Calendar outage retention keeps the last successful events through failed reads and restarts; see [connector operation](docs/microsoft-outlook.md#implemented-local-connector--2026-11-10).

Normal `/display` has no operator controls. For local review, `/display?preview=1` enables the legacy independent preview toolbar, keyboard shortcuts 1–3, arrows, Space, P, F and H; `&duration=3..120`, `&slide=logo|social|slack` and `&platform=instagram|linkedin` affect that preview only. Preview mode is not remote TV control and does not modify the saved schedule.

## Source map

| Path | Responsibility |
| --- | --- |
| `src/App.tsx` | Route boundary; admin and legacy preview load separately |
| `src/display/` | TV rendering, stable image loading and legacy preview |
| `src/admin/` | Shared admin shell, AV controls and Social automation editor |
| `server/social/` | Dual-route Instagram client, durable automation store and serial worker; `unified.ts` owns OAuth state, account discovery and protected Unified Login credentials |
| `src/lib/player-schedule.ts` | Variable slide timing, fades, holds and platform alternation |
| `src/data/settings.ts` | Shared player/API contract |
| `src/hooks/usePlayerSettings.ts` | Serial two-second schedule polling and server clock correction |
| `src/components/` | Reusable slide content, including the rolling calendar |
| `server/player.ts` | Validated atomic settings/upload persistence |
| `server/http.ts`, `server/session.ts` | Read/write role separation, HTTP and signed sessions |
| `server/calendar.ts` | Read-only Outlook polling, token reuse and stale expiry |
| `server/slack.ts` | Fixed-allowlist read-only Slack polling and stale expiry |
| `scripts/fetch-social.mjs` | Ten-minute source refresh and cached post/QR updates |
| `scripts/production.mjs` | Non-overlapping refresh worker and API supervision |
| `Dockerfile`, `deploy/` | Nonroot production image, Unraid template and proxy helper |
| `public/` | Supplied logo, local Archivo Black/Barlow fonts and favicon |

## Data, authentication and portability

The public display reads `/api/player` and `/api/display`; admin APIs require a signed HttpOnly session created by `/api/admin/session`. Mutations check origin and authentication; uploaded PNG/JPEG/WebP files are bounded and validated server-side. Display credentials cannot edit admin state. APIs and uploads bypass shared caches. [Full API/storage contract](docs/admin-api.md).

All durable state lives in `HIVE_TV_STATE_DIR`: protected `server.env`, `ig_token`, cached `social.json`/`media`, `player.json`, and `uploads/`. Slack text stays in memory. Back up player settings with uploads, and protect backups containing credentials. This JSON store supports one server process, not concurrent replicas.

Domain changes belong to `HIVE_PUBLIC_ORIGIN`, DNS and the HTTPS proxy. Frontend API/image URLs are relative to the origin. Moving into HIVE's main website also requires routing the app's API and asset paths; do not forward only `/display`. The maintained inventory covers Meta callbacks/login URLs, state/credentials, workers, host-specific helpers and cutover/rollback. Follow [migration instructions](docs/deployment.md#domain-migration-and-a-future-hive-website).

## Verification and remaining commissioning

The current implementation passes 137 tests and the production build. Browser checks cover remote selection, held social platform, uploaded images, timing updates, unchanged polling, image fallback, auth cleanup, concurrent edits, stale responses and sign-out races. [Verification records](docs/verification.md).

The physical TVs, HDMI, Windows autostart, room-distance QR readability and an overnight run still need commissioning. Admin's preview/readout follows the server clock; it does not prove the TV laptop is connected. [Windows player guide](docs/windows-player.md).

Slack feeds automatically scroll the latest day from its date heading through its final message when the combined messages exceed the panel height. The loop pauses six seconds at the top and twelve at the bottom. Days that fit stay anchored at the newest message; manual scrolling interrupts automatic movement, and reduced-motion settings disable it.
