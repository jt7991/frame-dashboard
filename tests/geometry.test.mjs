import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gridPitch, moveBox, pointerCells, resizeBox} from '../src/lib/geometry.ts';
const box={x:2,y:1,w:4,h:3};
test('moving snaps to requested grid displacement',()=>assert.deepEqual(moveBox(box,3,2),{x:5,y:3,w:4,h:3}));
test('movement clamps to all frame boundaries',()=>{assert.deepEqual(moveBox(box,100,100),{x:8,y:5,w:4,h:3});assert.deepEqual(moveBox(box,-100,-100),{x:0,y:0,w:4,h:3});});
test('corner resize changes both dimensions',()=>assert.deepEqual(resizeBox(box,'both',2,1),{x:2,y:1,w:6,h:4}));
test('horizontal handle preserves height',()=>assert.deepEqual(resizeBox(box,'width',2,5),{x:2,y:1,w:6,h:3}));
test('vertical handle preserves width',()=>assert.deepEqual(resizeBox(box,'height',5,2),{x:2,y:1,w:4,h:5}));
test('resize clamps to minimum one cell and remaining frame space',()=>{assert.deepEqual(resizeBox(box,'both',100,100),{x:2,y:1,w:10,h:7});assert.deepEqual(resizeBox(box,'both',-100,-100),{x:2,y:1,w:1,h:1});});
test('geometry does not mutate original layout',()=>{moveBox(box,1,1);resizeBox(box,'both',1,1);assert.deepEqual(box,{x:2,y:1,w:4,h:3});});
test('panel scale changes the snap pitch and still lands on whole cells',()=>{
  assert.equal(gridPitch(62,4,1),66);
  assert.equal(gridPitch(46,4,.5),25);
  assert.equal(pointerCells(25,gridPitch(46,4,.5)),1);
  assert.equal(pointerCells(12,gridPitch(46,4,.5)),0);
  assert.equal(pointerCells(40,0),0);
  assert.equal(gridPitch(Number.NaN,4,1),0);
});
