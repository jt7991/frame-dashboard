# Independent photo presets

Photo screens now also include **Calendar**: choose it under **Screen to customize**, configure its calendars/view/colors/timezone in **View settings**, then save and publish. It shares the continuous background and clock preferences with Photo clock and Forecast. When configured, Calendar joins screen rotation; older two-screen rotations stay unchanged. Photo calendar display preferences live in `presets.calendar.calendar`, and devices read their published cache through `/api/frame/preset-calendar`. See [Google Calendar setup](google-calendar.md#calendar-over-a-photo-background) for the current calendar contract.

The agenda shows all seven dates. Tap a day or its overflow count for a day agenda sized to the actual screen space, with readable text and **+N more** only for events that genuinely do not fit. There is no scrolling or automatic paging. For a compact overlay on Photo clock, enable **View settings → Show next event**, then save and publish. It uses the Calendar photo screen's selected calendars, colors and timezone; move/resize/align it like the clock and weather. The flag is opt-in and devices continue reading only published server cache.

Photo clock and Forecast are independent views, not arrangements of dashboard widgets. All three views live in one saved/published surface so the same frame can switch between them.

## Editor

**Preset view** offers Dashboard, Photo clock, Forecast and Rotate. Rotation alternates Photo clock and Forecast every minute. The clock remains visible in both.

- Dashboard retains its grid, widgets and settings.
- Photo clock owns its clock, weather location/units and background slideshow settings.
- Forecast owns a separate clock, weather location/units and background slideshow settings.
- Each photo view has a **View settings** panel. There are no add/resize widgets in these views. During rotation, **Settings for** chooses which view to edit.
- The photo library is shared, but each view's selected photos, fit, interval and shuffle are independent.
- Clock timezone defaults to blank: use the frame's local timezone. Browser previews use that browser's timezone. An explicit IANA zone and 12/24-hour format can be selected per view. This cannot repair an incorrectly configured Android system timezone automatically.
- Save draft, preview, then publish to apply changes. Switching remains publication-based, not an instant remote-control channel.

New views start with no selected photos/weather location. Existing photo presets are migrated once: their former photos/weather are copied into independent settings; clocks start with device-local time. No dashboard widgets change, and the two copies do not share references. The migration increments publication revisions so devices receive the new data. Subsequent edits never read from dashboard widgets.

## On-frame navigation and overlay positions

Tap/click weather on Dashboard or Photo clock to open a temporary three-day forecast for that weather widget's selected location/ZIP code and units. The temporary view uses the Forecast preset's presentation settings while fetching weather from the clicked widget or Photo clock preset, even if Forecast has a different or unconfigured location. Opening Forecast directly still uses its own saved weather settings. **Back** restores the view that was underneath, without changing any draft, publication or saved preset. Five minutes without a pointer press or key press does the same. Interaction restarts that timer. The original view remains mounted and inaccessible while covered, and automatic view rotation pauses until Back/timeout, so return preserves the prior view instead of always jumping to Photo clock. A changed published preset cancels the temporary visit. Navigation remains read-only and uses buttons rather than kiosk-blocked links.

In the editor, clock and weather regions have content-sized draggable outlines rather than oversized reserved boxes. Mouse/touch dragging commits on release; Escape, pointer cancellation or lost capture discards the gesture. Focus a Move control and use arrow keys for 1% frame steps (Shift for 5%). Movement clamps the region to the canvas. A bottom-right resize handle scales the content itself—including text and icons—from 35% to 200%, bounded by available canvas space; keyboard arrows on that handle adjust size by 2.5 percentage points (Shift for 10). Resizing compensates right/bottom anchoring so the top-left corner does not jump. Clock and weather can be left- or right-justified independently in **View settings → Overlay layout**. Alignment applies to text, condition rows and forecast symbols, not to the saved screen position. A single-line clock naturally has little visible alignment difference because its box fits its text. **Reset overlay layout** restores this view's position, scale and alignment defaults. The rotation editor pins its preview to **Settings for** so the view cannot switch while positioning.

Each preset's optional `positions.clock` / `positions.weather` stores x/y offsets as percentages of the whole frame, optional `scale` (default 1) and optional `align` (`left`/`right`). Position values are finite and bounded to -100..100 server-side; scales must be finite and between .35 and 2. Default alignment is left for clock/forecast and right for today's weather. The forecast rail retains its full three-column natural width before scaling; other regions fit their intrinsic content. Measured content sizes define both visible layout space and interaction bounds. No dashboard geometry is changed. The displayed frame and saved-draft preview use the same positioning renderer but never offer drag handles. Save/publish still controls when new positions reach the frame.

This change does not add hourly rain timing or additional forecast days: those remain separate weather-data work. The current forecast is still three future days with daily precipitation probabilities.

## Storage and access

`theme.presentation`: optional `grid` or `horizon`.
`theme.horizonView`: optional `everyday`, `forecast` or `rotate`.
`presets.everyday` and `presets.forecast`: each contains `clock`, `weather` and `photos` settings objects, not grid widgets. Missing entries render unconfigured defaults, not widget fallbacks.

Server validation applies the established settings contracts to every preset, regardless of which view is active. Preset photo IDs join publication photo ownership checks and protected-media authorization. Saved-draft previews also load preset photos. The device-only `/api/frame/preset-weather/{view}` endpoint resolves settings solely from the paired device's publication. Editor preview weather uses the existing authenticated preview endpoint; a draft cannot change live preset weather.

## Display

Full-screen photos, a dark contrast gradient and large white type. No cards. The shared **Seasonal theme · all views** control appears in every view's inspector. It controls the whole display: Dashboard, Photo clock and Forecast use the same holiday and effect options. Automatic selection follows the frame's local date. Photo views tint the background/scrim with a darkened seasonal palette while keeping white distance-reading type. Halloween webs/bats/spider and Christmas snow use the existing shared effects renderer. Corner webs are smaller in photo views and the header is inset to keep clock digits unobscured. Editor previews show static decorations only; full-screen motion respects reduced-motion preferences. None restores the ordinary appearance. Effect intensity Off disables effects without disabling the seasonal palette. Legacy per-widget holiday overrides are retained in saved data for compatibility but no longer override the display-wide holiday; optional photo surrounds remain per photo widget. Seasonal configuration is shared by all displays paired to this surface, not duplicated in preset settings. Photo clock shows current temperature, today's high/low and rain chance. Forecast shows the next three days, each with icon, high/low and rain chance. The provider supplies today plus three future days; `forecast-v2:` cache keys distinguish the four-day payload. Rain values are maximum daily precipitation probabilities (including snow), not amounts or hourly timing.

Missing values show dashes; missing photos use a solid background. Weather errors retry automatically and bounded stale data is labelled. Slideshow changes are at least 15 seconds apart; all timers clean up on disposal. View dimensions scale from measured width, including editor miniatures.

## Verification

- `npm run check`
- `npm test` (including independent settings, validation, photo collection and legacy migration)
- `npm run build && node scripts/horizon-check.mjs`

The browser check uses a disposable temporary PocketBase database and synthetic weather/photo fixtures. It checks mobile editor overflow, draft isolation, publishing, rotation, dashboard preservation, separate view settings, device-local clock behavior and the publication-only preset-weather endpoint. Captures are in `.impeccable/review/horizon/`.

Actual WebView 106 rendering and readability at approximately 20 feet still require owner testing. Nothing in these tests publishes an owner's surface or changes the frame URL.
