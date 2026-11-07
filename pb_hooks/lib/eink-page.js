// Self-contained e-ink HTML. No PocketBase globals, so Node tests and the goja hook share it.
// TRMNL pastes this document into another origin: nothing here may depend on scripts, relative URLs, or location.hash.

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function pixels(value, fallback) {
  const size = Number(value);
  return Number.isInteger(size) && size >= 240 && size <= 4096 ? size : fallback;
}

function panelSize(layout, query) {
  const theme = layout && layout.theme ? layout.theme : {};
  const panel = theme.panel || {};
  const eink = theme.kind === 'eink';
  const baseW = eink ? pixels(panel.width, 800) : 800;
  const baseH = eink ? pixels(panel.height, 480) : 480;
  const askedW = query && query.w != null && query.w !== '';
  const askedH = query && query.h != null && query.h !== '';
  return {
    width: askedW ? pixels(query.w, baseW) : baseW,
    height: askedH ? pixels(query.h, baseH) : baseH,
  };
}

function box(widget) {
  const x = widget.x, y = widget.y, w = widget.w, h = widget.h;
  if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(w) || !Number.isInteger(h)) return null;
  if (x < 0 || y < 0 || w < 1 || h < 1 || x + w > 12 || y + h > 8) return null;
  return { x: x, y: y, w: w, h: h };
}

function conditions(code) {
  if (code === 0) return 'Clear sky';
  if (code === 1) return 'Mostly clear';
  if (code === 2) return 'Partly cloudy';
  if (code === 3) return 'Cloudy';
  if (code === 45 || code === 48) return 'Fog';
  if (code === 51 || code === 53 || code === 55) return 'Drizzle';
  if (code === 56 || code === 57) return 'Freezing drizzle';
  if (code === 66 || code === 67) return 'Freezing rain';
  if (code === 61 || code === 63 || code === 65) return 'Rain';
  if (code === 80 || code === 81 || code === 82) return 'Rain showers';
  if (code === 71 || code === 73 || code === 75 || code === 77 || code === 85 || code === 86) return 'Snow';
  if (code === 95 || code === 96 || code === 99) return 'Thunderstorms';
  return 'Conditions unavailable';
}

function degrees(value) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(value) + '°' : '—';
}

function civil(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
  if (!match) return null;
  const y = +match[1], m = +match[2], d = +match[3];
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y: y, m: m, d: d };
}

function ymd(date, timeZone) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: timeZone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
    const pick = type => {
      for (let i = 0; i < parts.length; i++) if (parts[i].type === type) return Number(parts[i].value);
      return NaN;
    };
    const y = pick('year'), m = pick('month'), d = pick('day');
    if (Number.isInteger(y) && Number.isInteger(m) && Number.isInteger(d)) return { y: y, m: m, d: d };
  } catch (error) { /* Goja may lack Intl. UTC labels still paint. */ }
  return { y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate() };
}

function daysBetween(target, today) {
  const span = Date.UTC(target.y, target.m - 1, target.d) - Date.UTC(today.y, today.m - 1, today.d);
  return Math.max(0, Math.round(span / 86400000));
}

function formatParts(date, timeZone, options) {
  const opts = { timeZone: timeZone || 'UTC' };
  const keys = Object.keys(options);
  for (let i = 0; i < keys.length; i++) opts[keys[i]] = options[keys[i]];
  return new Intl.DateTimeFormat('en-US', opts).formatToParts(date);
}

function part(parts, type) {
  if (!parts) return '';
  for (let i = 0; i < parts.length; i++) if (parts[i].type === type) return parts[i].value;
  return '';
}

function clockText(date, timeZone, format) {
  try {
    const options = { hour: 'numeric', minute: '2-digit' };
    if (format === '24') options.hourCycle = 'h23';
    else options.hour12 = true;
    const clock = formatParts(date, timeZone, options);
    const calendar = formatParts(date, timeZone, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    const time = clock.filter(item => item.type === 'hour' || item.type === 'minute' || item.type === 'literal').map(item => item.value).join('').trim();
    return { time: time, dayPeriod: part(clock, 'dayPeriod'), weekday: part(calendar, 'weekday'), month: part(calendar, 'month'), day: part(calendar, 'day'), year: part(calendar, 'year') };
  } catch (error) {
    const hh = date.getUTCHours();
    const mm = date.getUTCMinutes();
    const pad = n => (n < 10 ? '0' : '') + n;
    return { time: pad(hh) + ':' + pad(mm), dayPeriod: '', weekday: '', month: '', day: String(date.getUTCDate()), year: String(date.getUTCFullYear()) };
  }
}

function longDate(civilDate) {
  if (!civilDate) return '';
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date(Date.UTC(civilDate.y, civilDate.m - 1, civilDate.d, 12)));
  } catch (error) {
    return civilDate.y + '-' + civilDate.m + '-' + civilDate.d;
  }
}

function shortDate(value) {
  const parsed = civil(value);
  if (!parsed) return '';
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(Date.UTC(parsed.y, parsed.m - 1, parsed.d, 12)));
  } catch (error) {
    return value;
  }
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
let glyph = function () { return ''; };
try {
  glyph = (typeof __hooks === 'string' ? require(__hooks + '/lib/eink-icons.js') : require('./eink-icons.js')).glyph;
} catch (error) { /* A missing icon set still leaves the temperatures and day names. */ }

function unixSeconds(time) {
  if (typeof time === 'number' && Number.isFinite(time)) return time > 1e12 ? Math.floor(time / 1000) : time;
  if (typeof time === 'string' && /^\d+$/.test(time)) return unixSeconds(Number(time));
  const parsed = civil(typeof time === 'string' ? time.slice(0, 10) : '');
  if (!parsed) return null;
  return Date.UTC(parsed.y, parsed.m - 1, parsed.d) / 1000;
}

// Goja has no Intl. Open-Meteo daily unixtime is local midnight; add the zone offset before reading the UTC weekday.
function weekdayName(time, offsetSeconds) {
  const seconds = unixSeconds(time);
  if (seconds === null) return '—';
  const offset = typeof offsetSeconds === 'number' && Number.isFinite(offsetSeconds) ? offsetSeconds : 0;
  return WEEKDAYS[new Date((seconds + offset) * 1000).getUTCDay()];
}

function iconHTML(code, isDay, uid, small) {
  const svg = glyph(code, isDay, uid);
  if (!svg) return '';
  return '<span class="symbol' + (small ? ' small' : '') + '" aria-hidden="true">' + svg + '</span>';
}

function clockZone(layout) {
  const widgets = layout && Array.isArray(layout.widgets) ? layout.widgets : [];
  for (let i = 0; i < widgets.length; i++) {
    const zone = widgets[i].settings && widgets[i].settings.timezone;
    if (widgets[i].type === 'clock' && zone) return zone;
  }
  return 'UTC';
}

function photoIndex(ids, settings, now) {
  if (!ids.length) return 0;
  const interval = Math.max(5, Number(settings.interval) || 15);
  if (!Number.isFinite(interval)) return 0;
  return Math.floor(now.getTime() / (interval * 1000)) % ids.length;
}

function safePhotoURL(url) {
  return typeof url === 'string' && /^https?:\/\/[^\s"'<>]+$/.test(url) ? url : '';
}

function widgetHTML(widget, now, zone, weather, photos, calendars) {
  const settings = widget.settings || {};
  const type = widget.type;
  if(type==='calendar')return require('./calendar-page.js').render(widget,calendars&&calendars[widget.id],now,esc);
  if (type === 'clock') {
    const face = clockText(now, settings.timezone || zone, settings.format);
    return '<p class="time">' + esc(face.time) + (face.dayPeriod ? '<span>' + esc(face.dayPeriod) + '</span>' : '') + '</p>'
      + '<p class="weekday">' + esc(face.weekday) + '</p>'
      + '<p class="fulldate">' + esc([face.month, face.day].filter(Boolean).join(' ')) + (face.year ? ', ' + esc(face.year) : '') + '</p>';
  }
  if (type === 'note') {
    const when = settings.date ? shortDate(settings.date) : '';
    return (when ? '<p class="kicker">' + esc(when) + '</p>' : '')
      + '<h2>' + esc(settings.title || 'Note') + '</h2>'
      + '<p class="copy">' + esc(settings.text || '') + '</p>';
  }
  if (type === 'countdown') {
    const target = civil(settings.target);
    const remaining = target ? daysBetween(target, ymd(now, zone)) : null;
    const label = remaining === 1 ? 'day' : 'days';
    const count = remaining === null ? '—' : (remaining < 10 ? '0' : '') + remaining;
    return '<h2>' + esc(settings.title || 'Countdown') + '</h2>'
      + '<p class="count">' + esc(count) + '<span>' + label + '</span></p>'
      + (target ? '<p class="kicker">' + esc(longDate(target)) + '</p>' : '');
  }
  if (type === 'weather') {
    const data = weather && weather[widget.id];
    const configured = Number.isFinite(settings.latitude) && Number.isFinite(settings.longitude) && settings.location;
    if (!data) {
      return '<h2>' + esc(settings.title || 'Weather') + '</h2><p class="copy">' + (configured ? 'Weather unavailable.' : 'Choose a location.') + '</p>';
    }
    const place = String(settings.location || '').split(',')[0];
    const wind = typeof data.wind === 'number' ? Math.round(data.wind) + ' ' + (data.unit === 'fahrenheit' ? 'mph' : 'km/h') : '';
    const days = Array.isArray(data.days) ? data.days.slice(1, 3) : [];
    let forecast = '';
    for (let i = 0; i < days.length; i++) {
      const day = days[i];
      forecast += '<div><span class="day">' + esc(weekdayName(day.time, data.utcOffsetSeconds)) + '</span>'
        + iconHTML(day.code, true, 'd' + i, true)
        + '<span>' + esc(degrees(day.high) + ' ' + degrees(day.low)) + '</span></div>';
    }
    return '<div class="weather-top"><div><p class="kicker">' + esc(place) + '</p><p class="temp">' + esc(degrees(data.temperature)) + '</p><p class="copy condition">' + esc(conditions(data.code)) + '</p><p class="kicker feels">Feels ' + esc(degrees(data.feelsLike)) + (wind ? ' · ' + esc(wind) : '') + '</p></div>'
      + iconHTML(data.code, data.isDay !== false, 'now', false) + '</div>'
      + (forecast ? '<div class="days">' + forecast + '</div>' : '');
  }
  if (type === 'events') {
    const events = Array.isArray(settings.events) ? settings.events.filter(event => event && civil(event.date)) : [];
    events.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    let items = '';
    for (let i = 0; i < events.length; i++) items += '<li><span>' + esc(shortDate(events[i].date)) + '</span><strong>' + esc(events[i].title || 'Untitled') + '</strong></li>';
    return '<h2>' + esc(settings.title || 'Events') + '</h2>' + (items ? '<ul>' + items + '</ul>' : '<p class="copy">No events.</p>');
  }
  if (type === 'photos') {
    const ids = Array.isArray(settings.photoIds) ? settings.photoIds.filter(id => typeof id === 'string' && /^[a-z0-9]+$/i.test(id)) : [];
    const index = photoIndex(ids, settings, now);
    const url = ids.length ? safePhotoURL(photos && photos[ids[index]]) : '';
    const fit = settings.fit === 'contain' ? 'contain' : 'cover';
    if (!url) return '<h2>' + esc(settings.title || 'Photos') + '</h2><p class="copy">' + (ids.length ? 'Photo unavailable.' : 'No photos selected.') + '</p>';
    const caption = settings.title && settings.title !== 'Photo slideshow' ? '<figcaption>' + esc(settings.title) + '</figcaption>' : '';
    const count = ids.length > 1 ? '<p class="kicker">' + (index + 1) + ' / ' + ids.length + '</p>' : '';
    return '<figure class="photo">' + caption + '<img alt="' + esc(settings.title || 'Slideshow photo') + '" referrerpolicy="no-referrer" style="object-fit:' + fit + '" src="' + esc(url) + '">' + count + '</figure>';
  }
  return '';
}

const CSS = [
  '.cached-calendar{display:flex;flex-direction:column;height:100%;gap:8px;font-size:14px;line-height:1.3}.cached-calendar h2{font-size:20px;line-height:1.2}.cached-calendar header p,.cached-calendar footer{font-size:11px}.cached-days{flex:1;min-height:0;overflow:hidden;display:flex;flex-direction:column;gap:8px}.cached-week{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px}.cached-days h3{font-size:14px;margin:0 0 6px}.cached-days>div{border-top:1px solid;padding-top:6px;min-width:0}.cached-event{margin-bottom:6px;overflow-wrap:anywhere}.cached-event strong{display:block;max-height:3.9em;overflow:hidden}.cached-event span{display:block;font-size:12px}.cached-week p{font-size:12px}',
  'html,body{margin:0;background:#fff;color:#000;overflow:hidden;color-scheme:only light}',
  'body{font-family:ui-sans-serif,system-ui,sans-serif}',
  'main{box-sizing:border-box;display:grid;grid-template-columns:repeat(12,minmax(0,1fr));grid-template-rows:repeat(8,minmax(0,1fr));gap:4px;padding:6px;background:#fff;color:#000}',
  'section{container-type:size;min-width:0;min-height:0}',
  '.ink{box-sizing:border-box;height:100%;overflow:hidden;padding:8px;border:3px solid #000;background:#fff;color:#000;font-weight:700}',
  'h2,p,ul,figure{margin:0}',
  'h2{font-size:28px;font-size:min(7cqw,16cqh);line-height:1.15;font-weight:800;overflow-wrap:anywhere}',
  '.time{font-size:64px;font-size:min(22cqw,38cqh);line-height:.9;font-weight:800;letter-spacing:-.04em;font-variant-numeric:tabular-nums}',
  '.time span{margin-left:.15em;font-size:.28em;letter-spacing:0}',
  '.weekday{margin-top:8px;font-size:22px;font-size:min(7cqw,14cqh);font-weight:800}',
  '.fulldate,.kicker{font-size:16px;font-size:min(4.2cqw,9cqh);line-height:1.25;font-weight:700}',
  '.copy{margin-top:8px;font-size:18px;font-size:min(4.4cqw,12cqh);line-height:1.25;font-weight:700;white-space:pre-wrap;overflow-wrap:anywhere}',
  '.count{margin-top:8px;font-size:72px;font-size:min(28cqw,42cqh);line-height:.9;font-weight:800;font-variant-numeric:tabular-nums}',
  '.count span{margin-left:.2em;font-size:.28em}',
  '.weather-top{display:flex;justify-content:space-between;align-items:center;gap:8px}',
  '.temp{font-size:48px;font-size:min(18cqw,28cqh);line-height:.9;font-weight:800}',
  '.symbol{display:block;width:72px;width:min(22cqw,28cqh);height:72px;height:min(22cqw,28cqh);flex:none;color:#000}',
  '.symbol svg{display:block;width:100%;height:100%}',
  '.symbol.small{width:36px;width:min(10cqw,16cqh);height:36px;height:min(10cqw,16cqh)}',
  '.days{display:flex;gap:8px;margin-top:8px}',
  '.days>div{flex:1;min-width:0;border:2px solid #000;padding:4px 6px;display:flex;flex-direction:column;gap:4px;font-size:14px;font-size:min(3.4cqw,7cqh)}',
  '.day{font-weight:800}',
  'ul{list-style:none;padding:0;margin-top:8px}',
  'li{display:flex;gap:12px;align-items:baseline;font-size:18px;font-size:min(4cqw,12cqh);line-height:1.2}',
  'li span{flex:none}li strong{font-weight:800;overflow-wrap:anywhere}',
  'figure.photo{height:100%;display:flex;flex-direction:column;min-height:0}',
  'figure.photo img{display:block;width:100%;flex:1;min-height:0;background:#fff;filter:grayscale(1) contrast(1.35)}',
  'figcaption{font-weight:800;margin-bottom:4px}',
  '@container (max-height:150px){.days,.feels{display:none}.symbol{width:64px;width:min(36cqw,52cqh);height:64px;height:min(36cqw,52cqh)}.temp{font-size:42px;font-size:min(26cqw,42cqh)}.condition{font-size:18px;font-size:min(8cqw,18cqh)}}',
].join('');

function renderEinkPage(options) {
  const layout = options.layout || { widgets: [] };
  const now = options.now instanceof Date ? options.now : new Date();
  const width = pixels(options.width, 800);
  const height = pixels(options.height, 480);
  const zone = clockZone(layout);
  const widgets = Array.isArray(layout.widgets) ? layout.widgets : [];
  let cells = '';
  for (let i = 0; i < widgets.length; i++) {
    const widget = widgets[i];
    const place = widget && box(widget);
    const allowed = widget && (widget.type === 'clock' || widget.type === 'note' || widget.type === 'countdown' || widget.type === 'weather' || widget.type === 'events' || widget.type === 'photos' || widget.type === 'calendar');
    if (!place || !allowed) continue;
    const inner = widgetHTML(widget, now, zone, options.weather || {}, options.photos || {}, options.calendars || {});
    if (!inner) continue;
    cells += '<section style="grid-column:' + (place.x + 1) + ' / span ' + place.w + ';grid-row:' + (place.y + 1) + ' / span ' + place.h + '" data-type="' + widget.type + '"><div class="ink">' + inner + '</div></section>';
  }
  return '<!doctype html><html lang="en" data-eink-ready="true"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=' + width + ',initial-scale=1">'
    + '<meta name="color-scheme" content="only light">'
    + '<meta name="robots" content="noindex,nofollow">'
    + '<title>Frame</title><style>' + CSS + '</style></head>'
    + '<body style="width:' + width + 'px;height:' + height + 'px">'
    + '<main data-eink="panel" style="width:' + width + 'px;height:' + height + 'px">' + cells + '</main>'
    + '</body></html>';
}

module.exports = { renderEinkPage, panelSize, esc };
