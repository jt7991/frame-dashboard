import {test} from 'node:test';
import assert from 'node:assert/strict';
import {moveOverlay} from '../src/lib/overlay-position.ts';
import {initialLayout,newPresetSettings} from '../src/lib/layout.ts';
import validator from '../pb_hooks/lib/layout.js';
const frame={left:0,top:0,right:1920,bottom:1080,width:1920,height:1080};
const region={left:100,top:100,right:900,bottom:400,width:800,height:300};
test('overlay movement scales with frame size and clamps all four edges',()=>{
 assert.deepEqual(moveOverlay({x:0,y:0},192,108,region,frame),{x:10,y:10});
 assert.deepEqual(moveOverlay({x:0,y:0},-9999,-9999,region,frame),{x:-5.21,y:-9.26});
 assert.deepEqual(moveOverlay({x:0,y:0},9999,9999,region,frame),{x:53.13,y:62.96});
 assert.deepEqual(moveOverlay({x:5,y:6},0,0,region,frame),{x:5,y:6});
});
test('overlay positions validate independently of dashboard grid geometry',()=>{
 const layout=initialLayout();layout.presets={everyday:newPresetSettings(),forecast:newPresetSettings()};
 layout.presets.everyday.positions={clock:{x:10,y:25},weather:{x:-20,y:0}};
 assert.deepEqual(validator.validateLayout(layout),[]);
 assert.equal(layout.presets.forecast.positions,undefined);
 for(const positions of [null,[],{clock:{x:'1',y:0}},{clock:{x:101,y:0}},{clock:{x:NaN,y:0}},{unknown:{x:0,y:0}}]){
  layout.presets.everyday.positions=positions;assert.throws(()=>validator.validateLayout(layout),/overlay/i);
 }
});
