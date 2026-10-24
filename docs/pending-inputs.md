# Pending inputs and connection checklist

Updated 2026-10-23. v1 excludes the calendar while Microsoft access and its connector are pending. No secret belongs in this file or in GitHub.

## Confirmed by the user

- A dedicated Windows laptop opens a full-screen browser on the main-room TV.
- Target output is 4K landscape; use the supplied video-wall artwork for the logo slide.
- v1 has three slide types: video-wall/logo, recent social post plus QR, and the two Slack channels together. Outlook calendar is deferred beyond v1.
- Both Instagram and LinkedIn are social sources. Alternating platforms on successive social-slide visits remains the proposed scheduling behavior.
- Two minutes per slide; fading between slides. One second is the proposed fade duration.
- The supplied `purduehive-dev/hivecohort` reference was empty. The user then directed use of the existing HIVE brand; no frontend-reference access is outstanding.
- First draft used blank integrations. Slack polling and hourly social refresh are now connected; Microsoft remains unimplemented and is excluded from the v1 display.
- Both Slack channel IDs are supplied and live read access is verified.

## Collect when ready

| Area | Missing input | Current placeholder |
| --- | --- | --- |
| Domain | Future HIVE website migration; public-IP maintenance | hive.andresmakes.net approved, DNS-only HTTPS through existing NPM. |
| Display | Confirm HDMI output at 3840 × 2160, Windows/browser version, viewing distance | 16:9 4K design target; browser-preview validation before physical commissioning. |
| Windows startup | Dedicated login/profile, launch behavior, power and update policy | Manual browser launch/full-screen for the draft. |
| Microsoft calendar (after v1) | Calendar name, owner address, mailbox/shared/resource/Group type, ID | Excluded from display; no verified events or connector. |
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
| Administration | Eventual per-device identities and account ownership | Separate admin login, durations/uploads and remote hold/resume implemented; public display authorized. |
| Homelab rollout | Physical TV/overnight commissioning, backup/rotation and public-IP maintenance | HIVE-TV bridge4174 and /mnt/user/appdata/hive-tv approved; see deployment guide for verified rollout. |

## Later connection order

1. Maintain both connected Slack channels and the social credentials, public fetch and matching post/QR; see [social operation](social.md).
2. Validate real edits/deletions, authorization failure, stale data, and physical QR scanning.
3. Review the concrete hosting proposal and commission the actual 4K TV and Windows player for v1.
4. After Microsoft approval, resolve calendar identity, implement and verify the connector, then restore the calendar slide in a later version.

An integration is connected only after a real read test passes. Empty placeholders are not evidence that there are no events, posts, or channel messages.

## Density tuning once connected

User requested much smaller Slack text, full paragraphs, natural row heights, newest at the bottom, a soft top fade and rendered emoji. Implemented 57.6 px body text, 48 px author names and 40.8 px times on the 4K stage, with full recent message bodies and slow scrolling for a newest message taller than its column. Days are separated by a title-style date/Today label with one gold line underneath. Here/channel broadcast mentions are hidden. This is a per-piece exception to the usual graphic size minimum. Instagram preserves full caption paragraphs and scrolls within the existing eight-line viewport. Review physical viewing distance before settling the final sizes; custom workspace emoji still need a separate authorized media integration.

## Live Slack validation — 2026-10-21

User installed/added the app and saved the token in the private external configuration. Announcements history and member-name lookup passed; the restarted backend returned ten recent messages through the authenticated display API. Social-events remains unconfigured and empty. Anonymous API access returns 401. No source messages were posted, edited or deleted for this check; those behavior tests and physical-room review remain commissioning items.
