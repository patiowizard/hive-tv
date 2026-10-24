# Windows laptop playback

Target: the user's dedicated Windows laptop, attached to the room TV, using Firefox in full screen. Exact Windows/browser versions are pending. These are setup instructions, not changes already applied to that laptop.

## Keeping the display awake

`/display` automatically requests a screen wake lock while its tab is visible. It reacquires it after returning to the tab, on browser activation or interaction, and retries every 30 seconds if the OS releases or denies it. Leaving the display releases the lock; `/admin` and the development preview do not request one. No click or mouse movement is normally needed.

This uses the browser's [Screen Wake Lock API](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API) and requires HTTPS (or localhost) and a supported browser. Low battery, power-saving mode, browser permissions or Windows policy can deny it. It cannot wake a computer that is already asleep, recover a closed browser, or override lid-close behavior or a TV's own sleep timer.

For reliable unattended playback, plug the laptop in and set both **turn off screen** and **sleep** to **Never when plugged in** in Windows Settings → System → Power & battery → Screen and sleep (wording varies by Windows version). Battery settings can stay as they are. Keep `/display` as the visible tab and check Firefox's site permission if it blocks keeping the screen awake. Verify past the laptop's former sleep timeout on the actual Windows/HDMI setup.

## Local review on this development machine

From the repository folder, install with `npm ci`, then run `npm run dev`. Open the localhost URL reported by Vite. The developer server is intended for local development; it is not the production hosting server.

`localhost` means the computer opening the browser. The Windows laptop cannot load this development machine's localhost address unless the project is also run on Windows or a separate, deliberately configured LAN route is provided. For this deployment, the Windows laptop opens https://hive.andresmakes.net/display instead.

## Initial TV setup

1. Connect the laptop to power and to the TV by HDMI. Set the TV output to **3840 × 2160** at a supported refresh rate, using the screen's native aspect ratio and no overscan. Confirm the HDMI port/cable/adapter can deliver that output. Windows scaling and browser zoom affect sharpness; inspect the original logo at the actual screen, and use 100% browser zoom as the starting point.
2. Use a dedicated persistent browser profile. This installation has a public display and requires no display login; keep administration on a separate laptop. If private display mode is enabled later, use its separate display code, never a source token. Open https://hive.andresmakes.net/display, move it to the TV, and press **F11** for normal full-screen playback.
3. Set plugged-in screen/sleep timeouts for display hours so the TV session remains visible. Disable the screensaver and decide lid-close behavior if operating closed, while keeping the laptop ventilated. Organization policy may restrict these settings. [Microsoft power settings](https://support.microsoft.com/en-gb/windows/experience/power-battery/power-settings-in-windows-11).
4. Suppress desktop notifications during display hours. Schedule OS/browser updates outside room hours, retain normal updates, and check that the screen resumes correctly afterward.
5. After choosing the browser and Windows account, add launch-at-sign-in through Startup or Task Scheduler and verify the URL, browser profile, screen placement, and full-screen restoration. A startup task after login does not itself log Windows in. Record whether restart recovery can be automatic or needs a staff sign-in; do not weaken a managed device's login policy without its owner's direction.

## Kiosk mode is a separate choice

Normal full-screen browsing is sufficient for this draft. Edge kiosk mode is an alternative with separate session and restart behavior; test it with future pairing/caching before adoption. Microsoft documents the full-screen kiosk command, InPrivate operation, and the need for a separate mechanism to restart a closed browser. Do not assume kiosk mode preserves device cookies or provides a watchdog. [Edge kiosk documentation](https://learn.microsoft.com/en-us/deployedge/microsoft-edge-configure-kiosk-mode).

## Commissioning checklist

- Verify the saved rotation and timing, including uploaded event artwork and manual hold/resume from a separate laptop at /admin. The initial three-slide schedule takes six minutes.
- See both social platforms on successive loops; allow twelve minutes to review two complete loops.
- Read captions and channel labels and scan both QR codes from the room's normal seating distance.
- Verify Slack date/Today labels in Purdue local time, including a laptop whose OS timezone differs. Calendar is excluded from v1.
- Test browser close/reopen, Windows restart/sign-in, HDMI unplug/replug, Wi-Fi outage/recovery, and TV power/input restoration.
- When real sources are added, verify tokens never reach the browser and unavailable/stale states are clear.
- Leave the player running overnight before treating it as unattended signage.

Slack and social are connected. Check the deployment guide for server rollout status; Windows startup and physical commissioning remain pending. Guaranteed offline/reboot recovery is not implemented. See [architecture](architecture.md) for the current session lifetime and deployment boundary.
