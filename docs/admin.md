# Operating the HIVE TVs

The admin now has top-level **AV | Social** navigation. AV retains the TV controls below; Social shows whether automations can send, compact keyword automations with a message preview, and readable activity; connection details are collapsed under troubleshooting. Deployed button option (actual Instagram button rendering still unverified): the message editor can opt into a URL-button test with an editable label and a preview; current live rules keep their text links unless deliberately changed. See [Using the Social panel](social-automation.md#using-the-social-panel). See [Instagram automation setup](social-automation.md) for the separate Meta setup and live-delivery gates.

One laptop opens `/display` in a full-screen browser and sends that picture to the room's TVs through HDMI. A different laptop opens `/admin`. Both use the same server; admin commands change the actual TV playback within about two seconds. This is a shared channel: every open display follows the same schedule and remote selection.

## Sign in

The display is public in this installation, including the configured Slack feed, social media and uploaded artwork. Administration requires a separate access code. The display cannot edit the schedule or upload files.

Run `node scripts/setup-admin.mjs` once on the configuration host to generate an admin code in its private `server.env`, then restart the backend. Run `node scripts/copy-admin-code.mjs` on that laptop to copy the code without printing it. Paste it into `/admin`. These scripts use `HIVE_TV_CONFIG` or the default private state location; on the current laptop that is `~/.local/state/hive-tv/server.env`. The production server must have the same configured code if you use the laptop helper to sign in there.

Sign-in lasts up to thirty days in that browser. Sign out on shared laptops. Changing `HIVE_ADMIN_ACCESS_KEY` in the server's private configuration and restarting invalidates existing admin sessions. Never put the code in a URL, GitHub, screenshots or documentation.

## Change what is on screen

In **Switch the TVs**, click HIVE, Instagram, LinkedIn, Slack, or a saved event image. The selected slide stays up until **Resume rotation** is clicked. Resume starts at the beginning of that slide and continues the saved order. Social and Slack each cycle through the sources checked in **Slides & timing** on successive automatic loops. Manual **Show & hold** choices can still show an unchecked source.

The small display preview and progress readout follow the server's clock. They confirm what the server is directing clients to show; they are not a heartbeat or screenshot from the physical TV laptop. A sleeping or disconnected TV laptop cannot receive a command until it reconnects.

## Edit the schedule

Each slide has a duration in whole seconds, from 3 to 3,600. The final second includes the fade. Use the arrows to reorder and **In rotation** to enable or disable a slide. Keep at least one enabled. Click **Save schedule** to apply the complete change and restart automatic rotation. Unsaved edits stay in this browser and do not affect the TVs.

Under Social and Slack, **Include in automatic rotation** lets you check individual sources. For example, uncheck **#social-events** under Slack and save: every Slack slot will show **#announcements**. The Social slide works the same way for Instagram and LinkedIn. Keep at least one source checked per slide; use **In rotation** to disable the whole slide. Existing schedules start with both sources selected.

For the HIVE slide, **Replace image** uploads new artwork; **Restore original artwork** returns to the supplied default. **Add event image** creates an additional slide. A PNG, JPEG or still WebP under 15 MB is accepted; a 16:9 image fits the TVs. Other aspect ratios are contained with black space, never stretched or cropped. Up to twenty slides are supported. Uploaded files are public when display visibility is public: upload only artwork intended for the room's display.

New or replacement images need **Save schedule** before going live. Removing an event image removes its slide from the schedule; it does not immediately delete the file from storage. This preserves replacements and in-flight clients. Storage cleanup is a maintenance task; do not remove files referenced by `player.json`.

If another admin changes the schedule while you have unsaved edits, the panel preserves your draft and blocks saving until you reload the saved schedule. Remote slide selections update independently of those draft edits.

## Move to another domain or the main HIVE website

Follow [deployment and domain migration](deployment.md). The player and admin use same-origin `/api` URLs; neither contains the current hostname. Preserve the private state directory, change `HIVE_PUBLIC_ORIGIN`, configure the new HTTPS proxy/DNS, restart and sign in on the new hostname. Cookies do not transfer between domains. Embedding this app into HIVE's site needs the display/admin routes, API, uploads and frontend assets routed together, or a coordinated change to their base paths.

Agent ownership and the system map are in [AGENTS.md](../AGENTS.md). API and persistence details are in [admin-api.md](admin-api.md).

### Clock
Select **Clock → Show & hold** in AV to keep the live clock on the display. It uses Archivo Black, HIVE gold slants and honeycomb, and America/Indiana/Indianapolis time with hours, minutes and AM/PM. Resume returns to rotation; Clock can also be disabled in the schedule.
