import {test} from 'node:test';
import assert from 'node:assert/strict';
import {describePageError,pairedDisplayCanReload} from '../src/lib/page-recovery.ts';

const saved={getItem:()=>JSON.stringify({token:'saved token',record:{collectionName:'devices'}})};
test('paired error pages may recover, while first pairing and unpaired pages remain protected',()=>{
  assert.equal(pairedDisplayCanReload('https://frame.test/display',false,true,saved),true);
  assert.equal(pairedDisplayCanReload('https://frame.test/display',true,false,saved),true);
  assert.equal(pairedDisplayCanReload('https://frame.test/display#email=private&password=private',true,true,saved),false);
  assert.equal(pairedDisplayCanReload('https://frame.test/display?email=private&password=private',false,true,saved),false);
  assert.equal(pairedDisplayCanReload('https://frame.test/display',false,false,saved),false);
  assert.equal(pairedDisplayCanReload('https://frame.test/display',false,true,{getItem:()=>null}),false);
  assert.equal(pairedDisplayCanReload('https://frame.test/display',false,true,{getItem:()=>{throw new Error('Blocked');}}),false);
});
test('page errors identify failed modules and render errors without revealing credentials',()=>{
  const error=new TypeError('Failed to fetch dynamically imported module: https://frame.test/_app/immutable/nodes/3.old.js?token=private#password=private');
  error.stack='TypeError\n at render (https://frame.test/_app/immutable/nodes/3.old.js:1:123)';
  const diagnostic=describePageError(error);
  assert.equal(diagnostic.reference,'APP-FILE 3.old.js:1:123');
  assert.equal(diagnostic.message.includes('private'),false);
  assert.equal(describePageError(new TypeError('Cannot read properties of undefined')).reference,'TYPE');
  assert.equal(describePageError(new Error('effect_update_depth_exceeded')).reference,'RENDER-LOOP');
  assert.equal(describePageError(new Error('email=test@example.test token=private password=private')).message.includes('test@example'),false);
});
