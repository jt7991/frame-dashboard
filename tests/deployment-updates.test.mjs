import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validRelease, releaseMatchesHtml, watchDeployments, reloadForRelease } from '../src/lib/deployment-updates.ts';
const release = {id:'new-release',assets:['/assets/app-abc.js','/assets/app-def.css']};
const flush = async()=>{for(let i=0;i<15;i++)await new Promise(setImmediate);};
function environment(t, fetcher) {
  const values = new Map(), navigations = [], doc = new EventTarget(), win = new EventTarget(), cleanup=[];
  t.after(()=>cleanup.forEach(fn=>fn()));
  doc.hidden=false;
  const globals={document:doc,window:win,navigator:{onLine:true},fetch:fetcher,
    sessionStorage:{getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)},
    location:{href:'https://frame.jakey.fyi/display?existing=kept',replace:url=>navigations.push(url)}};
  for(const [key,value] of Object.entries(globals)){
    const previous=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
    t.after(()=>{if(previous)Object.defineProperty(globalThis,key,previous);else delete globalThis[key];});
  }
  t.mock.timers.enable({apis:['setTimeout']});
  return {doc,win,values,navigations,dispose:fn=>cleanup.push(fn)};
}
function healthy(url) {
  if(url.startsWith('/version.json'))return Promise.resolve(Response.json(release));
  if(url.startsWith('/?'))return Promise.resolve(new Response(`<html><meta name="frame-build" content="${release.id}"></html>`));
  if(url==='/api/health')return Promise.resolve(Response.json({code:200}));
  return Promise.resolve(new Response('/* asset */',{headers:{'content-type':url.endsWith('.css')?'text/css':'application/javascript'}}));
}
test('release manifest accepts only bounded same-origin build assets',()=>{
  assert.equal(validRelease(release),true);
  for(const bad of [null,{}, {...release,id:'"><script>'},{...release,assets:[]},{...release,assets:['https://bad.example/a.js']},{...release,assets:['/assets/../private.js']},{...release,assets:['/api/secret.js']}])assert.equal(validRelease(bad),false);
  assert.equal(releaseMatchesHtml(release.id,`<meta name="frame-build" content="${release.id}">`),true);
  assert.equal(releaseMatchesHtml(release.id,'<html>old</html>'),false);
});
test('stable deployment checks HTML, backend and all assets before offering one update',async t=>{
  const calls=[],ready=[];const env=environment(t,url=>{calls.push(url);return healthy(url);});
  const stop=watchDeployments('old-release',r=>ready.push(r.id));env.dispose(stop);
  t.mock.timers.tick(15000);await flush();assert.deepEqual(ready,[]);
  t.mock.timers.tick(5000);await flush();assert.deepEqual(ready,['new-release']);
  assert.ok(calls.includes('/api/health'));for(const asset of release.assets)assert.ok(calls.includes(asset));
  t.mock.timers.tick(60000);await flush();assert.equal(ready.length,1);
});
for(const failure of ['offline','mixed-html','missing-asset','bad-backend','deployment-changed'])test(`${failure} retains the running display`,async t=>{
  const ready=[];let manifests=0;
  const env=environment(t,url=>{
    if(failure==='offline')return Promise.reject(new Error('Offline'));
    if(failure==='mixed-html'&&url.startsWith('/?'))return Promise.resolve(new Response('<html>Old release</html>'));
    if(failure==='missing-asset'&&url.startsWith('/assets/'))return Promise.resolve(new Response('<html>SPA fallback</html>',{headers:{'content-type':'text/html'}}));
    if(failure==='bad-backend'&&url==='/api/health')return Promise.resolve(new Response('Unavailable',{status:503}));
    if(url.startsWith('/version.json')&&++manifests>2&&failure==='deployment-changed')return Promise.resolve(Response.json({...release,id:'another-release'}));
    return healthy(url);
  });
  const stop=watchDeployments('old-release',r=>ready.push(r));env.dispose(stop);
  t.mock.timers.tick(15000);await flush();t.mock.timers.tick(5000);await flush();assert.deepEqual(ready,[]);
});
test('a pairing-in-progress can defer reload until the display is ready',async t=>{
  const env=environment(t,healthy);let attempts=0,paired=false;
  env.dispose(watchDeployments('old-release',()=>{attempts++;return paired;}));
  t.mock.timers.tick(15000);await flush();t.mock.timers.tick(5000);await flush();assert.equal(attempts,1);
  paired=true;t.mock.timers.tick(60000);await flush();assert.equal(attempts,2);
  t.mock.timers.tick(60000);await flush();assert.equal(attempts,2);
});
test('teardown aborts an in-flight release request',async t=>{
  let aborted=false;
  const env=environment(t,(_url,options)=>new Promise((_resolve,reject)=>options.signal.addEventListener('abort',()=>{aborted=true;reject(new Error('Aborted'));})));
  const stop=watchDeployments('old-release',()=>assert.fail('disposed update'));env.dispose(stop);
  t.mock.timers.tick(15000);await flush();stop();await flush();assert.equal(aborted,true);
});
test('hidden document pauses checks; disposal cancels future work',async t=>{
  let requests=0;const env=environment(t,url=>{requests++;return healthy(url);});env.doc.hidden=true;
  const stop=watchDeployments('old-release',()=>assert.fail('must not update'));
  t.mock.timers.tick(15000);await flush();assert.equal(requests,0);
  stop();env.doc.hidden=false;env.doc.dispatchEvent(new Event('visibilitychange'));
  t.mock.timers.tick(60000);await flush();assert.equal(requests,0);
});
test('reload guard preserves route/query and never loops on a cached old app',t=>{
  const env=environment(t,healthy);
  assert.equal(reloadForRelease('old-release','new-release'),true);
  assert.equal(reloadForRelease('old-release','new-release'),false);
  assert.equal(env.navigations.length,1);
  const url=new URL(env.navigations[0]);assert.equal(url.pathname,'/display');assert.equal(url.searchParams.get('existing'),'kept');assert.equal(url.searchParams.get('release'),'new-release');
  assert.equal(reloadForRelease('new-release','rollback-release'),true);
});
test('unavailable session storage disables automatic reload rather than risking a loop',t=>{
  const env=environment(t,healthy);sessionStorage.setItem=()=>{throw new Error('Quota');};
  assert.equal(reloadForRelease('old','new'),false);assert.deepEqual(env.navigations,[]);
});
