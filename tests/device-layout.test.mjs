import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialLayout,themeStyle} from '../src/lib/layout.ts';
import validator from '../pb_hooks/lib/layout.js';
test('approved device template is valid and keeps the photo as the largest widget',()=>{const l=initialLayout();assert.deepEqual(validator.validateLayout(l),[]);const photo=l.widgets.find(w=>w.type==='photos');assert.equal(photo.w*photo.h,42);assert.ok(l.widgets.filter(w=>w.type!=='photos').every(w=>w.w*w.h<42));assert.equal(l.theme.appearance,'device');assert.equal(l.theme.font,'rounded');assert.equal(l.theme.holiday,'none','automatic holidays stay opt-in');assert.deepEqual(l.widgets.map(w=>w.type),['photos','clock','weather','countdown','note']);});
test('semantic widget colors are computed without unsupported CSS color-mix',()=>{const style=themeStyle(initialLayout());assert.match(style,/--screen-note:#[0-9a-f]{6}/);assert.match(style,/--screen-soft:#[0-9a-f]{6}/);assert.doesNotMatch(style,/color-mix|url\(/);});
test('legacy theme values remain readable without rewriting saved layouts',()=>{const l=initialLayout();l.theme.font='system';delete l.theme.appearance;assert.match(themeStyle(l),/--screen-font:system-ui,sans-serif/);});
