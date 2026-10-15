# Holiday widget redesign — research and proposed presets

Research date: 2026-10-15. Status: research, not an approved implementation or a deployed redesign.

## Confirmed brief

The current recolor-plus-corner-illustration treatment is rejected. The owner wants less cuteness, more realism, and a complete redesign of each widget when a holiday is active. No smiling pumpkins, cartoon Santa, emoji, sticker-like decorations, or interchangeable icon packs. Keep useful information readable from across a room. Keep manual selection, None, and the existing opt-in 30-day automatic behavior.

A holiday preset must change **composition, information hierarchy, typography, framing, and imagery/material treatment**, not just palette. The underlying clock, photos, note, forecast, or countdown still works. A coordinated holiday collection is not five copies of the same card.

## Research method and evidence limits

Searches covered widget products, signage systems, physical clocks, holiday printing, photographic presentation, stationery, weather interfaces, advent calendars, and artwork rights. Primary product/designer pages were fetched for the core references below. Search results alone are discovery leads, not asset approval. A linked page's descriptions are evidence of its product/design approach, not proof of performance on our Android frame. No external artwork has been licensed, copied into the app, or approved for production in this pass.

## 1. Clock & date

### References

- [Braun BC22](https://us.braun-clocks.com/products/bc22-braun-classic-analogue-alarm-clock-black): physical analogue clock with a clear dial and contrasting hands; manufacturer traces its silhouette to the AB 2. **Borrow:** a complete instrument composition, legibility, disciplined marking. **Do not borrow:** branding, exact industrial design, or product photography as a widget background.
- [Braun timepiece history, Core77](https://www.core77.com/posts/24660/A-History-of-Braun-Design-Part-2-Timepieces): reference lead for the progression from physical mechanisms to better time displays, including flip clocks.
- [Dislab clocks and weather](https://dislab.app/features/clocks-and-weather): its own page describes twenty clock styles, including railway, word, analogue, and split-flap clocks. **Borrow:** genuinely different renderers rather than color variants, each designed to fill a display region.
- [Stendig Calendar](https://stendigcalendars.com/en-us/products/stendig-calendar): reference lead for oversized, highly structured date typography. **Borrow:** numeric hierarchy that works across a room, not tiny decorative date text.

### Proposed presets

- **Halloween / Midnight Observatory:** an oversized charcoal instrument dial owns the widget, with clean ivory marks and an oxidized-copper hand. A separate narrow date strip replaces the current calendar-day tile. The dial is designed geometry, not a photograph of a clock with fake hands. Optional very restrained lunar/archival imagery belongs to the surround, not the time face. Narrow-widget fallback becomes large stacked digits rather than a squashed dial.
- **Christmas / Winter Mantel:** a horizontal two-part composition: large typeset time on a light field, a deep-green date panel alongside it, and an integrated photographic crop of evergreen at the outer edge. Typography and date arrangement differ from Halloween; no Santa mascot. An alternative is a restrained flip-clock structure with warm-white number leaves.
- **Non-holiday choices:** Instrument, Split-flap, Typographic. These should remain selectable independently of holiday automation.

## 2. Photo slideshow

### References

- [Artifact Uprising holiday cards](https://www.artifactuprising.com/photo-cards/holiday-cards) and [minimal collection](https://www.artifactuprising.com/photo-cards/holiday-cards/minimal): collections include framed, multi-image, photo-strip, and typographic presentations. **Borrow:** the photograph determines the layout; the holiday treatment is the entire printed composition, not a sticker over a face.
- [Widgetsmith countdown/photo update](https://widgetsmith.app/blog/2024/6/countdown-widgets-overhauled-in-widgetsmith-64): explicitly offers hiding date/year on photos to avoid obstruction. **Borrow:** decoration and captions must be optional when the image needs the space.
- [Stella Christmas paper series](https://www.behance.net/gallery/89623237/Stella-Christmas-gifts-paper-series): credited photography by Nick Dunne and paper set design by Annemarieke Kloosterhof. A reference for photographed physical sets and light/shadow, rather than synthetic clip-art. Its theatrical scenes are inspiration, not an instruction to make the frame cutesy.

### Proposed presets

- **Halloween / After-dark Gallery:** an inset personal photograph, a wide charcoal photographic mat, and a restrained archival-caption margin. Preserve the photograph's real colors; do not force sepia, fog, bats, or blackening over people. For a wide widget, a separate atmospheric side panel can hold a licensed night/harvest still life; the photo remains the primary content. This is gallery presentation, not the present full-bleed image with a corner graphic.
- **Christmas / Holiday Edition:** a printed greeting-card composition with an asymmetric photo window and a short optional caption/date outside the image. A second preset, **Contact Sheet**, shows a deliberate two- or three-photo layout only when enough selected photos exist. One-photo fallback remains a beautiful single image, never duplicates a picture to fake a collage.
- **Non-holiday choices:** Full bleed, Gallery mat, Contact sheet, Editorial card, existing Polaroid.

## 3. Notes

### References

- [Parklife Press — ten years of Halloween cards](https://blog.parklifepress.com/post/10-years-of-letterpress-halloween-cards): documents black-on-black printing, copper foil, kraft/colored stocks, and real letterpress impressions. **Borrow:** physical print contrast and intentional ink/paper relationships. **Reject:** its cute animal jokes and cartoon treatments. In particular, 2020 black/copper and 2024 dark material relationships are more relevant than the ghost owl.
- [Papier Botanical Christmas / Hartford Prints!](https://www.papier.com/us/botanical-christmas-32498): a complete stationery design with front/back layouts and warm-white, matte eggshell paper. **Borrow:** the botanical treatment belongs to the page's composition; it is not an unrelated floating illustration. The product artwork itself is copyrighted.
- [AIGA Eye on Design — occult design history](https://eyeondesign.aiga.org/this-halloween-5-occult-leaning-designs-from-before-witchiness-became-so-hip/): reference lead for historical graphic language beyond commercial Halloween clip-art; not a requirement to use occult symbols in a household dashboard.

### Proposed presets

- **Halloween / Night Dispatch:** the note becomes a printed broadside. Title gets an actual headline role, message gets a generous single text column, and date (if enabled) belongs in a lower imprint line. Restrained aged-paper or charcoal-stock imagery supports the whole surface. Short display headlines may have historical character; body copy must remain plainly readable, never blackletter.
- **Christmas / Winter Correspondence:** the entire widget becomes a stationery sheet: distinct heading placement, letter-like text measure, fine rules, and real evergreen photography or licensed botanical engraving integrated into the outer margin. No signature, sender, or holiday greeting invented on the user's behalf.
- **Non-holiday choices:** Plain note, Correspondence, Bulletin. Long text collapses decoration before sacrificing legibility; do not silently discard text to fit an ornamental composition.

## 4. Weather

### References

- [BloomSky designer case study](https://www.nateamarose.com/portfolio/bloomsky): real local sky imagery/time-lapses accompany weather information. **Borrow:** weather imagery is meaningful atmosphere, not an unrelated decorative icon. Its section titled “Today's stack” is the designer's present-day proposal, not evidence that the historical app shipped Rive/WebGL.
- [Dislab weather designs](https://dislab.app/features/clocks-and-weather): describes ten weather layouts, portrait rearrangement, distinct icon sets, and visible freshness/offline states. **Borrow:** separate layouts for current conditions and forecast, with honest data status in every style.
- [Weather Worlds case study](https://www.kollective.co/work/weather-worlds-standalone): reference lead for atmosphere as the primary weather experience. Evaluate realism carefully; an attractive miniature scene may still be too toy-like for this brief.
- [Weather Dial](https://wynwoodstudio.com/): reference lead for instrument-style information organization rather than the current oversized cute weather symbol.

### Proposed presets

- **Halloween / Night Weather Station:** reorganize into a large temperature column and a ruled forecast column. Dark, photographic cloud/sky imagery occupies a bounded background region; condition marks become restrained, consistent weather symbols. Charcoal and copper support an observatory/weather-station treatment. Halloween must not turn clear weather into a thunderstorm.
- **Christmas / Winter Outlook:** a lighter panoramic upper region for current conditions, with a lower horizontal forecast rail on a calm solid field. Evergreen/seasonal framing can change, but rain, sun, snow, and time-of-day imagery follow actual weather. Christmas in a warm place must not falsely show snowfall or frozen conditions.
- **Non-holiday choices:** Panorama, Instrument, Forecast editorial. Only use currently available API values. UV, pressure, moon phases, hourly forecasts, or live-camera skies shown by references are not magically available in our app.

## 5. Countdown

### References

- [Red Dot — Typographic Advent Calendar](https://www.red-dot.org/project/typographic-advent-calendar-41008): twenty-five physical boxes form a unified typographic composition, with foil-finished numerals and letters. **Borrow:** the date/count is the designed object; Christmas character is structural, not an ornament attached to a generic big number.
- [Type Worship — dimensional Advent lettering](https://blog.8faces.com/post/104494713411/day6-type-lettering-advent-calendar): reference lead for numerals interacting with real photographed objects. Inspiration, not permission to reuse the installation imagery.
- [Widgetsmith countdown variants](https://widgetsmith.app/blog/2024/6/countdown-widgets-overhauled-in-widgetsmith-64): day-only versus days/hours presentation and photo countdown options. **Borrow:** purposeful layout variants, not mandatory per-second visual activity.
- [Timeanddate countdowns](https://www.timeanddate.com/countdown/create): useful behavioral reference for timezone/DST correctness, not the desired art direction.

### Proposed presets

- **Halloween / Event Broadside:** a tall typographic composition in which the actual event title occupies the upper section, the remaining-day number occupies the central section, and the actual target date anchors the bottom. An atmospheric licensed still-life crop can occupy a full side region. This replaces the current title/number/unit stack with a designed event poster.
- **Christmas / Advent Leaves:** a large printed tear-off day leaf paired with a compact event/date panel. Number alignment and paper layering express the holiday. Do not show a pretend 24-door Advent calendar when the user's target is an unrelated event or lies outside December.
- **Non-holiday choices:** Event poster, Day leaves, Photo countdown. Preserve the existing configured event; a Christmas theme must not silently change someone's wedding countdown to December 25. An optional “count down to active holiday” behavior would be a separate, explicitly selected future feature.

## Asset sourcing: realistic, not another icon pack

### Photography leads

- [Candles and pumpkins, Unsplash](https://unsplash.com/photos/a-table-topped-with-candles-and-pumpkins-1j17uWqI1es): search result identifies a photographed autumn tabletop and an Unsplash-license listing. Useful still-life direction, but the direct content fetch did not yield adequate photo/rights detail in this pass. **Candidate only.**
- [Gold baubles on a branch, Unsplash](https://unsplash.com/photos/gold-baubles-on-brown-tree-branch-amKGac2tYaY): realistic Christmas material/light reference. Same verification limit: **candidate only**, not a production-approved asset.
- Avoid mixing generic stock of incompatible lighting, perspective, or color temperature. Select a small coherent image set, crop for actual widget ratios, and store approved assets locally. No random remote-image endpoint.

### Archival artwork

- [Smithsonian Open Access](https://www.si.edu/openaccess) and [FAQ](https://www.si.edu/openaccess/faq): CC0-marked assets can be reused without permission. Check the *individual item*, not merely the museum domain.
- [Smithsonian botany image policy](https://naturalhistory.si.edu/research/botany/collections-access/image-use-policy): unmarked botanical images are not automatically CC0. This matters for natural-history/engraving directions.
- [Rijksmuseum image requests](https://www.rijksmuseum.nl/en/research/image-requests): most, not all, works offer downloadable images. Verify rights per object before use.
- [Spider in its web, Rijksmuseum](https://www.rijksmuseum.nl/en/collection/object/Kruisspin-in-zijn-web--f2328e821d4234ef937895b2d408793d): candidate for natural-history research, not cleared artwork. Real spiders can look unpleasant at household-display scale; realism does not require giant insects.

Realism should come from photographs, authentic archival art, credible proportions, and deliberate typography. Do not replace flat SVG stickers with fake CSS brass bevels, grain over every surface, or photorealistic AI clutter. Real Santa portraiture is not the default Christmas direction; material, light, evergreen, and typography can convey Christmas without a mascot.

## Preset system recommendation

Separate three concepts:

1. **Widget design:** the underlying composition, selected with a thumbnail showing the user's current content.
2. **Holiday behavior:** None / Manual holiday / Automatic within 30 days.
3. **Holiday collection:** which complete art-directed family is used when that holiday is active.

A holiday collection maps widget type to its own layout and assets. It is not a bag of global CSS variables. Shared design rules coordinate the set, while each widget gets a distinct composition. On ordinary days the chosen everyday preset returns without being overwritten. Applying a collection to all widgets maps each widget to its corresponding design, rather than giving every widget the same scene.

Supported sizes must be designed, not squeezed: wide, square, and compact layouts need deliberate fallbacks. Use layout thresholds that work on Chrome/WebView 106, static optimized assets, self-hosted fonts, and no perpetual snow/video/WebGL layers. Weather status, photos' fit controls, clock timezone, note content, and countdown targets remain real. Reduced motion remains supported even if restrained transitions are later added.

## What counts as a complete redesign

For each holiday × widget combination, record and verify:

- A visibly different composition, not the previous DOM with different colors.
- Widget-specific typography and hierarchy that still reads across the room.
- Purposeful photo/artwork placement integrated into the layout, if imagery is needed at all.
- Working data, empty/error states, long titles, missing images, and unconfigured weather.
- Appropriate square/wide/compact arrangements.
- Clear behavior when holiday automation switches on and off.
- Asset provenance and item-level usage rights.

## Suggested next deliverable

Build a **side-by-side visual proposal**, not another immediate deployment: all five widgets in Halloween and all five in Christmas, using realistic sample content clearly labeled as samples. The recommended first sets are **Midnight Observatory** (Halloween) and **Winter Editorial** (Christmas). These are proposals, not user-approved directions. Show their actual 1920×1080 composition and individual widget details; let the owner reject weak treatments before multiplying them across 25 holidays.

Then extend the system holiday by holiday, with a distinct composition for every widget. Do not call a holiday complete because a color palette and one asset exist. The current 25 options are functional coverage, not evidence of 25 completed art-directed collections.
