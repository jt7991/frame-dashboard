import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { renderEinkPage, panelSize } = require('../pb_hooks/lib/eink-page.js');
const now = new Date(Date.UTC(2026, 9, 23, 18, 5, 0));
const weather = {
  temperature: 12, feelsLike: 11, code: 2, isDay: true, wind: 10, timezone: 'UTC', unit: 'celsius',
  days: [
    { time: Date.UTC(2026, 9, 23) / 1000, code: 2, high: 14, low: 8 },
    { time: Date.UTC(2026, 9, 24) / 1000, code: 3, high: 13, low: 7 },
    { time: Date.UTC(2026, 9, 25) / 1000, code: 61, high: 11, low: 6 },
  ],
};

function layout() {
  return {
    version: 1,
    theme: { kind: 'eink', panel: { width: 800, height: 480 } },
    widgets: [
      { id: 'clock', type: 'clock', x: 0, y: 0, w: 7, h: 4, settings: { title: 'Time', timezone: 'UTC', format: '24' } },
      { id: 'sky', type: 'weather', x: 7, y: 0, w: 5, h: 4, settings: { title: 'Weather', location: 'London, England', latitude: 51.5, longitude: -0.12, unit: 'celsius' } },
      { id: 'note', type: 'note', x: 0, y: 4, w: 7, h: 2, settings: { title: 'Note', text: 'Library <script>alert(1)</script>' } },
      { id: 'soon', type: 'countdown', x: 7, y: 4, w: 5, h: 2, settings: { title: 'Countdown', target: '2026-10-26' } },
      { id: 'list', type: 'events', x: 0, y: 6, w: 12, h: 2, settings: { title: 'Events', events: [{ date: '2026-10-26', title: 'Library books' }] } },
    ],
  };
}

test('the snapshot is a finished 800×480 e-ink page with no script', () => {
  const html = renderEinkPage({ layout: layout(), now, width: 800, height: 480, weather: { sky: weather }, photos: {} });
  assert.match(html, /data-eink-ready="true"/);
  assert.match(html, /width:800px/);
  assert.match(html, /height:480px/);
  assert.match(html, /data-type="clock"/);
  assert.match(html, /18:05/);
  assert.match(html, /Friday/);
  assert.match(html, /October 23, 2026/);
  assert.match(html, /London/);
  assert.match(html, /12°/);
  assert.match(html, /Partly cloudy/);
  assert.match(html, /Library &lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /03<span>days<\/span>/);
  assert.match(html, /Library books/);
  assert.doesNotMatch(html, /<script/i);
  assert.match(html, /color-scheme/);
});

test('panel size follows the saved e-ink panel and one-view overrides', () => {
  const eink = { theme: { kind: 'eink', panel: { width: 600, height: 448 } } };
  assert.deepEqual(panelSize(eink, {}), { width: 600, height: 448 });
  assert.deepEqual(panelSize(eink, { w: '800' }), { width: 800, height: 448 });
  assert.deepEqual(panelSize(eink, { w: '10', h: 'nope' }), { width: 600, height: 448 });
  assert.deepEqual(panelSize({ theme: {} }, {}), { width: 800, height: 480 });
  assert.deepEqual(panelSize({ theme: {} }, { w: '960', h: '540' }), { width: 960, height: 540 });
});

test('photo cells use an absolute token URL and ignore anything else', () => {
  const html = renderEinkPage({
    layout: { theme: {}, widgets: [{ id: 'pics', type: 'photos', x: 0, y: 0, w: 12, h: 8, settings: { title: 'Album', photoIds: ['abc123'], fit: 'contain', interval: 15 } }] },
    now, width: 800, height: 480, weather: {},
    photos: { abc123: 'http://127.0.0.1:18090/api/files/photos/abc123/pic.png?thumb=800x480&token=file-token' },
  });
  assert.match(html, /src="http:\/\/127\.0\.0\.1:18090\/api\/files\/photos\/abc123\/pic\.png\?thumb=800x480&amp;token=file-token"/);
  assert.match(html, /object-fit:contain/);
  assert.match(html, /grayscale\(1\)/);
  assert.equal(html.includes('super-secret'), false);
});

test('copy link follows the bound surface: published e-ink uses the snapshot URL', () => {
  const editor = readFileSync(new URL('../src/Editor.svelte', import.meta.url), 'utf8');
  const display = readFileSync(new URL('../src/Display.svelte', import.meta.url), 'utf8');
  const { surfaceIsEink } = require('../pb_hooks/lib/display-link.js');
  const color = { theme: { background: '#262c30' } };
  const eink = { theme: { kind: 'eink' } };
  assert.equal(surfaceIsEink(color, null), false);
  assert.equal(surfaceIsEink(eink, null), true);
  assert.equal(surfaceIsEink(JSON.stringify(color), JSON.stringify(eink)), true);
  assert.equal(surfaceIsEink('not-json', JSON.stringify(color)), false);
  assert.match(editor, /displayForcesSnapshot=result\.eink===true/);
  assert.match(editor, /layoutTextIsEink\(published\)/);
  assert.match(editor, /displaySnapshot \? `\?mode=eink&\$\{displaySecret\}` : `#\$\{displaySecret\}`/);
  assert.doesNotMatch(editor, /screenshotLink/);
  assert.doesNotMatch(editor, /#fragment/);
  assert.match(display, /searchParams\.delete\('password'\)/);
  assert.match(readFileSync(new URL('../pb_hooks/display-snap.pb.js', import.meta.url), 'utf8'), /lib\/display-snap\.js/);
  assert.match(readFileSync(new URL('../pb_hooks/lib/display-snap.js', import.meta.url), 'utf8'), /renderEinkPage/);
});
