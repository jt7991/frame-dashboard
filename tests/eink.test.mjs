import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

test('eink weather glyphs keep their fills and forecast text stays in its cell', () => {
  const css = readFileSync(new URL('../src/lib/eink.css', import.meta.url), 'utf8');
  const symbol = readFileSync(new URL('../src/lib/WeatherSymbol.svelte', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /fill:\s*none/);
  assert.match(css, /\.forecast>div \{[^}]*overflow:hidden/);
  assert.match(css, /\.forecast \{[^}]*margin-top:4px/);
  assert.match(css, /\.source \{[^}]*margin-top:2px/);
  assert.match(css, /\.conditions \{[^}]*min-height:auto/);
  assert.match(css, /\.weather \{[^}]*padding:5px 5cqw/);
  assert.match(css, /\.rain \{[^}]*white-space:normal/);
  for (const shape of ['.sun-glow', '.sun', 'path.sun', '.moon', '.cloud-back', '.cloud', '.bolt']) {
    assert.match(symbol, new RegExp(':global\\(main\\.display\\.eink\\)[^\\n]*' + shape.replace('.', '\\.')));
  }
  assert.match(symbol, /:global\(main\.display\.eink\) \.cloud \{[^}]*fill:#fff/);
  assert.match(symbol, /:global\(main\.display\.eink\) \.sun \{[^}]*fill:#000/);
});
