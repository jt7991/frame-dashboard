# Calendar visual verification

Captured by `npm run test:calendar` from an isolated PocketBase database. These are empty cache and status fixtures, without a connected Google account or invented events. Synthetic calendar-list metadata is used only by the browser selection/color persistence assertion. No Google credential is present in these files.

- `empty.png`: 1920×1080 color agenda, day, week.
- `empty-eink.png`: 800×480 shared live e-ink renderer.
- `empty-static.png`: 800×480 script-free server painter.
- `error*.png`, `reconnect*.png`, `disconnected*.png`, `setup*.png`: color and live e-ink states.
- `stale-1280.png`: 1280×720 bounded stale empty snapshot.
- `integrations-desktop.png`, `integrations-mobile.png`: production setup required, connection disabled until configured.
- `settings-mobile.png`: timezone/view controls and unconfigured selection at 390px width.
- `verification.json`: passing checks, browser errors and external browser request count.

Live Google authorization and physical frame testing require the owner setup described in [Google Calendar setup](../../google-calendar.md).
