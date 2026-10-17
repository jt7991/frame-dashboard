import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import config from '../vite.config.ts';
import { validRelease, releaseMatchesHtml, watchDeployments, reloadForRelease } from '../src/lib/deployment-updates.ts';
const release = {id:'new-release',assets:['/assets/app-abc.js','/assets/app-def.css']};
const kitRelease = {id:'kit-release',assets:['/_app/immutable/entry/start.abc.js','/_app/immutable/chunks/app.def.js','/_app/immutable/nodes/0.ghi.js','/_app/immutable/assets/0.jkl.css']};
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
function healthy(url) { return releaseResponse(url, release); }
function releaseResponse(url, currentRelease) {
  if(url.startsWith('/version.json'))return Promise.resolve(Response.json(currentRelease));
  if(url.startsWith('/?'))return Promise.resolve(new Response(`<html><meta name="frame-build" content="${currentRelease.id}"></html>`));
  if(url==='/api/health')return Promise.resolve(Response.json({code:200}));
  return Promise.resolve(new Response('/* asset */',{headers:{'content-type':url.endsWith('.css')?'text/css':'application/javascript'}}));
}
test('release manifest accepts only bounded same-origin build assets',()=>{
  assert.equal(validRelease(release),true);
  assert.equal(validRelease(kitRelease),true);
  for(const bad of [null,{}, {...release,id:'"><script>'},{...release,assets:[]},{...release,assets:['https://bad.example/a.js']},{...release,assets:['/assets/../private.js']},{...release,assets:['/api/secret.js']}])assert.equal(validRelease(bad),false);
  assert.equal(releaseMatchesHtml(release.id,`<meta name="frame-build" content="${release.id}">`),true);
  assert.equal(releaseMatchesHtml(release.id,'<html>old</html>'),false);
});
test('nested immutable asset validation rejects traversal, escapes and other origins',()=>{
  for(const asset of [
    '/_app/immutable/../server/index.js', '/_app/immutable/chunks/../../private.js',
    '/_app/immutable/./entry/start.js', '/_app/immutable/chunks/%2e%2e/private.js',
    '/_app/immutable/chunks/%252e%252e/private.js', '/_app/immutable/chunks/app%2fsecret.js',
    '/_app/immutable/chunks\\private.js', '/_app/immutable//start.js',
    '//evil.example/_app/immutable/start.js', '/_app/immutable/chunks/app.js?redirect=evil',
    '/_app/immutable/chunks/app.js#hash', '/_app/immutable/chunks/app.js\n',
    '/_app/server/index.js', '/_app/version.json', '/assets/nested/app.js',
    '/_app/immutable/assets/photo.png', '/_app/immutable/' + 'a'.repeat(1024) + '.js',
  ])assert.equal(validRelease({...kitRelease,assets:[asset]}),false,asset);
  assert.equal(validRelease({...kitRelease,assets:Array(101).fill(kitRelease.assets[0])}),false);
});
test('optional clientAssets are bounded immutable client paths',()=>{
  assert.equal(validRelease({...release,clientAssets:kitRelease.assets}),true);
  for(const clientAssets of [undefined,null,{},[],Array(101).fill(kitRelease.assets[0]),
    ['/assets/app.js'],['https://evil.example/app.js'],['/_app/immutable/../private.js'],
    ['/_app/immutable/%2e%2e/private.js'],['/_app/immutable/chunks/app.js\n'],
    ['/_app/immutable/chunks/app.js?query'],['/_app/immutable/chunks/app.js#hash'],
    ['/_app/immutable/chunks\\app.js'],['/_app/immutable//app.js'],
    ['/_app/immutable/chunks/'+'a'.repeat(1024)+'.js']]) {
    assert.equal(validRelease({...release,clientAssets}),false,JSON.stringify(clientAssets));
  }
});
test('Kit release manifest contains only client JS/CSS and shares the fallback build ID',async()=>{
  const plugins = (await Promise.all(config.plugins)).flat();
  const plugin = plugins.find(plugin=>plugin.name==='frame-release');
  const kit = plugins.find(plugin=>plugin.name==='vite-plugin-sveltekit-setup');
  const emitted=[];
  const bundle={
    '_app/immutable/entry/start.abc.js':{type:'chunk',code:'import "../chunks/app.def.js";'},
    '_app/immutable/chunks/app.def.js':{type:'chunk',code:'export const app = "ready";'},
    '_app/immutable/chunks/generated.xyz.js':{type:'asset',source:'export const generated = true;'},
    '_app/immutable/assets/app.ghi.css':{type:'asset',source:new TextEncoder().encode('body { color: red; }')},
    '_app/immutable/assets/theme.jkl.css':{type:'asset',source:':root { color-scheme: dark; }'},
    '_app/immutable/chunks/app.def.js.map':{},
    '_app/immutable/assets/photo.jpg':{}, '.vite/manifest.json':{}, 'public.js':{},
  };
  plugin.generateBundle.call({environment:{config:{consumer:'server'}},emitFile:asset=>emitted.push(asset)}, {}, bundle);
  assert.equal(emitted.length,0);
  plugin.generateBundle.call({environment:{config:{consumer:'client'}},emitFile:asset=>emitted.push(asset)}, {}, bundle);
  assert.equal(emitted.length,6);
  const manifest=JSON.parse(emitted.find(asset=>asset.fileName==='version.json').source);
  assert.equal(manifest.id,JSON.parse(config.define.__FRAME_BUILD_ID__));
  assert.equal(manifest.id,kit.api.options.version.name);
  assert.equal(kit.api.options.version.pollInterval,0);
  assert.deepEqual(manifest.clientAssets,['/_app/immutable/assets/app.ghi.css','/_app/immutable/assets/theme.jkl.css','/_app/immutable/chunks/app.def.js','/_app/immutable/chunks/generated.xyz.js','/_app/immutable/entry/start.abc.js']);
  assert.equal(validRelease(manifest),true);
  const oldValidRelease=value=>value&&typeof value==='object'&&
    typeof value.id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(value.id)&&
    Array.isArray(value.assets)&&value.assets.length>0&&value.assets.length<=100&&
    value.assets.every(path=>typeof path==='string'&&/^\/assets\/[a-zA-Z0-9_.-]+\.(js|css)$/.test(path));
  assert.equal(oldValidRelease(manifest),true);
  assert.equal(new Set(manifest.assets).size,manifest.clientAssets.length);
  for(const [index,path] of manifest.clientAssets.entries()) {
    const original=bundle[path.slice(1)], alias=emitted.find(asset=>'/'+asset.fileName===manifest.assets[index]);
    assert.ok(alias);
    assert.equal(manifest.assets[index],`/assets/frame-${manifest.id}-${index}.${path.endsWith('.css')?'css':'js'}`);
    const bytes=value=>typeof value==='string'?Buffer.from(value):Buffer.from(value);
    assert.deepEqual(bytes(alias.source),bytes(original.type==='chunk'?original.code:original.source));
  }
  const template=await readFile(new URL('../src/app.html',import.meta.url),'utf8');
  assert.equal(releaseMatchesHtml(manifest.id,template.replaceAll('%sveltekit.version%',manifest.id)),true);
});
test('manifest generation refuses empty or oversized client output without emitting aliases',async()=>{
  const plugin=(await Promise.all(config.plugins)).flat().find(plugin=>plugin.name==='frame-release');
  for(const count of [0,101]) {
    const bundle=Object.fromEntries(Array.from({length:count},(_,i)=>[`_app/immutable/chunks/${i}.js`,{type:'chunk',code:'export {};'}]));
    const emitted=[];
    assert.throws(()=>plugin.generateBundle.call({environment:{config:{consumer:'client'}},emitFile:asset=>emitted.push(asset)},{},bundle),/between 1 and 100/);
    assert.deepEqual(emitted,[]);
  }
});
test('stable deployment checks HTML, backend and all assets before offering one update',async t=>{
  const calls=[],ready=[];const env=environment(t,url=>{calls.push(url);return healthy(url);});
  const stop=watchDeployments('old-release',r=>ready.push(r.id));env.dispose(stop);
  t.mock.timers.tick(15000);await flush();assert.deepEqual(ready,[]);
  t.mock.timers.tick(5000);await flush();assert.deepEqual(ready,['new-release']);
  assert.ok(calls.includes('/api/health'));for(const asset of release.assets)assert.ok(calls.includes(asset));
  t.mock.timers.tick(60000);await flush();assert.equal(ready.length,1);
});
test('Kit deployment fetches every nested client chunk before offering an update',async t=>{
  const calls=[],ready=[];
  const env=environment(t,url=>{calls.push(url);return releaseResponse(url,kitRelease);});
  env.dispose(watchDeployments('old-release',r=>ready.push(r.id)));
  t.mock.timers.tick(15000);await flush();t.mock.timers.tick(5000);await flush();
  assert.deepEqual(ready,[kitRelease.id]);
  for(const asset of kitRelease.assets)assert.ok(calls.includes(asset));
});
test('migration deployment checks compatibility aliases and all actual Kit chunks',async t=>{
  const migration={...release,clientAssets:kitRelease.assets},calls=[],ready=[];
  const env=environment(t,url=>{calls.push(url);return releaseResponse(url,migration);});
  env.dispose(watchDeployments('old-release',r=>ready.push(r.id)));
  t.mock.timers.tick(15000);await flush();t.mock.timers.tick(5000);await flush();
  assert.deepEqual(ready,[migration.id]);
  for(const asset of [...migration.assets,...migration.clientAssets])assert.ok(calls.includes(asset),asset);
  assert.ok(calls.includes('/api/health'));
});
for(const missing of [release.assets[0],kitRelease.assets[0]])test(`migration retains the display when ${missing} is unavailable`,async t=>{
  const migration={...release,clientAssets:kitRelease.assets},ready=[];
  const env=environment(t,url=>url===missing
    ? Promise.resolve(new Response('missing',{status:404}))
    : releaseResponse(url,migration));
  env.dispose(watchDeployments('old-release',r=>ready.push(r)));
  t.mock.timers.tick(15000);await flush();t.mock.timers.tick(5000);await flush();
  assert.deepEqual(ready,[]);
});
test('a missing nested Kit chunk retains the running display',async t=>{
  const ready=[];
  const env=environment(t,url=>url===kitRelease.assets[1]
    ? Promise.resolve(new Response('<html>SPA fallback</html>',{headers:{'content-type':'text/html'}}))
    : releaseResponse(url,kitRelease));
  env.dispose(watchDeployments('old-release',r=>ready.push(r)));
  t.mock.timers.tick(15000);await flush();t.mock.timers.tick(5000);await flush();
  assert.deepEqual(ready,[]);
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
