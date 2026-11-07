# Roadmap

## Delivered: foundation

Multiple surfaces, editor login, separate display app, clock/date/timezone, note, countdown, photo upload/optimization/albums, explicit photo selection, slideshow timing/fit/shuffle, grid placement/dragging, surface styling, saved drafts, publishing, protected photo permissions, device pairing/revocation, Coolify Dockerfile, API tests and browser workflow checks.

Surfaces mean separate named dashboards. One surface can have several paired displays. Rotating pages on one display are not implemented yet.

## Next: deploy and verify on the actual frame

- User-controlled Git repository and Coolify domain.
- Persistent volume, HTTPS, administrator access restrictions, rate limits, off-server backups and tested restoration.
- Realistic phone photos: orientation, large dimensions, portrait fitting and upload failure paths.
- Explicitly approved frame URL change; actual WebView 106 testing, reload/reboot and interrupted-network behavior.
- Windows bridge is separate and must not become a requirement for the dashboard to run.

## Delivered: Google Calendar app path; owner OAuth setup pending

- Server-side read-only OAuth connection, refresh-token storage, calendar selection, timezone handling and cached events.
- Agenda/day/week widgets, multiple calendars and configurable colors.
- Calendar photo screen with agenda/day/week layouts, shared continuous background, and opt-in three-screen rotation.
- Multiple Google account connections for personal/work/family calendars, independent reconnect/revocation, account-grouped selection, and migration that preserves existing personal selections.
- Reconnect/error states and credential revocation. Avoid short-lived development OAuth testing credentials for permanent unattended displays.
- Implemented with encrypted backend credentials, publication-scoped cache reads and honest empty states on color and e-ink. See `docs/google-calendar.md` for exact production environment and Cloud Console setup. Live consent/refresh and physical hardware verification require owner configuration.

## Delivered: weather and photo presentation

- Per-widget place search and Celsius/Fahrenheit, Open-Meteo current conditions and three-day outlook; no default place or fake readings.
- Server-side cache, bounded stale-data fallback, retry backoff and private cache storage. Devices resolve settings only from their own publication.
- Responsive compact weather views for smaller widgets.
- Optional Polaroid presentation per slideshow, preserving the full-bleed default, photo selection, fit/crop and playback settings.
- Google Calendar connection is available after the owner configures production server OAuth; no Google credentials are bundled.

## Eufy: experimental live-video path, hardware verification pending

- The owner requires moving live video, not snapshots. A temporary muted live overlay, protected HLS ingest, bridge provisioning and optional Windows relay are implemented for testing.
- Validate current community SDK support for real ring/person events and repeated P2P streams on T8213/HomeBase 2 firmware. Eufy legacy-service changes may prevent discovery/streaming despite successful login.
- Follow `docs/eufy-bridge.md`; the always-on Windows bridge needs Node 24+, FFmpeg and a dedicated Eufy account where sharing permissions support video.
- Outbound HTTPS video uploads use a revocable, ingest-only bridge account; no superuser token or inbound router ports.
- Verify startup latency, muted autoplay and decoder performance on the actual WebView 106 frame; keep its existing URL until the owner approves rollout.
- Run unattended renewal/reconnect and sleep/reboot tests. This is not a verified production integration yet.

## Customization expansion

- Widget-level style overrides, adjustable typography and contrast warnings.
- More flexible sizes, optional freeform composition, resize handles and undo/redo.
- Saved templates, duplicate/export/import surface layouts, safe surface deletion and display renaming.
- Rotating pages, schedules and night layouts.
- True offline app/asset/photo caching, cache limits and safe publication rollback.
- HEIC conversion: choose browser-side or bounded server-side implementation deliberately.
- Multi-tab optimistic concurrency and richer album selection.

No API keys, Google account, Eufy account or Coolify credentials are present in this repository.
