# Display, administration and persistent state

The shared shell also uses `GET /api/admin/session`. Instagram automation endpoints and the separately signed webhook are documented in [the Social API guide](social-automation.md#api-and-verification). They retain the existing admin-session and same-origin protections except for the signed public webhook route.

The TV laptop opens `/display`. A separate computer opens `/admin` to edit the running schedule and select a slide remotely. `/` redirects to `/display`; both application routes serve the compiled SPA. Unknown paths do not fall back to the SPA.

## Configuration and access

Set `HIVE_ADMIN_ACCESS_KEY` privately to a unique password of at least 12 characters. A blank value disables the admin API, including on localhost. The admin key never falls back to the display key. Restart after changing server configuration.

`HIVE_PUBLIC_DISPLAY=true` explicitly makes the display feed, including Slack text, uploaded slides and social media, available without signing in. This is suitable only when that visibility is intended. The default is `false`, retaining the existing display-code behavior: a configured Slack source or a nonloopback listener requires a display session. An incomplete localhost setup retains its existing unlocked setup behavior. Admin editing always requires its separate password.

`POST /api/session` exchanges `{accessKey}` for a display session. `POST /api/admin/session` exchanges `{accessKey}` for an admin session; `DELETE /api/admin/session` clears the browser's admin cookie. Cookies are HttpOnly, SameSite Strict and Secure when `HIVE_PUBLIC_ORIGIN` is configured. Their signatures include separate display/admin realms; renaming a display cookie cannot authorize admin actions. Sessions expire after 30 days, and rotating the relevant key invalidates them. Logout clears that browser's cookie; key rotation revokes all previously issued sessions. Failed login attempts are limited independently for each role and remote address.

Nonloopback operation still requires an HTTPS `HIVE_PUBLIC_ORIGIN` and a display key. Host checks apply to every route; all API mutations require a matching Origin, and cross-site API requests are rejected. No permissive CORS is enabled. Keep API responses outside shared CDN caches; JSON uses `Cache-Control: no-store`, uploaded images use `private, no-store`, and cached social media uses private caching.

## Player API

`src/data/settings.ts` owns the shared `SlideConfig`, `PlayerSettings` and `PlayerResponse` contracts. Player/settings/control responses contain `{settings,serverTime}`; `serverTime` and `playback.startedAt` are Unix milliseconds, and `updatedAt` is ISO UTC.

| Route | Access | Behavior |
| --- | --- | --- |
| `GET /api/player` | Display session, admin session, or public display mode | Current settings and server time |
| `GET /api/admin/settings` | Admin | Current settings and server time |
| `PUT /api/admin/settings` | Admin | JSON `{revision,slides}`; replaces the ordered schedule |
| `POST /api/admin/control` | Admin | JSON `{action:'show',slideId,platform?}` or `{action:'resume'}` |
| `POST /api/admin/uploads` | Admin | Raw PNG/JPEG/WebP binary body; returns HTTP 201 `{url}` |
| `GET/HEAD /api/uploads/<uuid>.<ext>` | Display session, admin session, or public display mode | Uploaded raster image |

Every successful schedule update or control increments the revision. A stale schedule revision returns HTTP 409 `{error:'revision_conflict'}`; reload settings before saving again. There are at most 20 slides. Built-ins `logo`, `social`, and `slack` must each occur once with their matching IDs; each additional slide has kind `image`. IDs are unique, 1–64 ASCII letters/digits/underscores/hyphens, beginning with a letter or digit. Titles are 1–120 characters without control characters. Durations must be integer seconds from 3 through 3600. At least one slide must be enabled.

Social and Slack accept optional `variants` arrays for automatic rotation. Social permits `instagram` and `linkedin`; Slack permits `announcements` and `socialEvents`. An explicit array must contain at least one unique valid source, in rotation order. Omitted arrays preserve the legacy behavior of alternating both sources. Other slide kinds reject `variants`. Choices persist in `player.json` and use the same revision and playback-reset rules as other schedule edits. Manual holds may still explicitly select any source of the matching kind.

Image slides require a server-uploaded image URL. Logo slides may omit `imageUrl` to use the supplied default artwork, or use an uploaded replacement. Social and Slack slides do not accept image URLs. Remote URLs, paths to arbitrary static assets and nonexistent uploads are rejected.

`show` holds an enabled slide. `platform` may be `instagram` or `linkedin` when showing the social slide, or `announcements` or `socialEvents` when showing Slack. Each control sets `startedAt` to the current server time. `resume` starts automatic playback at the beginning of the previously selected slide, clears the platform override, and uses `slideId:null` for the first enabled slide when none was selected. Automatic playback uses `slideId` as the start of the repeating ordered schedule. Changing the schedule resets playback to automatic at the first enabled slide; saving an unchanged schedule preserves playback.

Uploads are limited to 15 MiB. The server checks raster signatures, container structure and dimensions, allowing at most 16384 pixels per side and 40 million pixels total. SVG and animated WebP are rejected. Upload names are generated UUIDs; client filenames are ignored. Uploading saves an asset without adding a slide. Successfully uploaded, unused assets are retained so an interrupted editing session does not destroy images; removal is currently a deliberate server maintenance task.

## Storage and recovery

`HIVE_TV_STATE_DIR` is an absolute state directory, defaulting to `$XDG_STATE_HOME/hive-tv` when XDG state is absolute, otherwise `~/.local/state/hive-tv`. It contains `player.json`, `uploads/`, and the existing social cache/media. Keep this directory outside the checkout and preserve it across server/container restarts. Use one server process per state directory; serialization coordinates requests inside that process, not multiple independent writers.

Settings and uploads are written to private temporary files, flushed, and renamed atomically. On Unix the containing directory is flushed as well. The settings object changes in memory only after its file is saved. An image must finish saving before a schedule can reference it. Request writes are serialized; conflicting schedule edits return 409 instead of overwriting one another.

Back up `player.json` together with `uploads/`. Stop the process before restoring the pair. Missing state initializes the three enabled 120-second built-ins. Invalid persisted JSON, a corrupt schedule or missing referenced images cause settings requests to fail without replacing that file with defaults. Restore a valid backup and restart. A held slide and its timing persist across restarts; automatic playback keeps its server-time anchor.
