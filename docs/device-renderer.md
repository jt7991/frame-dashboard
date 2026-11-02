# Approved device renderer

## One application

`Widget.svelte` is the sole widget renderer for the editor canvas and `Surface.svelte`; authenticated saved-draft preview and paired display both use `Surface.svelte`. Classic/Photo-first appearance branches and the appearance selector are retired. Historical appearance/font fields remain accepted so existing saved layouts can be opened and published without a destructive migration. No saved surface, upload, publication or pairing is deleted or renamed.

The new-surface composition is photo-dominant with stacked digital time/separate calendar, photographic live weather, an uninterrupted countdown and a note with an optional user-entered event date. Existing grid positions and content remain unchanged. All type uses local Nunito Sans. No analogue clocks, sample weather, invented event dates or decorative slogans are inserted.

**Surface style → Corners** selects Rounded or Square across widget shells and inner clock/calendar, note/date, weather/forecast, countdown and photo-counter panels. It uses the existing `theme.radius` field (`0` = Square; positive values = Rounded), so no data migration is required. Existing values are preserved until the control is changed; Rounded selects the standard radius of 24. Drafts and previews reflect the choice immediately; displays change only after publishing. Decorative photo frames/wires, weather icons and editor controls keep their intended shapes.

## Read-only kiosk navigation

The display renders no editor link or clickable weather-provider link; Open-Meteo attribution remains visible as plain text. Pairing instructions direct the owner to a phone/computer. A display-scoped capture guard prevents anchor activation by pointer, keyboard, auxiliary click or link context menu, including accidentally introduced links. The guard is removed on teardown and does not affect the editor. Programmatic same-route deployment reloads and native Android recovery gestures remain available. This is navigation protection, not a browser security sandbox.

## E-ink panels

An e-ink surface (`theme.kind: "eink"`) has its own widget set and panel size. The editor and `/display` both render `EinkStage`. Photos and horizon presets are rejected. Color surfaces omit the field and stay on the existing renderer. `?mode=eink` on a color surface still restyles that surface’s widgets at 800×480 unless `w` and `h` set another integer size from 240 to 4096. On an e-ink surface, `w` and `h` override only that view. On a color surface, pairing removes the credential fragment and keeps the query string. Copy link is `/display?mode=eink&email=…&password=…` when the open draft or the published layout is an e-ink panel; that request returns the painted page.

## Seasonal configuration

Surface style offers None, manual holidays and opt-in Automatic. Automatic retains the local-civil-date, nearest-supported-holiday, 30-day-inclusive rule; otherwise None. New surfaces default to None. Individual widgets can follow the surface or override it, including explicit None. Applying a widget holiday to all sets the surface holiday and removes individual overrides.

Screen effects have Off/Subtle/Standard plus independent bats, spider, webs and snow switches. Old layouts with no effect configuration remain Off. Halloween supports sparse static edge webs, short grouped bat passes and a descending/retracting spider whose horizontal drop position varies within the middle third of the screen. Christmas supports bounded snowfall. Standard/Subtle use 30/12 bats and 90/45 snow particles. With Halloween bats enabled, moving effects have 20–35-second quiet intervals and bat passes are favored 3:1 over the spider. Bat entrances stay within about two seconds so the larger flock still clears in roughly seven seconds. Bats use a single 1280×720 canvas (scaled to the frame) with at most 30 paints/second, a cached 12-frame wingbeat atlas, and precomputed arc-length flight paths. Time-based movement avoids catch-up frames after stalls; all pixels and scheduled work are cleared on completion/cancellation. The 30/12-bat density is preserved without per-bat DOM layers. Spider-only and Christmas scenes retain 55–95-second quiet intervals; snowfall lasts 22 seconds. Only one moving effect runs at a time. Hidden documents cancel motion and resume after a fresh quiet interval; reduced motion leaves only enabled static webs. Editor manipulation shows static effects; saved-draft preview exercises motion. Equivalent publication polling does not restart animations, slideshow timers or weather requests.

Photos retain Full bleed/Polaroid plus the six approved seasonal compositions: haunted frame, filmstrip, house-window, Christmas mantel, wrapped photograph and photos on the tree. Multi-photo compositions use only the selected, authorized photo IDs. Seasonal surrounds can be disabled independently. The house-window surround uses the licensed web photograph instead of introducing an unverified stock-house asset.

Thanksgiving adds independent **Falling leaves** and **Running turkey** switches under Screen effects. Select Thanksgiving and Subtle or Standard intensity, then save and publish. Leaves tumble in copper, ochre and russet during a bounded 16-second pass (26 Standard / 12 Subtle). A small turkey uses an original local eight-frame transparent sprite sheet, running along the bottom in nine seconds with alternating visit types and randomly chosen travel direction. Both use the shared 1280×720 canvas at at most 30 paints/second. Standard visits have 20–35-second quiet intervals; Subtle uses 45–70 seconds and a smaller turkey. Disabling one effect leaves the other enabled. Off, reduced motion, hidden documents and editor manipulation prevent moving effects; cancellation clears pixels and pending work. Existing layouts without effects remain Off. Sprite generation provenance and the full prompt are in `public/seasonal/turkey-run.md`.

Weather retains real backend authorization, selected coordinates, units, caching, staleness and attribution. Current conditions appear above the following two forecast days. Snow photography is selected by actual weather conditions, never inferred from Christmas. Notes show an event date only when the owner supplies one.

## App deployments versus content publishing

Publication subscriptions and the existing 60-second fallback update content. Each Vite build also produces a unique build ID, HTML meta marker and `/version.json` asset manifest.

The production app checks after 15 seconds and then every 60 seconds, with a five-second confirmation for a new release. Before offering a refresh it verifies matching HTML, backend health, successful same-origin JS/CSS responses and an unchanged release manifest. Failed/offline/mixed-deployment checks leave the running page alone. Hidden pages pause checks. Requests time out and are cancelled on teardown.

Paired `/display` automatically navigates to the same route with a cache-busting release query. An origin/session-scoped guard prevents repeated reloads of the same source/target build pair, even if a proxy serves stale application code. If session storage cannot persist the guard, automatic refresh is withheld. Editor and draft preview show an explicit reload action instead: unsaved edits are never automatically discarded. Authentication stores are untouched. A release reusing an already-attempted source/target pair in the same session may require a manual reload.

This is not an offline service worker: cold offline startup and an outage racing an already-approved navigation are not guaranteed. Do not cache HTML or `version.json` at a CDN/proxy; cache fingerprinted assets normally. Normal web deployments do not require reinstalling the kiosk APK. The first deployment that adds the updater still requires opening/reloading the app once.

## Assets and rights

All interface assets are local. GSAP 3.13.0 is lazy-loaded for the spider (the bat renderer no longer imports MotionPathPlugin) and governed by the GSAP Standard License, **not MIT or an OSI license**; retain `public/seasonal/GSAP-LICENSE.txt` and review its competing-builder restrictions before productizing. The bat silhouette is CC0; spider/web drawings and canvas snow implementation are original. Nunito Sans is SIL OFL.

Official source pages confirmed free Unsplash licensing and creators for every production background. Credits, source image IDs and SHA-256 hashes are in `public/seasonal/photos-provenance.json`; the license is alongside it. The sky background was replaced with a source-verified max fuchs photograph; the approved photographic composition is unchanged. This verifies source copyright licensing, not every possible third-party right. Study-only photographs remain archived, outside production.

## Verification and rollout limits

`npm run test:thanksgiving` uses an isolated Vite/Playwright fixture to exercise both Thanksgiving effects, quiet intervals, independent switches, Dashboard/Photo clock/Forecast, portrait proportions, visibility, reduced motion and teardown. It does not authenticate or change saved surfaces. Set `PLAYWRIGHT_CHANNEL=msedge` to use an installed Edge browser instead of Playwright Chromium. Captures go to `.impeccable/review/thanksgiving/`.

`npm run check`, `npm test`, and `npm run test:browser` cover contracts, calendar boundaries, backend authorization, shared renderer content, six photo treatments, effect lifecycle/visibility/reduced motion, mobile overflow and a real two-build deployment that refreshes the paired browser while preserving an unsaved editor. Browser tests use their own temporary PocketBase database on port 18091; API tests use 18090. Screenshots/results: `.impeccable/review/device-integration/`.

The production app is deployed at `frame.jakey.fyi`; the physical FRAME156 is paired, with the clean `/display` URL saved and kiosk restart verified. Desktop checks alone do not certify device performance.

The canvas bat renderer was additionally compared with commit `5cfde48`'s 30-bat DOM renderer on the actual FRAME156 / WebView 106. Two alternating 8.5-second samples per renderer used the same live dashboard with normal moving effects temporarily paused. Mean main-thread task time fell from 5,946 ms to 1,947 ms (~67%); peak reported compositor layers fell from 39 to 9; median rAF intervals fell from ~39.7 ms to ~19.9 ms. These rAF intervals measure main-thread cadence, not screen presentation FPS; canvas drawing is capped at 30 paints/second. This is a short comparison, not a thermal/long-duration certification. Device screenshots and raw results remain private under `.local/bat-bench/`. Temporary WebView debugging and the USB-forwarded debug port were disabled after measurement.
