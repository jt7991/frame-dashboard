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
const binary=resolve('.tools/pocketbase'),origin=`http://127.0.0.1:${process.env.RECOVERY_TEST_PORT||18093}`;
const output=resolve('.impeccable/review/display-recovery');await mkdir(output,{recursive:true});
const options=['--dir='+dir,'--migrationsDir='+resolve('pb_migrations'),'--hooksDir='+resolve('pb_hooks')];
const password=randomBytes(24).toString('hex');
assert.equal(spawnSync(binary,['superuser','create','admin@example.test',password,...options],{encoding:'utf8',windowsHide:true}).status,0);
const server=spawn(binary,['serve','--http='+new URL(origin).host,'--publicDir='+resolve('dist'),'--hooksWatch=false',...options],{stdio:'ignore',windowsHide:true});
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
   if(key==='frame-display')window.authSaves=(window.authSaves||0)+1;
   if(key==='frame-display' && window.blockAuthPersistence)throw new DOMException('Test: auth storage is full','QuotaExceededError');
   if(key.startsWith('frame-layout-'))throw new DOMException('Test: local cache is full','QuotaExceededError');
   return original.call(this,key,value);
  };
 });
 const page=await context.newPage(),errors=[];
 const requests={snapshots:0,authRefresh:0,photoLists:0,fileTokens:0};
 page.on('pageerror',error=>errors.push(error.message));
 page.on('request',request=>{
  const path=new URL(request.url()).pathname;
  if(path==='/api/frame/display')requests.snapshots++;
  if(path.endsWith('/devices/auth-refresh'))requests.authRefresh++;
  if(path==='/api/collections/photos/records')requests.photoLists++;
  if(path==='/api/files/token')requests.fileTokens++;
 });
 // Reproduce the failing access-check service: healthy display sync must not use it.
 await page.route('**/api/collections/devices/auth-refresh',route=>route.fulfill({status:503,contentType:'application/json',body:'{"status":503,"message":"Auth refresh unavailable"}'}));
 const now=Date.now();await page.clock.install({time:new Date(now)});await page.clock.pauseAt(new Date(now+1000));
 await page.goto(origin+'/display#'+new URLSearchParams({email:pairing.email,password:pairing.password}));
 await page.getByRole('main',{name:'Published dashboard'}).waitFor();
 await page.waitForFunction(()=>document.querySelector('.photo-mat img')?.naturalWidth>0);
 assert.equal(await page.locator('.connection').count(),0,'initial sync succeeds with full cache and broken auth-refresh');
 assert.equal(requests.snapshots,1,'one request provides layout, all 150 photos and access tokens');
 for(let minute=0;minute<30;minute++){
  const before=await page.evaluate(()=>window.authSaves||0);
  const refreshed=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/frame/display' && response.status()===200);
  await page.clock.runFor(60001);await refreshed;
  await page.waitForFunction(count=>(window.authSaves||0)>count,before);
  assert.equal(await page.locator('.connection').count(),0,'periodic sync stays online at simulated minute '+(minute+1));
 }
 assert.deepEqual({authRefresh:requests.authRefresh,photoLists:requests.photoLists,fileTokens:requests.fileTokens},{authRefresh:0,photoLists:0,fileTokens:0});
 const beforeQuotaRefresh=await page.evaluate(()=>window.authSaves||0);
 const refreshed=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/frame/display' && response.status()===200);
 await page.evaluate(()=>{window.blockAuthPersistence=true;window.dispatchEvent(new Event('online'));});
 await refreshed;await page.waitForFunction(count=>(window.authSaves||0)>count,beforeQuotaRefresh);
 assert.equal(await page.locator('.connection').count(),0,'full auth storage does not interrupt the successful sync');
 await page.evaluate(()=>window.blockAuthPersistence=false);

 // Photo-only failures must not erase the last decoded slide or require a new
 // publication/token before the same photo can recover.
 const goodPhoto=await page.locator('.photo-mat img').first().getAttribute('src');
 let failPhotoFiles=true;
 await page.route('**/api/files/**',route=>failPhotoFiles
  ?route.fulfill({status:503,contentType:'application/json',body:'{"message":"Temporary photo outage"}'})
  :route.continue());
 const rejectedPhoto=page.waitForResponse(response=>new URL(response.url()).pathname.startsWith('/api/files/') && response.status()===503);
 await page.clock.runFor(16001);await rejectedPhoto;
 assert.equal(await page.locator('.photo-mat img').first().getAttribute('src'),goodPhoto,'a failed next slide retains the painted photo');
 await page.screenshot({path:output+'/photo-outage.png'});
 failPhotoFiles=false;
 const recoveredPhoto=page.waitForResponse(response=>new URL(response.url()).pathname.startsWith('/api/files/') && response.status()===200);
 await page.clock.runFor(10001);await recoveredPhoto;
 await page.waitForFunction(previous=>document.querySelector('.photo-mat img')?.getAttribute('src')!==previous,goodPhoto);
 await page.unroute('**/api/files/**');

 await context.setOffline(true);await page.clock.runFor(70001);
 await page.locator('.connection').getByText('Offline',{exact:false}).waitFor();
 assert.equal(await page.getByRole('main',{name:'Published dashboard'}).count(),1,'network failures retain the useful layout');
 await page.screenshot({path:output+'/offline-desktop.png'});
 await page.setViewportSize({width:390,height:844});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'retry banner fits on mobile');
 await page.screenshot({path:output+'/offline-mobile.png'});
 await page.setViewportSize({width:1280,height:720});
 await context.setOffline(false);await page.locator('.connection').waitFor({state:'hidden'});

 // Native snapshot cancellation must release a stalled request before retry.
 await page.evaluate(()=>{
  const prototype=XMLHttpRequest.prototype,open=prototype.open,send=prototype.send,abort=prototype.abort;
  window.hangSync=true;window.syncAttempts=0;window.syncAborts=0;
  prototype.open=function(method,url,...rest){this.frameSync=String(url).includes('/api/frame/display');return open.call(this,method,url,...rest);};
  prototype.abort=function(){if(this.frameSync)window.syncAborts++;return abort.call(this);};
  prototype.send=function(...args){
   if(this.frameSync){
    window.syncAttempts++;
    if(window.hangSync){
     const late=this.onload;
     window.finishStalledSync=()=>{Object.defineProperty(this,'status',{value:401});late?.call(this,new Event('load'));};
     return;
    }
   }
   return send.apply(this,args);
  };
  window.dispatchEvent(new Event('online'));
 });
 await page.waitForFunction(()=>window.syncAttempts>0);
 await page.clock.runFor(15001);await page.locator('.connection').getByText('Updating display timed out',{exact:false}).waitFor();
 assert.equal(await page.evaluate(()=>window.syncAborts),1,'the timed-out native request is actually aborted');
 assert.equal(await page.getByRole('button',{name:'Retry now',exact:true}).isEnabled(),true);
 await page.evaluate(()=>window.hangSync=false);
 await page.getByRole('button',{name:'Retry now',exact:true}).click();await page.locator('.connection').waitFor({state:'hidden'});
 await page.evaluate(()=>window.finishStalledSync());
 assert.equal(await page.getByRole('main',{name:'Published dashboard'}).count(),1,'a late auth failure cannot revoke the recovered display');

 let fail=true;
 await page.route('**/api/frame/display*',route=>fail?route.fulfill({status:429,contentType:'application/json',body:'{"status":429,"message":"Test rate limit"}'}):route.continue());
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await page.locator('.connection').getByText('Updating display failed (HTTP 429)',{exact:false}).waitFor();
 fail=false;await page.clock.runFor(10001);await page.locator('.connection').waitFor({state:'hidden'});
 await page.unroute('**/api/frame/display*');
 // A stale deployment can fail before Display mounts. Recover that full-page
 // error only after the replacement app has passed release/asset validation.
 const crashed=await context.newPage();
 let missingModule=true,recoveryNavigations=0;
 crashed.on('request',request=>{if(request.isNavigationRequest() && request.frame()===crashed.mainFrame())recoveryNavigations++;});
 await crashed.route(/\/_app\/immutable\/nodes\/3\.[^/]+\.js$/,route=>missingModule
  ?route.fulfill({status:404,contentType:'application/json',body:'{"message":"Missing app file"}'})
  :route.continue());
 const crashTime=Date.now();await crashed.clock.install({time:new Date(crashTime)});await crashed.clock.pauseAt(new Date(crashTime+1000));
 await crashed.goto(origin+'/display');
 await crashed.locator('.route-error').waitFor();
 assert.match(await crashed.locator('.reference').innerText(),/APP-FILE/);
 assert.equal(await crashed.getByRole('link',{name:'Open editor'}).count(),0,'the frame error page remains a kiosk');
 await crashed.screenshot({path:output+'/page-error.png'});
 // The missing file remains unavailable: validation must not reload the page.
 const firstManifest=crashed.waitForResponse(response=>new URL(response.url()).pathname==='/version.json');
 await crashed.clock.runFor(15001);await firstManifest;
 const failedValidation=crashed.waitForResponse(response=>new URL(response.url()).pathname.startsWith('/_app/immutable/nodes/3.') && response.status()===404);
 await crashed.clock.runFor(5001);await failedValidation;
 assert.equal(recoveryNavigations,1,'unhealthy app files do not cause a reload');
 missingModule=false;
 const healthyManifest=crashed.waitForResponse(response=>new URL(response.url()).pathname==='/version.json');
 await crashed.evaluate(()=>window.dispatchEvent(new Event('online')));await healthyManifest;
 await crashed.clock.runFor(5001);
 await crashed.waitForURL(url=>url.searchParams.has('release'));
 await crashed.getByRole('main',{name:'Published dashboard'}).waitFor();
 assert.equal(recoveryNavigations,2,'a healthy app recovers with one navigation');
 assert.ok(await crashed.evaluate(()=>JSON.parse(localStorage.getItem('frame-display')||'{}').token),'page recovery preserves pairing');
 missingModule=true;await crashed.goto(origin+'/display?repeat=1');
 await crashed.locator('.route-error').waitFor();missingModule=false;
 const repeatManifest=crashed.waitForResponse(response=>new URL(response.url()).pathname==='/version.json');
 await crashed.clock.runFor(15001);await repeatManifest;await crashed.clock.runFor(5001);
 await crashed.getByRole('status').getByText('Automatic recovery was already attempted.',{exact:false}).waitFor();
 assert.equal(recoveryNavigations,3,'a persistent error cannot create an automatic reload loop');
 await crashed.close();
 // A real device revocation is still enforced on the very next read.
 await editor.collection('devices').delete(pairing.id);
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await page.getByText('Display access expired or was revoked. Create a new display link in the editor.').waitFor();
 assert.equal(await page.getByRole('main',{name:'Published dashboard'}).count(),0);
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('frame-display')||'{}').token||''),'');
 assert.equal(requests.authRefresh,0,'no access-check renewal calls are made during recovery either');
 assert.deepEqual(errors,[]);
 console.log('Display recovery passed: 30 simulated minutes and 150 protected photos use one snapshot per sync with auth-refresh unavailable; quota errors, stalled responses, retry, network return and rate limits recover; missing app files wait for healthy validation then recover without losing pairing or looping; real device revocation clears the screen.');

} catch(error){
 if(browser)for(const context of browser.contexts())for(const page of context.pages())console.error({displayStatus:await page.locator('.waiting,.connection').allInnerTexts()});
 throw error;
} finally {
 await browser?.close();
 const closed=new Promise(resolve=>server.once('close',resolve));server.kill();await closed;
 assert.ok(resolve(dir).startsWith(prefix));await rm(dir,{recursive:true,force:true});
}
