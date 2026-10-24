# HIVE TV architecture

Updated 2026-10-23 for `v1/no-calendar`. The three-slide 4K player and read-only Slack polling backend run locally. Both Slack channels have verified read access; Instagram and LinkedIn refresh hourly. The calendar is excluded until Microsoft access and the connector are ready. No deployment has been performed.

## Runtime

`npm run dev` starts the Node backend on loopback port 4174 and Vite on loopback port 5173; Vite proxies `/api` and `/healthz`. `npm run build` creates `dist/`. `npm start` serves that build and the API together from port 4174. Node 22.18 or newer runs TypeScript directly. No database or extra runtime package is required.

The backend reads a private file outside the checkout (see [Slack setup](slack.md)), validates its fixed workspace/channel allowlist, and fetches recent channel snapshots. Only the server receives Slack credentials. The browser uses same-origin `/api/display` every ten seconds; source polling is approximately once per minute. Slack requests run even while another slide is visible.

## Routes and authentication

- `/`: public player shell and supplied logo/fonts/styles. Static serving is restricted to the compiled `dist/` tree; source and secret files are not served.
- `POST /api/session`: JSON display-code exchange, same-origin checks, body limit and failed-attempt limiting. Creates a signed HttpOnly SameSite Strict cookie, Secure when an HTTPS public origin is configured.
- `GET /api/display`: display-safe social/calendar/Slack fields. A complete Slack configuration or any nonloopback listener requires a valid display cookie.
- `GET /api/status`: sanitized connection states, sync times, verified team ID and names of missing configuration fields. Same authentication as the feed; never tokens or message bodies.
- `GET /healthz`: minimal unauthenticated `{ok:true}` process health, without upstream state.

Private JSON has `Cache-Control: no-store`, no permissive CORS, and host/origin checks. Default incomplete localhost setup serves only empty data without a code. No private source can run until all required Slack configuration is present and authentication is enabled.

The display code is distinct from all source credentials. Setup generates a random value; a custom code of at least twelve characters can be set privately. Its signed browser cookie expires after 30 days; rotating the code invalidates cookies. This is basic shared-code access, not per-device pairing or an admin account system. The dedicated TV needs a persistent browser profile and periodic unlock after expiry. Per-device revocation and unattended session renewal remain later work.

## Source state and retention

`DisplayData` in `src/data/types.ts` is the browser contract. Slack has per-channel `not-configured`, `ok`, or `unavailable` states plus safe diagnostic codes. Social-events is now configured as `C0CAWJHR7L4`; its initial read returned `not_in_channel`, then automatic retry verified successful membership/access. Both channels are live. The optional social-events column can still be disabled by clearing its ID. Empty successful history is different from an unavailable channel.

Polling verifies bot/workspace identity before fetching history and revalidates hourly. Recent top-level text is fetched through fixed Slack endpoints and normalized to plain text. Each successful channel refresh replaces its in-memory snapshot. Permanent permission/authentication failures purge relevant snapshots; temporary outages retain snapshots for at most fifteen minutes. Browser API authorization loss clears content immediately; extended network failure clears it within fifteen minutes. No messages are persisted to disk. [Connector details and permissions](slack.md).

## Display contract

- Native stage **3840 × 2160**, uniformly scaled and letterboxed.
- Supplied original video-wall image shown unchanged, without extra logo-slide overlays.
- Logo, social, Slack together: three 120-second slots, each including its final one-second fade, for a six-minute loop. Preview buttons and numeric shortcuts follow that same order.
- Instagram and LinkedIn alternate on successive social visits. The hourly fetch supplies matching post metadata/media and QR atomically.
- The calendar component and data field remain dormant for future integration; they are not mounted by the v1 player. Shared date utilities remain in use for Purdue-local Slack date labels.
- Instagram preserves full caption paragraphs and scrolls within the existing eight-line viewport. Slack uses full natural-height paragraphs at 57.6px body type, with 48px author names and 40.8px times on the 4K stage, per the user's request for a denser TV feed. Newest is at the bottom, older posts fade at the top. Messages taller than the column scroll slowly while Slack is visible; manual scrolling and reduced-motion preferences are respected. Gold day dividers use Purdue-local dates and Today, refreshed without a reload. Room-distance tuning remains open.

## Remaining sources

Microsoft Graph is not implemented. Social connectors are implemented as an hourly local fetch; see [social operation](social.md). Remaining adapters should supply display-safe fields through the same server contract, with scoped source access, bounded caching and deletion/expiry rules. See [Microsoft setup](microsoft-outlook.md), [social setup](social.md), and [pending inputs](pending-inputs.md). Generate eventual post QRs using the HIVE workspace's `tools/make_qr.py`, with a white quiet zone and decode-tested matching permalink.

## Future homelab rollout

The documented homelab uses Unraid, Cloudflare Tunnel and Nginx Proxy Manager; verify live infrastructure before choosing ports, mounts and routing. Package this server/build together in a non-root container with an editable Unraid XML template. A concrete hostname, secret mount, HTTPS route, restart policy and backup/rotation owner remain to be agreed. No server or DNS changes were made during local development.

For a nonloopback listener set an actual HTTPS `HIVE_PUBLIC_ORIGIN` and display code. Keep private API responses outside shared CDN caches. Use HTTPS on the player route; never put the access code or source token in a URL. Commission restart recovery, permission loss and outage recovery on the actual Windows laptop and 4K TV before unattended operation.

## Ownership

The parent HIVE workspace owns the brand and supplied artwork/fonts. This independent app checkout owns its server, frontend and portable guides. No original brand assets were modified. The requested reference repository `purduehive-dev/hivecohort` was empty, and the user authorized using HIVE's existing brand instead.
