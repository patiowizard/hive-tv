# Pending inputs and connection checklist

Updated 2026-10-20. Keep unresolved choices as placeholders in the local draft. No secret belongs in this file or in GitHub.

## Confirmed by the user

- A dedicated Windows laptop opens a full-screen browser on the main-room TV.
- Target output is 4K landscape; use the supplied video-wall artwork for the logo slide.
- Four slide types: video-wall/logo, recent social post plus QR, weekly Outlook calendar, and the two Slack channels together.
- Both Instagram and LinkedIn are social sources. Alternating platforms on successive social-slide visits remains the proposed scheduling behavior.
- Two minutes per slide; fading between slides. One second is the proposed fade duration.
- The supplied `purduehive-dev/hivecohort` reference was empty. The user then directed use of the existing HIVE brand; no frontend-reference access is outstanding.
- Build the first draft locally with blank integration examples. Do not connect Slack or Microsoft yet.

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
| Slack workspace | Workspace URL/team ID and app-install approver | No connection. |
| Slack channels | Exact IDs and public/private status for `#announcements` and `#social-events` | Empty named columns. |
| Slack app | App ID, bot membership, approved scopes/events, backend token references | [Internal app setup](slack.md). |
| Slack content | Room-audience approval, retention period, author names, attachment/thread policy | Proposed top-level text only, last seven days. |
| Instagram | Confirm owned professional account, app eligibility, API approval and permissions | Blank latest-post placeholder; no claim of a recent post. |
| LinkedIn | Confirm HIVE Page/organization identifier, Page role, developer product/API access | Blank latest-post placeholder. |
| Social QR | Real permalink and artwork for each retrieved post | No invented post URL; generate matching QR only when real/manual approved content exists. |
| Administration | Admin owner, authentication and TV pairing choice | Not implied by a visual skeleton. |
| Homelab rollout | Approved container/network/port/storage, HTTPS/tunnel settings, backup/rotation owners | No server or DNS changes during local build. |

## Later connection order

1. Resolve calendar identity and send the reviewed IT request yourself.
2. Approve/install the internal Slack app and collect its channel IDs.
3. Confirm social developer access; if API eligibility is delayed, choose an explicitly manual post/image/permalink fallback.
4. Add backend adapters and protected secret storage. Frontend public configuration remains non-secret.
5. Validate each source independently, including edits/deletions, authorization failure, stale data, and matching post/QR.
6. Review the concrete homelab deployment proposal and commission the actual 4K TV and Windows player.

An integration is connected only after a real read test passes. Empty placeholders are not evidence that there are no events, posts, or channel messages.

## Density tuning once connected

User feedback: the first draft's text was too big and left too much of the TV unused; captions should show more and multiple Slack messages should fit each column. The revised draft uses smaller headings, eight caption lines and up to four two-line messages per channel. Review actual post lengths, Slack messages, calendar load and room viewing distance before settling pagination, truncation and final text scale. Treat this as direction for this TV display, not a global HIVE brand change.
