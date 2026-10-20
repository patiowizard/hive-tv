# Instagram and LinkedIn connection preparation

Status: both accounts are selected, but this local draft does not fetch posts. The social panel and its QR area remain empty until approved content is supplied. Research reviewed 2026-10-20; confirm platform access requirements again when implementing.

## Instagram

Target account: `@hive.purdue`, as recorded in the HIVE brand facts. Confirm that an account administrator can authorize it, that it is an eligible professional account, and which Meta app/login configuration is available. The proposed read-only Instagram Login path uses basic media access; do not request publishing, comment-management, or messaging permissions merely to read the latest owned post. Meta's own API collection is the starting reference; eligibility, account/app roles, and review requirements depend on the actual setup. [Meta Instagram API collection](https://www.postman.com/meta/instagram/documentation/6yqw8pt/instagram-api).

Later backend work: record the authorized account ID, read published feed items, choose latest by publication time rather than pinned grid position, and retrieve the image/cover, exact caption excerpt, timestamp, and permalink. Protect the token server-side and implement its applicable refresh/expiry process. Cache media only under applicable platform rules; re-fetch expiring media URLs and remove deleted posts. No scraping or Instagram browser-password automation is part of this plan.

## LinkedIn

Target Page: Purdue HIVE (`https://www.linkedin.com/company/purdue-hive/`). Collect its organization identifier and verify the authorizing member has an eligible Page role and the app has the needed developer product access. The Posts API documents `r_organization_social` for organization post retrieval. A Page administrator login by itself does not prove the app has access. Request reading only, rather than `w_organization_social` or posting on a person's behalf. [LinkedIn Posts API](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api).

Later backend work: implement the permitted organization-post query, stable post IDs, published timestamps, media retrieval, and public post permalinks. Use a supported versioned API header, track its sunset date, honor rate limits, and handle revoked authorization. Verify text-only/document/multi-image cases rather than assuming every post has one image.

## TV behavior

- Alternate latest Instagram and latest LinkedIn posts on successive visits to the social slide; each keeps the two-minute slot. This is the proposed schedule, configurable later.
- Fetch the real permalink and generate its QR with the HIVE single-path SVG QR generator. Update media and matching QR together between visits; keep the quiet-zone mat and scan-test at the TV.
- Initially use carousel covers and Reel thumbnails. Actual video would need deliberate playback and accurate captions.
- If API access is delayed, an explicitly manual approved image/permalink can be a later fallback. Manual content is not automatic syncing, and a profile QR is not a post QR.

## Values to collect later

- Account/Page administrator and responsible app owner.
- Meta account/app identifiers and approved access setup.
- LinkedIn organization/app identifiers, developer product approval, and eligible Page role.
- Backend-only credential references, expiry/rotation owner, and authorization/reconnect procedure.
- Approved manual fallback, if needed.

Do not paste tokens, client secrets, private keys, or passwords into this repository, its issue tracker, browser source, or `VITE_*` variables. The current frontend has no secure place to use them. See [architecture](architecture.md) for the later backend boundary.
