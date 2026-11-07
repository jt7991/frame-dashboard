# Architecture

## Surfaces and displays

A **surface** is an independently editable dashboard: name, theme and a versioned grid layout. A **display** is a read-only browser/frame account paired to exactly one surface. Several displays may show the same surface. Rotating pages on one display are a future capability, not synonymous with surfaces.

`dashboards.draft` is readable only by its editor owner. Publishing validates the grid, widget types, settings and photo ownership, then transactionally replaces one `publications` record and increments its revision. Publications carry a relation list of the photos actually used. Devices can read only their matching publication and those referenced photos. No private data is protected merely by hiding a frontend button.

The device's PocketBase realtime subscription requests a refresh when publication data changes. A one-minute timer reconnects/refreshes independently as a fallback. Auth refresh and protected photo tokens happen server-side via PocketBase. Secrets for future integrations must remain in backend-only collections/hooks, never publication JSON.

## Frontend boundaries

SvelteKit supplies file-based client routing with `@sveltejs/adapter-static` and `ssr=false`. The build emits static files to `dist/` with an `index.html` SPA fallback served by PocketBase. There is no production Node process, SvelteKit server endpoint or second backend. `/editor/[[tab]]`, `/display` and `/preview` are separate lazy route bundles; `App.svelte` only wraps them with deployment-update notices. Widget rendering is shared. Canvas editing, upload processing, account login and inspectors remain in editor-only code. CSS Grid supplies layout; no heavyweight drag/drop framework is shipped to the frame.

The release manifest preserves flat `/assets/` readiness aliases containing the same bytes as every client JS/CSS output, allowing already-running pre-Kit displays to verify and reload this migration. New clients additionally verify the actual nested Kit paths in `clientAssets`. The aliases are static build artifacts, not a second frontend or a server redirect.

Editor navigation uses SvelteKit's `page.url`, `goto`, client `load` and `beforeNavigate`, not a custom History/popstate router. `/editor/integrations?surface=…` deep-links to an owned surface and workspace (legacy `?tab=integrations` links canonicalize to the path). Optional `widget`, `inspector=theme`, `view=forecast` (which preset to edit) and `album` parameters capture navigation/filter state; defaults are omitted. `surface=new` identifies a new, unsaved surface and saving replaces that entry with its assigned ID. A same-surface loader refresh updates supporting records without overwriting the in-memory draft, including edits made while saving. Refresh and sign-in preserve the requested route; invalid/missing surface access falls back to an owned surface with a notice. Saved-draft previews link back to their surface.

Navigation never serializes layouts, photo contents, display links, passwords or integration credentials. Unknown editor query parameters and fragments are removed when canonicalizing; the bounded deployment `release` marker is preserved. The client loader depends on surface selection and authentication invalidation, not workspace tabs or selection/filter queries, so same-surface navigation retains unsaved edits in memory. Switching surfaces through controls or Back/Forward asks before discarding them. SvelteKit owns pending/stale loads; only committed page data updates the editor, and failed loads show a retry page rather than editable content for a different URL. The existing before-unload guard still protects refresh/closing an unsaved draft. A URL is a navigation bookmark, not a persisted draft or access grant; backend ownership checks remain authoritative.

Workspace requests use an isolated in-memory PocketBase auth snapshot. Refreshed credentials commit only while the original session is current; sign-out or an identity change discards pending data instead of restoring old credentials or clearing a newer login. Preview requests also isolate their auth refresh from the editor session.

The display uses the entire viewport rather than the source demo's fixed 1280×800 stage. Its actual Android WebView 106 compatibility still needs a device test. Build target and CSS target are `chrome106`; unsupported optional CSS such as balanced heading wrapping degrades normally. Browser APIs from dependencies require their own tests; target lowering is not a polyfill.

## Collections

- `users`: editors; registration closed, superuser provisions accounts.
- `dashboards`: owner, title, private draft JSON.
- `albums`: owner's photo groups.
- `photos`: protected image file, caption, optional album and owner.
- `devices`: auth records with owner, label and paired dashboard; custom owner-authorized creation endpoint; owner can revoke.
- `publications`: server-controlled published layout, revision, timestamp and referenced photo relations.

Collection rules use explicit auth-collection checks. `users` and `devices` are not interchangeable roles. Owner relations are immutable through record update APIs. Cross-owner album assignment and cross-owner publication assets are checked in hooks.

## Media

The normal web editor accepts JPEG/PNG/WebP up to 20 MB, decodes using EXIF orientation, scales to a maximum 2048 px edge, fills transparency white and stores a newly encoded JPEG. Location and other EXIF metadata are not copied. PocketBase generates 1920×1080, 960×540 and 480×270 bounding thumbnails on request. It does not preserve upload originals; users should keep their originals separately.

Protected file tokens expire; clients renew them during refresh. Publishing takes a photo-ID snapshot, not a live album query. A photo referenced by any publication cannot be deleted until layouts no longer publish it. HEIC needs JPEG export for now.

## Weather

`pb_hooks/weather.pb.js` provides editor-only place search and forecast preview endpoints. A device can call `/api/frame/weather/{widget}` only for a weather widget in its paired surface's published layout; client query parameters cannot override its location/units. Coordinates, label and unit are validated on publication. A widget with no location renders an honest setup state.

Only fixed Open-Meteo HTTPS endpoints are fetched; no caller-supplied URLs. Requests have an eight-second timeout. The private `weather_cache` collection has locked API rules, bounded 32 KB payloads and unique location/unit keys. Forecast freshness is 15 minutes; failures back off for one minute and may return marked data no older than six hours. Location searches cache public results for one day and are throttled per editor. Five-digit US ZIPs and ZIP+4 inputs resolve through fixed `https://api.zippopotam.us/us/{fiveDigits}` URLs, with a separate `postal:us:` cache namespace so prior empty city searches cannot mask valid postal results. Leading zeros are preserved, coordinates are checked, and results identify city/state/ZIP/country explicitly. Provider 404 means no matches only for postal lookup; timeouts and server failures remain errors, not false empty results. City search still uses Open-Meteo. Daily cleanup removes at most 500 records older than three days. Attribution is visible in frame widgets and settings. No browser geolocation, external browser requests or provider API key are needed for personal use under current Open-Meteo terms. Re-evaluate terms and rate limits for commercial/high-volume deployments.

`Weather.svelte` cancels obsolete requests when configuration changes, uses separate request keys per widget, cleans up timers, retries failures, and does not fabricate zeros for missing readings. Full forecast needs four rows; shorter widgets use compact modes and retain attribution.

## Photo presentation

`settings.photoStyle` optionally selects `full-bleed` or `polaroid`; absent means full bleed for backwards compatibility. Polaroid is rendered by the shared widget renderer as a white paper frame, wider bottom margin and static -1.5° tilt/shadow. The custom slideshow title becomes a paper caption. It does not duplicate uploads, change photo permissions or alter fit/playback behavior.

## Next integrations

Google Calendar is implemented in `pb_hooks/calendar.pb.js` and `pb_hooks/lib/calendar.js`. The private `calendar_connections` collection stores encrypted offline credentials; `calendar_oauth` holds expiring, hashed, browser-bound authorization states. Neither editors nor devices have ordinary API access to these collections or `calendar_cache`. A production consent-screen acknowledgement and server-only environment configuration gate connection; see `docs/google-calendar.md`.

Editor preview and the five-minute backend job refresh normalized instances through fixed Google endpoints using only event-read and calendar-list-read scopes. Cache keys include owner, connection generation, selected calendar IDs and timezone. Devices resolve only their matching published calendar widget and read that cache; their calls never initiate Google requests. Cached data is fresh for five minutes, bounded stale for six hours with one-minute failure backoff. Missing/invalid credentials suppress event data and expose connect/reconnect states. Disconnect deletes credentials, pending state and cached events before attempting upstream revocation. Generation checks prevent an in-flight refresh restoring a disconnected connection.

The shared Calendar renderer supplies agenda/day/week views on color and e-ink. The script-free e-ink painter uses the same cache and a vendored backend-only full timezone database. All-day end dates remain exclusive, timed events use the widget's IANA timezone, and omitted rows/truncated instances are labelled. Publications contain calendar IDs, colors and view preferences, never provider credentials or event payloads.

Photo screens also accept `theme.horizonView: "calendar"` and `presets.calendar.calendar` display preferences. The same Calendar component renders over Horizon's shared slideshow with a contrast scrim. The five-minute job warms published photo selections, and `/api/frame/preset-calendar` resolves only the authenticated device's publication and existing cache. It accepts no owner/calendar/timezone overrides and never fetches Google. Calendar joins rotation only when configured or explicitly selected, preserving legacy two-screen rotations. Editor bookmarks accept `view=calendar`; selecting, saving and publishing follow the existing draft boundary. No migration or new OAuth scope is required.

An editor can authorize up to eight Google accounts. Each private connection has its own verified primary-calendar identity, label, generation and encrypted tokens; `(owner, account)` is unique. Reconnect states bind the target record and generation, and the callback rejects a different Google identity. The CalendarList `primary` lookup uses the existing calendar-list scope. Account status/list routes return only display metadata to the owner. Each selected calendar may name a connection ID; every lookup checks ownership. The legacy marker pins old selections to the migrated original account without changing publications, pairing or existing cache keys. New accounts never take over that legacy marker.

Mixed-account cache keys include every selected account's generation and calendar reference. One complete snapshot is committed only after all fetches and generation checks succeed; failures preserve the bounded previous snapshot. Calendar IDs/event IDs are qualified by connection in the shared renderer so identical IDs retain their own color and row identity. Revocation removes the selected credential and dependent snapshots before contacting Google, keeps other accounts' independent caches, and cancels pending authorization so an in-flight callback cannot recreate a removed connection. Devices still read only the publication/cache; adding accounts grants no device-side Google access.

### Experimental Eufy live door alerts

The owner now explicitly requires live video for the T8213/HomeBase 2. The optional Windows Node/FFmpeg relay uses the community Eufy SDK for ring/person events and local P2P video; it is not a runtime dependency of the production container. SDK support and latency remain unverified on the actual hardware, particularly given Eufy's legacy-service retirement. See `docs/eufy-bridge.md` for the trial procedure and limitations.

Editors provision one `door_bridges` auth account per surface through an ownership-checked route. This credential can only create fresh ring/person events, upload bounded video segments to its own active event and end that stream. It cannot read layouts, photos, camera video or integration settings. Deleting a bridge revokes authentication and cascades its events and video files. Eufy login/session material stays on Windows.

Paired non-e-ink displays have small bottom-left Top/Bottom live-view controls. The authenticated `/api/frame/door-view` routes create and inspect server-scoped `door_commands`; ordinary collection access is locked. The Windows relay polls outbound every two seconds, advertising protocol-version-1 support with a heartbeat. Offline/old relays cannot accept requests. UUID requests are idempotent per device, rate-limited, and have a 25-second startup deadline; a newer pending request supersedes its predecessor. Only the owning bridge can claim a command, create its `manual` event or mark it failed. Manual events use the existing dashboard-scoped protected HLS rules and session limits. The relay serializes switches through complete cleanup and crops the top or bottom half locally before upload. No new inbound service or production runtime is added.

Signed-in editors reuse those controls and player with their isolated editor auth store, scoped to the selected owned dashboard. Editor requests supply the dashboard explicitly; the backend verifies ownership and derives all other identity fields. Idempotency is scoped to owner/dashboard/UUID, independently of device requests. Editors only open the particular manual request made in that browser; automatic events do not take over the editor. Changing surfaces or signing out tears down camera state. Phones need no paired-display credentials, and fullscreen playback never navigates away from the unsaved draft.

`door_events` carry server-derived owner/surface/bridge, an idempotency ID, trigger timestamp, opening/streaming/ended state and a nonrenewable 60-second expiry. Only owning editors and devices paired to that surface can read unexpired events. Ordinary collection writes are locked. Event uploads accept only recent timestamps and allow only one active stream per surface. HLS segments are uploaded in sequence, limited to 2 MB each and six seconds duration, and only the newest eight files are retained. The authenticated playlist references the latest six segments; the display lazily loads the light hls.js build and authenticates protected file downloads separately from playlist requests. Cross-origin stream requests are rejected. File responses are video/mp2t with private/no-store and nosniff headers. No caller-provided stream URL is fetched by the backend.

The normal display subscribes to events with polling fallback, opens muted video automatically, detects frozen playback without presenting it as live, supports dismissal and closes on expiry/end/revocation. E-ink does not mount the player. Expired events immediately fail read/file rules, independently of minute-by-minute cleanup. This is temporary VPS video transit, not end-to-end encryption or guaranteed forensic erasure: operators must consider access logs, backups, bandwidth and storage separately. No inbound home-router port forwarding, sound, two-way talk or continuous presence tracking is included. False detection resets do not establish that a visitor has left.
