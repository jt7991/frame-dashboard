# Drive time

On a color surface, choose **Photo screens**, select **Photo clock** or **Forecast**, and enable **Show drive time on this photo screen**. Under **Shared preferences > Drive time route**, enter your route name and complete starting/destination addresses. Use **Check drive time**, then save and publish. Each photo screen has its own visibility, position, scale and text alignment; drag or use the keyboard handles just like the clock/weather overlays.

The route is shared across photo screens and Dashboard Drive time widgets. Existing Dashboard route addresses supply the initial shared route when opened in the editor. You do not need a Dashboard widget to show the photo overlay. E-ink panels do not show drive time. Editor previews do not make automatic Google requests; checks run only when you press the button.

The overlay shows both drive duration and **ETA** (estimated arrival if leaving now). ETA advances with the display clock using the latest traffic duration; this adds no Google requests. On photo screens it follows the clock's timezone and 12/24-hour format. An arrival on a later date includes the date. The checked time shows how fresh the traffic estimate is. Manual editor checks show arrival based on the checked time.

## Google setup

Google Calendar/sign-in setup does not grant access to Google Maps routing. You can use an existing Google Cloud project:

1. [Enable the Routes API and billing](https://developers.google.com/maps/documentation/routes/get-api-key).
2. Create a server API key restricted to **Routes API**. Restrict it to the backend's outbound public IP when that address is stable. A browser-referrer restriction does not work for these server requests.
3. Add `GOOGLE_MAPS_ROUTES_API_KEY` to the PocketBase server environment (in Coolify, the application's runtime environment), then restart/redeploy. Never use a `VITE_` variable for this key. No key belongs in a widget, publication or browser.
4. Set Google Cloud daily quotas and review [Routes pricing](https://developers.google.com/maps/documentation/routes/usage-and-billing). Traffic-aware requests use the Pro SKU. Check the route from the editor to verify the key, billing, restrictions and both addresses.

Automatic checks run every **10 minutes while the drive-time overlay is visible**. They pause when the selected photo screen has drive time disabled, a forecast covers a Dashboard widget, a live door-camera view covers the frame, or the browser tab is hidden. Returning early keeps the existing ten-minute cadence; returning after the interval triggers one check, with no catch-up burst. A request already sent before hiding can still count. Editor checks run only when you press the button.

One route on one continuously visible display makes about **4,320 requests in 30 days** (4,464 in 31 days), plus manual checks. Multiple displays make separate requests. Reloading can temporarily show a request-limit message; the server also throttles device checks to ten minutes. Estimates are not persisted or cached by the server.

## Request limits and cost protection

Every automatic and manual Google request first reserves one unit in a private, persistent `route_usage` collection. The deployment-wide limits are **150/day and 4,500/month**, resetting on UTC day/month boundaries. Reservations are atomic across concurrent requests and survive restarts. Failed upstream attempts also consume allowance conservatively. Reaching either limit, or failing to record usage, blocks the upstream request and pauses estimates instead of spending more. This budget covers this deployment only; a second deployment has its own counters.

As checked in November 2026, [Google's global price list](https://developers.google.com/maps/billing-and-pricing/pricing) gives Compute Routes Pro 5,000 free monthly requests, then $10 per 1,000 at the first paid tier. Billing must still be enabled. The free allowance is shared by usage billed to the same account/SKU, so other apps or projects can consume it.

For a second backstop, set **Routes API / Compute Routes daily quota to 150 requests** in Google Cloud, and restrict the key to Routes API and the backend's outbound public IP. Google's quota uses Pacific days: 150 requests/day for 31 days totals 4,650 requests, below the current Pro allowance. [Google's cost-control instructions](https://developers.google.com/maps/billing-and-pricing/manage-costs) distinguish hard quota limits from budget alerts; alerts alone do not stop charges. Cloud quota/key settings must be configured separately; adding this feature does not enable billing or change Cloud settings.

The app caps are intentionally below the free allowance, but they are not an account-wide dollar guarantee: other deployments/key usage and other APIs must be controlled separately. If a limit is reached, drive-time updates pause until the relevant budget resets.

The estimate assumes departure at the time of the request and uses `DRIVE` with `TRAFFIC_AWARE_OPTIMAL`, the traffic-routing mode Google documents as equivalent to Google Maps. It is an estimate, not a guaranteed arrival time or a pinned custom Google Maps route. The route is shared within one surface; a reverse commute needs a separate surface with swapped addresses. **Avoid toll roads** sends Google `routeModifiers.avoidTolls`. Google prefers toll-free routes where reasonable; this is not a guarantee that every returned route has no tolls. The Google Maps link opens the addresses using Maps' own preferences. Inputs should include city/state or postal code to reduce ambiguity; the editor's Google Maps link lets you inspect the intended route.

## Data and errors

User-entered addresses are private draft content until published, then accessible to devices paired to that surface. Google receives the origin and destination and the server's request metadata. The browser talks only to PocketBase for estimates; opening the optional Google Maps link sends the route to Google in the browser.

Google responses are requested with only duration/distance fields. They are not stored in PocketBase, localStorage, publications or a server cache. HTTP responses use `private, no-store`. The current in-memory display estimate is replaced at the next ten-minute check and cleared if that check fails. Editor check results clear after ten minutes or when either address or the toll preference changes. Google Maps attribution accompanies every displayed estimate. See [Google's attribution and data policies](https://developers.google.com/maps/documentation/routes/policies) for deployment requirements, including applicable Terms of Use and Privacy Policy requirements.

Missing configuration, denied API access, invalid addresses, exhausted quota and unavailable traffic produce setup/error states rather than invented ETAs. No live Google request is made by the automated tests; they verify the request contract with a mock provider and the real PocketBase authorization boundary separately. A successful real route check is still needed after server configuration.
