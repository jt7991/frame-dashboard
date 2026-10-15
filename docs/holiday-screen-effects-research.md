# Screen-level holiday effects: Motion and existing animation references

Research date: 2026-10-15. Initial research below predates the implementation. Follow-up: the owner suggested GSAP and delegated the engine choice, emphasizing the bat effect. A standalone GSAP 3.13.0 + MotionPathPlugin prototype now lives at `design-studies/holiday/effects/` (http://127.0.0.1:8091/effects/), with local CC0 bat artwork, an original edge spider/web, and capped canvas snow. See that folder's README for sources, license notices, tested behavior and limits. Production dependencies, layouts, publications and frame URL remain unchanged.

## Confirmed direction

Keep clear digital clocks (no analogue clocks), useful widgets, simple coordinated color themes, and the photo treatments the owner liked. Seasonal animation belongs to the whole display: sparse edge cobwebs, an occasional hanging spider, brief cinematic bat passes, and intermittent Christmas snowfall. No invented widget taglines. Respect manual/None/automatic selection and keep effects independently controllable.

## Motion / Framer Motion

Official references:

- [JavaScript quick start](https://motion.dev/docs/quick-start)
- [animate API](https://motion.dev/docs/animate)
- [Performance guide](https://motion.dev/docs/performance)
- [Motion-path example](https://motion.dev/examples/react-motion-path) — React example, a visual/behavior reference rather than drop-in Svelte code.
- [Project license](https://github.com/motiondivision/motion/blob/main/LICENSE.md) — MIT license text fetched in this research pass.

Motion is an animation engine, not a collection of bat/spider/snow artwork. The app is Svelte, so use the official vanilla JavaScript API rather than introducing React or relying on an unrelated Svelte port. Current animate documentation distinguishes a mini native HTML/SVG-style animator from a larger hybrid version that adds independent transforms and animation sequences. Published size figures are documentation figures, not measured additions to our bundle; measure the actual build before selecting an entry point.

Recommendation: Motion for the small number of actor animations (spider descent/pause/retraction, bat trajectories, effect entrance/exit). A small canvas renderer is a good candidate for snow; do not assume giving every flake a separate DOM node or Motion instance is the best choice for the frame. Mostly static cobwebs do not need a running animation engine.

Use transform and opacity for flight and fade wherever possible. Do not assume a library name guarantees hardware acceleration or Chrome 106/device performance. Avoid per-frame SVG path morphing, large blur layers, and full-screen high-density particles without measuring them.

## Bats

### Twomile js-bats

- [Repository and usage](https://github.com/twomile/js-bats)
- [Demo video](https://communitymedia.video/w/jXxnUBLguxSo9n26RGeFzN)
- [Inspected implementation](https://github.com/twomile/js-bats/blob/061318481e38be3db8d6eb90cf9a634454420973/bats.js#L1-L50)
- [MIT license](https://github.com/twomile/js-bats/blob/061318481e38be3db8d6eb90cf9a634454420973/LICENSE)

The source uses an embedded 48×48 animated bat GIF, randomized destinations, CSS transform transitions, directional flipping, and recurring timeouts. Useful example of a bat overlay and independently moving actors. It is not a ready-made cinematic swarm: the paths wander around the viewport and the inspected implementation has no public teardown or bounded-burst lifetime. Do not drop it directly into the kiosk.

### Artimon jQuery Halloween Bats

- [Repository/demo source](https://github.com/Artimon/jquery-halloween-bats)
- [Inspected bat sprite](https://github.com/Artimon/jquery-halloween-bats/blob/b8117aa3fd2100adb2e631f276a357ede5909697/bats.png)
- [MIT license](https://github.com/Artimon/jquery-halloween-bats/blob/b8117aa3fd2100adb2e631f276a357ede5909697/LICENSE.md)

The sprite was opened visually: a small sequence of black bat silhouettes with different wing positions, not a smiling character. This is closer in style to the owner's request than cute SVG animals, but low-resolution art should remain small; large foreground silhouettes need higher-quality artwork. Keep this as asset/choreography reference, not a reason to add jQuery.

Proposed adaptation: a short group crossing a shared direction, with individually offset curves, wing cycles, speed, and apparent distance. Exit fully offscreen and remove every bat. No permanent random wandering, bat-shaped cursor, flashing, or film-logo imitation. An exact Batman-like cinematic sequence was not found as a verified, ready-to-use, frame-tested package.

## Spider and cobwebs

### Roman Prokofyev / Rachel Web pure-CSS Halloween animation

- [Animation](https://codepen.io/rprokofyev/pen/KKvOMxa)
- [Description and license](https://codepen.io/rprokofyev/details/KKvOMxa)
- [Example incorporated into Zima](https://zima.farawaytech.com/updates/spiders-extra/)
- [Zima demonstration video](https://zima-weather-blog.s3.eu-central-1.amazonaws.com/2022-05-18-spiders-extra/spiders.mp4)

The details page explicitly describes spiders with randomized keyframe timings/positions and supplies MIT text; it identifies a fork of Rachel Web's original. Preserve both the available author credit and upstream attribution if adapting. Use the hanging/visiting motion as a reference, not the full demo typography or potentially cute character styling. The Zima page is evidence of a seasonal screen-level application, not a license grant for its app/video.

### Suzanne Aitchison spider web

- [Web and spider animation](https://codepen.io/aitchiss/pen/BaKowbe)
- [Description and MIT license](https://codepen.io/aitchiss/details/BaKowbe)

The description calls out a spider hanging on a web with wind-like motion. Candidate behavior/reference for attached corner webs. Its displayed MIT notice was retrieved. Do not use a full-screen animated web: on this frame, a couple of stationary corner assets with at most very slight movement should be enough.

Recommended implementation: one spider on a thin attached thread, descending from an outer edge, pausing, and retreating. Clear silhouette, no eyes or face. Its path and footprint should avoid dwelling over text or faces.

## Snow

### Zach Leatherman snow-fall

- [Live demo](https://zachleat.github.io/snow-fall/demo.html)
- [Repository](https://github.com/zachleat/snow-fall)
- [Inspected implementation](https://github.com/zachleat/snow-fall/blob/547a4fb3f8f4c4aa02913f3774f0c848f5ec7aa6/snow-fall.js#L1-L124)
- [MIT license](https://github.com/zachleat/snow-fall/blob/547a4fb3f8f4c4aa02913f3774f0c848f5ec7aa6/LICENSE)

A framework-independent custom element with configurable count, size and color. Source generates individual CSS-animation flakes in a shadow root. Default count is 100; page-mode output is pointer-events:none. README recommends a separate reduced-motion gate. Source uses constructable stylesheets with replaceSync; device/browser compatibility needs actual testing. Good simple visual benchmark and a plausible low-count implementation option, not automatically the fastest choice.

### Peter Wetherall javascript-snow

- [Live demo](https://pweth.com/javascript-snow/)
- [Repository](https://github.com/pweth/javascript-snow)
- [Inspected implementation](https://github.com/pweth/javascript-snow/blob/fd2ea0b8517c6226a0b8ec1fbde9cecce5af3756/snowfall.js#L1-L48)
- [MIT license](https://github.com/pweth/javascript-snow/blob/fd2ea0b8517c6226a0b8ec1fbde9cecce5af3756/LICENSE)

Small canvas example (the fetched minified file is 632 bytes). Draws square particles with varying size, opacity, speed, and horizontal sway. The inspected code immediately starts a recurring requestAnimationFrame loop and binds a resize listener, with no stop/dispose API. Adapt rather than paste: delta-time motion, a bounded particle count, optional softer flake art, visibility/reduced-motion handling, burst scheduling, and explicit cleanup are required.

### Framer Marketplace references

- [SnowMotion](https://www.framer.com/marketplace/components/snowmotion/): vendor describes configurable size groups, wind, gravity, and transparent backgrounds.
- [Let It Snow](https://www.framer.com/marketplace/components/let-it-snow/): vendor describes variable-depth flakes, sway, blur, and optional accumulation.
- [Winter Snow](https://www.framer.com/marketplace/components/winter-snow/): discovery lead for configurable drift and custom imagery.

These are components for the Framer site-building product, not interchangeable with the Motion JavaScript library. Treat as visual references; source availability, commercial terms, and permission to port them into Svelte were not established. No purchase or download was made. Vendor claims about performance are not frame benchmarks.

## Proposed integration boundary

One display-level effects layer, not an effect instance per widget. Keep the editable widget grid unaffected. A scheduler owns bursts, cooldowns, and actor cleanup. Static webs sit at the edges; moving actors may briefly pass in front but must not block pointer events or linger on important content.

Proposed initial testing budgets, not measured guarantees: one spider, a handful of bats per pass, and a capped sparse snow field. Begin with very restrained motion and quiet gaps; expose density/frequency later if the preview demonstrates a real need.

Required behavior before shipping:

- No perpetual work while effects are disabled, out of season, hidden, or unmounted.
- Stop/cancel and release animations, timers, listeners and canvas resources on changes.
- Honor prefers-reduced-motion (static decoration only by default).
- Pause when the page is hidden; avoid accumulating missed bursts.
- Use local assets, preserve licenses, and make no runtime CDN requests.
- Preserve manual/None/30-day holiday choices without publishing demo content.
- Test actual WebView 106 and the low-powered Android frame; desktop screenshots are insufficient to approve animation performance.

Next useful deliverable: one full-screen scene with simple digital widgets, toggles for each effect, and explicit “Preview bats / Preview spider / Preview snow” controls. Review the motion over useful content before changing the production dashboard.
