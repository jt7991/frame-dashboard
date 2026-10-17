# Meteocons weather icons

Source: **Meteocons**, by Bas Milius — https://meteocons.com/ and https://github.com/basmilius/meteocons

Vendored from the published `@meteocons/svg-static@0.1.0` package, `fill/` style:
https://registry.npmjs.org/@meteocons/svg-static/-/svg-static-0.1.0.tgz

These 13 SVG files are unmodified upstream assets. Only the icons used by the dashboard are included; there is no npm runtime dependency, CDN request or animation. Total SVG size is approximately 38 KB uncompressed.

License: MIT. Copyright (c) 2020-present Bas Milius. Full license is preserved in `LICENSE` alongside the icons. Retain both this attribution and the license when distributing these assets.

WMO weather-code mapping is in `src/lib/weather.ts` (`weatherIcon`). Clear/partly cloudy conditions use day/night variants; freezing precipitation uses sleet, hail-producing thunderstorms have their own icon, and unknown data uses `not-available` instead of inventing a cloud forecast. All views share `WeatherSymbol.svelte`.
