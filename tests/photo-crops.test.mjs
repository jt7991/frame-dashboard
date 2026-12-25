import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPhotoPreset, addSlidePhotos, initialLayout, layoutPhotoIds, newPresetSettings, photoPresetBoard, sharedPreferences } from '../src/lib/layout.ts';
import validator from '../pb_hooks/lib/layout.js';

const first = 'aaaaaaaaaaaaaaa';
const second = 'bbbbbbbbbbbbbbb';
const crop = { x: 0, y: 1, zoom: 4 };
const otherCrop = { x: 0.25, y: 0.75, zoom: 1 };

function photoSettings(photoIds, photoCrops) {
  return { ...newPresetSettings().photos, photoIds, ...(photoCrops === undefined ? {} : { photoCrops }) };
}

function photoWidget(settings) {
  return { id: 'photos', type: 'photos', x: 0, y: 0, w: 12, h: 8, settings };
}

const locations = {
  widget: (layout, settings) => { layout.widgets = [photoWidget(settings)]; },
  board: (layout, settings) => { layout.boards = [{ id: 'photos', name: 'Photos', widgets: [photoWidget(settings)] }]; },
  preset: (layout, settings) => { layout.presets = { everyday: { ...newPresetSettings(), photos: settings } }; },
  'board preset': (layout, settings) => {
    layout.boards = [{ id: 'photos', name: 'Photos', widgets: [], preset: { ...newPresetSettings(), photos: settings } }];
  },
  'shared preferences': (layout, settings) => { layout.preferences = { ...sharedPreferences(layout), photos: settings }; },
};

for (const [location, assign] of Object.entries(locations)) {
  test(`${location} accepts optional crops on selected photos`, () => {
    for (const crops of [undefined, {}, { [first]: crop, [second]: otherCrop }]) {
      const layout = initialLayout();
      assign(layout, photoSettings([first, second], crops));
      assert.deepEqual(validator.validateLayout(layout), [first, second]);
    }
  });

  test(`${location} rejects malformed crops and crops for unselected photos`, () => {
    const invalid = [
      null, [], 'crop', new Map(),
      { [second]: crop }, { [first]: null }, { [first]: [0, 1, 4] },
      ...[
        { x: 0, y: 1 }, { ...crop, rotation: 0 }, { ...crop, x: '0' },
        { ...crop, x: NaN }, { ...crop, y: Infinity }, { ...crop, zoom: -Infinity },
        { ...crop, x: -0.01 }, { ...crop, x: 1.01 }, { ...crop, y: -0.01 },
        { ...crop, y: 1.01 }, { ...crop, zoom: 0.99 }, { ...crop, zoom: 4.01 },
      ].map(value => ({ [first]: value })),
    ];
    for (const crops of invalid) {
      const layout = initialLayout();
      assign(layout, photoSettings([first], crops));
      assert.throws(() => validator.validateLayout(layout), /photo crops/);
    }
  });
}

test('non-photo settings reject photo crops', () => {
  const layout = initialLayout();
  layout.widgets.find(widget => widget.type === 'clock').settings.photoCrops = {};
  assert.throws(() => validator.validateLayout(layout), /photo crops/);
});

test('published photos exclude superseded background snapshots but keep independent grid selections', () => {
  const layout = initialLayout();
  layout.preferences = { ...sharedPreferences(layout), photos: photoSettings([first], { [first]: crop }) };
  addPhotoPreset(layout, 'everyday');
  layout.presets.everyday.photos = photoSettings([first]);
  layout.preferences.photos = photoSettings([second], { [second]: otherCrop });
  assert.deepEqual(validator.validateLayout(layout), [second]);
  assert.deepEqual(layoutPhotoIds(layout), [second]);
  assert.deepEqual(layoutPhotoIds(layout, layout.preferences.photos), []);
  const grid = layout.boards[0].widgets.find(widget => widget.type === 'photos').settings;
  grid.photoIds = [first];
  assert.deepEqual(validator.validateLayout(layout), [first, second]);
  assert.deepEqual(layoutPhotoIds(layout, grid), [second]);
});

test('bulk additions respect the surface limit and allow existing photos to be reused', () => {
  const elsewhere = Array.from({length: 199}, (_, index) => String(index).padStart(15, '0'));
  assert.deepEqual(addSlidePhotos([], [first, first, second, elsewhere[0]], elsewhere),
    { ids:[first, elsewhere[0]], skipped:1 });
  assert.deepEqual(addSlidePhotos([first], [elsewhere[1], second], elsewhere),
    { ids:[first, elsewhere[1]], skipped:1 });
  assert.deepEqual(addSlidePhotos([], [second], elsewhere), { ids:[second], skipped:0 });
});

test('a preset board uses the crops from the source of its photo selection', () => {
  const layout = initialLayout();
  layout.preferences = { ...sharedPreferences(layout), photos: photoSettings([first], { [first]: crop }) };
  layout.presets = { everyday: { ...newPresetSettings(), photos: photoSettings([first, second], { [first]: otherCrop, [second]: otherCrop }) } };

  let settings = photoPresetBoard(layout, 'everyday').widgets[0].settings;
  assert.deepEqual(settings.photoIds, [first]);
  assert.deepEqual(settings.photoCrops, { [first]: crop });
  settings.photoCrops[first].zoom = 2;
  assert.deepEqual(layout.preferences.photos.photoCrops[first], crop);

  delete layout.preferences.photos.photoCrops;
  settings = photoPresetBoard(layout, 'everyday').widgets[0].settings;
  assert.equal(settings.photoCrops, undefined);

  layout.preferences.photos.photoIds = [];
  settings = photoPresetBoard(layout, 'everyday').widgets[0].settings;
  assert.deepEqual(settings.photoIds, [first, second]);
  assert.deepEqual(settings.photoCrops, { [first]: otherCrop, [second]: otherCrop });
});

test('inferred shared settings combine legacy selections and use the first crop for a repeated photo', () => {
  const layout = initialLayout();
  layout.presets = {
    everyday: { ...newPresetSettings(), photos: photoSettings([first], { [first]: crop }) },
    forecast: { ...newPresetSettings(), photos: photoSettings([second, first], { [first]: otherCrop, [second]: otherCrop }) },
  };
  const settings = sharedPreferences(layout).photos;
  assert.deepEqual(settings.photoIds, [first, second]);
  assert.deepEqual(settings.photoCrops, { [first]: crop, [second]: otherCrop });
});

test('shared selections keep 400 photos while generated widgets keep at most 200', () => {
  const layout = initialLayout();
  const ids = Array.from({ length: 401 }, (_, index) => index.toString(36).padStart(15, '0'));
  const selection = ids.slice(0, 400);
  const crops = { [selection[199]]: crop, [selection[399]]: otherCrop };
  layout.preferences = { ...sharedPreferences(layout), photos: photoSettings(selection, crops) };

  const board = photoPresetBoard(layout, 'everyday');
  layout.boards = [board];
  const settings = board.widgets[0].settings;
  assert.deepEqual(settings.photoIds, selection.slice(0, 200));
  assert.deepEqual(settings.photoCrops, { [selection[199]]: crop });
  assert.deepEqual(layout.preferences.photos.photoIds, selection);
  assert.deepEqual(layout.preferences.photos.photoCrops, crops);
  assert.deepEqual(validator.validateLayout(layout), selection);

  settings.photoIds.push(selection[200]);
  assert.throws(() => validator.validateLayout(layout), /Invalid photo selection/);
  settings.photoIds.pop();
  layout.preferences.photos.photoIds = ids;
  assert.throws(() => validator.validateLayout(layout), /Invalid shared photo selection/);
});
