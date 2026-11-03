# Instagram comment automations

Deployed from c266078 on 2026-11-02. Social is connected to @hive.purdue through Unified Login using explicit account17841427007360632 on Facebook Graph. HIVE identity, actual comment reads and the parent app comments subscription are verified. A fresh real comment notification was accepted on 2026-11-02 and matched to the API comment. An authorized live test on 2026-11-02 confirmed both a private message and its public acknowledgment were sent; the user supplied the received DM screenshot. After that test both controls were restored off. The user subsequently authorized deploying the simplified UI and enabling ongoing delivery; appb78c3bc is now deployed with the optional button editor, the server send gate is true, global pause is false and the drive rule has no end date. See the deployment guide for current rollout and rollback evidence. The TV feed retains its separate legacy token/refresher. Protected credentials and the last-login diagnostic never enter display APIs. /admin/av and /admin/social share the existing admin login and preserve drafts when switching sections.

## Existing app audit

The [Unified Login migration](#unified-login-migration--2026-11-02) is deployed from c266078 on 2026-11-02 and connected. Real comment reads and a fresh authentic comment event are verified. The authorized one-comment outbound test passed; ongoing delivery was subsequently enabled by explicit user request. The legacy credential remains solely with the TV refresher and as rollback evidence.

Read-only checks of the existing local external token on 2026-10-24 verified account `@hive.purdue`, ID `39304344829209849`, and successful comment reads. No comment content was retained. `GET /{account-id}/subscribed_apps` returned an empty list. Token-scope enumeration was unsupported, so no exact granted-scope list is claimed. The local config lacked the new account-ID setting, app secret, verify token and live-send opt-in. Production configuration and Meta dashboard review/business verification were not inspected or changed.

The API remains **Instagram API with Instagram Login** at `graph.instagram.com`; no Facebook Page login migration is needed. This integration uses an Instagram User access token in the existing private `ig_token` file. The existing media refresh remains its sole refresh owner. The automation client rereads that file and never refreshes it independently.

For the move to the official HIVE domain/server, use the maintained [migration inventory and cutover sequence](deployment.md#domain-migration-and-a-future-hive-website), including the Meta callback, credentials, database, workers and host-specific helpers.

## Private configuration and Meta setup

Use the existing mode-600 `server.env` in the persistent state directory. Fill these values privately using the deployment's established private editor; never put the app secret or token in chat, git, screenshots or browser storage:

```dotenv
HIVE_INSTAGRAM_ACCOUNT_ID=39304344829209849
HIVE_INSTAGRAM_WEBHOOK_ACCOUNT_ID=17841427007360632
HIVE_META_APP_SECRET=
HIVE_META_VERIFY_TOKEN=
HIVE_META_API_VERSION=v26.0
HIVE_SOCIAL_SEND_ENABLED=false
```

To save only the app secret from your own terminal, run `python3 scripts/save-instagram-secret.py`. It prompts with hidden input, passes the value through encrypted SSH stdin to the existing HIVE-TV container, creates a mode-600 adjacent backup and atomically updates only `HIVE_META_APP_SECRET`. It prints no secret and does not restart or enable delivery.

The API profile query `me?fields=id,user_id,username` confirms both IDs belong to HIVE: `id` is `39304344829209849` (also the media owner ID), while `user_id` is `17841427007360632` (the dashboard/account webhook ID). Keep the API ID and webhook ID in their respective settings. Connection readiness checks that both are returned by the same token.

The app secret belongs to the existing Meta app, not its Instagram token. The server setup generates a strong private verify token for the handshake. Run `python3 scripts/copy-instagram-verify-token.py` on the Wayland laptop to copy the saved value directly to the clipboard without printing it, then paste that value into Meta. Changing private config requires restarting the app. Environment variables override file values. Preserve all existing configuration and `ig_token`; adding scopes requires Instagram reauthorization, while token refresh alone cannot add them.

1. In the existing Meta app's Instagram Login setup, confirm `instagram_business_basic` and `instagram_business_manage_comments`. The first private reply uses those permissions; this release does not request publishing or follow-up messaging permissions. [Private Replies](https://developers.facebook.com/documentation/instagram-platform/private-replies.md).
2. Deploy the reviewed app with the current persistent mount, public HTTPS origin and `HIVE_SOCIAL_SEND_ENABLED=false`. The callback is `${HIVE_PUBLIC_ORIGIN}/api/webhooks/instagram`. Configure this URL and the private verify token in Meta and subscribe the app to `comments`.
3. Enable HIVE's account subscription using the Instagram User token and `POST https://graph.instagram.com/v26.0/39304344829209849/subscribed_apps` with `subscribed_fields=comments`. Use a private authorized API tool. This is a separate operation from selecting the app's webhook fields. This release does not mutate Meta subscriptions from the panel.
4. Confirm Meta's production access requirements. The current webhook setup guide specifies Advanced Access for Instagram Login, business verification for production, and a published/Live app. Prepare any dashboard-requested review demonstration, privacy policy and deletion information. Standard Access for owned-account comment reads does not prove production notification eligibility. [Webhook setup](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup.md), [field permissions](https://developers.facebook.com/documentation/instagram-platform/webhooks/fields.md).
5. Use **Social → Check connection**, or `node scripts/check-instagram.mjs`. Checks are read-only, return sanitized status, and verify account identity, a comment read on recent media and the account subscription. The panel cannot verify business verification/App Review. No recent media means comment access remains unverified.
6. Create an approved rule as a draft. Preview a sample comment, check the exact text/link, then enable the rule for new comments. Higher priority wins overlapping rules; ties use stable rule ID ordering. Editing cancels already queued actions for that rule. Old events are not replayed by editing a rule.
7. Only after production readiness and approved live testing, set `HIVE_SOCIAL_SEND_ENABLED=true`, restart, check connection and press **Resume delivery**. The application additionally requires matching account identity, verified comment access, configured webhook secrets and a comments subscription before unpausing. Global delivery starts paused in a new database. Do not turn this on merely to check the panel.

## Unpublished-app test and diagnostic limits

On 2026-10-24 the user posted a test comment on `https://www.instagram.com/reel/DexI-JzxnYp/` (owned media `17989076928119755`). The media API reported five comments, but both the comments edge and comments field expansion returned zero records, with no pagination. No event POST reached the reverse proxy, and the durable inbox remained empty. The existing GET callback verification had succeeded. Outbound delivery stayed globally paused and server-disabled.

This is an incomplete access/delivery test, not proof that publication is the sole cause. Inspect the effective comment-management grant/access level and whether the token predates newly added app permissions before attributing the result to publication. The connection diagnostic currently labels comment access verified when the endpoint returns successfully; a 200 response containing an empty list establishes endpoint reachability only, not visibility of an ordinary person's actual comment. Polling is not a proven workaround while that same read returns no comments. App Review requirements for owner-only Standard Access and publication/webhook access are distinct questions; test the actual account configuration rather than promising that every comment automation requires publication.

### Retest on 2026-10-26

The supplied Instagram screenshot visibly contains the user's `andres.makes` comment “Great work guys!” on the same Reel, plus other comments. A fresh API query still reports `comments_count=5` but returns zero comment records, with no next page. No webhook event POSTs or inbox events have appeared. The token remains valid for the HIVE profile and media; a successful empty comments response is not proof that actual comments are accessible.

The live account subscription had changed to `messages` only (observed through both account IDs). Restored it to `comments` only and verified the result. This configuration difference is a separate possible cause of missing notifications; it does not establish the cause of empty reads or prove that publication is necessary. Existing comments will not serve as a fresh-event test simply by re-reading them.

Initial fresh-token diagnostic: generate a fresh token through the existing app's Instagram dashboard and run `python3 scripts/check-instagram-candidate.py` locally. Hidden input goes directly over encrypted SSH stdin; it validates the same HIVE account/media and checks this Reel, then stores only `ig_token_candidate` (mode 600) for inspection. It never replaces `ig_token`, changes configuration, refreshes credentials, restarts the server or enables delivery. Any prior candidate receives a protected adjacent backup. Candidate lifetime/permission results must be assessed before promoting it; the regular worker never reads the candidate file. [Meta's getting-started guide](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/get-started.md) distinguishes dashboard-generated long-lived tokens from short-lived business-login tokens.

### Confirmed grant after adding the correct permission

The user's 2026-10-26 Permissions and features screenshots showed `instagram_manage_comments` ready for testing while **`instagram_business_manage_comments` was still absent (+ Add)**. After adding the Instagram Login variant, the user generated another candidate. Private comparison confirmed it differs from both the prior candidate and the unchanged production token. Direct reads with that new candidate still return zero records from the five-comment Reel; the inbox remains empty and account subscription is `comments`.

The supplied Access Token Debugger screenshot now confirms the candidate is valid, belongs to Instagram app `1813226236682042` (HIVE Social Feed-IG), has HIVE's expected app-scoped user ID, and explicitly includes `instagram_business_manage_comments` alongside the other granted business scopes. Missing token scope and accidental reuse of the previous candidate are no longer supported explanations for this candidate's empty result. Production credentials and delivery gates were not changed.

Targeted research now makes Development/Unpublished mode the strongest-supported remaining explanation for the Instagram Login empty reads; do not require further tester changes as the next step. This is still a diagnosis to confirm on HIVE, not a verified fix. Complete legitimate required app metadata/policy URLs and assess the Publish requirements, then compare the exact same read before/after a separately authorized Live transition while outbound automation remains off. Publication, App Review and business verification are distinct gates.

### Research into all-comments filtering — 2026-10-26

User challenged the tester-specific explanation because **none** of the Reel's other visible comments are returned. Rechecked the latest candidate with direct raw HTTP calls, bypassing `InstagramClient` and application filtering. Both `/v26.0/17989076928119755/comments?limit=100` and the minimal `fields=id,text` version return HTTP 200, `data: []`, paging cursors and no next page. Combined with the correct media permalink/count and the debugger-confirmed valid comment scope, this rules out our response parser, optional username field and stale candidate as the explanation. No tokens were logged or placed in request URLs; production token and delivery gates were unchanged.

Primary firsthand reports matching this symptom:

- [OpenReply issue #64, reporter's resolution](https://github.com/diwenne/openreply/issues/64): Instagram Login, nonzero count, empty raw response, correct media and **accepted Instagram tester**. The reporter says publishing the app fixed reads on the next call without another change. The report remains community evidence, not a Meta guarantee for HIVE.
- [Original Stack Overflow report and firsthand solution](https://stackoverflow.com/questions/78792152/the-instagram-api-is-returning-no-comments-data-for-the-specified-post/78806543): correct business-basic/comment scopes but no comments; the solution reports switching to Live. Later commenters describe the newer Publish navigation. These reports do not establish that every current account can publish without its displayed requirements.
- [ReplyAgent developer's firsthand account](https://blog.koorevaar.com/articles/instagram-reply-agent-the-setup-was-the-hard-part): tester/self comments were also empty. Adding the permission to the app, regenerating the token and switching Live resolved it; the author reports non-role comments then worked with Standard Access. This supports testing Live before making more tester-role changes.

Meta's [comment-moderation requirements](https://developers.facebook.com/documentation/instagram-platform/comment-moderation.md) specify Standard Access for owned/managed professional accounts; its [App Review scenario table](https://developers.facebook.com/documentation/instagram-platform/app-review.md) lists App Review as not required for that owner-only model. Its [webhook setup guide](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup.md) explicitly requires Published/Live for notifications and lists additional production access requirements. Treat these separately; do not equate an app permission's Ready for testing label, token scope, publication, Advanced Access, App Review and business verification.

The current host/credential pairing is correct for the selected path: an Instagram Login user token on `graph.instagram.com`. A [separate firsthand account](https://blogs.rajubk.com/blog/instagram-comments-that-looked-app-review-gated-but-werent) reports success by switching integration paths to a Facebook Page token on `graph.facebook.com`. That would require a deliberate credential/login architecture change, not merely changing our hostname or trying this Instagram token on the other host. It is an alternative to assess only if the current path's launch requirements cannot be met.

Next: prepare the actual privacy/deletion instructions required by HIVE's Publish screen, check its remaining requirements, and only with authorization make the app Live while leaving the server send gate false and global pause true. Then repeat this exact read with the same candidate and test a **new** actual webhook event. Until that comparison succeeds, the root cause remains strongly supported by research but not proven by HIVE's own before/after test.

### Wingchat live-dashboard audit — 2026-10-26

User named this investigation **Wingchat — Instagram comment automation setup** and asked for direct browser inspection of the claim that publication is unnecessary. Inspected the existing signed-in Meta session through FoxPilot; no new login, app edits, token generation, publication, verification submission or outbound test was performed.

Confirmed directly in Meta:

- Parent app **HIVE Social Feed**, ID `2190379221862267`; Instagram app **HIVE Social Feed-IG**, ID `1813226236682042`. The dashboard reports the parent app **Unpublished**.
- **API setup with Instagram login → Configure webhooks** explicitly states: “To receive webhooks, your app must be in published state.” The configured callback is `https://hive.andresmakes.net/api/webhooks/instagram`; app-level `comments` is subscribed at v26.0. Several other app-level fields are also subscribed. This audit did not alter them; the account-level subscription remains only `comments`.
- **Permissions and features** lists `instagram_business_basic`, `instagram_business_manage_comments`, `instagram_business_manage_insights` and `instagram_business_manage_messages` as **Ready for testing**. This label is not a granted Advanced Access or production-delivery confirmation. The API-call counters are not used as proof that read requests succeeded or failed.
- **Publish** lists a privacy-policy URL, data-deletion URL and business verification; **Purdue HIVE** is **Unverified** and the final Publish button is disabled. **App settings → Basic** confirms the privacy-policy and deletion-instructions URL fields are empty; category is unselected. No invented policy URL was entered, and the business portfolio was not detached to evade verification.
- **App Review** is **Not submitted**, with nothing added to the submission. **Roles** lists `hive.purdue` as an Instagram Tester. Neither listing proves the scope of real-comment access; tester roles were not changed.

Repeated read-only remote API checks with both `ig_token` and `ig_token_candidate`: each resolves to the same expected HIVE API/webhook IDs, the supplied Reel reports `comments_count=5`, and `/comments?fields=id&limit=100` returns HTTP 200 with zero rows and no next page. Each reports account subscription `comments`. The server send gate remains false; neither credential was replaced. This audit did not query or change the global pause state.

Re-fetched Meta's primary documentation directly (the web-search reader could not open these pages, but their `.md` endpoints returned HTTP 200):

- [App Review scenario table](https://developers.facebook.com/documentation/instagram-platform/app-review.md): owner/managed-business use with Standard Access does not require App Review.
- [Platform overview](https://developers.facebook.com/documentation/instagram-platform/overview.md): Standard Access suffices for owned/managed professional accounts; some features may be limited without Advanced Access. This access-level statement does not promise webhook delivery from an unpublished app.
- [Webhook setup requirements](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup.md): publication/Live is required for app-user notifications; the Instagram Login column specifies Advanced Access and business verification for production, and comment notifications have a field-specific Advanced Access requirement.
- [Comment moderation](https://developers.facebook.com/documentation/instagram-platform/comment-moderation.md): supports API reads as well as webhook notifications and permits Standard Access for owned/managed accounts. Polling would be a separate implementation, and cannot currently recover the missing comments because the underlying read is empty.
- [General app modes](https://developers.facebook.com/documentation/development/build-and-test/app-modes.md): Development mode permits role-user testing. This general test capability does not override the Instagram webhook-specific publication warning or establish ordinary-comment delivery.

**Finding:** skipping App Review for owner-only API use and keeping an app Unpublished are different claims. The current deployed Instagram Login webhook route has a directly confirmed publication prerequisite. Publication alone has not been demonstrated to fix HIVE's empty reads or complete all production access gates. Do not promise the full automation works merely by switching Live. A Facebook Login/Page-token route would be a separate credential/client migration; it was not tested here, and the current webhook guide still lists publication and comment-specific access requirements for that path.

**Next:** prepare truthful privacy/deletion pages and resolve the displayed verification/access requirements; obtain explicit authorization before publishing or activating delivery. Keep sends disabled during a same-token before/after comment read and a new real webhook-event test. Until that comparison succeeds, the empty-read cause remains a supported hypothesis, not a confirmed repair.

### Institution verification and the role-only exception — 2026-10-26

User: “I can't do the business verification because whose phone number do I use?” and “We're barely a fucking company. We're just like an educational institution.” HIVE is a Purdue unit; do not invent a separate legal company for it.

Opened the existing portfolio's verification information flow, retained its default United States country and inspected the next screen without entering organization/contact details or submitting a verification request. **Select your business type** includes **Institution**, explicitly covering educational institutions, government organizations, hospitals, nonprofits and trusts. Closed the wizard at that screen without selecting a type. The displayed verification flow is therefore not limited to commercial companies.

Read the signed-in primary help pages [About business verification](https://www.facebook.com/business/help/1095661473946872) and [How to verify your business](https://www.facebook.com/business/help/2058515294227817). Meta requires the organization's real legal details and an authorized representative. It documents email, phone, text, WhatsApp and domain methods for confirming the representative's connection. Which methods this particular application will offer remains unverified because no organization information was supplied. If a phone number is needed, obtain the official institutional contact appropriate to the legal entity/documents from the responsible Purdue administrator; do not choose a personal number merely to receive a code. A Purdue email/domain method may be an alternative if the flow offers and accepts it. Assess any existing verified Purdue portfolio with its authorized owner before changing the app's organization association; no existing Purdue-wide portfolio was located or assumed in this audit.

A newly checked [general developer Business Verification guide](https://developers.facebook.com/documentation/development/release/business-verification.md) explicitly exempts apps used only by app-role users from verification. This qualifies any blanket claim that business verification is unavoidable for every owner-only app. It does not remove the directly observed Instagram webhook publication warning. The general exemption, owner-only Standard Access guidance, field-specific production requirements and this app's disabled Publish screen must be reconciled for the intended route before promising that verification is either compulsory or avoidable. Distinguish connected account/app users from ordinary people commenting on their media; do not infer that all commenters need tester roles.

The user subsequently confirmed the friend uses **his own Meta app**. His login route, delivery mechanism, app publication state and access levels remain unknown; a provider-owned automation service is no longer the working explanation. Role-only tests or another login/delivery architecture remain possibilities, not findings about the friend. No change to credentials, app permissions/ownership, subscriptions, publication or delivery was made.

### Login routes and Unified Login — 2026-10-26

User confirmed the friend has his own Meta app and asked why Facebook versus Instagram login matters, whether Meta has a universal account, and whether switching to Instagram Login would help. **HIVE already uses Instagram Login**; changing to it is not a new remedy.

Refetched Meta's current [platform overview](https://developers.facebook.com/documentation/instagram-platform/overview.md), [Unified Login overview](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login.md), [Unified Login authentication](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/authentication.md) and [webhook setup](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup.md). Meta currently documents three distinct API setups:

- Instagram Login: direct Instagram authorization, no linked Facebook Page required, Instagram User token, `instagram_business_*` permissions and `graph.instagram.com`. This is the deployed path.
- Facebook Login: a linked Facebook Page and appropriate Page access, Facebook User/Page token, `instagram_*` plus applicable Page permissions and `graph.facebook.com`.
- Unified Login: accepts Instagram or Facebook credentials without requiring a Page, requires a business portfolio, returns a Business Integration System User token and uses `graph.facebook.com`. Meta recommends it for new integrations, but HIVE's current credentials/client are not this route.

These are different authorization/token arrangements, not just alternate sign-in buttons. A shared Meta app or linked consumer accounts does not make their credentials or permissions interchangeable. Unified Login brings both credential choices into one API setup; it does not establish an exemption from publication, App Review or production-access requirements. The webhook guide still requires publication and lists production verification/access requirements. No route migration was performed, and changing login methods has not been shown to fix HIVE's comment reads or bypass the launch requirements. The friend's own-app result is useful evidence to compare once his exact API setup and delivery method are known; it does not yet establish which route he used.

## Using the Social panel

Daily use needs only the top of `/admin/social`:

- **Status** shows one plain state with the three independent controls beneath it: the Instagram connection, the **server send switch** (`HIVE_SOCIAL_SEND_ENABLED`, deployment configuration that the panel reports but cannot change) and **Delivery** (the global pause). Nothing sends unless all three allow it. While the server switch is off the panel says so and **Go live…** is disabled; it never implies that turning an automation on bypasses either control. Going live asks for confirmation because it can answer eligible comments that waited during the pause. **Pause everything** is one click.
- **Automations** are compact cards: status, the keyword, the post caption (linked to Instagram), the message and an optional public reply. **Turn on/Turn off** saves only that rule's enabled flag. A card reads **Replying** only when delivery is live and its dates allow it; otherwise **On, waiting**, **Scheduled**, **Ended** or **Off**.
- **New automation / Edit** asks four things: which post (chosen from recent captions), which keyword, the private message plus optional HTTPS link, and an optional public reply. The preview shows the exact text that is queued (shared code with the server), and **Try a comment** checks the keyword locally without sending or recording anything. Name, start/stop times, priority and manual post IDs for older posts are under **More options**; a blank name is generated from the keyword and caption. An ended rule shows a **Remove end date** shortcut.
- **Activity** uses plain labels (Sent, Waiting, Check Instagram, Not sent, Skipped, Test). Comments without a keyword are collapsed behind a count.
- **Connection and troubleshooting** (collapsed) holds connection checks, Unified Login reconnect with the last attempt, redirect/webhook URLs, worker/webhook times, the saved-rule simulation and delivery rules.

Unsaved edits survive switching between AV and Social, a revision conflict keeps the draft and offers **Load latest changes**, and leaving the page with an open editor asks first.

New automations start **Off** so saving a draft never activates it. Turn a reviewed automation on explicitly; the server switch and global delivery must also allow sending.

## Behavior and recovery

Rules target one owned post/Reel. Keywords and phrases match case-insensitively with Unicode-aware boundaries. Draft previews include disabled rules and never send. Actual delivery also checks activation time, dates, account/media ownership, top-level comment status and HIVE self-comments. One private message per commenter per rule is the product default, in addition to Meta's one private reply per comment.

The default first message is plain text plus an optional HTTPS URL. The deployed app also supports an opt-in URL-button test; existing rules remain text links unless deliberately changed. Public acknowledgment waits for confirmed private-message success in either format. Automated follow-up conversations, Live handling, publishing and scheduling remain outside this release.

### Optional URL button — deployed 2026-11-03 (not live-tested)

The user asked to work on getting the button working after the successful text-link test. Production now has **Show link as a button (test)** and an editable label (default preview: **Test Drive Signup**). Existing rules omit/empty `buttonLabel` and retain the exact text-link behavior. A button needs an HTTPS URL without embedded credentials, a label of 1–20 characters and message text at most 640 characters. The editor and saved-rule simulation show the button separately from the text.

The worker snapshots text and `{title,url}` in the private action, then sends one `recipient.comment_id` message with `message.attachment.type=template`, `template_type=button`, the original message text and a single `web_url` button. Public replies stay text-only and follow confirmed private delivery. A rejection or uncertain result never triggers a text fallback or second message; the normal unknown/retry/deduplication controls remain. Old queued text actions remain valid, and omitted labels from older clients preserve a previously saved label; an explicit empty label switches back to text links. No credential, subscription, route or permission change is required by this implementation.

Meta's primary documentation establishes the two payload parts separately, but does not confirm their combination for this connection:

- [Private Replies](https://developers.facebook.com/documentation/instagram-platform/private-replies.md) documents Unified Login on Facebook Graph, `recipient.comment_id`, and a single message; its example is text.
- [Button template](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api/button-template.md) documents the template, `web_url` button and 640-character text limit, using a recipient IGSID in its example.

The implementation combines those formats as an explicit experiment, not a claim that Instagram has accepted it. Mock transport/worker tests establish only our request format, sequencing and failure behavior. A real fresh-comment test must establish API acceptance and visible Instagram rendering before enabling buttons for an audience. Do not infer success from a local preview or HTTP mock.

Prepared test for separate approval: same post/form/message, keyword **drivebutton**, label **Test Drive Signup**, optional original public acknowledgment. Use a separate short-lived test rule so the live **drive** rule stays unchanged; do not clear deduplication or resend an already-used comment. Verify the received button opens the supplied Google Form, then disable the test rule. Keep the live text rule and its current delivery controls unchanged unless the user requests otherwise.

Private replies expire seven days after the comment. Further messaging requires a recipient response and its 24-hour window; this release does not implement it. [Meta's limits](https://developers.facebook.com/documentation/instagram-platform/private-replies.md).

**Pause all delivery** stops new dispatches; an already in-flight request may complete. Signed events continue to be stored. Resuming can process the pending eligible backlog; it does not discard it. Rule changes cancel queued copy. Invalid/expired events are skipped, temporary verification failures back off for up to five attempts, and rate-limited sends retry with bounded backoff. Permission failures pause delivery.

If a timeout or server restart leaves delivery uncertain, activity shows **unknown** and the public acknowledgment is skipped. Check the account's Instagram inbox/comment thread using the recorded comment ID. There is deliberately no blind retry button for an unknown send. Confirmed actions retain Meta IDs in the private database for reconciliation. Never manually change an unknown action to queued without establishing that it was not delivered.

## Persistence, backup and deletion

`server/social/` owns the signed ingress/parser, Instagram client, SQLite store and serial worker. `automations.sqlite` is mode 600 beneath `HIVE_TV_STATE_DIR`. Schema migrations use `PRAGMA user_version` (currently 2), reject newer unsupported versions and recover interrupted send records as unknown. One API process owns dispatch; do not run two API processes against one database. The deployed server owns the worker; an admin laptop need not stay open.

Back up the persistent state with the container stopped, or use a consistent SQLite backup. Copying the live file during a write is not a supported backup. Restore the matching database and private config together; preserve UID99/GID100 ownership in the container. A restored old backup can reintroduce old delivery state, so leave the server send gate off, reconcile activity against Instagram and only then resume. Rollback to older code must preserve the database separately rather than deleting it.

Comment/event/message bodies and synthetic previews are removed after 30 days by hourly maintenance. Pending/queued work expires after seven days. Minimal comment/author/rule/action identifiers remain as deduplication tombstones; clearing them can permit duplicate sends. Activity returns at most 100 recent records and never exposes secrets or full incoming payloads. The public TV APIs do not read or serve automation state.

For a data-deletion request: pause delivery, stop the container, identify the affected comment/author IDs and remove their rows from `inbox`, `actions` and any identifiable `simulations` with an authorized private SQLite tool. Keep delivery paused while reconciling affected rules; removing deduplication records can permit repeat delivery. Delete affected protected backups according to the same retention policy. This is an operator procedure, not a public deletion endpoint or a substitute for Meta's required deletion instructions.

## API and verification

- `GET /api/admin/session`: authenticate the shell independently of AV settings.
- `GET /api/admin/social/state`: revision, global pause, saved rules, recent activity, worker/webhook timestamps and `sendsAllowed` (the server send gate, read from configuration without a Meta call). Rule and pause responses include the same field; older clients ignore it.
- `GET /api/admin/social/connection`: read-only account/token/comment/subscription diagnostics.
- `GET /api/admin/social/media`: up to 50 recent owned posts; an older media ID may be entered manually and is verified before delivery.
- `GET /api/admin/social/login`: safe Unified Login readiness and exact redirect/webhook URLs. Remains usable to reconnect a mismatched or invalid saved credential.
- `POST /api/admin/social/login`: admin/same-origin only; creates a browser-bound ten-minute one-use OAuth state and returns the Meta login URL. Requires global pause and the server send gate off.
- `GET /api/social/instagram/callback`: public OAuth callback, validates one-use state against a Secure/HttpOnly/SameSite=Lax cookie. Exchanges the code server-side, verifies shared HIVE account/business, subscribes and checks comments, then saves the separate protected credential. Redirects to Social with a fixed sanitized status, never a token, code or upstream error. Cancellation/failure keeps the previous credential. Restart invalidates pending login attempts; start again from Social.
- `GET/POST /api/webhooks/instagram/unified`: separate challenge/signed ingress using the parent Meta app secret and the selected assigned account ID. Challenge setup is available before account connection; actual ingress requires the connected account. The old callback remains for rollback but does not ingest old-authorization events after Unified Login connects.
- `PUT /api/admin/social/rules`: `{ revision, rule }`; validates bounded text, keywords, HTTPS URLs, dates and priorities; returns the updated state. Rules are paused by setting `enabled:false`; physical deletion is not exposed.
- `PUT /api/admin/social/pause`: `{ revision, paused }`; resume enforces connection readiness and server opt-in.
- `POST /api/admin/social/simulate`: `{ mediaId, text }`; returns a proposed match and records a simulation without sending.
- `GET /api/webhooks/instagram`: Meta challenge verification.
- `POST /api/webhooks/instagram`: legacy bounded raw-body SHA256 signature verification, account allowlist, durable deduplicated ingress and prompt acknowledgment. Both webhook routes use signatures instead of admin cookies/browser Origin; the OAuth callback uses its browser-bound state check. All retain Host validation.

Admin endpoints retain separate admin-session authorization, same-origin mutations and no-store responses. Revision conflicts require reloading current state before reviewing and saving the preserved draft. The worker never logs upstream responses.

Automated coverage includes panel status precedence (server gate over pause over rule), rule status for ended/scheduled/waiting rules, draft link validation, preview-to-queue message equality, signature tampering/foreign accounts, duplicate and self/nested comments, activation/expiry, overlap priority, pause and send gates, token secrecy, verification retries, 429/403 delivery behavior, unknown outcomes, restart recovery and retention. Browser evidence uses a temporary synthetic server: draft save, matching and substring rejection, AV draft preservation, desktop/mobile rendering and zero real sends. A fresh user comment webhook was verified on 2026-11-02. Broader audience eligibility and actual private/public sends still require the applicable Meta access checks and an approved test; the sender’s app-role membership was not rechecked during this one-comment test.


## Fresh isolation test — 2026-11-02

User requested a fresh test rather than relying on previous tests, then reported posting “Awesome stuff!” and asked whether other comments were visible too. At 15:56 Indianapolis time, both saved credentials resolved to HIVE and reported the account subscribed to comments. The latest Reel DfIUcReRx5B (media 17888587932652746) reported six comments; another recent Reel reported nineteen. Direct comments-edge reads returned zero records with either token.

After the user's new comment, at 16:00 Indianapolis time, the latest Reel's count increased to seven. Both credentials still returned zero records, including zero other comments, with no next page. The durable inbox contained zero events. No comment bodies or credentials were retained by the diagnostic.

Public HTTPS health returned 200; an unsigned webhook POST returned 403 invalid_signature; a locally signed, intentionally invalid event returned 400 invalid_webhook through both the container endpoint and public HTTPS. This confirms public routing and signature validation using the configured secret, not that the secret matches Meta's dashboard or that an authentic Meta payload parses correctly. Invalid probes did not enter the inbox. Public-origin requests from inside the container failed at transport while laptop requests succeeded; that container-origin failure alone is not a public outage.

The recent proxy-host access log contained only the two public diagnostic POSTs (403 and 400), with no actual Meta webhook request during this test. The server send gate remained false and SQLite pause remained true. No tokens, subscriptions, rules, Meta configuration or deployment were changed.

Finding: current comment data is unavailable upstream of the application's response parser/rule engine, and no real notification reached the observed public route. This does not distinguish publication/access filtering from other Meta-side configuration, nor establish publication as a sufficient fix. Next discriminate Meta's delivery configuration using a dashboard-generated comments test and its delivery result, and inspect current app state; a controlled before/after access-state change would be needed to establish causation.

## Unified Login migration — 2026-11-02

User requested switching to Unified Login after the fresh test. Their screenshot says Instagram Login is legacy, and the Unified screen initially says no compatible configuration exists. The user created/selected a configuration and supplied **1454604820068937**. Parent Meta app ID is **2190379221862267**; the legacy Instagram app ID/secret are different credentials. Deployed from a79117f on 2026-11-02 after explicit user approval. Parent-app credentials and new routes are verified; actual browser authorization remains pending.

### Dashboard and server steps

1. In **API setup with Unified login**, create/select the Instagram-compatible configuration. For HIVE, keep required `instagram_basic` and `instagram_manage_messages`, plus `instagram_manage_comments`. Remove optional publishing/ads permissions if editable; skip sharing an ad account during login. Choose the displayed non-expiring SUAT option if available; tokens remain revocable. This configuration authorizes profile/media access, comment management and messaging/private replies.
2. Register the exact redirect URL **https://hive.andresmakes.net/api/social/instagram/callback**. This route exists in the new code and must be deployed before following the login URL. It is separate from the webhook callback. For a future domain, derive it from the new HIVE_PUBLIC_ORIGIN.
3. Supply the **parent Meta app secret** privately from **App settings → Basic**, not the Instagram sub-app secret. Configure these backend-only fields together in the mode-600 server.env, keeping all existing fields and credentials:

   ```dotenv
   HIVE_META_APP_ID=2190379221862267
   HIVE_META_LOGIN_CONFIG_ID=1454604820068937
   HIVE_META_UNIFIED_APP_SECRET=<private parent Meta app secret>
   HIVE_SOCIAL_SEND_ENABLED=false
   ```

   Keep the existing private HIVE_META_VERIFY_TOKEN. Restart/deploy through the maintained runbook, retaining rollback and global pause. Before any login, configure the HTTPS proxy to omit the query string from logs for the OAuth callback; authorization codes are short-lived credentials. Do not log response bodies, tokens or app secrets. The user subsequently approved deployment. Parent-app credentials were supplied via private entry and validated against Meta before rollout. The new version is deployed with delivery disabled and paused.
4. Open **Social → Connect with Unified Login**. Start here rather than using a copied dashboard URL, because the app adds the required browser-bound state. Log in with Instagram or Facebook, select the portfolio containing **hive.purdue**, share that account and approve the configured permissions. Allow access to messages if prompted. The OAuth callback discovers HIVE through `/me/assigned_instagram_accounts`, gets `/me?fields=client_business_id`, subscribes HIVE to comments, verifies the subscription belongs to the parent app, and stores the credential. No message is sent.
5. Configure the **Instagram object on the parent Meta app** with **https://hive.andresmakes.net/api/webhooks/instagram/unified**, the existing private verify token and the `comments` field. Leave client-certificate attachment off. Legacy subscriptions do not carry over; the server installs and verifies the new account subscription during onboarding.
6. Check connection and repeat an actual new comment test. Comment access stays **unverified** until a recent post returns a real comment record. A successful empty response no longer counts as verified. Confirm an authentic event reaches the new callback; locally signed payloads alone do not establish that. Required app publication/access gates remain separate and are not bypassed by migration. Keep both delivery controls off until a separately approved live-send test.

### Implementation and rollback

`server/social/unified.ts` owns OAuth state, code exchange, fixed-account discovery and private atomic token storage. `instagram-unified.json` (mode 600) stores token, parent app/configuration IDs, assigned Instagram ID, business ID and connection time; protected adjacent backups preserve prior credentials on reconnect. None of this enters public display JSON. Tokens/errors are never returned to browser code. The login status API contains only readiness and public callback URLs. All API requests use Authorization headers; the documented server-to-server code exchange includes the secret/code parameters and must never be logged.

The Social client uses graph.facebook.com with explicit assigned account IDs when this credential exists. `/me` represents the system user and is used only for onboarding discovery. The TV media worker retains its original ig_token and Instagram Login refresh ownership; the SUAT never enters that refresh path. This is a migration of Social automation, not the working TV feed.

The worker skips inbox events and queued actions from before the new connection, even if both login paths share the same account ID. Rules remain stored; inspect media identifiers under the new authorization before enabling anything. Reconnection is rejected unless globally paused and server-disabled. A changed configuration or corrupt saved credential fails closed; reconnect remains available from Social. To roll back, stop delivery/API, preserve the unified credential privately, restore the known-good build/configuration and restart with delivery off; do not delete legacy credentials or subscriptions until new comment reads and actual webhook delivery are verified.

Primary sources fetched on 2026-11-02: [migration guide](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/migration-guide.md), [getting started](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started.md), [authentication](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/authentication.md), [permissions](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/permissions.md). Meta documents no retirement date for existing Instagram Login integrations. This migration is not evidence that legacy status caused HIVE's empty reads.


### Deployment verification — 2026-11-02

User approved: “ok deploy. s”. Built and deployed source a79117f as image 3ece67f8159b0ca8234ea4e46e27a42084192175dc3468016e842c516e73bcfd through the unchanged Unraid template. The supplied parent secret validated against app 2190379221862267 before installation. All prior configuration keys, player settings, legacy TV token and template were preserved. Global pause remains true and the server send gate false.

HTTPS health/display/admin/player/public-feed routes pass, anonymous login-readiness access returns 401, authenticated readiness reports configured=true and connected=false with the intended config_id and exact URLs. The public Unified webhook challenge returned the exact challenge, unsigned ingress returned 403, and a valid configured-secret signature reached JSON validation (400 for the intentionally invalid diagnostic body). No event was synthesized into the inbox and no message was sent. Authentic Meta event delivery and the new authorization are still pending.

The HIVE proxy host excludes OAuth callback and legacy webhook paths from access/error logging. The temporary Unified webhook metadata log was disabled after the successful real-comment test; callback access/error logging is again excluded. Other routing, certificate, ports and domains are unchanged. Nginx validation/reloads passed; private probes were absent from retained proxy logs. Use the metadata receipt log, Meta delivery results and protected inbox for Unified delivery diagnosis; OAuth and legacy callback logs remain excluded.

Only healthy HIVE-TV and stopped HIVE-TV-backup-2026-11-02 remain; removed superseded stopped container 5ceec5617ee9. The maintained deployment guide owns backup paths, image and rollback details. No Git push, Meta publication or live-send activation was performed.


### First post-login audit — 2026-11-02

User reported returning from Meta and requested tests. A fresh deployed audit found no instagram-unified.json, so Social still used the legacy credential. No new authorization is claimed. The container had not restarted; its restart count remained zero. Legacy comment visibility remained unverified, the inbox empty, and both send controls off. Requested the sanitized message shown after the redirect to distinguish state, exchange, discovery and subscription failures; no callback code/token was requested.

The parent app subscription API returned an empty list. Following Meta's setup ordering (app callback before account notifications), attempted to register the deployed Unified Instagram callback for comments using the private app access credential and existing verify token. Meta returned HTTP200 success=true, but immediate GET read-back still returned an empty list. Registration is therefore accepted but not independently confirmed, and is not a demonstrated fix for the failed onboarding. The empty before-state is backed up privately at meta-subscriptions-before-unified-20261102.json beneath the protected state directory. No app publication or message sending was performed.

The shared T3 browser had no existing user tab/session; an own read-only Social tab showed the admin sign-in page and was closed. It could not recover the notice from the user's browser. Next: inspect the user's returned notice before selecting the corrective action or requesting another authorization attempt.


### Authorization-code return fix and persistent diagnostics — 2026-11-02

The user supplied Meta's successful business-connection confirmation followed by Social still showing Connect with Unified Login. A fresh server check again found no Unified credential. Compared Meta's generated link and its [Facebook Login for Business guide](https://developers.facebook.com/documentation/facebook-login/facebook-login-for-business.md): business-integration system-user flows require response_type=code with override_default_response_type=true. The app link omitted the latter. It now includes both; this corrects a documented omission, but a successful real authorization is still required to prove the outcome.

Added protected instagram-login-status.json with only timestamp, fixed processing stage/result and optional numeric HTTP/Meta error codes. It never contains the authorization code, OAuth state, token, full callback URL or raw upstream errors. Social displays this last attempt inside the connection panel, including whether Meta has not reached our callback yet. The authenticated login readiness API returns the sanitized status across page reloads; closing a tab no longer loses the diagnostic. One-use browser-bound OAuth state still expires normally and is not persisted across server restarts.

Coverage now checks the response-type override, sanitized failure codes, persisted status, allowlisted response fields and callback cancellation status. All135 tests and the production build pass. The status file is private runtime data, outside git and public TV APIs, and must retain mode600 on migration.


Follow-up rollout: deployed 8a0cd38 as image e9b1bc8481340d70cbff8e7a1893f2b630f3401363ea80c0740e846bef87f26a through the unchanged template. All135 tests/build and runtime/API checks pass; delivery remains disabled/paused and no Unified credential exists before the next fresh user authorization. Private config/player/template checks match the pre-rollout baseline. One stopped rollback remains; the deployment guide owns its name/archive paths. The earlier failed return cannot be reconstructed retroactively from the new status file. Ask the user to reload Social, start from Connect, complete Meta's blue Finish button, and inspect the new persistent status. No retirement/publication requirement bypass is claimed.


### Account-discovery failure isolated and corrected — 2026-11-02

The user completed the flow and supplied Last login: failed at account_discovery. The protected status recorded HTTP200 without a Meta error. Code exchange and business discovery had succeeded; the user had finished correctly. The implementation discarded the token when discovery failed, preventing direct inspection of that authorization. It now saves a separate inactive mode-600 instagram-unified-candidate.json immediately after exchange, before asset discovery. Neither the TV refresher nor Social's active client reads this candidate.

A Unified test token supplied through private entry resolved to Purdue HIVE's business1666749821553578 and granted instagram_basic, instagram_manage_comments and instagram_manage_messages (plus publishing/public-profile). Direct /me/assigned_instagram_accounts returned an empty data array with HTTP200. Direct /17841427007360632?fields=id,username returned hive.purdue. The app-scoped legacy API ID39304344829209849 was not a valid object for this token on Facebook Graph. HIVE's subscription response identifies parent app2190379221862267 with app_id rather than id.

The new token directly returned six comment records from media17888587932652746, including Awesome stuff! and five other comments, and eighteen records from media18479169247116195. The count fields remained seven and nineteen respectively; no claim is made that every counted object was returned. Comment bodies/tokens were not logged or retained in the report. The inactive private inspection token is stored separately in instagram-unified-inspection.json for completing setup without another browser authorization.

Corrected discovery: first inspect assigned accounts; if empty or unmatched, query only HIVE's previously verified webhook/Instagram account ID from configuration, require exact ID and username, then require successful comments subscription and the matching parent app in subscription read-back. Subscription parsing accepts app_id as well as legacy id. An arbitrary public profile alone cannot activate a connection. An operator can call UnifiedLogin.complete with a validated saved authorization while delivery is globally paused and server-disabled, reusing all business/profile/subscription validation instead of making the user log in again. No new public credential-import endpoint is exposed.

Regression tests cover the real empty-list response, pinned-account validation, both app ID shapes, wrong-profile/wrong-app rejection, inactive-candidate retention, no automatic sends and no second OAuth exchange. All137 tests/build/XML checks pass. Direct reads with the new token work; authentic new comment notification delivery remains a separate verification.


Deployment/completion result: c266078 is live as image19b77bf2bb636cfba77cfb08e7ea912e1fd5e334660c888182d5085f8e0ceb75. With the user-supplied private test token already inspected, ran the same complete authorization validation while both delivery controls were off. It verified the business, resolved the pinned HIVE profile, installed/verified comments subscription and atomically saved the active mode-600 credential. No further browser login was required. Public authenticated readiness now returns connected=true, lastAttempt complete/connected, HIVE verified, commentAccess verified, subscription subscribed, the /unified callback and an empty issue string. Sends remain false, SQLite paused=1, inbox/action counts remain zero before the fresh comment test.

All137 tests/build/XML checks, nonroot Chromium/media tools, public HTTPS/auth isolation, live UI bundle and startup feed refresh pass. The final inventory retains one healthy production and one stopped rollback. Requested a new personal comment to test actual Meta notification delivery; old comments and operator-signed diagnostics do not prove that remaining step. Deployment backup/image/rollback details are owned by the deployment guide.


### Fresh real comment read; notification still unverified — 2026-11-02

User posted Great work man! and deleted their previous Awesome stuff! comment on Reel DfIUcReRx5B. The active Unified credential returned the new comment18117398960036974, created 2026-11-03T00:48:10Z (19:48:10 Indianapolis), plus five other comment records. The old comment was absent. Total count remained seven and the top-level comments edge returned six rows. Direct per-comment verification passed exact text/ID, valid timestamp and author ID, expected media ID, no parent reply, and HIVE media ownership.

At19:49:51 Indianapolis, roughly101 seconds after creation, no event for that comment or other event since connection was recorded in the protected inbox. This establishes working current comment reads and worker verification fields, but not notification delivery. The inbox alone does not distinguish no HTTP delivery from a rejected event; the proxy excludes these paths from raw access/error logging to protect credentials. No sends were attempted: global pause remained true, server send gate false and action table empty.

Next isolate Meta delivery with the dashboard comments Test result (including exact HTTP/error result; test payloads may use a foreign dummy account ID) and current publication/access state. Do not present a dashboard test as proof of real-user notification eligibility or silently relax the production account allowlist.


### Meta dashboard test receipt tracing — 2026-11-02

User supplied Meta's Successfully tested the comments v26.0 webhook field toast at20:41:04 Indianapolis. Server audit at20:41:21 still had the old accepted-webhook timestamp, no inbox records and no real comment event. The toast alone is not evidence of successful handler acceptance.

Added a temporary metadata-only NPM receipt log for the exact Unified callback. The custom format in /data/nginx/custom/http_top.conf records time, request method, HTTP/upstream status and upstream response byte count to /config/log/hive-instagram-webhook_receipts.log. It includes no URL/query string, IP, headers, signature, token or payload. OAuth/legacy access logging stays off and error logging stays discarded. This follows the [Nginx log module](https://nginx.org/en/docs/http/ngx_http_log_module.html) format/context rules. Existing host/global settings were backed up before editing, Nginx validation/reload passed, and forwarding/certificate/ports are unchanged.

An operator unsigned probe at20:43:24 reached the app and returned403; a query marker was absent from the receipt log. An operator-signed Meta-shaped dummy sample with entry ID0 at20:46:14 returned403 foreign_account (upstream response length38), as expected from the account allowlist, without entering the inbox. Both are operator diagnostics, not authentic Meta delivery. Requested one more dashboard Send to server action after logging was enabled. Actual Meta request receipt/result and ordinary new-comment notification remain pending. Do not infer the real Meta signature result from the operator probe or weaken the allowlist based on a dashboard toast.


### Dashboard retest reached the callback with403 — 2026-11-02

After the user reported sent, receipt metadata showed new POSTs at21:12:37 and21:23:00 Indianapolis, each HTTP/upstream403 with upstream response length38. Additional same-result requests occurred at21:23:30 and21:24:31; those may be retries, not separate real comments. This proves requests reached the exact Unified callback. The size/status matches the operator-signed ID0 probe's foreign_account rejection, consistent with the dashboard sample's dummy IDs, but the actual Meta response body/payload/signature was not captured; this remains an inference rather than a cryptographic verdict.

The accepted-event timestamp, inbox and action table remain unchanged; both delivery controls remain off. Requested a fresh real comment while receipt tracing is active, because the previous real-comment test happened before HTTP receipt tracing. At21:29:35, the API showed no newly created comments since21:23; no additional real test was assumed completed. Keep receipt metadata active only through that diagnostic, then restore logging off as documented or apply bounded retention if explicitly retaining it. No application code or publishing state was changed in this retest.


### Fresh real webhook confirmed — 2026-11-02

User posted great stuff! and deleted the preceding Great work man! comment. API read found comment17953114143048866, timestamp2026-11-03T02:31:04Z (21:31:04 Indianapolis), plus five other comments; the deleted comment was absent. The protected inbox contains this exact ID, exact expected text and media17888587932652746, received at02:31:09.748Z (21:31:09.748 Indianapolis), approximately5.75 seconds after creation. Its real callback receipt is POST200/upstream200. Accepted ingestion proves the deployed signature/account/parser checks passed for this event.

The event remains pending because global pause=1 and HIVE_SOCIAL_SEND_ENABLED=false. There are zero rules and no action rows; no reply/DM was attempted. This confirms current API reads and authentic inbound delivery for this user’s comment, not every audience/access scenario or outbound messaging. No app publication was performed by the agent; dashboard mode and sender-role status were not rechecked at receipt, so do not generalize this result into a universal unpublished-app policy claim.

Disabled temporary Unified receipt logging after diagnosis, leaving its small metadata file as evidence and its unused format declaration available. OAuth and both webhook paths again have access_log off and error_log /dev/null. NPM reload and HTTPS health passed, routes/certificates/ports unchanged. The deployment guide owns the exact cleanup backup path. Further dashboard-test retries are not a reason to weaken the account allowlist; real matching events are accepted.

Next milestone is an approved draft rule (target post, keyword, private message/link, optional public copy), followed by a separately authorized outbound test. Do not enable server/global delivery merely because inbound validation passed.
