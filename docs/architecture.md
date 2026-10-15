# Architecture

## Surfaces and displays

A **surface** is an independently editable dashboard: name, theme and a versioned grid layout. A **display** is a read-only browser/frame account paired to exactly one surface. Several displays may show the same surface. Rotating pages on one display are a future capability, not synonymous with surfaces.

`dashboards.draft` is readable only by its editor owner. Publishing validates the grid, widget types, settings and photo ownership, then transactionally replaces one `publications` record and increments its revision. Publications carry a relation list of the photos actually used. Devices can read only their matching publication and those referenced photos. No private data is protected merely by hiding a frontend button.

The device's PocketBase realtime subscription requests a refresh when publication data changes. A one-minute timer reconnects/refreshes independently as a fallback. Auth refresh and protected photo tokens happen server-side via PocketBase. Secrets for future integrations must remain in backend-only collections/hooks, never publication JSON.

## Frontend boundaries

`App.svelte` dynamically imports the editor or display according to pathname. Widget rendering is shared. Canvas editing, upload processing, account login and inspectors remain in editor-only code. CSS Grid supplies layout; no heavyweight drag/drop framework is shipped to the frame.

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

Google Calendar: server-side OAuth/offline refresh, minimal read-only scopes, cached events. Eufy: optional home Windows bridge with separate least-privilege authentication and an outbound HTTPS event channel to the remote VPS; validate T8213 ring/person/snapshot availability before implementing the presentation. Do not expose HomeBase ports. Live streaming is not part of the initial architecture commitment.
