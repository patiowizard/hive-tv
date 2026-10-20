# Purdue HIVE TV (local skeleton)

A four-slide, full-screen slideshow for the HIVE main-room TV. React + TypeScript + Vite, no other runtime dependencies.

**This is a skeleton.** The player, timing, layouts, brand styling and preview tools work. **No integration is connected**: no Instagram, LinkedIn, Outlook or Slack data is fetched, and nothing on screen claims to be live. The social, calendar and Slack slides show honest empty states ("Post QR", "Outlook calendar pending", "Not connected yet") until a real data source replaces the blank sample. Nothing here makes a network request beyond loading its own files; fonts and the logo art are served locally.

## Run it

Needs Node 22.18 or newer.

```sh
npm ci
npm run dev        # http://127.0.0.1:5173  (loopback only, fails if the port is taken)
npm run build      # typecheck + production build into dist/
npm run preview    # serve dist/ at http://127.0.0.1:4173
npm test           # node:test unit tests (TypeScript runs directly on Node)
npm run typecheck
```

## Slides and timing

Fixed order, looping: **logo → latest social post → this week's calendar → Slack (#announcements and #social-events side by side)**.

- Each slide owns a **120 s slot**, and the **1 s crossfade is the last second of that slot**, so the loop is exactly **8 minutes**.
- Time is measured from timestamps, not counted in timer ticks, so a throttled or suspended browser lands on the right slide.
- **Social alternates platform per loop**: Instagram on loop 1, LinkedIn on loop 2, and so on. The platform never changes while the social slide is visible.
- **Calendar** shows the real Monday-to-Sunday week and highlights today, all computed in `America/Indiana/Indianapolis` regardless of the player machine's time zone. Today rolls over at local midnight without a reload. Event columns are blank until a calendar source exists.
- **Slide 1** is the approved `public/hive-video-wall-4k.png`, shown whole and untouched, with no overlay and no honeycomb.
- The stage is a fixed **3840×2160** canvas scaled uniformly and letterboxed in black for other aspect ratios.
- `prefers-reduced-motion` turns the crossfade into a straight cut; the 8-minute loop is unchanged.

## URL options

| URL | Effect |
|---|---|
| `/` | Normal display. No controls, cursor hidden. |
| `/?slide=logo\|social\|calendar\|slack` | Start on that slide and hold it. Works in any mode; unknown values are ignored. |
| `/?preview=1` | Shows the preview control bar and enables the options below. |
| `&duration=3..120` | Preview only. Seconds per slot, instead of 120. Anything outside 3–120 or not a plain number is ignored and the default stays. The fade stays 1 s. |
| `&platform=instagram\|linkedin` | Preview only. Forces the social slide's platform. |

Examples: `/?preview=1&duration=5` (full loop in 20 s), `/?preview=1&slide=social&platform=linkedin`.

### Preview keys (only with `?preview=1`)

| Key | Action |
|---|---|
| `←` `→` | previous / next slide |
| `1` `2` `3` `4` | logo / social / calendar / slack |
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
src/data/types.ts        the adapter contract: DisplayData and DisplayDataSource
src/data/sample.ts       blank sample data (replace only with approved real content)
src/components/          Stage, the four slides, Decor (honeycomb + 77° slants), PreviewControls
src/hooks/               playback clock, data polling, reduced motion, stage scaling
src/styles.css           all styling on the 3840×2160 stage, Purdue palette only
tests/                   schedule, params and calendar tests
public/                  logo art, local fonts, favicon
```

### Connecting real sources later

The player only knows `DisplayDataSource.load()` returning `DisplayData` (see `src/data/types.ts`): a social post per platform (permalink, media, caption, a server-generated QR image URL), calendar events, and Slack messages per channel, each with a status of `not-configured`, `ok` or `unavailable`. To go live, write a source that fetches those fields from the HIVE backend and pass it to `useDisplayData` in `src/App.tsx` in place of `sampleSource`. A failed refresh keeps the last good snapshot.

Tokens and credentials (Slack, Microsoft Graph, Meta, LinkedIn) belong on the backend only. This app has **no browser environment variables and no `.env`**, so there is nothing secret to leak into the bundle. Add a public, non-secret option to `src/config.ts` if one is ever needed.

## Skeleton limits

- No integrations, backend, authentication, admin screen, or deployment. The blank sample source is the only data.
- QR codes are not generated here. The slide shows a labelled "Post QR" placeholder until a post supplies a server-made QR image.
- Calendar days show up to five events and Slack columns up to three messages (two lines each); crowded real content will need layout tuning against real data.
- Layout is verified at 3840×2160 and 1600×1000 in a desktop browser, not yet on the actual TV, player laptop or from across the room. See [verification](docs/verification.md) for checks and limits.

## More documentation

- [docs/microsoft-outlook.md](docs/microsoft-outlook.md)
- [docs/slack.md](docs/slack.md)
- [docs/pending-inputs.md](docs/pending-inputs.md)
- [docs/windows-player.md](docs/windows-player.md)
- [docs/architecture.md](docs/architecture.md)
- [docs/social.md](docs/social.md)
- [docs/verification.md](docs/verification.md)
