import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import validator from '../pb_hooks/lib/layout.js';
import { asEink, asNormal, initialEinkLayout, initialLayout, isEink } from '../src/lib/layout.ts';
import { einkStageSize } from '../src/lib/eink.ts';

test('existing layouts stay color surfaces', () => {
  const layout = initialLayout();
  assert.equal(isEink(layout), false);
  assert.equal(layout.theme.kind, undefined);
  assert.deepEqual(validator.validateLayout(layout), []);
});

test('an e-ink surface has its own widgets and rejects photos', () => {
  const layout = initialEinkLayout();
  assert.equal(isEink(layout), true);
  assert.deepEqual(layout.widgets.map(widget => widget.type), ['clock', 'weather', 'note', 'countdown', 'events']);
  assert.equal(validator.validateLayout(layout).length, 0);
  layout.widgets.push({ id: 'photos', type: 'photos', x: 0, y: 0, w: 2, h: 2, settings: { title: 'Photos', photoIds: [], interval: 15, fit: 'cover' } });
  assert.throws(() => validator.validateLayout(layout), /Photos are not available/);
});

test('events stay on e-ink surfaces and panel size is bounded', () => {
  const layout = initialLayout();
  layout.widgets = [{ id: 'events', type: 'events', x: 0, y: 0, w: 4, h: 2, settings: { title: 'Events', events: [] } }];
  assert.throws(() => validator.validateLayout(layout), /e-ink surface/);
  const panel = initialEinkLayout();
  panel.theme.panel = { width: 100, height: 480 };
  assert.throws(() => validator.validateLayout(panel), /panel size/);
  panel.theme.panel = { width: 600, height: 448 };
  assert.doesNotThrow(() => validator.validateLayout(panel));
});

test('switching kind drops the widgets that do not belong', () => {
  const color = initialLayout();
  const panel = asEink(color);
  assert.equal(panel.widgets.some(widget => widget.type === 'photos'), false);
  assert.equal(panel.theme.kind, 'eink');
  panel.widgets = initialEinkLayout().widgets;
  const back = asNormal(panel);
  assert.equal(back.theme.kind, undefined);
  assert.equal(back.widgets.some(widget => widget.type === 'events'), false);
});

test('display size follows the saved panel unless the view overrides it', () => {
  const panel = { width: 600, height: 448 };
  assert.deepEqual(einkStageSize('eink', panel, ''), { width: 600, height: 448 });
  assert.deepEqual(einkStageSize('eink', panel, '?w=800'), { width: 800, height: 448 });
  assert.deepEqual(einkStageSize(undefined, undefined, '?mode=eink'), { width: 800, height: 480 });
  assert.equal(einkStageSize(undefined, undefined, ''), null);
});

test('the editor preview and the display share EinkStage', () => {
  const editor = readFileSync(new URL('../src/Editor.svelte', import.meta.url), 'utf8');
  const surface = readFileSync(new URL('../src/lib/Surface.svelte', import.meta.url), 'utf8');
  assert.match(editor, /<EinkStage /);
  assert.doesNotMatch(editor, /Create e-ink surface|newEink|surface:'eink'/);
  assert.match(surface, /<EinkStage /);
  const stage = readFileSync(new URL('../src/lib/EinkStage.svelte', import.meta.url), 'utf8');
  assert.match(stage, /moveBox\(/);
  assert.match(stage, /resizeBox\(/);
  const widget = readFileSync(new URL('../src/lib/EinkWidget.svelte', import.meta.url), 'utf8');
  assert.match(widget, /data-type=\{widget.type\}/);
  assert.match(widget, /@container \(max-height: 150px\)/);
});
