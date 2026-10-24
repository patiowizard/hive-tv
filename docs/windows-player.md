# Windows laptop playback

Target: the user's dedicated Windows laptop, attached to the room TV, using Firefox in full screen. Exact Windows/browser versions are pending. These are setup instructions, not changes already applied to that laptop.

## Keeping the display awake

For an on-device test, open `/display?awake=1`. The optional status overlay shows `active` only after the browser grants a lock; it also reports `requesting`, `denied` (including the browser's reason), `unsupported` or `released`. Click the page to retry, or let automatic recovery run. **Hide status** returns to the normal display, which requests the same wake lock without the overlay. An active lock confirms the browser request, not an exemption from Windows sign-in policy.

`/display` automatically requests a screen wake lock while its tab is visible. It reacquires it after returning to the tab, on browser activation or interaction, and retries every 30 seconds if the OS releases or denies it. Leaving the display releases the lock; `/admin` and the development preview do not request one. No click or mouse movement is normally needed.

This uses the browser's [Screen Wake Lock API](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API) and requires HTTPS (or localhost) and a supported browser. Low battery, power-saving mode, browser permissions or Windows policy can deny it. It cannot wake a computer that is already asleep, recover a closed browser, or override lid-close behavior or a TV's own sleep timer.

Plugged-in screen and sleep timeouts can be set to Never for unattended playback, but those settings do not establish that Windows will leave a sign-in session unlocked. The user reports that these settings are already Never on the Purdue laptop and it still asks for sign-in. Keep `/display` as the visible tab and check Firefox's site permission if it blocks keeping the screen awake. Verify past the laptop's former idle interval on the actual Windows/HDMI setup.

### Research: media playback and managed session locks (2026-10-24)

Confirmed symptom: on return, **Windows asks the user to sign in**. This establishes a locked session; it does not establish whether the machine also suspended or which policy triggered the lock. Purdue management is a plausible cause, not a verified diagnosis.

- **Native wake lock is the intended website mechanism.** [Mozilla's API documentation](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API) describes a visible HTTPS page requesting a lock and reacquiring after release. The implementation initially saved in `a9d7cd4`, plus test status in `2c39b0b`, was deployed on 2026-10-24. It has not been tested on the Windows laptop.
- **Firefox's video and screen requests share the OS request type.** In the [current Windows source](https://searchfox.org/firefox-main/source/widget/windows/nsAppShell.cpp), both `screen` and `video-playing` map to `PowerRequestDisplayRequired`, through `PowerSetRequest`. The [JavaScript sentinel implementation](https://searchfox.org/firefox-main/source/dom/power/WakeLockSentinel.cpp) acquires the `screen` topic. Audible media separately requests execution. This supports using the native screen API for the dashboard; it does not prove identical behavior for every media scenario or installed Firefox version.
- **NoSleep.js is not a stronger native API.** Its [implementation](https://github.com/richtr/NoSleep.js/blob/master/src/index.js) selects `navigator.wakeLock.request('screen')` when supported. Its legacy branch plays a small looping video. A rejected native request is rethrown rather than automatically falling back to video. Chromium also explicitly [excluded hidden muted video from taking screen locks](https://chromium.googlesource.com/chromium/src/+/a0743f978ed3dd32db13a1d1fb371ab21cca1b8b). A hidden loop is a compatibility experiment, not a proven fix for this laptop.
- **Power requests and sign-in policy are separate.** [Microsoft's inactivity-lock documentation](https://learn.microsoft.com/en-us/previous-versions/windows/it-pro/windows-10/security/threat-protection/security-policy-settings/interactive-logon-machine-inactivity-limit) describes locking based on user-input inactivity. A granted power request is not proof that an institution's inactivity-lock policy is disabled. Do not promise that media playback or the screen API bypasses it.
- **Unattended signage includes device configuration.** [Screenly's browser-player guide](https://www.screenly.io/docs/anywhere/platforms/browser/guides/run-unattended/) pairs full-screen/startup configuration with device power/screensaver setup. [Microsoft Assigned Access](https://learn.microsoft.com/en-us/windows/configuration/assigned-access/) provides a restricted, automatically restarted Edge kiosk suitable for digital signage. An institution-managed kiosk configuration is the durable option if the normal user's session must auto-lock; F11 alone does not configure it.

Next on-device verification: open the deployed `/display?awake=1`, check whether the native request is granted or denied, and leave the page visible beyond the observed lock interval. If staff have access, `powercfg /requests` is a [read-only check of active Windows power requests](https://learn.microsoft.com/en-us/windows-hardware/design/device-experiences/powercfg-command-line-options#requests); look for Firefox under DISPLAY. Compare continuous foreground YouTube playback over the same interval on the same machine. If a held display request still leads to sign-in, have Purdue IT check the effective inactivity/screensaver/device-lock policy and configure the laptop for signage. If YouTube remains unlocked while the dashboard fails, compare browser permission and DISPLAY/SYSTEM requests before considering a media fallback. Do not change request overrides or security policy as a diagnostic step.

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
