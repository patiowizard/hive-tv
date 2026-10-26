# Instagram and LinkedIn on the TV

Implemented 2026-10-22. `scripts/fetch-social.mjs` refreshes the newest post from each account every ten minutes; the frontend alternates Instagram and LinkedIn on successive social-slide visits. No publishing, messaging or LinkedIn API is used.

The display reads backend snapshots every ten seconds and updates posts and QR artwork without a page reload. The ten-minute source cadence was deployed on 2026-10-26; see [deployment status](deployment.md) for rollout evidence.

## Local operation

Production uses `scripts/production.mjs` inside HIVE-TV: an initial refresh followed by non-overlapping ten-minute attempts using the same persistent state as the API. The old laptop `hive-tv-social.timer` was disabled after production startup/restart refresh succeeded. Do not run both token-refresh owners concurrently. See [deployment](deployment.md) for migration and sanitized worker logging. The service/timer files remain on the laptop for deliberate local development, not production ownership.

State lives in `${XDG_STATE_HOME:-~/.local/state}/hive-tv/`, outside git:

- `ig_token`: HIVE's long-lived Instagram token, owner-only permissions. Refresh is attempted after 24 hours; revoked/expired tokens still need reauthorization.
- `social.json`: current post URLs, dates, verbatim caption, QR and local media filename; LinkedIn also has its embed URL and measured height.
- `media/`: all media belonging to the current Instagram post (one file for a standalone image/reel, every page for a carousel). Downloads finish before atomic replacement of `social.json`; superseded media and partial downloads are removed afterwards. A failed source retains its prior post.

The authenticated backend serves social metadata and media. Byte ranges support video playback. Credentials never enter browser bundles, `VITE_*`, documentation or git.

## Instagram

Account: `@hive.purdue`. Instagram API with Instagram Login supplies owned-media metadata, caption, permalink and available media. The token is read from `ig_token`. Newest is selected by publication time, so pinning doesn't change the choice. [Meta's API collection](https://www.postman.com/meta/instagram/documentation/6yqw8pt/instagram-api).

When a VIDEO item omits `media_url`, the fetch tries the public reel with [yt-dlp](https://github.com/yt-dlp/yt-dlp). It prefers the best MP4 video-only stream, validates that a video stream exists with `ffprobe`, then caches it. The current licensed-music reel was verified as a 1080 × 1920, 89.4-second video-only MP4. The TV plays muted and looping; leaving the slide pauses and resets it. Audio is unnecessary for the TV.

Carousels: `scripts/instagram-carousel.mjs` reads every child in API order, follows pagination, and caches all pages before publishing the updated post. The TV keeps a fixed 1300 × 1625 media area and fits each page without cropping. It advances about every ten seconds with a 700ms horizontal swipe; longer albums use shorter holds so every page fits the configured social-slide slot. The last page swipes forward to the first. The caption viewport/date/QR remain fixed while carousel images change. Hidden slides reset to page one and stop their timer; a hidden browser tab pauses. API polling does not restart the sequence. Reduced motion uses instant page changes. The next page must finish loading before its reading timer starts, so a slow/broken download holds the current page. Mixed carousel video pages play muted while active.

A failed carousel refresh retains the previous complete post; cleanup keeps every page of the published post and deletes superseded/partial files.

Captions: every Instagram image, reel and carousel uses the full API caption verbatim, including line breaks and blank lines. The existing right-hand area stays at its previous maximum eight-line height; content is no longer clamped. Overflow waits six seconds, scrolls down at 28 stage pixels/second, holds at the bottom for twelve seconds, then repeats. Long captions increase speed enough to expose their ending within the configured social-slide slot. Short captions remain still. Hidden slides reset/stop, hidden browser tabs pause, unchanged polling does not restart progress, manual wheel/touch/reading keys stop automatic movement, and reduced motion allows manual scrolling only.

Requirements: `qrencode`, FFmpeg/`ffprobe`, and `yt-dlp`. On Arch/CachyOS use `yay -S --needed yt-dlp ffmpeg qrencode`. This machine's package install needed an interactive sudo password, so the verified official standalone release is installed at `~/.local/state/hive-tv/tools/yt-dlp`; that path is automatically detected. `HIVE_YT_DLP` can override the executable. The standalone file needs Python 3. Do not put binaries or downloaded media in git.

Public retrieval can stop working if Instagram changes its site or gates a reel. No browser login/cookies are used. A failed video fetch displays the matching API cover and retries at the next scheduled refresh; it never substitutes an older reel under a new caption/QR. Videos are cached per post, not downloaded on every refresh. The downloader has a 150-second timeout and 95 MB limit. Check/update yt-dlp when retrieval fails.

## LinkedIn

Page: `https://www.linkedin.com/company/purdue-hive/`. The public Page provides activity IDs; the largest timestamp-encoded ID is selected. The official LinkedIn embed stays centered next to a stationary QR. Each refresh automatically detects video, post-sized photos, or no supported media. [LinkedIn embed documentation](https://www.linkedin.com/help/linkedin/answer/a529065/embed-content-from-the-linkedin-feed?lang=en).

The scheduled fetch opens only the public embed in headless Chromium and measures its card at 520 px wide. The TV renders that full-height frame at 2.5× inside a 1300 × 1840 viewport, centered with the LinkedIn label, headline and QR column. Posts without video scroll after a six-second reading pause, at 32 stage pixels/second, hold at the bottom for twelve seconds, then repeat. Video posts stay still at the top, keeping the caption visible. Text-only posts can also scroll when taller than the viewport; unclassified posts stay still until detected. Detection is refreshed automatically with each scheduled post fetch; video takes priority if both media types are present. Hidden slides stop/reset; wheel/touch stops automatic motion for that visit; reduced-motion preferences disable it. A measurement/detection failure retains the same post's media classification; a new unclassified post stays still. A height-measurement failure retains the same post's measured height, or uses 1500 px for a new post until the next successful measurement.

Requirements: `npm ci` and `npx playwright install chromium` on the fetch host. Playwright is pinned in package.json; Chromium is already present on this machine. Public Page/embedding changes can break retrieval independently of the Instagram API. Private or deleted posts cannot be made available by this display.

## Verification

From the project root, `node source/quality-audit/social-check.mjs` verifies authenticated video playback/looping, hidden-slide pause, full LinkedIn card height, automatic live video detection, fixed caption position for video posts, simulated photo/text-post movement and reduced-motion behavior. It saves only public social screenshots and numeric results. Physical TV QR scanning/readability remain commissioning checks.
