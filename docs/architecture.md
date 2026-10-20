# Architecture and integration handoff

This first draft is a local, static React/TypeScript slideshow. It contains no Outlook, Slack, Instagram, or LinkedIn connection, authentication service, persistent database, or secret handling. Empty panels are deliberate; they do not imply the upstream source is empty or connected. Do not enter service tokens into browser code or Vite environment variables.

## Display contract

- Native stage: **3840 × 2160**, landscape 16:9. Scale the entire stage uniformly to the viewport; letterbox other aspect ratios. The TV's physical pixel output still depends on Windows resolution/scaling, the browser, HDMI hardware, and the screen.
- Slide 1 uses the supplied original 3840 × 2160 extended video-wall image unchanged, without additional content overlays in normal playback.
- Four slots: logo, social, weekly calendar, and the two Slack channels together. Default slot duration is 120 seconds, with a one-second crossfade included in each slot, giving an eight-minute loop.
- Instagram and LinkedIn alternate on successive visits to the social slot. Each eventual post must supply a matching permalink and actual QR together. An empty QR frame is not a scannable code.
- All calendar calculations and day/week labels use `America/Indiana/Indianapolis`, regardless of Windows or server timezone. Week is Monday–Sunday.
- Preview/manual controls are for review; default display playback remains automatic.

## Adding real sources later

Add a server on the homelab that collects source data and returns only display-safe fields to the browser. Use a backend for OAuth, tokens, refresh/reconnect logic, channel/calendar restrictions, and media caching. Future connections should preserve separate status for `not configured`, `syncing`, `ready`, `stale`, and `unavailable`; a failed sync is different from an empty successful response.

The frontend needs only:

- Social: platform, public account label, post ID, timestamp, exact caption excerpt, cached image/thumbnail, public permalink, and generated QR asset. Apply media/QR changes atomically between social visits.
- Calendar: target calendar label, week range, and events with ID, display-safe title/location, start/end/all-day fields, and sync time. Expand recurring instances through Graph; exclude private events and unneeded bodies/attendees/join links.
- Slack: allowlisted channel ID/name, bounded top-level messages with IDs, author display names, safe message text, timestamps, and connection state. Handle edits/deletions and deduplicate retries.

Use [Microsoft setup](microsoft-outlook.md) and [Slack setup](slack.md) to arrange read access. For social, configure owned-account Meta and LinkedIn access only when ready; the skeleton does not scrape public profiles. Track outstanding choices in [pending inputs](pending-inputs.md).

Generate real post QRs with the HIVE workspace's `tools/make_qr.py`; it produces a single-path SVG. Port/package that exact generator for the backend, include a white quiet-zone mat, and decode-test final TV screenshots against the displayed permalink. Never substitute random squares or a decorative imitation QR.

## Hosting after the local review

The existing homelab is documented as Unraid with a Cloudflare Tunnel and Nginx Proxy Manager. A future backend/frontend image must be registered through an editable Unraid XML template. No server, DNS, tunnel, account, or storage change is part of this draft.

Recommended route, once the domain is provided and approved: TV browser → HTTPS hostname → existing Cloudflare Tunnel → approved host port → app container. Verify the actual live infrastructure before assigning paths/ports. Keep credentials in protected backend files outside git. A future private display must enforce device authentication for API and media requests; this static draft has no access control and is intended for localhost only.

Before putting real Slack/calendar data on an internet-accessible hostname, implement read-only device pairing, separate admin authentication, no shared caching of private responses, expiry/removal of cached private content, scoped source access, and backup/restore. A public domain must not make private channel content publicly readable. These are future implementation requirements, not features claimed by this skeleton.

## Provenance

HIVE owns the brand reference in the parent workspace. The original artwork and font files were copied without modifying their sources. Font license files are included beside the fonts. `purduehive-dev/hivecohort` was cloned read-only on 2026-10-20 and contained no commits/files. The user then directed: “honestly, fuck it, make it in the exsting brand”. The draft therefore follows the existing HIVE brand rather than claiming a match to an unavailable frontend.
