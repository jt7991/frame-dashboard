// Disposable local database and browser only. Never reads production accounts or pairing.
import { chromium } from '@playwright/test';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, rm, readFile, mkdir, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import PocketBase from 'pocketbase';
import { initialLayout } from '../src/lib/layout.ts';

const prefix = resolve(tmpdir(), 'frame-display-refresh-');
const dir = await mkdtemp(prefix);
assert.ok(resolve(dir).startsWith(prefix), 'Temporary data must stay inside the test prefix');
const binary = resolve('.tools/pocketbase');
const origin = `http://127.0.0.1:${process.env.REFRESH_TEST_PORT || 18094}`;
const output = resolve('.impeccable/review/display-refresh');
await mkdir(output, {recursive: true});
const options = ['--dir=' + dir, '--migrationsDir=' + resolve('pb_migrations'), '--hooksDir=' + resolve('pb_hooks')];
const password = randomBytes(24).toString('hex');
assert.equal(spawnSync(binary, ['superuser', 'create', 'admin@example.test', password, ...options], {encoding: 'utf8', windowsHide: true}).status, 0);
const server = spawn(binary, ['serve', '--http=' + new URL(origin).host, '--publicDir=' + resolve('dist'), '--hooksWatch=false', ...options], {stdio: 'ignore', windowsHide: true});
let browser;
try {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(origin + '/api/health')).ok) break; } catch { /* PocketBase is still starting. */ }
    await new Promise(r => setTimeout(r, 100));
  }
  for (const path of ['/', '/index.html', '/version.json', '/display']) {
    const response = await fetch(origin + path);
    assert.equal(response.headers.get('cache-control'), 'no-store', path);
  }
  const version = await (await fetch(origin + '/version.json')).json();
  assert.match(version.id, /^[a-zA-Z0-9_-]{1,100}$/);

  const api = new PocketBase(origin);
  await api.collection('_superusers').authWithPassword('admin@example.test', password);
  const owner = await api.collection('users').create({email: 'owner@example.test', password, passwordConfirm: password});
  const editor = new PocketBase(origin);
  await editor.collection('users').authWithPassword(owner.email, password);
  const photo = new FormData();
  photo.set('owner', owner.id);
  photo.set('image', new Blob([await readFile('public/seasonal/sky.jpg')], {type: 'image/jpeg'}), 'sky.jpg');
  const uploaded = await editor.collection('photos').create(photo);
  const layout = initialLayout();
  layout.theme.holiday = 'none';
  layout.theme.effects = {level: 'off', bats: false, spider: false, webs: false, snow: false, leaves: false, turkey: false};
  Object.assign(layout.widgets.find(widget => widget.type === 'photos').settings, {photoIds: [uploaded.id], title: 'Photo slideshow'});
  Object.assign(layout.widgets.find(widget => widget.type === 'note').settings, {title: 'Tonight', text: 'Leave the frame on this screen.'});
  Object.assign(layout.widgets.find(widget => widget.type === 'weather').settings, {latitude: 51.5074, longitude: -0.1278, location: 'London', unit: 'celsius'});
  Object.assign(layout.widgets.find(widget => widget.type === 'clock').settings, {timezone: 'America/New_York', format: '12'});
  await api.collection('weather_cache').create({
    key: 'forecast-v2:51.5074:-0.1278:celsius',
    payload: {temperature: 18, feelsLike: 17, code: 2, isDay: true, wind: 10, observedAt: Date.now(), timezone: 'Europe/London', days: [0, 1, 2].map(i => ({time: Math.floor(Date.now() / 1000) + i * 86400, code: 2, high: 19 + i, low: 11 + i, rain: 10}))},
    fetchedAt: Date.now(), retryAt: 0, touchedAt: Date.now(),
  });
  const surface = await editor.collection('dashboards').create({owner: owner.id, title: 'Refresh fixture', draft: layout});
  await editor.send('/api/frame/publish/' + surface.id, {method: 'POST'});
  const pairing = await editor.send('/api/frame/devices/' + surface.id, {method: 'POST'});

  browser = await chromium.launch({
    ...(process.env.PLAYWRIGHT_CHANNEL ? {channel: process.env.PLAYWRIGHT_CHANNEL} : {executablePath: process.platform === 'linux' ? '/usr/bin/chromium' : undefined}),
    headless: true,
    args: ['--no-sandbox'],
  });
  const page = await browser.newPage({viewport: {width: 1920, height: 1080}, timezoneId: 'America/New_York'});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin + '/display#' + new URLSearchParams({email: pairing.email, password: pairing.password}));
  await page.getByRole('main', {name: 'Published dashboard'}).waitFor();
  await page.waitForFunction(() => document.querySelector('.photo-mat img')?.naturalWidth > 0);
  await page.locator('.temperature strong').filter({hasText: '18'}).waitFor();
  assert.equal(new URL(page.url()).hash, '');
  assert.equal(await page.locator('meta[name="frame-build"]').getAttribute('content'), version.id);

  const shot = output + '/display.png';
  await page.screenshot({path: shot});
  await mkdir('/opt/cursor/artifacts', {recursive: true});
  await copyFile(shot, '/opt/cursor/artifacts/display-no-added-chrome.png');
  const visible = await page.locator('body').innerText();
  assert.equal(/reload|refresh|update available/i.test(visible), false, visible);
  assert.equal(await page.getByRole('button', {name: /reload|refresh/i}).count(), 0);
  assert.equal(await page.locator('[data-refresh], .corner-refresh, .force-refresh').count(), 0);
  const cursor = await page.evaluate(() => getComputedStyle(document.elementFromPoint(12, 12)).cursor);
  assert.equal(['auto', 'default'].includes(cursor), true, cursor);

  await page.evaluate(() => {
    const button = document.createElement('button');
    button.id = 'corner-probe';
    button.textContent = 'Corner probe';
    button.style.cssText = 'position:fixed;top:0;left:0;width:70px;height:70px;z-index:5';
    button.addEventListener('click', () => { button.dataset.clicked = 'yes'; });
    document.body.append(button);
  });
  await page.locator('#corner-probe').click();
  assert.equal(await page.locator('#corner-probe').getAttribute('data-clicked'), 'yes', 'a short tap in the corner still reaches the control');
  await page.evaluate(() => document.getElementById('corner-probe').remove());
  const before = page.url();
  await page.waitForTimeout(3200);
  assert.equal(page.url(), before, 'a short tap must not reload');

  await page.mouse.move(160, 20);
  await page.mouse.down();
  await page.waitForTimeout(3400);
  await page.mouse.up();
  assert.equal(page.url(), before, 'holding outside the corner must not reload');

  async function releasePointer(kind) {
    if (kind === 'mouse') await page.mouse.up().catch(() => {});
  }
  const mouseReload = page.waitForURL(url => url.searchParams.has('refresh'), {timeout: 8000});
  await page.mouse.move(16, 16);
  await page.mouse.down();
  await mouseReload;
  await releasePointer('mouse');
  await page.getByRole('main', {name: 'Published dashboard'}).waitFor();
  const refreshed = new URL(page.url());
  assert.equal(refreshed.pathname, '/display');
  assert.match(refreshed.searchParams.get('refresh'), /^\d+$/);
  assert.equal(/reload|refresh/i.test(await page.locator('body').innerText()), false);

  const touchReload = page.waitForURL(url => url.searchParams.get('refresh') !== refreshed.searchParams.get('refresh'), {timeout: 8000});
  const client = await page.context().newCDPSession(page);
  await client.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x: 16, y: 16, id: 1}]});
  await touchReload;
  await client.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []}).catch(() => {});
  await client.detach().catch(() => {});
  await page.getByRole('main', {name: 'Published dashboard'}).waitFor();

  const running = await page.locator('meta[name="frame-build"]').getAttribute('content');
  const stayed = page.url();
  await page.route('**/version.json**', route => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({id: running})}));
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForTimeout(800);
  assert.equal(page.url(), stayed, 'the current build id must not reload');
  await page.unroute('**/version.json**');
  await page.route('**/version.json**', route => route.abort('failed'));
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForTimeout(800);
  assert.equal(page.url(), stayed, 'a failed version read must not reload');
  await page.unroute('**/version.json**');
  await page.route('**/version.json**', route => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({id: 'deployed-build-2'})}));
  const deployed = page.waitForURL(url => url.searchParams.get('release') === 'deployed-build-2', {timeout: 8000});
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await deployed;
  await page.getByRole('main', {name: 'Published dashboard'}).waitFor();
  const once = page.url();
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForTimeout(800);
  assert.equal(page.url(), once, 'a new build reloads once and does not loop');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('frame-display') || '{}').record?.id), pairing.id);
  assert.deepEqual(errors, []);
  console.log('Display refresh passed: corner long-press reloads, short taps do not, and a new build id reloads once.');
} finally {
  await browser?.close();
  const closed = new Promise(resolveClose => server.once('close', resolveClose));
  server.kill();
  await closed;
  assert.ok(resolve(dir).startsWith(prefix));
  await rm(dir, {recursive: true, force: true});
}
