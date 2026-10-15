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

## Google Calendar

- Server-side read-only OAuth connection, refresh-token storage, calendar selection, timezone handling and cached events.
- Agenda/day/week widgets, multiple calendars and configurable colors.
- Reconnect/error states and credential revocation. Avoid short-lived development OAuth testing credentials for permanent unattended displays.

## Delivered: weather and photo presentation

- Per-widget place search and Celsius/Fahrenheit, Open-Meteo current conditions and three-day outlook; no default place or fake readings.
- Server-side cache, bounded stale-data fallback, retry backoff and private cache storage. Devices resolve settings only from their own publication.
- Responsive compact weather views for smaller widgets.
- Optional Polaroid presentation per slideshow, preserving the full-bleed default, photo selection, fit/crop and playback settings.
- Google Calendar remains unconnected until server-side OAuth setup is implemented and configured.

## Eufy: proof of concept before promises

- Home Windows PC background bridge for T8213/HomeBase 2.
- Test current community SDK support for ring/person events and event snapshots using an appropriately scoped/shared Eufy account where supported.
- Outbound HTTPS to the VPS with a revocable, event-only bridge credential; no superuser token.
- Publish door alert state through a dedicated, protected event model and temporary on-screen overlay.
- Do not open HomeBase/router ports. Live video is experimental and may require an additional local relay/VPN, with separate CPU/RAM costs.

## Customization expansion

- Widget-level style overrides, adjustable typography and contrast warnings.
- More flexible sizes, optional freeform composition, resize handles and undo/redo.
- Saved templates, duplicate/export/import surface layouts, safe surface deletion and display renaming.
- Rotating pages, schedules and night layouts.
- True offline app/asset/photo caching, cache limits and safe publication rollback.
- HEIC conversion: choose browser-side or bounded server-side implementation deliberately.
- Multi-tab optimistic concurrency and richer album selection.

No API keys, Google account, Eufy account or Coolify credentials are present in this repository.
