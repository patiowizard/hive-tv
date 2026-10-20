# Draft verification — 2026-10-20

- `npm test`: **30 passed**, covering schedule/fade boundaries, loop/platform alternation, preview input validation, Purdue-local day/week calculations, DST, year/leap-day boundaries, and event-to-day grouping.
- `npm run build`: passed, including TypeScript checking and a production Vite build.
- Chromium: actual **3840 × 2160** renders of all four slides; correct original logo dimensions; fonts loaded locally; no page errors, failed responses, or third-party requests.
- Source logo bytes preserved; the full-4K logo browser screenshot matches the original pixel for pixel.
- Non-logo display text meets the brand's proportional minimum (at least 86px on the 3840px-wide stage); preview controls are ordinary screen UI and use smaller screen-pixel text.
- 1600 × 1000 viewport: uniform 1600 × 900 stage with 50px black bars above and below.
- Accelerated real-browser playback: intermediate crossfade opacity observed, next loop social changes to LinkedIn, pause works, and manual slide jumps work.
- Calendar: correct current day, and a separate fixed-date browser check confirms the December 2026–January 2027 heading includes both years once and fits the stage.

After the user's text-density feedback, the main heading is 168px (previously 240px), captions have eight lines (previously four), and Slack accommodates four two-line messages per column (previously three). A temporary browser-only layout check used the user's feedback text to fill the caption and both message lists: all four entries fit each column, and the eight-line caption clears the QR row. No test messages were saved to the application or its exported previews. Final density still needs real content and physical-room review.

Limits: no live source connections, physical TV/HDMI verification, Windows configuration, overnight soak, or full real-time eight-minute browser loop has been completed. The two-minute schedule is covered by unit tests; browser timing was exercised through the bounded accelerated preview mode. This is a local skeleton, with later connections and physical commissioning documented separately.
