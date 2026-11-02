import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DisplayAuthStore} from '../src/lib/display-auth.ts';

const device={id:'paired-device',collectionName:'devices',dashboard:'surface'};
const jwt=version=>`header.${Buffer.from(JSON.stringify({exp:4102444800,version})).toString('base64url')}.signature`;
test('quota errors cannot discard refreshed display authentication',()=>{
  const original=jwt('old'),next=jwt('new');
  const storage={getItem:()=>JSON.stringify({token:original,record:device}),setItem:()=>{throw new DOMException('Full','QuotaExceededError');},removeItem:()=>{throw new Error('Blocked');}};
  const store=new DisplayAuthStore('frame-display',storage),changes=[];
  store.onChange((token,record)=>changes.push({token,record}));
  store.save(next,device);
  assert.equal(store.token,next);assert.deepEqual(store.record,device);assert.equal(store.isValid,true);
  assert.deepEqual(changes,[{token:next,record:device}]);
  store.clear();assert.equal(store.token,'');assert.equal(store.record,null);assert.equal(store.isValid,false);
});
test('display pairing survives reload when storage works, and inaccessible storage stays usable in memory',()=>{
  const values=new Map(),storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
  const first=new DisplayAuthStore('frame-display',storage);first.save(jwt('paired'),device);
  const reloaded=new DisplayAuthStore('frame-display',storage);
  assert.equal(reloaded.token,first.token);assert.deepEqual(reloaded.record,device);
  reloaded.clear();assert.equal(new DisplayAuthStore('frame-display',storage).token,'');
  const blocked=new DisplayAuthStore('frame-display',{...storage,getItem:()=>{throw new Error('Blocked');}});
  blocked.save(jwt('memory'),device);assert.equal(blocked.isValid,true);
});
test('cross-tab revocation and re-pairing update the display without persisting stale credentials back',()=>{
  const previous=globalThis.window;let changed,removed=false,writes=0;
  const storage={getItem:()=>null,setItem:()=>writes++,removeItem:()=>{}};
  globalThis.window={addEventListener:(name,listener)=>{if(name==='storage')changed=listener;},removeEventListener:()=>removed=true};
  try{
    const store=new DisplayAuthStore('frame-display',storage);
    changed({storageArea:storage,key:'frame-display',newValue:JSON.stringify({token:jwt('other-tab'),record:device})});
    assert.equal(store.isValid,true);assert.equal(writes,0);
    changed({storageArea:storage,key:'frame-display',newValue:null});assert.equal(store.token,'');
    changed({storageArea:storage,key:'frame-display',newValue:'bad JSON'});assert.equal(store.record,null);
    store.dispose();assert.equal(removed,true);
  }finally{if(previous===undefined)delete globalThis.window;else globalThis.window=previous;}
});
