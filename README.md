# Frame Dashboard

A private, multi-surface household dashboard and web editor. Svelte 5 + SvelteKit static SPA + TypeScript, served by PocketBase 0.40.5. One production process; no Node runtime or separate SQL server.

## Project organization

`~/Projects/frame-dashboard` is the **only active project** on this machine. It contains the editor, frame display, backend and deployment configuration.

Earlier work is preserved outside Projects under `~/Archives/frame-dashboard/`:
- `photo-frame-dashboard/` — original starter Git repository, kiosk source, firmware backups and frame recovery notes. Keep this archive safe; it is not a runtime dependency.
- `dashboard-build-bench/` — framework/build-performance experiments, retained for reference only.

See the archive's `README.md` for locations and firmware checksum verification. No Git histories were merged and no backups were deleted.

## Working foundation

- Multiple named surfaces with independent layouts and themes.
- Invite one household editor from **Share → Create invite link**, with single-use expiring links, shared surfaces/photos/displays/integrations and owner revocation. Public registration stays closed. See [household access](docs/household.md).
- SvelteKit client routing: `/editor` (Layout), `/editor/layout`, `/editor/schedule`, `/editor/photos`, `/editor/displays` and `/editor/integrations`. Selected surface, widget/style inspector, preset-editing view and photo album use validated query parameters, survive refresh and support browser Back/Forward. Changing surfaces asks before discarding edits. Connecting Google Calendar or creating a display link saves any changes to the draft first. Only **Publish surface** changes the published layout.
- 12 × 8 layout grid, mouse/touch dragging, edge and corner resize handles, keyboard resizing, and precise position/size fields. Movement and sizing stay inside the frame and reject overlaps. Escape cancels a drag.
- Select a widget to reveal its resize handles; drag its right edge, bottom edge, or bottom-right corner. Focus a handle and use arrow keys to resize one grid cell at a time.
- Clock/timezone/date, notes, countdowns, configurable weather and photo slideshow widgets.
- Regular-route Drive time for color dashboards and photo-screen overlays, using Google Routes traffic estimates. Requires server-side API key and billing; see [Drive time setup](docs/drive-time.md).
- Per-slideshow **Photo presentation → Full bleed / Polaroid**. Polaroid adds white paper borders, a deeper caption margin, a subtle tilt and shadow; existing photo-fit and slideshow settings still apply. A custom slideshow title appears on the paper border.
- Weather: select a city or US ZIP code and Celsius/Fahrenheit once in shared preferences, then publish. Every screen and weather widget on that surface inherits the location and units. Real current conditions and the following two forecast days; no invented/default location. Smaller widgets use compact views. Icons are static [Meteocons](https://github.com/basmilius/meteocons) SVGs by Bas Milius (MIT). Color views use the fill set in `public/weather-icons/`. E-ink uses the monochrome set in `src/lib/meteocons/`.
- **Layout** is the default editor landing view and the first navigation item. A color surface can keep several named layouts, each with its own 12×8 widget grid. The saved Dashboard grid stays the first layout. Photo clock, Forecast and Calendar are presets you can add; each becomes a normal layout of widgets, and the display keeps the current photo look until those widgets change. Drag a widget from the shelf onto a grid cell, or click it to add it. On phones, use **Add widget** and tap a widget to edit it. **Copy screen** creates an independent layout. Use **Add to schedule** below the preview to include it in playback.
- For today’s events, choose **Add layout → Calendar**, connect a read-only account in **View settings**, select calendars and choose **Day · today**. Google returns to the same screen. See [Google Calendar setup](docs/google-calendar.md).
- **Schedule** owns all screen timing: one default rule plus day/time windows. Each rule can show any layout, looping an ordered selection at its own interval in seconds. Starts are inclusive, ends exclusive, and overlapping windows are rejected. Deleting a layout removes it from the schedule. See [screen scheduling](docs/screen-scheduling.md).
- One approved device-inspired renderer for every surface: stacked digital time/separate date, photographic weather, uninterrupted countdown, optional dated note and photo-first composition. Existing content and grid positions are preserved; legacy appearance branches are retired.
- Surface style offers the developed Halloween, Thanksgiving and Christmas themes, with Off/Subtle/Standard effects and independent bats, spider, corner webs, snowflakes, Santa flyby, falling leaves and running turkey switches. Automatic is opt-in and selects only those three themes. Photos offer all six approved seasonal treatments.
- Save draft, then use **Open full-screen preview** to inspect the same renderer and motion without publishing. Preview requires the editor account; devices cannot access drafts.
- App deployments refresh paired displays automatically after release/asset/health checks. Editors receive a reload notice instead, preserving unsaved work. See [the renderer contract](docs/device-renderer.md).
- Optional e-ink panel. Choose **E-ink panel** under Surface type. Displays → **Copy link** already uses the snapshot URL for that surface. See [E-ink display](#e-ink-display).
- In **Photos**, pick a slideshow and open **Choose & crop photos**. You can also use **Choose photos** in a widget or photo screen’s settings. Search by filename, filter by album, tap photos in playback order, or select all visible photos. Uploading adds files to the library immediately.
- Use **Crop** under a selected photo to drag, pinch or zoom it to fit the frame. Arrow keys move the image. **Reset** restores the slideshow’s image fit. Crops leave the library image unchanged and override the default fit for that photo. Photo clock, Forecast and Calendar share a background slideshow. Apply your selection, then save the draft or publish the surface.
- Browser-side resizing to a 2048 px maximum edge and JPEG re-encoding to strip EXIF/location metadata. Original uploads are not retained. Transparency becomes white.
- Separate draft saving and publishing, realtime publication notifications with 60-second fallback polling.
- Private display links backed by revocable, read-only device accounts. Devices can access only their paired surface's published layout and referenced photos.
- Closed editor registration, protected photo files and checked-in database migrations.
- Multi-stage Coolify Docker build, pinned PocketBase binary checksums for amd64 and arm64.

The current stage **does not include HEIC conversion, full offline caching, undo history, or multi-editor conflict resolution**. Experimental Eufy live door alerts now have a Windows relay and protected display player, but are **not connected or verified on the real doorbell**. The renderer is targeted to Chrome/WebView 106 but still needs testing on the physical frame before rollout.

## Eufy live door alerts (experimental)

Want an AI to do the setup? Use [the Windows setup prompt](docs/eufy-ai-setup.md), or **Copy Windows setup prompt** in **Integrations → See who’s at the door**. It handles a fresh Windows PC and contains no credentials.

Open **Integrations** on a saved surface to create revocable Windows bridge credentials. The optional relay listens for person detections and doorbell rings from the T8213/HomeBase 2, opens a muted live view for up to 45 seconds, and returns paired displays to their dashboard. This is live video, not a snapshot; playback includes camera wake-up, encoding and network delay. Audio and two-way talk are not included. E-ink displays do not load the live player.

Follow [the Windows bridge setup and hardware test](docs/eufy-bridge.md). The always-on Windows PC needs Node 24+ and FFmpeg. Eufy credentials remain on that PC. Short-lived HLS video segments travel outbound over HTTPS to this backend; no HomeBase/router ports or production Node service are needed. Every segment requires a paired-device or owning-editor file token. Video expires after at most 60 seconds; at most eight segments are retained per session, with expired session cleanup each minute. Video temporarily passes through VPS storage and bandwidth, so do not treat this as a local-only integration or recording archive.

Paired displays also offer subtle bottom-left **Top / Bottom** buttons for on-demand live video and switching the stacked camera view. These require the updated Windows relay to be rebuilt, restarted and online; no inbound Windows ports are used. Existing local relay changes must be preserved when updating.

On your phone, sign in to `/editor`, select the surface with your bridge, and use the same **Top / Bottom** buttons. No display pairing or private display link is needed; closing live video returns to your unsaved editor draft.

The community SDK warns of Eufy legacy-service retirement. Device listings do not prove current firmware compatibility: verify real person/ring events, repeated moving-video starts, latency and session renewal before relying on this feature. A generated-video browser check is not a hardware test. Existing frame URLs and production accounts are not changed by this implementation.

## E-ink display

A surface is either a color display or an e-ink panel. Choose **E-ink panel** under Surface type. E-ink is a setting on that surface, not a second New button. An e-ink surface has its own widgets: a clock with the day and date, notes, a countdown, weather, and a short list of events. Photos are not offered. In the editor, drag those widgets on the same 12×8 grid used by color surfaces; the snap follows the panel’s rendered size (800×480, 600×448, or 960×540). The preview is the same stage the display renders.

The paired display opens that layout at the saved panel size. `?w=` and `?h=` can override the size for one view. Existing color surfaces are unchanged. `?mode=eink` on a color surface still shows the older black-and-white rendering of that surface’s widgets.

No device protocol is built in. A color display or the Pastigio frame keeps the private `/display#email=…&password=…` link from Displays → **Copy link**. Confirm that device's refresh interval and whether it dithers the page itself.

An e-ink surface’s **Copy link** is already `/display?mode=eink&email=…&password=…`. The same form is used when the published layout is an e-ink panel, even if the open draft is not. TRMNL’s screenshot plugin downloads the HTML and pastes it into another browser; a fragment never arrives with that fetch, so the hash form stays a blank page. PocketBase answers the copied query link with the published layout already painted: the saved panel size (800×480 by default, unless `w` and `h` override it), black on white, no script. The link contains the display secret, so treat it as private; revoking the display invalidates it.

## Local preview already running on this machine

Open **http://127.0.0.1:8090/editor**. Login details are in `.local/preview-login.txt` (private, ignored by Git). Docker container: `frame-dashboard-preview`. Its data lives in the named Docker volume `frame-dashboard-preview`, not inside this repository.

The preview contains the existing `Living room` surface plus a separate unpublished `Photo-first preview` with a clearly labelled Unsplash sample photo. These are saved user-data records, not separate legacy rendering modes; their names and content are retained. No personal-photo ownership is implied. Sample provenance is in `.local/photo-first-preview.json`. The real frame has **not** been redirected. Old standalone study views are archived under `design-studies/archive/`, and their port-8091 server is stopped.

```sh
docker stop frame-dashboard-preview
docker start frame-dashboard-preview
```

Do not delete that volume unless you intend to delete all local preview data. This preview is bound only to loopback, not exposed to the network.

## Develop from a fresh checkout

Requires Node 24+, npm, and unzip on Linux. Docker is optional for development.

```sh
npm ci
npm run tools:install               # official binary, SHA-256 checked
npm run dev:backend                 # terminal 1: API on 127.0.0.1:8090
npm run dev                         # terminal 2: Vite; proxies /api to backend
```

Stop the Docker preview first if it occupies port 8090. Development uses separate `.local/pb_data` storage. Do not mix this with the preview volume.

Create the initial superuser using a strong unique password, then provision an ordinary editor (never use a superuser account in the editor):

```sh
.tools/pocketbase superuser create ADMIN_EMAIL ADMIN_PASSWORD \
  --dir=.local/pb_data --migrationsDir=pb_migrations --hooksDir=pb_hooks

# Set these securely in your shell; do not commit them or put them in a Dockerfile.
PB_ADMIN_EMAIL=... PB_ADMIN_PASSWORD=... \
EDITOR_EMAIL=... EDITOR_PASSWORD=... npm run create-editor
```

Alternatively create the `users` record in PocketBase's admin panel. Public registration is intentionally disabled. No default production credentials are shipped. Shell commands with passwords may enter shell history; prefer the protected admin UI or secure environment injection for real credentials.

## Coolify

The deployment hostname is **frame.jakey.fyi**. It currently serves Traefik's default certificate; correct Coolify's HTTPS domain/certificate before pairing the physical frame. See [docs/coolify.md](docs/coolify.md) for first deployment, persistent storage, accounts, HTTPS, rate limits and backups. Use the included Dockerfile build pack; internal port **8080**; persistent volume mounted at **`/pb/pb_data`**.

PocketBase serves `/editor`, `/editor/photos`, `/editor/displays`, `/editor/integrations`, `/preview` and `/display` from the compiled frontend. SvelteKit's static adapter emits `dist/index.html` as the SPA fallback; PocketBase handles direct links without a separate frontend server. SSR is disabled, and no SvelteKit backend or production Node runtime is deployed. The renderer and editor are separate lazy-loaded bundles; shared widget components keep the preview consistent. A runtime download of JavaScript dependencies is not needed.

## Weather provider and privacy

Weather is fetched server-side from Open-Meteo, with city search from its GeoNames-backed geocoding service. Five-digit US ZIP codes (including ZIP+4 inputs) use Zippopotam.us instead, since Open-Meteo's postal coverage is incomplete. Results clearly identify the country and must be selected before any widget location changes. Other countries' postal codes are not guaranteed; use a city name. Personal/non-commercial use needs no API key under the provider's current terms; commercial deployment requires reviewing their pricing/terms first. City search text goes to Open-Meteo; US ZIP searches go to Zippopotam.us. Selected coordinates go to Open-Meteo for forecasts. The app does not request browser geolocation.

Forecasts are cached for 15 minutes, with a one-minute retry backoff on failures. A visibly marked last-known forecast may be served for up to six hours; older data is not presented as current. Private server cache records are not readable by editors/devices. Devices can request only weather widgets in their own published layout, never draft configurations. Place search is editor-only, cached and rate-limited; cache cleanup runs daily. See `docs/architecture.md`.

## Checks

```sh
npm run check                       # Svelte + TypeScript
npm test                            # layout validation + real PocketBase API/security checks
npm run build
npm run test:browser                 # disposable database; includes a real second-build update
npm run test:door                    # FFmpeg + Chromium; synthetic HLS, auth, expiry and setup UI
npm run test:door-api                # disposable PocketBase; manual camera commands, auth and expiry
npm run test:navigation              # disposable database; deep links, history and unsaved-draft guards
npm run test:editor-workflow         # calendar return, playback rules, publishing and mobile editing
npm run test:photo-picker            # selection, cropping, uploads, draft isolation and paired display
```

Tests require the verified `.tools/pocketbase` binary. API tests use disposable storage on port 18090; browser tests use separate disposable storage on 18091, Playwright and `/usr/bin/chromium`. No saved preview credentials or existing data are read or changed. The old destructive browser check is archived and no longer wired to npm scripts.

## Project map

```text
src/routes/                 static SPA pages and client-side workspace loading
src/Editor.svelte          authenticated editor, surface management, inspector
src/Display.svelte         read-only display, realtime + fallback refresh
src/lib/Widget.svelte      shared widget renderer
src/lib/Canvas.svelte      grid editing and selection
src/lib/Photos.svelte      uploads and album management
src/lib/prepare-photo.ts   browser-side resize/orientation/re-encoding
pb_migrations/             collections, access rules and indexes
pb_hooks/frame.pb.js       publish, device creation, photo ownership safeguards
pb_hooks/lib/layout.js     server-side layout validation
scripts/                   account provisioning, local tools and browser checks
tests/                     validation and API authorization tests
```

## Security and limitations

- Editor and display auth stores use separate localStorage keys. Treat browsers as trusted devices; no arbitrary HTML widgets are allowed.
- A color display link keeps credentials in the URL fragment. They are removed from the address bar after pairing. An e-ink surface’s Copy link puts the same secret in the query string (`?mode=eink&email=…&password=…`) because screenshot clients never send a fragment. Either link is reusable until revoked; it is not a one-time pairing code. Keep it private and do not paste it into logs or issues.
- Do not embed administrator credentials, integration tokens, or secrets in any `VITE_` variable or browser bundle.
- Offline support currently retains the last layout only. Photos and application assets are not guaranteed after a cold offline restart. A revoked device clears its cache when its next authorization check fails.
- Photo byte limits apply, but API users can bypass client-side resize. Bound upload rates and thumbnail concurrency before exposing to the internet. Large original-image decoding can consume substantially more RAM than the file size.
- Drafts currently use last-write-wins. Avoid editing the same surface in multiple tabs until optimistic concurrency is added.
- A snapshot of selected photo IDs is published. Adding photos to an album does not silently change an existing publication; select the new photos and publish again.

See [docs/architecture.md](docs/architecture.md), [docs/resources.md](docs/resources.md), and [docs/roadmap.md](docs/roadmap.md).
