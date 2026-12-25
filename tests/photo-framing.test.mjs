import { test } from 'node:test';
import assert from 'node:assert/strict';
import { centeredCrop, moveCrop, photoStyle, widgetPhotoSize } from '../src/lib/photo-crop.ts';

const frame = { width: 640, height: 360 };

test('pan follows a drag on the overflowing axis and clamps to both edges', () => {
  const top = moveCrop(centeredCrop, 0.5, frame, 50, 700);
  assert.deepEqual(top, { x: 0.5, y: 0, zoom: 1 });
  assert.equal(moveCrop(top, 0.5, frame, 0, -460).y, 0.5);
  assert.equal(moveCrop(top, 0.5, frame, 0, -1000).y, 1);
  assert.deepEqual(moveCrop(centeredCrop, 3, frame, -500, 50), { x: 1, y: 0.5, zoom: 1 });
});

test('zoom preserves the focal point, with no empty margins or invalid offsets', () => {
  const crop = { x: 0.75, y: 0.5, zoom: 1 };
  const zoomed = moveCrop(crop, 3, frame, 0, 0, 2);
  assert.equal(zoomed.x * (2160 - 640) + 320, (crop.x * (1080 - 640) + 320) * 2);
  const full = moveCrop(zoomed, 3, frame, 0, 0, 0.7);
  assert.deepEqual(full, crop);
  assert.deepEqual(moveCrop(centeredCrop, 16 / 9, frame, 0, 0, 8, 0.25, 0.75),
    { x: 0.25, y: 0.75, zoom: 4 });
  assert.deepEqual(moveCrop(centeredCrop, 16 / 9, frame, 0, 0), centeredCrop);
});

test('custom framing overrides the default fit, while reset restores it', () => {
  assert.equal(photoStyle(undefined, 'contain'), 'object-fit:contain');
  assert.equal(photoStyle(), 'object-fit:cover');
  assert.equal(photoStyle({ x: 0.2, y: 1, zoom: 2 }, 'contain'),
    'object-fit:cover;object-position:20% 100%;transform-origin:20% 100%;transform:scale(2)');
});

test('crop preview uses the size of the widget within the actual display grid', () => {
  const widget = { w: 7, h: 6, settings: {} };
  const width = (1920 - 108 - 11 * 24) * 7 / 12 + 6 * 24;
  const height = (1080 - 108 - 7 * 24) * 6 / 8 + 5 * 24;
  assert.deepEqual(widgetPhotoSize(widget, 24), {width, height});
  assert.deepEqual(widgetPhotoSize({ w: 12, h: 8, settings: {} }, 0), {width:1920, height:1080});
});
