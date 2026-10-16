import { test } from 'node:test';
import assert from 'node:assert/strict';
import { einkFrame } from '../src/lib/eink.ts';

test('eink mode is opt-in and defaults to 800 by 480', () => {
  assert.equal(einkFrame(''), null);
  assert.equal(einkFrame('?theme=dark'), null);
  assert.deepEqual(einkFrame('?mode=eink'), { width: 800, height: 480 });
  assert.deepEqual(einkFrame('?mode=eink&release=abc'), { width: 800, height: 480 });
  assert.deepEqual(einkFrame('?mode=eink&w=600&h=448'), { width: 600, height: 448 });
  assert.deepEqual(einkFrame('?mode=eink&w=10&h=nope'), { width: 800, height: 480 });
  assert.deepEqual(einkFrame('?mode=eink&w=800.5&h=480'), { width: 800, height: 480 });
});
