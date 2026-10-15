# Optional holiday themes

Select a widget in the editor, then use **Holiday theme → Celebration**. **Apply to all widgets** copies the selected celebration and illustration preference to every current widget. New widgets keep their original style. Choose **None · original style** to restore the surface's original colors without losing any customization.

**Cute illustrations** can be disabled independently of the palette. Changes follow the normal draft → save → preview → publish workflow. Automatic selection is opt-in, and no existing publication is changed by installing this feature.

## Collection

25 manually selectable celebrations: Halloween, Christmas, New Year, Valentine’s Day, Lunar New Year, St. Patrick’s Day, Easter, Passover, Ramadan, Eid, Holi, Diwali, Hanukkah, Thanksgiving, Independence Day (US), Memorial Day (US), Veterans Day (US), Labor Day (US), Juneteenth, Mother’s Day, Father’s Day, Earth Day, Pride, Birthday, and Anniversary. This is a broad initial collection, not an exhaustive calendar of every culture's holidays. Variable-date celebrations outside the documented automatic calendar have no guessed scheduling.

## Automatic selection

Choose **Automatic · next holiday within 30 days** to follow the viewing device’s local calendar. The closest upcoming holiday wins, including its actual day; exactly 30 days ahead is included. After a holiday ends, the next eligible holiday takes over. When none is within 30 days, the original surface style returns. A manual theme stays selected regardless of date, and None always disables themes. All widgets use the same device-local date, independently of a clock widget’s displayed timezone, and switch at midnight without republishing.

The automatic calendar is explicitly US-oriented: New Year, Valentine’s Day, St. Patrick’s Day, Gregorian Easter, Earth Day, Mother’s Day (second Sunday in May), Memorial Day (last Monday in May), Juneteenth, Father’s Day (third Sunday in June), Independence Day, Labor Day (first Monday in September), Halloween, Veterans Day, Thanksgiving (fourth Thursday in November), and Christmas. Dates are recalculated annually, including Gregorian Easter. Lunar/religious celebrations outside this list and personal celebrations stay manually selectable rather than guessing observance dates. On date ties, the first calendar entry wins (Juneteenth before Father’s Day).

For example, September 30 is unthemed; October 1–31 shows Halloween. Veterans Day then takes precedence over Thanksgiving; after Thanksgiving, Christmas becomes next. July 5 has no theme. Date comparisons use civil days, not 24-hour durations, to avoid daylight-saving boundary errors.

Every theme works with clock, photos, notes, weather, and countdown widgets, in classic and photo-first layouts. Content, timezone, slideshow order, photo fit, countdown target, and weather location are untouched. Photo widgets use a narrow themed mat and corner illustration rather than recoloring personal photographs. Polaroid styling remains available.

## Artwork and implementation

`public/holidays/` contains 25 original local SVG illustrations. Halloween features a smiling pumpkin, a friendly hanging spider, and a corner web. Christmas features a rosy Santa and decorated evergreen. The other celebrations use themed vector motifs, with smiling faces on appropriate playful designs and restrained treatment for remembrance holidays. All artwork is original code-authored vector work: no stock licenses, third-party image requests, raster downloads, scripts, or animation loops.

`src/lib/holidays.ts` holds the typed catalogue and safe palette lookup; `HolidayArt.svelte` loads only known catalogue asset names. The shared widget renderer applies semantic colors locally, leaving editor chrome and the saved base theme intact. Missing and unknown values fall back to original styling. The server rejects unknown holiday identifiers and non-boolean illustration preferences. All colors are six-digit hex for WebView 106; no color-mix or new fonts.

## Checks

- `npm run check`, `npm test`, `npm run build`
- `node scripts/holiday-check.mjs`: isolated renderer test, 25 themes × five widgets, off state, local images, JavaScript errors, and mobile overflow. Uses a temporary Vite fixture and does not authenticate or modify any surface.
- `tests/holidays.test.mjs`: catalogue/server agreement, all widget types, legacy compatibility, malformed settings, safe local SVGs, and palette contrast.

Hardware viewing and real-world photo placement should still be checked on the Android frame before publishing a household layout. Illustrations can be switched off on particularly small or text-heavy widgets.
