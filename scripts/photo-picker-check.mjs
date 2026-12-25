// Real local editor, PocketBase and paired display using bundled photos.
import {chromium, expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdir, readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import PocketBase from 'pocketbase';
import {addPhotoPreset, initialLayout, sharedPreferences} from '../src/lib/layout.ts';
import {startCalendarQA} from './calendar-qa-setup.mjs';

const shots = resolve('.impeccable/review/photo-picker');
await mkdir(shots, {recursive: true});
const qa = await startCalendarQA();
const {origin, photoSurfaces} = qa.result;
const fixture = photoSurfaces.setup;
const api = new PocketBase(origin);
api.authStore.save(fixture.token, fixture.record);

const button = (root, name) => root.getByRole('button', {name, exact: true});
const dialog = (page, name) => page.getByRole('dialog', {name, exact: true});
const photoTile = (picker, photo) => button(picker, photo.caption);
const expectPressed = (picker, photo, selected) =>
  expect(photoTile(picker, photo)).toHaveAttribute('aria-pressed', String(selected));
async function screenshot(page, name) {
  if (name.endsWith('picker')) {
    await page.waitForFunction(() => [...document.querySelectorAll('dialog .gallery img')].every(img => img.naturalWidth > 0));
    if (name.startsWith('mobile')) await page.waitForTimeout(350); // Let Chromium's tap highlight fade.
  }
  await page.screenshot({path: resolve(shots, name + '.png'), animations: 'disabled'});
}
const errors = [];
let browser, activePage;

async function seedPhoto(file, caption, album) {
  const data = new FormData();
  data.set('owner', fixture.owner);
  data.set('album', album.id);
  data.set('caption', caption);
  data.set('image', new Blob([await readFile('public/seasonal/' + file)], {type: 'image/jpeg'}), file);
  return api.collection('photos').create(data);
}

async function openCrop(page, picker, photo) {
  await button(picker, 'Crop ' + photo.caption).click();
  const crop = dialog(page, 'Crop photo');
  const zoom = crop.getByRole('slider', {name: 'Zoom', exact: true});
  await expect(crop).toBeVisible();
  await expect(zoom).toHaveAttribute('min', '1');
  await expect(zoom).toHaveAttribute('max', '4');
  await expect(zoom).toBeEnabled();
  return {crop, zoom};
}

function assertCrop(settings, photo, zoom) {
  const crop = settings.photoCrops?.[photo.id];
  assert.ok(crop, 'Missing saved crop for ' + photo.caption);
  assert.equal(crop.zoom, zoom);
  for (const coordinate of [crop.x, crop.y]) {
    assert.ok(Number.isFinite(coordinate) && coordinate >= 0 && coordinate <= 1);
  }
}

try {
  const albums = api.collection('albums');
  const outdoors = await albums.create({owner: fixture.owner, title: 'QA Outdoors'});
  const seasonal = await albums.create({owner: fixture.owner, title: 'QA Seasonal'});
  const sky = await seedPhoto('sky.jpg', 'QA Ridge Sky', outdoors);
  const winter = await seedPhoto('winter.jpg', 'QA Ridge Snow', seasonal);
  const web = await seedPhoto('web.jpg', 'QA Garden Web', outdoors);
  const library = await api.collection('photos').getFullList();

  const layout = initialLayout();
  const widget = layout.widgets.find(item => item.type === 'photos');
  widget.settings.photoIds = [sky.id];
  layout.preferences = sharedPreferences(layout);
  layout.preferences.photos.photoIds = [winter.id];
  addPhotoPreset(layout, 'everyday');
  const dashboards = api.collection('dashboards');
  const surface = await dashboards.create({owner: fixture.owner, title: 'Photo picker QA', draft: layout});
  await api.send('/api/frame/publish/' + surface.id, {method: 'POST'});
  const paired = await api.send('/api/frame/devices/' + surface.id, {method: 'POST'});
  const displayURL = origin + '/display#' + new URLSearchParams({email: paired.email, password: paired.password});
  const draft = async () => (await dashboards.getOne(surface.id)).draft;
  const publication = () => api.collection('publications').getFirstListItem(api.filter('dashboard = {:id}', {id: surface.id}));
  const widgetSettings = snapshot => snapshot.widgets.find(item => item.id === widget.id).settings;
  const originalDraft = await draft();
  const originalPublication = await publication();

  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    channel: process.env.PLAYWRIGHT_CHANNEL
  });
  const context = await browser.newContext({viewport: {width: 1440, height: 950}, hasTouch: true});
  const displayContext = await browser.newContext({viewport: {width: 1920, height: 1080}});
  for (const current of [context, displayContext]) {
    current.on('page', page => {
      page.setDefaultTimeout(7000);
      page.on('pageerror', error => errors.push(error.message));
    });
  }
  const editor = await context.newPage();
  await editor.addInitScript(auth => localStorage.setItem('frame-editor', JSON.stringify(auth)), {
    token: fixture.token,
    record: fixture.record
  });
  const display = await displayContext.newPage();
  const displayPhoto = display.locator('.photo-mat img');
  async function loadDisplay(navigate, transform) {
    const [snapshot] = await Promise.all([
      display.waitForResponse(response => new URL(response.url()).pathname === '/api/frame/display' && response.ok()),
      navigate()
    ]);
    await snapshot.finished();
    await expect(displayPhoto).toBeVisible();
    await expect(displayPhoto).toHaveAttribute('src', new RegExp('/' + sky.id + '/'));
    await expect.poll(() => displayPhoto.evaluate(image => image.style.transform)).toBe(transform);
  }

  const editorURL = origin + '/editor/layout?surface=' + surface.id;
  const widgetURL = editorURL + '&widget=' + widget.id;
  activePage = display;
  await loadDisplay(() => display.goto(displayURL), '');

  activePage = editor;
  await editor.goto(widgetURL);
  const choose = button(editor, 'Choose photos');
  const picker = dialog(editor, 'Choose photos');
  const search = picker.getByLabel('Search photos', {exact: true});
  const album = picker.getByLabel('Filter by album', {exact: true});
  const saveState = editor.locator('.save-state');
  await choose.click();
  await expectPressed(picker, sky, true);
  await expectPressed(picker, winter, false);
  await expectPressed(picker, web, false);
  await screenshot(editor, 'desktop-picker');

  await button(picker, 'Select all').click();
  for (const photo of library) await expectPressed(picker, photo, true);
  await button(picker, 'Clear selection').click();
  for (const photo of library) await expectPressed(picker, photo, false);

  await search.fill('ridge');
  await expect(photoTile(picker, web)).toHaveCount(0);
  await photoTile(picker, sky).click();
  await expectPressed(picker, winter, false);
  await album.selectOption({label: seasonal.title});
  await expect(photoTile(picker, sky)).toHaveCount(0);
  await photoTile(picker, winter).click();
  await search.fill('Garden');
  await expect(photoTile(picker, web)).toHaveCount(0);
  await expect(photoTile(picker, winter)).toHaveCount(0);
  await search.fill('');
  await album.selectOption({label: outdoors.title});
  await expectPressed(picker, sky, true);
  await expectPressed(picker, web, false);
  await expect(photoTile(picker, winter)).toHaveCount(0);
  await album.selectOption({label: seasonal.title});
  await expectPressed(picker, winter, true);

  // Cancel the picker after staging both a crop and a different photo selection.
  const staged = await openCrop(editor, picker, winter);
  await staged.zoom.press('End');
  await expect(staged.zoom).toHaveValue('4');
  await button(staged.crop, 'Apply crop').click();
  await expect(staged.crop).toBeHidden();
  await button(picker, 'Cancel').click();
  await expect(picker).toBeHidden();
  await expect(saveState).not.toHaveText('Unsaved changes');
  assert.deepEqual(await draft(), originalDraft);
  await choose.click();
  await album.selectOption({label: seasonal.title});
  await expectPressed(picker, winter, false);
  await album.selectOption({label: outdoors.title});
  await expectPressed(picker, sky, true);

  const desktopCrop = await openCrop(editor, picker, sky);
  await expect(desktopCrop.zoom).toHaveValue('1');
  await desktopCrop.zoom.press('End');
  await button(desktopCrop.crop, 'Cancel').click();
  await expect(desktopCrop.crop).toBeHidden();
  await openCrop(editor, picker, sky);
  await expect(desktopCrop.zoom).toHaveValue('1');
  await desktopCrop.zoom.press('End');
  await expect(desktopCrop.zoom).toHaveValue('4');
  const frame = desktopCrop.crop.getByRole('application');
  const rect = await frame.boundingBox();
  const centerX = rect.x + rect.width / 2;
  const centerY = rect.y + rect.height / 2;
  await editor.mouse.move(centerX, centerY);
  await editor.mouse.down();
  await editor.mouse.move(centerX + 80, centerY - 36, {steps: 5});
  await editor.mouse.up();
  await frame.press('ArrowRight');
  await screenshot(editor, 'desktop-crop');
  await button(desktopCrop.crop, 'Apply crop').click();
  await expect(desktopCrop.crop).toBeHidden();
  await button(picker, 'Apply selection').click();
  await expect(picker).toBeHidden();
  await expect(saveState).toHaveText('Unsaved changes');
  assert.deepEqual(await draft(), originalDraft);
  await button(editor, 'Save draft').click();
  await expect(editor.getByText(/Draft saved/)).toBeVisible();

  const widgetDraft = await draft();
  assert.deepEqual(widgetSettings(widgetDraft).photoIds, [sky.id]);
  assertCrop(widgetSettings(widgetDraft), sky, 4);
  const crop = widgetSettings(widgetDraft).photoCrops[sky.id];
  assert.ok(crop.x < 0.5 && crop.y > 0.5, 'dragging changes both crop coordinates');
  assert.deepEqual(Object.keys(widgetSettings(widgetDraft).photoCrops), [sky.id]);
  assert.deepEqual(widgetDraft.preferences.photos, originalDraft.preferences.photos);
  assert.deepEqual(await publication(), originalPublication);

  activePage = display;
  await loadDisplay(() => display.reload(), '');

  activePage = editor;
  await editor.setViewportSize({width: 390, height: 844});
  await editor.goto(editorURL + '&view=everyday');
  await button(editor, 'View settings').tap();
  const viewSettings = dialog(editor, 'View settings');
  await button(viewSettings, 'Choose photos').tap();
  await expectPressed(picker, sky, false);
  await expectPressed(picker, winter, true);
  await expectPressed(picker, web, false);
  await screenshot(editor, 'mobile-picker');
  await photoTile(picker, winter).tap();
  await photoTile(picker, web).tap();
  const mobileCrop = await openCrop(editor, picker, web);
  const touch = await context.newCDPSession(editor);
  const screen = await frame.boundingBox();
  const pinch = (type, distance) => touch.send('Input.dispatchTouchEvent', {type,
    touchPoints: distance ? [-1, 1].map((direction, id) => ({
      id, x: screen.x + screen.width / 2 + direction * distance, y: screen.y + screen.height / 2
    })) : []});
  await pinch('touchStart', 36);
  await pinch('touchMove', 72);
  await pinch('touchEnd');
  await expect.poll(async () => Number(await mobileCrop.zoom.inputValue())).toBeCloseTo(2, 1);
  await touch.detach();
  await mobileCrop.zoom.press('End');
  await expect(mobileCrop.zoom).toHaveValue('4');
  await screenshot(editor, 'mobile-crop');
  await button(mobileCrop.crop, 'Apply crop').tap();
  await expect(mobileCrop.crop).toBeHidden();
  await button(picker, 'Apply selection').tap();
  await expect(picker).toBeHidden();
  await button(viewSettings, 'Done').tap();
  await expect(viewSettings).toBeHidden();
  assert.deepEqual(await draft(), widgetDraft);
  await button(editor, 'Save draft').click();
  await expect(editor.getByText(/Draft saved/)).toBeVisible();

  const sharedDraft = await draft();
  assert.deepEqual(widgetSettings(sharedDraft), widgetSettings(widgetDraft));
  assert.deepEqual(sharedDraft.preferences.photos.photoIds, [web.id]);
  assertCrop(sharedDraft.preferences.photos, web, 4);
  assert.deepEqual(await publication(), originalPublication);

  await button(editor, 'Publish surface').click();
  await expect(editor.getByText(/Published revision/)).toBeVisible();
  const published = await publication();
  assert.deepEqual(new Set(published.photos), new Set([sky.id, web.id]), 'removed backgrounds lose device access');
  assert.ok(published.revision > originalPublication.revision);
  assert.deepEqual(widgetSettings(published.layout), widgetSettings(sharedDraft));
  assert.deepEqual(published.layout.preferences.photos, sharedDraft.preferences.photos);
  activePage = display;
  await loadDisplay(() => display.reload(), 'scale(4)');
  const renderedPosition = await displayPhoto.evaluate(img => img.style.objectPosition.split(' ').map(parseFloat));
  assert.ok(Math.abs(renderedPosition[0] - crop.x * 100) < 0.01);
  assert.ok(Math.abs(renderedPosition[1] - crop.y * 100) < 0.01);

  activePage = editor;
  await button(editor, 'Photos').tap();
  await editor.getByLabel('Album', {exact:true}).selectOption({label:outdoors.title});
  const destination = editor.getByLabel('Slideshow', {exact:true});
  await destination.selectOption({label:'Dashboard · Photo slideshow'});
  await screenshot(editor, 'mobile-library');
  const libraryButton = button(editor, 'Choose & crop photos');
  await libraryButton.tap();
  await expect(album).toHaveValue(outdoors.id);
  await expect(photoTile(picker, winter)).toHaveCount(0);
  const reset = await openCrop(editor, picker, sky);
  await expect(reset.zoom).toHaveValue('4');
  await button(reset.crop, 'Reset').click();
  await expect(reset.zoom).toHaveValue('1');
  await button(reset.crop, 'Apply crop').click();
  await button(picker, 'Apply selection').click();
  await expect(saveState).toHaveText('Unsaved changes');
  await button(editor, 'Save draft').click();
  await expect(editor.getByText(/Draft saved/)).toBeVisible();
  assert.equal(widgetSettings(await draft()).photoCrops, undefined, 'reset removes the crop');
  assertCrop((await draft()).preferences.photos, web, 4);
  await libraryButton.tap();
  await picker.getByLabel('Upload photos').setInputFiles(resolve('public/seasonal/christmas-room.jpg'));
  await expect(picker.getByText('1 photo uploaded.')).toBeVisible();
  await expect(button(picker, 'christmas-room.jpg')).toHaveAttribute('aria-pressed', 'true');
  const uploaded = await api.collection('photos').getFirstListItem('caption="christmas-room.jpg"');
  assert.equal(uploaded.album, outdoors.id);
  await button(picker, 'Cancel').click();
  await expect(saveState).not.toHaveText('Unsaved changes');
  await expect(editor.locator('.photo-grid article').filter({hasText:'christmas-room.jpg'})).toHaveCount(1);
  assert.deepEqual((await publication()).layout, published.layout);
  // A tall test pattern exercises access to both edges of a portrait upload.
  const pattern = await browser.newPage({viewport: {width: 600, height: 1200}});
  await pattern.setContent('<style>body{background:linear-gradient(#a00 20%,#fff 20% 80%,#036 80%)}</style>');
  const portrait = await pattern.screenshot();
  await pattern.close();
  await editor.setViewportSize({width:320, height:640});
  await libraryButton.click();
  await picker.getByLabel('Upload photos').setInputFiles({name:'portrait.png', mimeType:'image/png', buffer:portrait});
  const tall = await openCrop(editor, picker, {caption:'portrait.png'});
  const image = tall.crop.locator('img');
  assert.equal(await image.evaluate(img => img.naturalWidth / img.naturalHeight), 0.5, 'source preserves the full portrait');
  for (const element of [picker, tall.crop]) {
    assert.ok(await element.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight),
      'dialog stays within the narrow screen');
  }
  for (const key of ['ArrowDown','ArrowUp']) {
    for (let i = 0; i < 20; i++) await frame.press('Shift+' + key);
    const y = await image.evaluate(img => parseFloat(img.style.objectPosition.split(' ')[1]));
    assert.equal(y, key === 'ArrowDown' ? 0 : 100);
  }
  await editor.keyboard.press('Escape');
  await expect(tall.crop).toBeHidden();
  await expect(picker).toBeVisible();
  await editor.keyboard.press('Escape');
  await expect(picker).toBeHidden();

  // Measure an initially empty seasonal widget from Photos, with no canvas to sample.
  await editor.setViewportSize({width: 1920, height: 1080});
  for (const treatment of ['filmstrip', 'tree', 'mantel']) {
    const seasonalLayout = initialLayout();
    seasonalLayout.theme.holiday = treatment === 'filmstrip' ? 'halloween' : 'christmas';
    const slide = seasonalLayout.widgets.find(item => item.type === 'photos');
    slide.settings.photoTreatment = treatment;
    const target = await dashboards.create({owner: fixture.owner, title: 'Crop QA ' + treatment, draft: seasonalLayout});
    await editor.goto(origin + '/editor/photos?surface=' + target.id);
    await libraryButton.click();
    await photoTile(picker, sky).click();
    const single = await openCrop(editor, picker, sky);
    const singleBox = await frame.boundingBox();
    await button(single.crop, 'Cancel').click();
    await photoTile(picker, winter).click();
    await photoTile(picker, web).click();
    const multiple = await openCrop(editor, picker, sky);
    const box = await frame.boundingBox();
    const aspect = box.width / box.height;
    if (treatment === 'filmstrip') {
      assert.ok(singleBox.width / singleBox.height > aspect * 2, 'filmstrip recalculates for the staged selection');
    }
    await multiple.zoom.press('End');
    await button(multiple.crop, 'Apply crop').click();
    await button(picker, 'Apply selection').click();
    await button(editor, 'Save draft').click();
    await expect(editor.getByText(/Draft saved/)).toBeVisible();
    await editor.goto(origin + '/preview?surface=' + target.id);
    const opening = editor.locator('[data-treatment=' + treatment + '] .photo-viewport').first();
    await expect(opening).toBeVisible();
    const previewAspect = await opening.evaluate(el => el.clientWidth / el.clientHeight);
    assert.ok(Math.abs(aspect - previewAspect) < 0.01, treatment + ' crop ' + aspect + ' vs preview ' + previewAspect);
  }
  // Reserve space with valid-format IDs in an unpublished draft so we can test
  // the picker at capacity without uploading hundreds of duplicate files.
  const full = initialLayout();
  const current = full.widgets.find(item => item.type === 'photos');
  current.settings.photoIds = [sky.id];
  full.preferences = sharedPreferences(full);
  full.preferences.photos.photoIds = [web.id, ...Array.from({length: 198}, (_, i) => String(i).padStart(15, '0'))];
  const atLimit = await dashboards.create({owner: fixture.owner, title: 'Picker limit QA', draft: full});
  await editor.goto(origin + '/editor/layout?surface=' + atLimit.id + '&widget=' + current.id);
  await choose.click();
  await photoTile(picker, winter).click();
  await expectPressed(picker, winter, false);
  await expect(picker.getByText(/200 different photos/)).toBeVisible();
  await photoTile(picker, web).click();
  await expectPressed(picker, web, true);
  await photoTile(picker, sky).click();
  await photoTile(picker, winter).click();
  await expectPressed(picker, winter, true);
  await expect(picker.getByText(/200 different photos/)).toHaveCount(0);
  await button(picker, 'Cancel').click();
  assert.deepEqual(errors, []);
  console.log('Photo selection, surface limits, touch and keyboard cropping, seasonal framing, cancellation and paired publication passed.');
} catch (error) {
  if (activePage) await screenshot(activePage, 'failure').catch(() => {});
  if (errors.length) console.error('Page errors', errors);
  throw error;
} finally {
  try {
    await browser?.close();
  } finally {
    await qa.cleanup();
  }
}
