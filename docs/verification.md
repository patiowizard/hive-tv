# Verification

## Public display and remote admin —2026-10-23

All 97 tests and the production build pass. Separate admin/session/upload APIs, atomic settings persistence, conflicting saves, dynamic schedule timing and worker supervision are covered. Browser checks exercise real login/upload/timing saves with isolated blank integrations, plus remote platform holds, image decode/fallback, unchanged polls and admin save/poll/sign-out races. The390 px admin layout has no horizontal overflow. No real Slack text was saved in captures.

Production HIVE-TV is healthy and nonroot. Both Slack channels and social sources are available; real Chromium and FFmpeg/QR/downloader tools work. Initial social refresh and another after restart succeeded; settings survived byte-for-byte. MP4 ranges return 206. HTTPS certificate/route and public DNS were verified. Hostname requests succeeded in curl and the live browser during rollout; the later Firefox/resolver failure is documented below. The live browser at /display switched to its real LinkedIn embed from a separate authenticated command, with zero display controls and no calendar mounted. Live /admin sign-in also succeeded through the actual HTTPS page. Authenticated LinkedIn hold propagated to the public player; resume succeeded and default 120-second settings were restored. Anonymous adminAPI remains401. The old laptop timer is disabled.

Physical TV/HDMI, Windows startup, overnight operation and actual Unraid GUI editability remain open. The new A record needs an update if the publicIP changes. Deployment state and migration ownership are in [deployment](deployment.md), daily operation in [admin](admin.md).

Follow-up Firefox failure: both configured Purdue resolvers still returned cached NXDOMAIN for A and AAAA despite the successful rollout-browser checks. Both authoritative Cloudflare servers and Google/Cloudflare recursive DNS returned the correct A; direct public-IP HTTPS remained 200. This was a resolver-cache failure, not an application outage. Track expiry through the user's actual resolver and both address families; the earlier successful query alone was insufficient evidence of complete cache recovery.

Earlier records below describe checks at their dates, including the original local four-slide prototype.

## v1 without calendar — 2026-10-23

Branch `v1/no-calendar` excludes CalendarSlide from the mounted player, schedule, URL choices, buttons and keyboard help. Three two-minute slots make a six-minute loop; old `?slide=calendar` links fall back to playback instead of holding an empty slot. The dormant component/data contract and shared date utilities are retained for later Microsoft integration.

- All **74 tests** and the production TypeScript/Vite build pass. Schedule regressions cover loop boundaries, platform alternation, stepping and suspended clocks; URL tests cover deferred calendar links.
- T3 browser with three-second preview slots observed logo → social/Instagram → Slack → logo → social/LinkedIn. Exactly three layers and buttons exist, and no calendar section is mounted.
- Live read-only Slack checker and authenticated display API report both channels `ok`; the running feed contains six announcements and one social-events post at check time. No message text or credentials are retained here.
- Authenticated social data contains both real posts and SVG QR artwork. Instagram's cached video endpoint returns HTTP 206 with `video/mp4`. The hourly social timer is active and its latest service run succeeded.
- Physical TV readability/QR scanning, Windows startup/restart, deployment and overnight operation remain unverified. Microsoft calendar is intentionally outside v1.

Earlier records below describe the implementation at their dates, including the original four-slide prototype.

## Social-events configuration

User supplied channel `C0CAWJHR7L4`. Added its ID to private configuration and restarted the backend. The first read-only checker kept announcements `ok` but returned social-events `not_in_channel`. The next automatic poll succeeded after membership was granted; protected status now reports both channels `ok`. No source messages were written or modified. This confirms live recovery from the membership error.

## Slack text scale refinement

User requested exactly 1.2× the smaller feed text. All Slack text is increased by 20%: body 48→57.6 px, authors 40→48 px, times 34→40.8 px, day labels 44→52.8 px, channel names 64→76.8 px and headline 112→134.4 px. Full natural-height paragraphs, bold, day labels, gold line and top fade are retained. Earlier measurements below document the preceding size.

## Full Slack messages and day dividers

- 71 unit tests and production build pass, including standard emoji/aliases/skin tones, complete text beyond the old 12,000-character cutoff, broadcast removal, safe single/double-asterisk bold parsing, local-midnight grouping and DST/year behavior.
- T3 browser at a 3840×2160 CSS viewport: all twelve loaded recent messages render, newest at the bottom, no line clamp or horizontal overflow, natural row heights, and top fade only when older content is above the viewport. Live standard emoji codes are replaced with Unicode; social-events stays empty.
- A temporary synthetic 6,021 px-tall message retained its entire text and automatically scrolled after the initial reading pause. Reload removed the fixture before returning to live content. Private message bodies were not saved to QA files.
- Live browser confirms the requested introduction phrase renders inside a bold span at weight 700, while markup remains safe React text.
- Live day labels include Today in Barlow Condensed. Computed style confirms one gold line below the label and no line above it. Body size is 48 px, an explicit user-requested exception for this TV feed.
- Native Noto Color Emoji is available in the local review browser; Windows uses its native emoji font. Custom workspace emoji remain shortcodes.


## Development proxy login

Fixed Vite proxy Host preservation after a real browser login through port 5173 returned 403 while direct backend login succeeded. Vite string proxy shorthand rewrote Host to port 4174, conflicting with the browser Origin. Explicit `changeOrigin: false` is now set for development and build-preview API proxies. Browser session exchange through the development proxy now returns 200; the protected Slack slide loads after authentication. Production build passes. No origin/authentication checks were weakened.

## Live announcements — 2026-10-21

The user installed/invited the app and saved its bot token directly in the private external configuration. `npm run check:slack` passed for expected workspace `T0BTET3QAG7`. Restarted the combined development launcher; authenticated `/api/display` returned 200, announcements status `ok`, ten recent text messages and resolved author names. Social-events returned `not-configured` with zero messages. Anonymous `/api/display` returned 401. No token, session cookie or message body was printed or saved in repository files.

This verifies real history/name read access and the running protected API. It does not verify real source edits/deletions, a full polling-cycle observation, physical TV readability or unattended restart recovery. The checks below describe earlier implementation-stage evidence.

## Slack backend — 2026-10-21

- `npm test`: **63 passed**: the original 30 player tests, 28 injected-fetch Slack connector tests, and five configuration/HTTP/session tests.
- `npm run build`: passed with strict TypeScript and production frontend build.
- No real token was supplied. `npm run check:slack` reports only missing `SLACK_BOT_TOKEN` and exits with incomplete-configuration status. No Slack request is made without complete configuration.
- Tests cover optional social-events (never requested), bot/workspace pins, pagination completeness, edit/deletion replacement, per-method Retry-After, access loss, token revocation, stale expiry, name fallback, safe text, request timeout, cancellation and non-overlapping polls.
- HTTP tests verify unauthenticated feed/status denial, code login and cookie flags, expiry/key rotation, origin/host rejection, login rate limiting, private no-store responses, and static source/secret isolation.
- T3 browser with temporary in-memory synthetic API responses: four announcements and zero social-events entries; second channel remains unconfigured; script-like text stays literal, creating no script elements. A subsequent API 401 clears all message nodes and shows the password unlock form. Fixtures were removed with a fresh reload.
- Local server runs frontend and backend together. A private owner-only config file was created outside git with known workspace/channel values and a generated separate display code; no credential is included in repository files.

Limits: no installed Slack app or real source read has been verified. Synthetic tests do not establish workspace policy, granted scopes or actual channel membership. No physical TV, Windows startup, homelab deployment or overnight soak was performed.

## Original layout draft — 2026-10-20


- `npm test`: **30 passed**, covering schedule/fade boundaries, loop/platform alternation, preview input validation, Purdue-local day/week calculations, DST, year/leap-day boundaries, and event-to-day grouping.
- `npm run build`: passed, including TypeScript checking and a production Vite build.
- Chromium: actual **3840 × 2160** renders of all four slides; correct original logo dimensions; fonts loaded locally; no page errors, failed responses, or third-party requests.
- Source logo bytes preserved; the full-4K logo browser screenshot matches the original pixel for pixel.
- Non-logo display text meets the brand's proportional minimum (at least 86 px on the 3840 px-wide stage); preview controls are ordinary screen UI and use smaller screen-pixel text.
- 1600 × 1000 viewport: uniform 1600 × 900 stage with 50 px black bars above and below.
- Accelerated real-browser playback: intermediate crossfade opacity observed, next loop social changes to LinkedIn, pause works, and manual slide jumps work.
- Calendar: correct current day, and a separate fixed-date browser check confirms the December 2026–January 2027 heading includes both years once and fits the stage.

After the user's text-density feedback, the main heading is 168 px (previously 240 px), captions have eight lines (previously four), and Slack accommodates four two-line messages per column (previously three). A temporary browser-only layout check used the user's feedback text to fill the caption and both message lists: all four entries fit each column, and the eight-line caption clears the QR row. No test messages were saved to the application or its exported previews. Final density still needs real content and physical-room review.

Limits: no live source connections, physical TV/HDMI verification, Windows configuration, overnight soak, or full real-time eight-minute browser loop has been completed. The two-minute schedule is covered by unit tests; browser timing was exercised through the bounded accelerated preview mode. This is a local skeleton, with later connections and physical commissioning documented separately.
