# Purdue HIVE TV

A three-slide, full-screen slideshow for the HIVE main-room TV. React + TypeScript + Vite, with Playwright for hourly LinkedIn inspection.

**v1 branch: `v1/no-calendar`.** The calendar is excluded from playback and preview controls while Microsoft access and the Outlook connector are pending. Its component and date utilities remain available for later development; Slack still uses the shared date utilities.

The player and read-only Slack polling backend are implemented. Both Slack channels are configured and verified live: announcements and social-events. **Live announcements access was verified on 2026-10-21.** The running backend polls automatically. Instagram and LinkedIn update hourly: Instagram plays cached reels muted and looping, including the tested music-backed reel, and swipes through every carousel page at ten-second intervals; LinkedIn automatically keeps video posts still at the caption and slowly scrolls posts without video beside the QR. Instagram captions preserve their original paragraphs and scroll within the existing text area. See [social operation and dependencies](docs/social.md). Fonts and logo art are served locally. See [Slack setup](docs/slack.md) for app creation, permissions, private configuration and validation.

## Run it

Needs Node 22.18 or newer.

```sh
npm ci
npm run dev        # http://127.0.0.1:5173  (loopback only, fails if the port is taken)
npm run build      # typecheck + production build into dist/
npm start          # serve dist/ + API at http://127.0.0.1:4174
npm run setup:slack # create private server config outside git
npm run check:slack # validate configured Slack access; never prints message bodies
npm test           # node:test unit tests (TypeScript runs directly on Node)
npm run typecheck
```

## Slides and timing

Fixed order, looping: **logo → latest social post → Slack (#announcements and #social-events side by side)**.

- Each slide owns a **120 s slot**, and the **1 s crossfade is the last second of that slot**, so the loop is exactly **6 minutes**.
- Time is measured from timestamps, not counted in timer ticks, so a throttled or suspended browser lands on the right slide.
- **Social alternates platform per loop**: Instagram on loop 1, LinkedIn on loop 2, and so on. The platform never changes while the social slide is visible.
- **Slide 1** is the approved `public/hive-video-wall-4k.png`, shown whole and untouched, with no overlay and no honeycomb.
- The stage is a fixed **3840×2160** canvas scaled uniformly and letterboxed in black for other aspect ratios.
- `prefers-reduced-motion` turns the crossfade into a straight cut; the 6-minute loop is unchanged.

## URL options

| URL | Effect |
|---|---|
| `/` | Normal display. No controls, cursor hidden. |
| `/?slide=logo\|social\|slack` | Start on that slide and hold it. Works in any mode; unknown values (including the deferred calendar) are ignored. |
| `/?preview=1` | Shows the preview control bar and enables the options below. |
| `&duration=3..120` | Preview only. Seconds per slot, instead of 120. Anything outside 3–120 or not a plain number is ignored and the default stays. The fade stays 1 s. |
| `&platform=instagram\|linkedin` | Preview only. Forces the social slide's platform. |

Examples: `/?preview=1&duration=5` (full loop in 15 s), `/?preview=1&slide=social&platform=linkedin`.

### Preview keys (only with `?preview=1`)

| Key | Action |
|---|---|
| `←` `→` | previous / next slide |
| `1` `2` `3` | logo / social / slack |
| `Space` | pause / resume |
| `P` | platform: auto → Instagram → LinkedIn |
| `F` | fullscreen |
| `H` | help (also lists any rejected URL values) |

The same actions are buttons in the bar, along with a readout of slide, time in slot, loop number and platform.

## Where things live

```
src/config.ts            time zone, timing, account labels, Slack channel names (no secrets)
src/lib/schedule.ts      slot/fade/loop maths, platform alternation, preview stepping
src/lib/calendar.ts      Monday-start week, today, local midnight, event-to-day grouping
src/lib/params.ts        URL parameter validation
src/lib/slack-days.ts    Purdue-local message grouping and Today labels
src/data/types.ts        the adapter contract: DisplayData and DisplayDataSource
src/data/sample.ts       initial blank state
src/data/api.ts          same-origin authenticated display fetch
src/components/          Stage, three active slides, deferred CalendarSlide, Decor, PreviewControls
src/hooks/               playback clock, data polling, reduced motion, stage scaling
src/styles.css           all styling on the 3840×2160 stage, Purdue palette only
server/                  Slack polling, emoji normalization, private config, sessions and tests
server/vendor/           pinned local emoji mapping and its MIT license
scripts/                 dev launcher, private config/checker and emoji-map regeneration
tests/                   schedule, params, calendar and message-day grouping tests
public/                  logo art, local fonts, favicon
```

### Integration and security

`src/data/api.ts` loads display-safe data from the backend. Slack credentials are read from a protected file outside the checkout, never from `VITE_*` variables. Once Slack is configured, the browser must unlock with a separate display access code. Its signed HttpOnly cookie lasts 30 days. Private JSON is never shared-cacheable. See [architecture](docs/architecture.md) and [Slack setup](docs/slack.md).

The connector handles workspace/bot verification, fixed channel IDs, optional social-events, recent top-level text, edits/deletions, pagination, rate limits, bounded name caching and stale expiry. It never posts to Slack. The channel layout shows the recent message window oldest to newest, anchored at the newest post. Full paragraphs use natural heights, smaller type and a top fade. Oversized newest posts scroll slowly; day labels use Purdue local dates with Today for the current day and one gold line beneath. Standard Slack emoji render as Unicode; here/channel broadcasts are removed.

## Current limits

- Live announcements read and author names are verified. The user installed/invited the Slack app; the token stays in private backend configuration. Real post/edit/delete recovery and physical TV commissioning remain to test.
- Microsoft integration is deferred beyond v1; there is no calendar slot. No admin UI, per-device pairing, container deployment or DNS changes.
- Social refresh requires the external Instagram credential, local hourly timer, QR/media tools and Chromium described in [social operation](docs/social.md). LinkedIn depends on its public Page/embed remaining accessible.
- Real post QR codes are generated automatically with `qrencode`; physical TV scanning remains to verify.
- Browser layout has been checked at 3840×2160 and 1600×1000, but the physical TV, Windows startup and overnight recovery remain commissioning work. See [verification](docs/verification.md).

## More documentation

- [docs/microsoft-outlook.md](docs/microsoft-outlook.md)
- [docs/slack.md](docs/slack.md)
- [docs/pending-inputs.md](docs/pending-inputs.md)
- [docs/windows-player.md](docs/windows-player.md)
- [docs/architecture.md](docs/architecture.md)
- [docs/social.md](docs/social.md)
- [docs/verification.md](docs/verification.md)
