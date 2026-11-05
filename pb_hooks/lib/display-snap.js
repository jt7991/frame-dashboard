// Loaded from the display route. Kept out of the hook file so the handler can require it.
const page = require(__hooks + '/lib/eink-page.js');
const weatherLib = require(__hooks + '/lib/weather.js');

function decodeBase64(value) {
  if (typeof atob === 'function') {
    try { return atob(value); } catch (error) { /* try the manual decoder */ }
  }
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = String(value).replace(/=+$/, '').replace(/-/g, '+').replace(/_/g, '/');
  let bits = '';
  for (let i = 0; i < clean.length; i++) {
    const n = alphabet.indexOf(clean.charAt(i));
    if (n < 0) return '';
    const chunk = n.toString(2);
    bits += '000000'.slice(chunk.length) + chunk;
  }
  let out = '';
  for (let i = 0; i + 8 <= bits.length; i += 8) out += String.fromCharCode(parseInt(bits.slice(i, i + 8), 2));
  return out;
}

function basicCredentials(header) {
  const match = /^Basic\s+([A-Za-z0-9+/=_-]+)$/i.exec(header || '');
  if (!match) return null;
  const decoded = decodeBase64(match[1]);
  const split = decoded.indexOf(':');
  if (split < 1) return null;
  return { email: decoded.slice(0, split), password: decoded.slice(split + 1) };
}

function requestPath(e) {
  try {
    const path = e.request.url.path;
    if (typeof path === 'string') return path;
  } catch (error) { /* fall through */ }
  return '';
}

function originOf(e) {
  let host = '';
  try { host = (e.request.header.get('X-Forwarded-Host') || e.request.host || '').split(',')[0].trim(); } catch (error) { return ''; }
  if (!/^[A-Za-z0-9.-]+(:\d+)?$/.test(host)) return '';
  let proto = '';
  try { proto = (e.request.header.get('X-Forwarded-Proto') || '').split(',')[0].trim().toLowerCase(); } catch (error) { proto = ''; }
  if (proto !== 'http' && proto !== 'https') proto = host.indexOf('localhost') === 0 || host.indexOf('127.') === 0 ? 'http' : 'https';
  return proto + '://' + host;
}

function idList(record, name) {
  try {
    const value = record.get(name);
    if (Array.isArray(value)) return value.map(item => String(item));
    if (typeof value === 'string' && value) return [value];
  } catch (error) { /* try the string accessor */ }
  try {
    const one = record.getString(name);
    if (one) return [one];
  } catch (error) { /* no relation */ }
  return [];
}

function readLayout(publication) {
  // JSON fields come back as a host object whose arrays fail Array.isArray. Parse the stored text.
  const text = publication.getString('layout');
  const layout = JSON.parse(text || 'null');
  if (!layout || typeof layout !== 'object') throw new Error('Publication has no layout.');
  return layout;
}

function failKey(email) {
  return 'display-snap:' + String(email || '').toLowerCase().slice(0, 200);
}

function locked(app, email) {
  const raw = app.store().get(failKey(email));
  if (typeof raw !== 'string') return false;
  const parts = raw.split(':');
  const count = Number(parts[0]) || 0;
  const at = Number(parts[1]) || 0;
  return count >= 12 && Date.now() - at < 300000;
}

function markFail(app, email) {
  const key = failKey(email);
  const now = Date.now();
  const raw = app.store().get(key);
  let count = 0;
  let at = now;
  if (typeof raw === 'string') {
    const parts = raw.split(':');
    count = Number(parts[0]) || 0;
    at = Number(parts[1]) || now;
    if (now - at > 300000) { count = 0; at = now; }
  }
  app.store().set(key, (count + 1) + ':' + at);
}

function deviceFor(app, email, password) {
  if (!email || !password || email.length > 200 || password.length > 200) return null;
  if (locked(app, email)) return null;
  let record = null;
  try { record = app.findAuthRecordByEmail('devices', email); } catch (error) { record = null; }
  let valid = false;
  try { valid = !!(record && record.validatePassword(password)); } catch (error) { valid = false; }
  if (!valid) { markFail(app, email); return null; }
  app.store().set(failKey(email), '0:' + Date.now());
  return record;
}

function send(e, status, html) {
  e.response.header().set('Cache-Control', 'private, no-store');
  e.response.header().set('Referrer-Policy', 'no-referrer');
  e.response.header().set('X-Content-Type-Options', 'nosniff');
  e.response.header().set('X-Robots-Tag', 'noindex, nofollow');
  e.response.header().set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src https: http:; base-uri 'none'; form-action 'none'");
  return e.html(status, html);
}

function messagePage(title, text) {
  return page.renderEinkPage({
    now: new Date(),
    width: 800,
    height: 480,
    weather: {},
    photos: {},
    layout: { version: 1, theme: { kind: 'eink', panel: { width: 800, height: 480 } }, widgets: [{ id: 'status', type: 'note', x: 0, y: 2, w: 12, h: 4, settings: { title: title, text: text } }] },
  });
}

function photoURLs(app, publication, layout, origin, token) {
  const urls = {};
  if (!origin || !token) return urls;
  const allowed = {};
  const published = idList(publication, 'photos');
  for (let i = 0; i < published.length; i++) allowed[published[i]] = true;
  const widgets = Array.isArray(layout.widgets) ? layout.widgets : [];
  for (let i = 0; i < widgets.length; i++) {
    const widget = widgets[i];
    if (!widget || widget.type !== 'photos' || !widget.settings || !Array.isArray(widget.settings.photoIds)) continue;
    for (let j = 0; j < widget.settings.photoIds.length; j++) {
      const id = widget.settings.photoIds[j];
      if (typeof id !== 'string' || !allowed[id] || urls[id]) continue;
      try {
        const photo = app.findRecordById('photos', id);
        const filename = photo.getString('image');
        if (!filename || /[^\w.-]/.test(filename)) continue;
        urls[id] = origin + '/api/files/photos/' + photo.id + '/' + encodeURIComponent(filename) + '?thumb=800x480&token=' + encodeURIComponent(token);
      } catch (error) { /* A missing file stays a label, not a broken page. */ }
    }
  }
  return urls;
}

function forecasts(app, layout) {
  const out = {};
  const widgets = Array.isArray(layout.widgets) ? layout.widgets : [];
  for (let i = 0; i < widgets.length; i++) {
    const widget = widgets[i];
    if (!widget || widget.type !== 'weather' || !widget.settings || !weatherLib.configured(widget.settings)) continue;
    try { out[widget.id] = weatherLib.weather(app, widget.settings); } catch (error) { /* The cell says weather is unavailable. */ }
  }
  return out;
}

function handle(e) {
  if (!e.request || e.request.method !== 'GET') return e.next();
  const path = requestPath(e);
  if (path !== '/display' && path !== '/display/') return e.next();
  let email = '';
  let password = '';
  try {
    const query = e.request.url.query();
    const emailQ = query.get('email') || '';
    const passwordQ = query.get('password') || '';
    if (emailQ || passwordQ) {
      email = emailQ;
      password = passwordQ;
    } else {
      const basic = basicCredentials(e.request.header.get('Authorization') || '');
      if (!basic) return e.next();
      email = basic.email;
      password = basic.password;
    }
  } catch (error) {
    return e.next();
  }
  try {
    const device = deviceFor(e.app, email, password);
    if (!device) return send(e, 401, messagePage('Display link rejected', 'This display link is not valid. Create a new one from Displays.'));
    let publication = null;
    try { publication = e.app.findFirstRecordByFilter('publications', 'dashboard = {:id}', { id: device.getString('dashboard') }); }
    catch (error) { publication = null; }
    if (!publication) return send(e, 200, messagePage('Nothing published yet', 'Open this surface in the editor and press Publish.'));
    const layout = readLayout(publication);
    if (!layout || !Array.isArray(layout.widgets)) return send(e, 200, messagePage('Nothing published yet', 'Open this surface in the editor and press Publish.'));
    if(layout.preferences)layout.widgets=layout.widgets.map(widget=>widget.type==='weather'
      ? {...widget,settings:{...layout.preferences.weather,title:widget.settings.title}}
      : widget.type==='clock' && layout.preferences.clock
        ? {...widget,settings:{...widget.settings,...layout.preferences.clock,title:widget.settings.title}} : widget);
    const query = e.request.url.query();
    const size = page.panelSize(layout, { w: query.get('w') || '', h: query.get('h') || '' });
    let token = '';
    try { token = device.newFileToken(); } catch (error) { token = ''; }
    const html = page.renderEinkPage({
      layout: layout,
      now: new Date(),
      width: size.width,
      height: size.height,
      weather: forecasts(e.app, layout),
      calendars: Object.fromEntries(layout.widgets.filter(w=>w.type==='calendar').map(w=>[w.id,require(__hooks+'/lib/calendar.js').read(e.app,publication.getString('owner'),w.settings)])),
      photos: photoURLs(e.app, publication, layout, originOf(e), token),
    });
    return send(e, 200, html);
  } catch (error) {
    return send(e, 500, messagePage('Display unavailable', 'The panel could not be rendered. The browser display link is unchanged.'));
  }
}

module.exports = { handle };
