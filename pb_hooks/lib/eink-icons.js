// Monochrome Meteocons for the snapshot page. Keep the pairs aligned with einkGlyphs in src/lib/weather.ts.
// Goja has no Node fs and no Intl. Icons are read from disk and inlined so TRMNL's paste still shows them.
const GLYPHS = {
  0: ['clear-day', 'clear-night'], 1: ['mostly-clear-day', 'mostly-clear-night'], 2: ['partly-cloudy-day', 'partly-cloudy-night'],
  3: ['overcast', 'overcast'], 45: ['fog-day', 'fog-night'], 48: ['fog', 'fog'],
  51: ['drizzle', 'drizzle'], 53: ['drizzle', 'drizzle'], 55: ['extreme-drizzle', 'extreme-drizzle'],
  56: ['sleet', 'sleet'], 57: ['extreme-sleet', 'extreme-sleet'],
  61: ['rain', 'rain'], 63: ['rain', 'rain'], 65: ['extreme-rain', 'extreme-rain'],
  66: ['sleet', 'sleet'], 67: ['extreme-sleet', 'extreme-sleet'],
  71: ['snow', 'snow'], 73: ['snow', 'snow'], 75: ['extreme-snow', 'extreme-snow'], 77: ['snow', 'snow'],
  80: ['partly-cloudy-day-rain', 'partly-cloudy-night-rain'], 81: ['overcast-rain', 'overcast-rain'], 82: ['extreme-rain', 'extreme-rain'],
  85: ['partly-cloudy-day-snow', 'partly-cloudy-night-snow'], 86: ['extreme-snow', 'extreme-snow'],
  95: ['thunderstorms-day', 'thunderstorms-night'], 96: ['thunderstorms-day-hail', 'thunderstorms-night-hail'],
  99: ['extreme-thunderstorms-hail', 'extreme-thunderstorms-hail'],
};

function einkSlug(code, isDay) {
  const pair = GLYPHS[code];
  return pair ? pair[isDay ? 0 : 1] : 'not-available';
}

function readText(path) {
  if (typeof $os === 'object' && $os && typeof $os.readFile === 'function') {
    const bytes = $os.readFile(path);
    if (typeof bytes === 'string') return bytes;
    let text = '';
    for (let i = 0; i < bytes.length; i++) text += String.fromCharCode(bytes[i] & 255);
    return text;
  }
  return require('fs').readFileSync(path, 'utf8');
}

function directories() {
  const dirs = [];
  if (typeof __hooks === 'string') {
    dirs.push(__hooks + '/lib/meteocons/mono');
    dirs.push(__hooks + '/../src/lib/meteocons/mono');
  }
  if (typeof process === 'object' && process && typeof process.cwd === 'function') dirs.push(process.cwd() + '/src/lib/meteocons/mono');
  return dirs;
}

let cache = null;
function icons() {
  if (cache) return cache;
  const slugs = { 'not-available': true };
  const codes = Object.keys(GLYPHS);
  for (let i = 0; i < codes.length; i++) { slugs[GLYPHS[codes[i]][0]] = true; slugs[GLYPHS[codes[i]][1]] = true; }
  const names = Object.keys(slugs);
  const dirs = directories();
  for (let d = 0; d < dirs.length; d++) {
    try {
      if (readText(dirs[d] + '/clear-day.svg').indexOf('<svg') === -1) continue;
      const map = {};
      for (let i = 0; i < names.length; i++) {
        const raw = readText(dirs[d] + '/' + names[i] + '.svg');
        if (raw.indexOf('<script') !== -1) continue;
        const start = raw.indexOf('<svg');
        map[names[i]] = start >= 0 ? raw.slice(start) : raw;
      }
      cache = map;
      return cache;
    } catch (error) { /* The next directory may be the one this process can see. */ }
  }
  cache = {};
  return cache;
}

function scope(markup, uid) {
  const prefix = 'w' + String(uid).replace(/[^A-Za-z0-9_-]/g, '') + '-';
  return markup
    .replace(/\bid="([^"]+)"/g, (_, id) => 'id="' + prefix + id + '"')
    .replace(/url\(#([^)]+)\)/g, (_, id) => 'url(#' + prefix + id + ')')
    .replace(/\bhref="#([^"]+)"/g, (_, id) => 'href="#' + prefix + id + '"');
}

function glyph(code, isDay, uid) {
  const map = icons();
  const raw = map[einkSlug(code, !!isDay)] || map['not-available'];
  if (!raw) return '';
  return scope(raw, uid);
}

module.exports = { glyph, einkSlug };
