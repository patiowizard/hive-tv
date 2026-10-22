# Pending inputs and connection checklist

Updated 2026-10-21. Keep unresolved choices as placeholders in the local draft. No secret belongs in this file or in GitHub.

## Confirmed by the user

- A dedicated Windows laptop opens a full-screen browser on the main-room TV.
- Target output is 4K landscape; use the supplied video-wall artwork for the logo slide.
- Four slide types: video-wall/logo, recent social post plus QR, weekly Outlook calendar, and the two Slack channels together.
- Both Instagram and LinkedIn are social sources. Alternating platforms on successive social-slide visits remains the proposed scheduling behavior.
- Two minutes per slide; fading between slides. One second is the proposed fade duration.
- The supplied `purduehive-dev/hivecohort` reference was empty. The user then directed use of the existing HIVE brand; no frontend-reference access is outstanding.
- First draft used blank integrations. User subsequently authorized implementing Slack polling; Microsoft remains a placeholder; social sources now refresh hourly.
- Both Slack channel IDs are supplied and live read access is verified.

## Collect when ready

| Area | Missing input | Current placeholder |
| --- | --- | --- |
| Domain | Hostname, DNS owner, and future access method | Localhost only. |
| Display | Confirm HDMI output at 3840 × 2160, Windows/browser version, viewing distance | 16:9 4K design target; browser-preview validation before physical commissioning. |
| Windows startup | Dedicated login/profile, launch behavior, power and update policy | Manual browser launch/full-screen for the draft. |
| Microsoft calendar | Calendar name, owner address, mailbox/shared/resource/Group type, ID | Empty weekly calendar; no verified events. |
| Microsoft approval | IT owner, registration, approved hosting, permission/scoping decision | [IT email draft and setup](microsoft-outlook.md). |
| Microsoft identifiers | Tenant ID, client ID, service-principal object ID, mailbox/group/calendar IDs | Backend-only connector configuration to implement later. |
| Microsoft credential | Approved certificate/credential method, expiry, rotation owner | Secure transfer/storage later; no credential collected for skeleton. |
| Slack installation | Credential rotation owner and future maintenance | Workspace URL is configured and pinned; live bot/workspace access verified; installation complete. |
| Slack channels | Real edit/delete/outage commissioning and room-distance review | Announcements `C0BTUAA2NVC` and social-events `C0CAWJHR7L4` both report `ok`. |
| Slack app | Real edit/delete and outage commissioning | [Polling app setup](slack.md); no events/socket token needed. |
| Slack content | Room-audience approval, retention period, author names, attachment/thread policy | Proposed top-level text only, last seven days. |
| Instagram | Ongoing credential/download maintenance and TV commissioning | Owned-media API connected; music-backed public reel video verified and cached. See [social operation](social.md). |
| LinkedIn | Public Page/embed availability and TV commissioning | Hourly public Page lookup; official embed scrolls beside a fixed QR. No LinkedIn API required. |
| Social QR | Physical TV scan test | Real retrieved permalinks and matching generated QR codes are connected. |
| Administration | Owner and eventual per-device pairing/revocation choice | Shared display-code login implemented; 30-day cookies, no admin UI. |
| Homelab rollout | Approved container/network/port/storage, HTTPS/tunnel settings, backup/rotation owners | No server or DNS changes during local build. |

## Later connection order

1. Resolve calendar identity and send the reviewed IT request yourself.
2. Install/invite the Slack app and fill the bot token privately; run the checker for announcements.
3. Maintain the connected social credentials, public fetch and matching post/QR; see [social operation](social.md).
4. Add remaining backend adapters. Slack backend and private file storage are implemented; frontend configuration remains non-secret.
5. Validate each source independently, including edits/deletions, authorization failure, stale data, and matching post/QR.
6. Review the concrete homelab deployment proposal and commission the actual 4K TV and Windows player.

An integration is connected only after a real read test passes. Empty placeholders are not evidence that there are no events, posts, or channel messages.

## Density tuning once connected

User requested much smaller Slack text, full paragraphs, natural row heights, newest at the bottom, a soft top fade and rendered emoji. Implemented 57.6px body text, 48px author names and 40.8px times on the 4K stage, with full recent message bodies and slow scrolling for a newest message taller than its column. Days are separated by a title-style date/Today label with one gold line underneath. Here/channel broadcast mentions are hidden. This is a per-piece exception to the usual graphic size minimum. Instagram preserves full caption paragraphs and scrolls within the existing eight-line viewport. Review physical viewing distance before settling the final sizes; custom workspace emoji still need a separate authorized media integration.

## Live Slack validation — 2026-10-21

User installed/added the app and saved the token in the private external configuration. Announcements history and member-name lookup passed; the restarted backend returned ten recent messages through the authenticated display API. Social-events remains unconfigured and empty. Anonymous API access returns 401. No source messages were posted, edited or deleted for this check; those behavior tests and physical-room review remain commissioning items.
