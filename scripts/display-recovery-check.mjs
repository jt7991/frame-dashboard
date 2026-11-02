// Disposable local database and browser only; never reads production accounts or pairing.
import { chromium } from '@playwright/test';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import PocketBase from 'pocketbase';
import { initialLayout } from '../src/lib/layout.ts';

const prefix=resolve(tmpdir(),'frame-display-recovery-'),dir=await mkdtemp(prefix);
assert.ok(resolve(dir).startsWith(prefix),'Temporary data must stay inside the test prefix');
const binary=resolve('.tools/pocketbase'),origin='http://127.0.0.1:18093';
const output=resolve('.impeccable/review/display-recovery');await mkdir(output,{recursive:true});
const options=['--dir='+dir,'--migrationsDir='+resolve('pb_migrations'),'--hooksDir='+resolve('pb_hooks')];
const password=randomBytes(24).toString('hex');
assert.equal(spawnSync(binary,['superuser','create','admin@example.test',password,...options],{encoding:'utf8',windowsHide:true}).status,0);
const server=spawn(binary,['serve','--http=127.0.0.1:18093','--publicDir='+resolve('dist'),'--hooksWatch=false',...options],{stdio:'ignore',windowsHide:true});
let browser;
try {
 for(let i=0;i<100;i++){try{if((await fetch(origin+'/api/health')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 const api=new PocketBase(origin);await api.collection('_superusers').authWithPassword('admin@example.test',password);
 const owner=await api.collection('users').create({email:'owner@example.test',password,passwordConfirm:password});
 const editor=new PocketBase(origin);await editor.collection('users').authWithPassword(owner.email,password);
 const layout=initialLayout();layout.theme.holiday='none';layout.theme.effects={level:'off'};
 // A real 150-photo publication used to exceed PocketBase's OR-expression limit.
 const photoIds=[];
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQAQMAAAAlPW0iAAAAA1BMVEUsfoYjSvAzAAAADElEQVQI12NgIA0AAAAwAAHHqoWOAAAAAElFTkSuQmCC','base64');
 for(let offset=0;offset<150;offset+=10){
  const uploaded=await Promise.all(Array.from({length:10},async()=>{
   const body=new FormData();body.set('owner',owner.id);body.set('image',new Blob([png],{type:'image/png'}),'photo.png');
   return (await editor.collection('photos').create(body,{requestKey:null})).id;
  }));photoIds.push(...uploaded);
 }
 layout.widgets.find(widget=>widget.type==='photos').settings.photoIds=photoIds;
 const surface=await editor.collection('dashboards').create({owner:owner.id,title:'Recovery fixture',draft:layout});
 await editor.send('/api/frame/publish/'+surface.id,{method:'POST'});
 const pairing=await editor.send('/api/frame/devices/'+surface.id,{method:'POST'});
 browser=await chromium.launch({headless:true,channel:process.env.PLAYWRIGHT_CHANNEL||undefined});
 const context=await browser.newContext({viewport:{width:1280,height:720}});
 await context.addInitScript(()=>{
  const original=Storage.prototype.setItem;
  Storage.prototype.setItem=function(key,value){
   if(key==='frame-display' && window.blockAuthPersistence)throw new DOMException('Test: auth storage is full','QuotaExceededError');
   if(key.startsWith('frame-layout-'))throw new DOMException('Test: local cache is full','QuotaExceededError');
   return original.call(this,key,value);
  };
 });
 const page=await context.newPage(),errors=[],photoQueries=[];
 await page.route('**/api/collections/photos/records*',route=>{photoQueries.push(new URL(route.request().url()));return route.continue();});page.on('pageerror',e=>errors.push(e.message));
 const now=Date.now();await page.clock.install({time:new Date(now)});await page.clock.pauseAt(new Date(now+1000));
 await page.goto(origin+'/display#'+new URLSearchParams({email:pairing.email,password:pairing.password}));
 await page.getByRole('main',{name:'Published dashboard'}).waitFor();
 await page.evaluate(()=>document.fonts.ready);
 assert.equal(await page.locator('.connection').count(),0,'a successful refresh must stay online when only the backup cache is full');

 assert.ok(photoQueries.length>=2,'large photo selections load in bounded pages');
 assert.equal(photoQueries.some(url=>url.searchParams.has('filter')),false,'photo lookup relies on device authorization instead of a long OR filter');
 const refreshedFiles=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/files/token' && response.status()===200);
 await page.evaluate(()=>{window.blockAuthPersistence=true;window.dispatchEvent(new Event('online'));});
 await refreshedFiles;
 assert.equal(await page.locator('.connection').count(),0,'full auth storage must not turn a successful server refresh into Offline');
 await page.evaluate(()=>window.blockAuthPersistence=false);
 let photoFailure=true;
 await page.route('**/api/collections/photos/records*',route=>photoFailure?route.fulfill({status:400,contentType:'application/json',body:'{"status":400,"message":"Photo query rejected"}'}):route.continue());
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await page.locator('.connection').getByText('Loading photos failed (HTTP 400)',{exact:false}).waitFor();
 assert.equal(await page.getByRole('main',{name:'Published dashboard'}).count(),1,'photo sync failure keeps the last complete display');
 await page.setViewportSize({width:390,height:844});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'specific sync errors fit on mobile');
 await page.screenshot({path:output+'/photo-sync-mobile.png'});
 await page.setViewportSize({width:1280,height:720});
 photoFailure=false;await page.clock.runFor(10001);await page.locator('.connection').waitFor({state:'hidden'});
 await page.unroute('**/api/collections/photos/records*');

 await context.setOffline(true);await page.clock.runFor(60000);
 await page.locator('.connection').waitFor();
 assert.equal(await page.getByRole('main',{name:'Published dashboard'}).count(),1,'network failures retain the useful layout');
 await page.screenshot({path:output+'/offline-desktop.png'});
 await page.setViewportSize({width:390,height:844});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'retry banner fits on mobile');
 await page.screenshot({path:output+'/offline-mobile.png'});
 await page.setViewportSize({width:1280,height:720});
 await context.setOffline(false);
 await page.locator('.connection').waitFor({state:'hidden'});

 // Simulate a connection that stalls instead of returning an HTTP error.
 await page.evaluate(()=>{
  const original=window.fetch;window.hangAuth=true;window.authAttempts=0;
  window.fetch=(input,init)=>{
   if(String(input).includes('/collections/devices/auth-refresh')){
    window.authAttempts++;
    if(window.hangAuth)return new Promise((resolve,reject)=>{
     // Model a WebView/network adapter that never settles, even after abort.
     window.finishStalledAuth=()=>resolve(new Response('{"status":401,"message":"Late stale response"}',{status:401,headers:{'Content-Type':'application/json'}}));
    });
   }
   return original.call(window,input,init);
  };
  window.dispatchEvent(new Event('online'));
 });
 await page.waitForFunction(()=>window.authAttempts>0);
 await page.clock.runFor(15001);await page.locator('.connection').waitFor();
 await page.evaluate(()=>window.hangAuth=false);
 await page.getByRole('button',{name:'Retry now',exact:true}).click();
 await page.locator('.connection').waitFor({state:'hidden'});
 await page.evaluate(()=>window.finishStalledAuth());
 assert.equal(await page.getByRole('main',{name:'Published dashboard'}).count(),1,'a late failed refresh cannot revoke a recovered display');
 assert.ok(await page.evaluate(()=>window.authAttempts)>=2,'a timeout releases the refresh lock so another attempt can succeed');

 // A real server failure retries automatically without a reboot or network event.
 let fail=true;
 await page.route('**/api/collections/devices/auth-refresh',route=>fail?route.fulfill({status:503,contentType:'application/json',body:'{"code":503,"message":"Test outage"}'}):route.continue());
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));await page.locator('.connection').waitFor();
 fail=false;await page.clock.runFor(10001);await page.locator('.connection').waitFor({state:'hidden'});
 await page.unroute('**/api/collections/devices/auth-refresh');
 // Permanent authorization failures still clear the display and require re-pairing.
 await page.route('**/api/collections/devices/auth-refresh',route=>route.fulfill({status:401,contentType:'application/json',body:'{"code":401,"message":"Test revoked device"}'}));
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await page.getByText('Display access expired or was revoked. Create a new display link in the editor.').waitFor();
 assert.equal(await page.getByRole('main',{name:'Published dashboard'}).count(),0);
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('frame-display')||'{}').token||''),'');
 assert.deepEqual(errors,[]);
 console.log('Display recovery passed: 150 published photos paginate without long filters; full auth and layout storage stay online; specific sync failure details recover; network return, stalled requests, manual/automatic retry and mobile banner recover correctly; revoked credentials still clear the display.');
} finally {
 await browser?.close();
 const closed=new Promise(resolve=>server.once('close',resolve));server.kill();await closed;
 assert.ok(resolve(dir).startsWith(prefix));await rm(dir,{recursive:true,force:true});
}
