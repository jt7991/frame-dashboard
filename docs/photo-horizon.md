# Photo horizon presets

Approved direction: full-screen personal photos with a dark readability gradient, large clock and weather, rather than more small widgets. Intended for a 15.6-inch landscape frame viewed from approximately 20 feet. Physical readability is still to be checked by the owner.

## Controls

In the editor, **Preset view** offers:

- Dashboard: original editable widget grid.
- Photo clock: large time, current temperature, today's high/low and rain probability.
- Forecast: clock and the next three days, each with icon, high/low and rain probability.
- Rotate: Photo clock and Forecast alternate every 60 seconds.

Save draft and open full-screen preview to review. Publish surface applies the selected view to paired displays using the existing publication refresh. This is not an instantaneous remote-control channel and deliberately does not bypass draft/publish isolation. No deployment or changes to the actual frame are performed by the feature's tests.

**Edit clock**, **Edit background photos** and **Edit weather** target the first widget of each type. All other widgets and grid geometry survive switching. Missing widgets can be added from the normal shelf (subject to available grid space). Additional weather/photo widgets are not rendered by these presets. Photos use their selected IDs, fit, shuffle and interval (minimum 15 seconds here). Decorative photo treatments, widget colors and seasonal effects apply only to Dashboard.

## Data and behavior

`theme.presentation`: optional `grid` or `horizon`; absence preserves Dashboard.
`theme.horizonView`: optional `everyday`, `forecast` or `rotate`; absence means Photo clock.
Both fields are validated server-side.

The weather provider requests four daily entries: today plus three future days. Cache keys use `forecast-v2:` so old three-day cache entries cannot truncate the new view. Existing dashboard weather retains its prior two-future-day presentation. Rain values come from Open-Meteo's maximum daily precipitation probability (which can include snow), not rainfall amount or hourly timing. Missing values are shown as unavailable/dashes. Stale forecasts are labelled, bounded to the existing six-hour maximum; no rain timing is inferred.

Fallbacks: no photo uses a solid background; an unavailable image falls back until a different URL/slide is shown; missing location provides an editor configuration instruction; unavailable weather retries through the existing shared loader. Clock timezone/format follow the first clock widget, otherwise device local time and 12-hour format. All timers clean up on preset/component disposal.

## Verification

- `npm run check`
- `npm test` (including preset validation and four-day normalization)
- `npm run build && node scripts/horizon-check.mjs`

The browser check creates an isolated temporary PocketBase database, uploads an existing repository photo as a fixture, seeds explicitly synthetic weather, and removes its database afterward. Checks cover desktop rendering, mobile editor overflow, preset switching, widget preservation, draft isolation, publication and timed rotation. Captures are in `.impeccable/review/horizon/`. They are fixture screenshots, not the owner's live weather or personal photos.

Not verified: actual WebView 106 rendering or viewing at 20 feet. Do not replace the frame URL or publish an owner's surface without approval.
