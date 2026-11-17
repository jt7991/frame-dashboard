import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reloadForRelease } from '../src/lib/deployment-updates.ts';
import {
  CORNER_REFRESH_MS, CORNER_REFRESH_PX, DISPLAY_BUILD_POLL_MS, buildId, hardReload, watchCornerRefresh, watchDisplayBuild,
} from '../src/lib/display-refresh.ts';

const flush = async () => { for (let i = 0; i < 15; i++) await new Promise(setImmediate); };
function pointer(type, x, y, extra = {}) {
  const event = new Event(type, {bubbles: true, cancelable: true});
  return Object.assign(event, {clientX: x, clientY: y, button: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true, ...extra});
}
function install(t, fields) {
  const previous = new Map();
  for (const [key, value] of Object.entries(fields)) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {value, configurable: true, writable: true});
  }
  t.after(() => {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
}
function browser(t, fetcher = () => Response.json({id: 'next-build'})) {
  const doc = new EventTarget(), win = new EventTarget(), navigations = [], values = new Map(), calls = [];
  doc.hidden = false;
  install(t, {
    document: doc, window: win, navigator: {onLine: true},
    fetch: (url, options) => { calls.push({url, options}); return Promise.resolve(fetcher(url, options)); },
    sessionStorage: {getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value)},
    location: {href: 'https://frame.test/display?mode=eink#panel', replace: url => navigations.push(url)},
  });
  t.mock.timers.enable({apis: ['setTimeout']});
  const cleanup = [];
  return {doc, win, navigations, calls, dispose: fn => cleanup.push(fn), close() { cleanup.forEach(fn => fn()); }};
}

test('corner size, hold, and poll interval match the frame gesture', () => {
  assert.equal(CORNER_REFRESH_PX, 80);
  assert.equal(CORNER_REFRESH_MS, 3000);
  assert.equal(DISPLAY_BUILD_POLL_MS, 300000);
  assert.equal(buildId({id: 'abc_DEF-1'}), 'abc_DEF-1');
  for (const value of [null, {}, {id: ''}, {id: 'has space'}, {id: '<script>'}, {id: 'x'.repeat(101)}]) assert.equal(buildId(value), '');
});

test('long press in the corner reloads for mouse and touch; short taps and outside presses do not', t => {
  const env = browser(t), reloads = [];
  const stop = watchCornerRefresh(() => reloads.push('reload'));
  env.dispose(stop);
  let seen = 0;
  env.win.addEventListener('pointerdown', () => seen++);
  const down = pointer('pointerdown', 10, 12);
  env.win.dispatchEvent(down);
  assert.equal(seen, 1, 'the press still reaches the widget under the corner');
  assert.equal(down.defaultPrevented, false);
  const menu = pointer('contextmenu', 10, 12);
  const selection = pointer('selectstart', 10, 12);
  env.win.dispatchEvent(menu);
  env.win.dispatchEvent(selection);
  assert.equal(menu.defaultPrevented, true, 'the hold must not open a selection menu');
  assert.equal(selection.defaultPrevented, true);
  t.mock.timers.tick(CORNER_REFRESH_MS - 1);
  assert.deepEqual(reloads, []);
  env.win.dispatchEvent(pointer('pointerup', 10, 12));
  t.mock.timers.tick(CORNER_REFRESH_MS);
  assert.deepEqual(reloads, [], 'a short tap does not reload');
  const later = pointer('contextmenu', 10, 12);
  env.win.dispatchEvent(later);
  assert.equal(later.defaultPrevented, false);

  for (const pointerType of ['mouse', 'touch']) {
    env.win.dispatchEvent(pointer('pointerdown', CORNER_REFRESH_PX, CORNER_REFRESH_PX, {pointerType, pointerId: pointerType}));
    env.win.dispatchEvent(pointer('pointermove', 40, 30, {pointerType, pointerId: pointerType}));
    t.mock.timers.tick(CORNER_REFRESH_MS);
    env.win.dispatchEvent(pointer('pointerup', 40, 30, {pointerType, pointerId: pointerType}));
  }
  assert.deepEqual(reloads, ['reload', 'reload']);

  env.win.dispatchEvent(pointer('pointerdown', CORNER_REFRESH_PX + 1, 0));
  t.mock.timers.tick(CORNER_REFRESH_MS);
  assert.equal(reloads.length, 2, 'outside the corner does nothing');
  env.win.dispatchEvent(pointer('pointerdown', 8, 8, {button: 2}));
  t.mock.timers.tick(CORNER_REFRESH_MS);
  assert.equal(reloads.length, 2, 'a right click does not reload');
});

test('leaving the corner, cancelling, or blurring abandons the press and widgets still receive it', t => {
  const env = browser(t), reloads = [];
  env.dispose(watchCornerRefresh(() => reloads.push('reload')));
  env.win.dispatchEvent(pointer('pointerdown', 4, 4));
  env.win.dispatchEvent(pointer('pointermove', 120, 4));
  t.mock.timers.tick(CORNER_REFRESH_MS);
  assert.deepEqual(reloads, []);
  env.win.dispatchEvent(pointer('pointerdown', 4, 4, {pointerId: 7}));
  env.win.dispatchEvent(pointer('pointercancel', 4, 4, {pointerId: 7}));
  t.mock.timers.tick(CORNER_REFRESH_MS);
  assert.deepEqual(reloads, []);
  env.win.dispatchEvent(pointer('pointerdown', 4, 4, {pointerId: 8}));
  env.win.dispatchEvent(new Event('blur'));
  t.mock.timers.tick(CORNER_REFRESH_MS);
  assert.deepEqual(reloads, []);
  env.win.dispatchEvent(pointer('pointerdown', 4, 4, {pointerId: 1}));
  env.win.dispatchEvent(pointer('pointerdown', 4, 4, {pointerId: 2}));
  env.win.dispatchEvent(pointer('pointerup', 4, 4, {pointerId: 2}));
  t.mock.timers.tick(CORNER_REFRESH_MS);
  assert.deepEqual(reloads, ['reload'], 'another finger does not cancel or duplicate the hold');
});

test('removing the gesture leaves later presses alone', t => {
  const env = browser(t), reloads = [];
  const stop = watchCornerRefresh(() => reloads.push('reload'));
  stop();
  env.win.dispatchEvent(pointer('pointerdown', 4, 4));
  t.mock.timers.tick(CORNER_REFRESH_MS);
  assert.deepEqual(reloads, []);
});

test('hard reload deletes app caches and keeps the display route', async t => {
  const env = browser(t);
  const deleted = [];
  globalThis.caches = {keys: async () => ['frame-shell'], delete: async key => { deleted.push(key); return true; }};
  t.after(() => { delete globalThis.caches; });
  await hardReload();
  assert.deepEqual(deleted, ['frame-shell']);
  const url = new URL(env.navigations[0]);
  assert.equal(url.pathname, '/display');
  assert.equal(url.searchParams.get('mode'), 'eink');
  assert.equal(url.hash, '#panel');
  assert.match(url.searchParams.get('refresh'), /^\d+$/);
});

test('a stuck cache clear still reloads and a blocked cache does not prevent it', async t => {
  const env = browser(t);
  globalThis.caches = {keys: () => new Promise(() => {}), delete: async () => true};
  t.after(() => { delete globalThis.caches; });
  const pending = hardReload();
  t.mock.timers.tick(499);
  await flush();
  assert.deepEqual(env.navigations, []);
  t.mock.timers.tick(1);
  await pending;
  assert.equal(env.navigations.length, 1);
  delete globalThis.caches;
  await hardReload();
  assert.equal(env.navigations.length, 2);
});

test('a changed build id reloads within one poll and the same id never does', async t => {
  let release = {id: 'same-build'};
  const env = browser(t, () => Response.json(release));
  const reloads = [];
  env.dispose(watchDisplayBuild('same-build', id => reloads.push(id)));
  t.mock.timers.tick(DISPLAY_BUILD_POLL_MS - 1);
  await flush();
  assert.deepEqual(reloads, []);
  t.mock.timers.tick(1);
  await flush();
  assert.deepEqual(reloads, []);
  assert.equal(env.calls[0].options.cache, 'no-store');
  assert.equal(env.calls[0].options.credentials, 'same-origin');
  assert.match(env.calls[0].url, /^\/version\.json\?t=\d+$/);
  release = {id: 'deployed-build', assets: ['/assets/app.js']};
  t.mock.timers.tick(DISPLAY_BUILD_POLL_MS);
  await flush();
  assert.deepEqual(reloads, ['deployed-build']);
  t.mock.timers.tick(DISPLAY_BUILD_POLL_MS);
  await flush();
  assert.deepEqual(reloads, ['deployed-build'], 'a successful reload does not poll again');
});

for (const failure of ['offline', 'http', 'invalid', 'network']) test(`${failure} version reads do not reload`, async t => {
  let fail = true;
  const env = browser(t, () => {
    if (!fail) return Response.json({id: 'deployed-build'});
    if (failure === 'network') return Promise.reject(new Error('Offline'));
    if (failure === 'http') return Promise.resolve(new Response('nope', {status: 503}));
    if (failure === 'invalid') return Promise.resolve(Response.json({id: '../not-a-build'}));
    return Promise.resolve(Response.json({id: 'deployed-build'}));
  });
  if (failure === 'offline') navigator.onLine = false;
  const reloads = [];
  env.dispose(watchDisplayBuild('same-build', id => reloads.push(id)));
  t.mock.timers.tick(DISPLAY_BUILD_POLL_MS);
  await flush();
  assert.deepEqual(reloads, []);
  if (failure === 'offline') assert.equal(env.calls.length, 0);
  fail = false;
  navigator.onLine = true;
  env.win.dispatchEvent(new Event('online'));
  await flush();
  assert.deepEqual(reloads, ['deployed-build']);
});

test('visibility and a hidden page pause the build check until the frame is shown', async t => {
  const env = browser(t, () => Response.json({id: 'deployed-build'}));
  env.doc.hidden = true;
  const reloads = [];
  env.dispose(watchDisplayBuild('same-build', id => reloads.push(id)));
  t.mock.timers.tick(DISPLAY_BUILD_POLL_MS);
  await flush();
  assert.equal(env.calls.length, 0);
  env.doc.hidden = false;
  env.doc.dispatchEvent(new Event('visibilitychange'));
  await flush();
  assert.deepEqual(reloads, ['deployed-build']);
});

test('automatic display reload navigates once and preserves the route', async t => {
  const env = browser(t, () => Response.json({id: 'deployed-build', assets: ['/assets/app.js']}));
  env.dispose(watchDisplayBuild('running-build', next => reloadForRelease('running-build', next)));
  t.mock.timers.tick(DISPLAY_BUILD_POLL_MS);
  await flush();
  t.mock.timers.tick(DISPLAY_BUILD_POLL_MS);
  await flush();
  assert.equal(env.navigations.length, 1);
  const url = new URL(env.navigations[0]);
  assert.equal(url.pathname, '/display');
  assert.equal(url.searchParams.get('mode'), 'eink');
  assert.equal(url.searchParams.get('release'), 'deployed-build');
  assert.equal(url.hash, '#panel');
});

test('a refused reload keeps polling and teardown aborts the request', async t => {
  let release = () => false;
  const env = browser(t, () => Response.json({id: 'deployed-build'}));
  const reloads = [];
  const stop = watchDisplayBuild('same-build', id => { reloads.push(id); return release(); });
  env.dispose(stop);
  t.mock.timers.tick(DISPLAY_BUILD_POLL_MS);
  await flush();
  release = () => true;
  t.mock.timers.tick(DISPLAY_BUILD_POLL_MS);
  await flush();
  assert.deepEqual(reloads, ['deployed-build', 'deployed-build']);
  stop();
  let aborted = false;
  env.calls.length = 0;
  install(t, {fetch: (_url, options) => new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => { aborted = true; reject(new Error('Aborted')); }))});
  const hung = watchDisplayBuild('same-build', () => assert.fail('aborted update'));
  t.mock.timers.tick(DISPLAY_BUILD_POLL_MS);
  await flush();
  hung();
  await flush();
  assert.equal(aborted, true);
});
