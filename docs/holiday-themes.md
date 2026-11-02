# Holiday themes

Only the developed themes are available: **Halloween**, **Thanksgiving**, and **Christmas**. Unfinished holidays have been removed from the selector, automatic calendar and shipped illustration assets.

Open **Surface style → Seasonal theme · all views** in the editor. Select a holiday or **Automatic · next holiday within 30 days**, then save and publish. The surface setting applies to Dashboard, Photo clock and Forecast. None restores the surface's original styling.

## Automatic selection

Automatic follows the frame's local civil date, independently of clock-widget timezones. The nearest supported holiday on or within the next 30 days wins. Halloween is October 31, US Thanksgiving is the fourth Thursday of November, and Christmas is December 25. Outside those windows the base style returns.

On November 2, 2026, Automatic selects Thanksgiving. Veterans Day no longer takes precedence and suppresses its effects. After Thanksgiving ends, Christmas takes over when it is within 30 days. After Christmas there is no New Year theme.

The editor shows **Active now** for Automatic, using the editor device's date; the frame uses its own date. Old manually saved selections for retired holidays remain readable and editable but fall back to the original styling.

## Screen effects

Choose **Subtle** or **Standard** intensity to enable motion. Falling leaves and Running turkey have independent switches for Thanksgiving; Halloween offers bats, spider and webs, and Christmas offers snow. Off remains off. Reduced-motion preferences suppress moving decorations, and editor manipulation stays static.

Leaves and turkey take turns with quiet intervals. On a newly loaded Standard Thanksgiving display, leaves begin after about 1.5 seconds; the turkey normally follows about 38–53 seconds after loading. Subtle has longer pauses. The same effects run in all three full-screen display views. Saved-draft previews exercise motion without publishing.

All assets are local. The selected turkey's attribution and processing notes are in [turkey-runner-source.md](../public/seasonal/turkey-runner-source.md). Implementation and runtime limits are documented in [device-renderer.md](device-renderer.md).

## Verification

- `npm run check`, `npm test`, `npm run build`
- `npm run test:thanksgiving` verifies the limited holiday choices and Automatic's November 2 turkey in Dashboard, Photo clock and Forecast, plus leaf animation, cancellation, reduced motion and mobile proportions.
- Calendar tests cover the 30-day boundaries, the November transition and annually recomputed Thanksgiving dates.
