import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PhotoLoader} from '../src/lib/photo-loader.ts';
function fixture(t){
 const images=[],painted=[],paintedIds=[];
 class Image {constructor(){images.push(this);}src='';onload=null;onerror=null;}
 const previous={Image:globalThis.Image,document:globalThis.document,location:globalThis.location};
 Object.assign(globalThis,{Image,document:{hidden:false},location:{href:'https://frame.test/display'}});
 t.after(()=>Object.assign(globalThis,previous));t.mock.timers.enable({apis:['setTimeout','Date']});
 const loader=new PhotoLoader((url,photoId)=>{painted.push(url);paintedIds.push(photoId);});t.after(()=>loader.dispose());
 return {loader,images,painted,paintedIds};
}
test('a failed replacement retains the painted photo and retries the same link',t=>{
 const {loader,images,painted,paintedIds}=fixture(t);
 loader.show('/first.jpg?token=private','first');images[0].onload();
 loader.show('/second.jpg?token=private','second');images[1].onerror();
 assert.deepEqual(painted,['/first.jpg?token=private']);
 assert.deepEqual(paintedIds,['first']);
 t.mock.timers.tick(10000);assert.equal(images.length,3);
 const retry=new URL(images[2].src);assert.equal(retry.pathname,'/second.jpg');assert.equal(retry.searchParams.get('token'),'private');assert.ok(retry.searchParams.has('photo-retry'));
 images[2].onload();assert.equal(painted.length,2);
 assert.deepEqual(paintedIds,['first','second']);
});
test('slideshow ticks cannot starve a slow photo; a late timed-out image cannot paint',t=>{
 const {loader,images,painted,paintedIds}=fixture(t);
 loader.show('/first.jpg','first');t.mock.timers.tick(5000);loader.show('/second.jpg','second');
 assert.equal(images.length,1,'finish the current download before trying the next slide');
 images[0].onload();assert.deepEqual(painted,['/first.jpg']);assert.equal(images.length,2);
 assert.deepEqual(paintedIds,['first']);
 const lateLoad=images[1].onload;t.mock.timers.tick(15000);lateLoad();
 assert.deepEqual(painted,['/first.jpg'],'a timed-out result cannot replace the good photo');
 t.mock.timers.tick(10000);images[2].onload();assert.equal(painted.length,2);
 assert.deepEqual(paintedIds,['first','second']);
});
test('a selected photo without a URL retains the current photo',t=>{
 const {loader,images,painted,paintedIds}=fixture(t);
 loader.show('/first.jpg','first');images[0].onload();
 loader.show(undefined,'second');
 assert.deepEqual(painted,['/first.jpg']);
 assert.deepEqual(paintedIds,['first']);
 assert.equal(images.length,1);
 loader.show('/second.jpg','second');images[1].onload();
 assert.deepEqual(paintedIds,['first','second']);
});
test('clearing selection and disposal cancel pending work without reviving old photos',t=>{
 const {loader,images,painted}=fixture(t);
 loader.show('/first.jpg');const late=images[0].onload;loader.show(undefined);late();
 assert.deepEqual(painted,['']);assert.equal(images[0].src,'');
 loader.show('/second.jpg');loader.dispose();t.mock.timers.tick(60000);assert.equal(images.length,2);
});
