# Outlook calendar setup and Purdue IT request

Researched 2026-10-20 against official Microsoft documentation. Status: deployed and verified on 2026-11-10 from 860e38e. The following research records the original setup request. Purdue's internal app-registration approval workflow and hosting policy have not been verified. Ask the appropriate Purdue IT contact rather than assuming a particular form, department, or approval outcome.

## What to request

Request a **single-tenant, read-only calendar integration for the specific HIVE display calendar**, with a named owner and a documented revocation path. Creating an Entra app does not automatically provide access to calendars, Teams, email, files, or other Microsoft services: each resource needs its own authorization. [Microsoft Graph permission overview](https://learn.microsoft.com/en-us/graph/permissions-overview).

For an Exchange mailbox, propose **Exchange Online Application RBAC `Application Calendars.Read`, scoped to a dedicated HIVE mailbox**. This is mailbox-wide calendar access, not a single-folder restriction.

Entra and RBAC grants are additive: avoid parallel unscoped Entra calendar permission. Ask IT to test allowed and excluded mailboxes with `Test-ServicePrincipalAuthorization` and actual Graph requests, allowing for propagation delay. [Exchange Application RBAC](https://learn.microsoft.com/en-us/exchange/permissions-exo/application-rbac).

## First identify the actual calendar

Collect its owner address and determine which case applies:

| Calendar type | Proposed access path | Decision required |
| --- | --- | --- |
| Dedicated user/service mailbox | `/users/{mailbox-id}/calendars/{calendar-id}/calendarView` | Scoped app identity preferred for unattended operation. |
| Shared mailbox or room/resource mailbox | Same mailbox-calendar route, using that mailbox's identity | IT confirms the object, authorized mailbox, and display-safe calendar. This is not automatically a Microsoft 365 Group. |
| A calendar shared with a signed-in user | Owner-mailbox or recipient-copy route, selected deliberately | Delegated user needs actual calendar sharing rights plus appropriate OAuth scope. |
| Microsoft 365 Group calendar | `/groups/{group-id}/calendarView` | Treat as a distinct integration; have IT verify endpoint permissions and effective resource restriction. Do not assume mailbox RBAC scoping applies to this group. |

The mailbox `calendarView` endpoint expands recurring occurrences and exceptions within a time range. [Mailbox calendar view](https://learn.microsoft.com/en-us/graph/api/calendar-list-calendarview?view=graph-rest-1.0). Shared calendar IDs belong to a particular mailbox context; the owner's IDs and recipient-copy IDs are not interchangeable. Delegated access to an owner's shared calendar uses `Calendars.Read.Shared` and existing sharing rights. [Shared-calendar access](https://learn.microsoft.com/en-us/graph/outlook-get-shared-events-calendars).

Microsoft's current group-calendar-view page lists application access, but its permission labels differ from the central permission reference. Do not conclude that all group-calendar operations support identical permissions. Test this exact v1.0 route with IT; use a dedicated mailbox alternative if a suitably restricted group design cannot be established. [Group calendar view](https://learn.microsoft.com/en-us/graph/api/group-list-calendarview?view=graph-rest-1.0), [permission reference](https://learn.microsoft.com/en-us/graph/permissions-reference).

## Application versus delegated access

- **Application identity:** backend authenticates without a person remaining signed in. Use a confidential client and IT-approved certificate or other credential. Client credentials flow uses `https://graph.microsoft.com/.default`, obtains access tokens as needed, and does not issue refresh tokens. No interactive redirect URI is needed for this flow. [Client credentials](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-client-creds-grant-flow).
- **Delegated fallback:** an authorized user signs in through a server-side authorization-code flow with PKCE. Configure the exact callback URL only after the backend route is chosen. Request `offline_access` when refresh access is required. Tenant policy can still require future sign-in, so this is not a guarantee of permanent unattended operation. [Authorization-code flow](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow).

For delegated access to the user's own calendar, start with `Calendars.ReadBasic`; for direct shared-calendar access use `Calendars.Read.Shared`. The application basic-read permission in the central reference is **`Calendars.ReadBasic.All`**, not delegated `Calendars.ReadBasic`. Basic read excludes body, attachments, and extensions. The currently documented Exchange RBAC role is `Application Calendars.Read`; do not invent a `ReadBasic` RBAC role. Do not request `Calendars.ReadWrite`, mail, directory, Teams, or file permissions for this display. [Permission reference](https://learn.microsoft.com/en-us/graph/permissions-reference), [supported Exchange application roles](https://learn.microsoft.com/en-us/exchange/permissions-exo/application-rbac).

## Setup sequence after IT approval

1. In the Purdue tenant, an authorized administrator creates or approves a single-tenant registration named provisionally `HIVE TV Display`. Assign accountable owners. Record tenant ID and application/client ID. [Register an application](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app).
2. IT records the **enterprise application's service-principal object ID**, not the app-registration object ID, and establishes scoped access. [Exchange Application RBAC](https://learn.microsoft.com/en-us/exchange/permissions-exo/application-rbac).
3. Agree credential type, expiry, storage, and rotation. Upload a public certificate if using certificate authentication; keep its private key only on the backend. If IT instead approves a secret, transfer its value through an approved secure channel, never email or a repository.
4. Implement the connector in the backend. The browser receives only approved display fields. The current backend implements Slack only; a Microsoft Graph adapter must still be added. Adding Microsoft credentials alone will not create a calendar connection.
5. Query Monday 00:00 through the next Monday 00:00 in `America/Indiana/Indianapolis`, passing explicit date offsets. Select only needed properties, such as `id,subject,start,end,location,isAllDay,isCancelled,sensitivity`. Follow every `@odata.nextLink`; a single response is not necessarily the whole week. The query offsets determine the range independently of the response timezone header. [Calendar-view request and paging](https://learn.microsoft.com/en-us/graph/api/calendar-list-calendarview?view=graph-rest-1.0).
6. Proposed connector behavior: poll about once a minute with backoff; normalize timezone; filter private/confidential/cancelled items; discard event bodies, attendees, meeting links, and attachments. Publish a complete new weekly snapshot atomically. An API `$select` is data minimization, not a permission boundary.
7. Test normal, all-day, recurring, edited, cancelled, private, and empty-week cases. Confirm current-day/week rollover and an unrelated mailbox denial. On failed sync, show a connection state; do not describe an empty placeholder as a verified empty calendar.

## Identifiers to keep for implementation

- Tenant/directory ID and application/client ID.
- Enterprise application/service-principal object ID, authorized owners, and IT ticket/contact.
- Calendar kind; mailbox object ID or principal name; calendar ID in the selected mailbox context; or Group object ID if applicable.
- Approved authentication method and exact granted roles/scopes, scope definition, and test evidence.
- Credential expiry/rotation owner; private credential location outside source control.
- Exact local and future HTTPS callback URLs **only if delegated sign-in is chosen**. Route names are still placeholders, not implemented endpoints.

## Email draft — review and send yourself

This is a draft only. No message has been sent.

```text
Subject: Read-only Microsoft calendar access for Purdue HIVE room display

Hello,

I am building a HIVE room display that will show the current week's public-facing HIVE events on a TV. The website is currently a local prototype. The eventual backend is planned for a privately operated homelab, with a dedicated Windows laptop displaying the page. Please advise whether that hosting arrangement is permitted and whether a Purdue-managed host is required.

Could you help identify the calendar's underlying object and approve the appropriate single-tenant Entra app setup?

Calendar/mailbox address: [TO FILL]
Calendar name: [TO FILL]
Owner/department contact: [TO FILL]
Planned display hostname: [TO FILL]

The integration only needs to read event title, start/end time, all-day status, location, cancellation status, and sensitivity for that calendar. It will not create or edit events, send mail, read message bodies or attachments, or require Teams/files/directory access. Private or confidential events will be excluded from the display. It will poll roughly once a minute; webhooks are not required initially.

For an Exchange mailbox calendar, our preferred unattended approach is an application identity with Exchange Online Application RBAC role Application Calendars.Read restricted to the designated HIVE mailbox, without an additional unscoped Entra calendar grant. We understand that restriction is mailbox-wide, so a dedicated mailbox is preferable if other private calendars share the current mailbox.

Please confirm the correct least-privilege design for our actual calendar type, including if it is a Microsoft 365 Group calendar, and whether delegated access is required instead. We do not request tenant-wide access to unrelated mailboxes or other Microsoft services.

Once approved, we will need the tenant ID, client ID, service-principal object ID, target mailbox/group and calendar identifiers, approved permission/scope details, credential setup instructions, and a rotation/revocation owner. Please validate access to the intended resource and denial for an unrelated resource. If delegated OAuth is selected, we can provide exact callback URLs once the backend route is agreed.

Please let me know the appropriate request process and any additional review needed.

Thank you,
Andres
```


## Implemented local connector — 2026-11-10

The backend reads the default calendar of `HIVE@purdue.edu` using the supplied app-only HIVE Calendar Integration registration. A live read succeeded; a different mailbox returned 403 in the setup check. The existing grant is Calendars.ReadWrite; this implementation only reads. The user approved showing all calendar events publicly, including events marked private. No body, attendees or join URLs are requested.

Configure these four values together in protected `server.env` (or the runtime secret store): `MICROSOFT_TENANT_ID`, `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `MICROSOFT_CALENDAR_MAILBOX`. All absent means not configured; partial configuration fails startup. Local credentials are outside git in `~/.local/state/hive-tv/server.env`; the four Microsoft settings are also configured privately on Unraid following the approved rollout.

The API process syncs at startup and every 60 seconds after the preceding request completes. `CALENDAR_POLL_SECONDS` accepts 30–3600, default 60. The display polls the API every ten seconds, so a normal change appears within roughly 70 seconds plus network latency. Rate limiting delays the next attempt; failed reads keep the last successful snapshot available until a complete successful read replaces it. A successful empty calendar also replaces the old events. Tokens are reused and renewed automatically; a revoked or expired client secret needs operator replacement. Normalized display events and their last-sync timestamp are saved atomically with mode 600 to `calendar.json` in `HIVE_TV_STATE_DIR` and restored on restart, scoped to the configured tenant/app/mailbox. Tokens remain in memory. Missing, corrupt or mismatched caches show unavailable until a successful read. Cache write failures keep the live in-memory snapshot and log only a sanitized status. The rolling display still hides completed events; extended outages cannot supply events beyond the last fetched date window.

The slide begins today, shows the following six days, and includes the next Sunday when needed to keep a weekend together. Today is wider and gold; Saturday/Sunday share a 0.6-width column. Completed events disappear. Times use America/Indiana/Indianapolis and show start and end. Colon labels and trailing parentheses become title/detail fields; online locations and the default BHEE 270 room are hidden. Exact-time contained-title duplicates merge. Busy columns hold six seconds, scroll at 28 stage pixels/second, hold six seconds, then loop with edge fades.

Calendar is available in AV slide selection/timing. Existing schedules gain it at the end without replacing other saved slides or timing. Local review uses isolated `/tmp/hive-tv-calcheck` player state held on calendar at `http://127.0.0.1:5173/display`. Production rollout is recorded in the deployment guide. Migration requirements live in the [deployment inventory](deployment.md#domain-migration-and-a-future-hive-website).
