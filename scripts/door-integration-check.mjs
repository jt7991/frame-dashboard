import { chromium } from '@playwright/test';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, rm, readFile, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import PocketBase from 'pocketbase';
import { initialLayout } from '../src/lib/layout.ts';

const dir=await mkdtemp(resolve(tmpdir(),'frame-door-test-'));
const output=resolve('.impeccable/review/door');
await mkdir(output,{recursive:true});
const origin='http://127.0.0.1:18092',binary=resolve('.tools/pocketbase');
const options=['--dir='+dir,'--migrationsDir='+resolve('pb_migrations'),'--hooksDir='+resolve('pb_hooks')];
const password=randomBytes(24).toString('hex');
const init=spawnSync(binary,['superuser','create','admin@example.test',password,...options],{encoding:'utf8'});
assert.equal(init.status,0,init.stderr);
const encode=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','testsrc2=size=640x360:rate=15','-t','30','-an','-c:v','libx264','-preset','ultrafast','-profile:v','baseline','-pix_fmt','yuv420p','-g','30','-sc_threshold','0','-f','hls','-hls_time','2','-hls_list_size','0','-hls_segment_filename',resolve(dir,'segment-%03d.ts'),resolve(dir,'video.m3u8')],{encoding:'utf8'});
assert.equal(encode.status,0,'FFmpeg is required: '+encode.stderr);
const server=spawn(binary,['serve','--http=127.0.0.1:18092','--publicDir='+resolve('dist'),'--hooksWatch=false',...options],{stdio:'ignore'});
let browser,uploading,closing=false;
const playlists=[];
try {
  for(let attempt=0;attempt<100;attempt++){
    try{if((await fetch(origin+'/api/health')).ok)break;}catch{}
    await new Promise(done=>setTimeout(done,100));
  }
  const admin=new PocketBase(origin);
  await admin.collection('_superusers').authWithPassword('admin@example.test',password);
  const user=await admin.collection('users').create({email:'owner@example.test',password,passwordConfirm:password});
  const api=new PocketBase(origin);
  await api.collection('users').authWithPassword(user.email,password);
  const surface=await api.collection('dashboards').create({owner:user.id,title:'Synthetic door-video test',draft:initialLayout()});
  await api.send('/api/frame/publish/'+surface.id,{method:'POST'});
  const pairing=await api.send('/api/frame/devices/'+surface.id,{method:'POST'});
  const credentials=await api.send('/api/frame/door-bridges/'+surface.id,{method:'POST'});
  const relay=new PocketBase(origin);
  await relay.collection('door_bridges').authWithPassword(credentials.email,credentials.password);
  const pairedURL=origin+'/display#'+new URLSearchParams({email:pairing.email,password:pairing.password});
  if(process.argv.includes('--serve')){
    await mkdir('.local',{recursive:true});
    await writeFile('.local/door-browser.json',JSON.stringify({origin,pairedURL,editorToken:api.authStore.token,editorRecord:user,relayToken:relay.authStore.token}),{mode:0o600});
    console.log('Disposable preview ready at '+origin+'; private fixture in .local/door-browser.json.');
    await new Promise(done=>{process.once('SIGTERM',done);process.once('SIGINT',done);});
  } else {
    browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
    const context=await browser.newContext({viewport:{width:1920,height:1080}});
    const page=await context.newPage(),errors=[];
    await page.addInitScript(()=>{
      window.doorPresentedVideos=new WeakSet();window.doorStartupViolations=[];
      const requestFrame=HTMLVideoElement.prototype.requestVideoFrameCallback;
      HTMLVideoElement.prototype.requestVideoFrameCallback=function(callback){
        return requestFrame.call(this,(time,metadata)=>{
          if(!this.paused&&this.readyState>=2&&this.videoWidth&&metadata.presentedFrames>0)window.doorPresentedVideos.add(this);
          callback(time,metadata);
        });
      };
      new MutationObserver(()=>{
        const video=document.querySelector('.camera video');
        if(video&&!window.doorPresentedVideos.has(video)&&(video.controls||document.querySelector('.door-alert.ready')))window.doorStartupViolations.push('Camera revealed before a presented frame');
      }).observe(document,{subtree:true,attributes:true,attributeFilter:['controls','class']});
    });
    page.on('pageerror',error=>errors.push(error.message));
    page.on('response',async response=>{
      if(new URL(response.url()).pathname.endsWith('/playlist'))playlists.push({status:response.status(),body:await response.text().catch(()=>'<unreadable>')});
    });
    await page.goto(pairedURL);
    await page.getByRole('main',{name:'Published dashboard'}).waitFor();
    assert.equal(await page.locator('video').count(),0);
    const assertDashboardLoading=async target=>{
      const state=await target.locator('.camera video').evaluate(video=>({
        opacity:getComputedStyle(video).opacity,controls:video.controls,hidden:video.getAttribute('aria-hidden'),tabIndex:video.tabIndex,
        ready:document.querySelector('.door-alert').classList.contains('ready'),background:getComputedStyle(document.querySelector('.door-alert')).backgroundColor,
      }));
      assert.equal(state.opacity,'0');assert.equal(state.controls,false);assert.equal(state.hidden,'true');assert.equal(state.tabIndex,-1);
      assert.equal(state.ready,false);assert.equal(state.background,'rgba(0, 0, 0, 0)');
      await target.locator('.loading-indicator').waitFor();
      assert.equal(await target.getByRole('main',{name:'Published dashboard'}).isVisible(),true);
      assert.equal(await target.getByRole('button',{name:'Play doorbell video',exact:true}).count(),0,'slow loading is not an autoplay rejection');
    };
    const uploadVideo=async eventId=>{
      for(let sequence=0;sequence<15&&!closing;sequence++){
        const form=new FormData();form.set('sequence',String(sequence));form.set('duration','2');
        form.set('video',new Blob([await readFile(resolve(dir,`segment-${String(sequence).padStart(3,'0')}.ts`))],{type:'video/mp2t'}),'segment.ts');
        await relay.send('/api/frame/door-stream/'+eventId+'/segments',{method:'POST',body:form});
        await new Promise(done=>setTimeout(done,2000));
      }
    };
    let releaseStartup,firstSegment;
    const startupHeld=new Promise(done=>{releaseStartup=done;});
    const segmentRequested=new Promise(done=>{firstSegment=done;});
    const mediaURL=url=>url.pathname.startsWith('/api/files/')&&url.pathname.endsWith('.ts');
    const holdStartup=async route=>{firstSegment();await startupHeld;await route.continue();};
    await page.route(mediaURL,holdStartup);
    const live=await relay.send('/api/frame/door-events',{method:'POST',body:{eventId:'synthetic-live',kind:'ring',occurredAt:new Date().toISOString()}});
    await page.getByRole('region',{name:'Someone is at the door'}).waitFor();
    await assertDashboardLoading(page);
    await page.waitForTimeout(1200);await assertDashboardLoading(page);
    await page.screenshot({path:output+'/loading-desktop.png'});
    uploading=uploadVideo(live.id);
    await Promise.race([segmentRequested,new Promise((_,reject)=>setTimeout(()=>reject(new Error('No protected video segment requested')),15000))]);
    await page.waitForTimeout(1200);await assertDashboardLoading(page);
    await page.setViewportSize({width:390,height:844});
    await assertDashboardLoading(page);
    await page.screenshot({path:output+'/loading-mobile.png'});
    await page.setViewportSize({width:1920,height:1080});
    releaseStartup();
    await page.waitForFunction(()=>{const video=document.querySelector('video');return video&&video.currentTime>1&&!video.paused;},{},{timeout:20000});
    const before=await page.locator('video').evaluate(video=>video.currentTime);
    await page.waitForFunction(time=>document.querySelector('video').currentTime>time+1,before,{timeout:8000});
    await page.waitForFunction(()=>document.querySelector('.door-alert.ready')&&document.querySelector('video').controls);
    assert.equal(await page.locator('video').evaluate(video=>getComputedStyle(video).opacity),'1');
    assert.equal(await page.locator('.loading-indicator').count(),0);
    assert.deepEqual(await page.evaluate(()=>window.doorStartupViolations),[]);
    await page.unroute(mediaURL,holdStartup);
    await page.evaluate(()=>{window.doorVideo=document.querySelector('video');window.doorTime=window.doorVideo.currentTime;});
    await page.evaluate(async()=>{
      const auth=JSON.parse(localStorage.getItem('frame-display'));
      const response=await fetch('/api/collections/devices/auth-refresh',{method:'POST',headers:{Authorization:auth.token}});
      const refreshed=await response.json();
      const oldValue=localStorage.getItem('frame-display');
      const newValue=JSON.stringify({token:refreshed.token,record:refreshed.record});
      localStorage.setItem('frame-display',newValue);
      dispatchEvent(new StorageEvent('storage',{key:'frame-display',oldValue,newValue,storageArea:localStorage}));
    });
    await page.waitForFunction(()=>document.querySelector('video')===window.doorVideo&&window.doorVideo.currentTime>window.doorTime+1,{},{timeout:8000});
    let releaseBuffer;
    const bufferHeld=new Promise(done=>{releaseBuffer=done;});
    const holdBuffer=async route=>{await bufferHeld;await route.continue();};
    await page.route(mediaURL,holdBuffer);
    await page.waitForFunction(()=>{
      const video=document.querySelector('video');return video&&!video.paused&&!video.ended&&video.readyState<3&&document.querySelector('.loading-indicator');
    },{},{timeout:16000});
    const stalledTime=await page.locator('video').evaluate(video=>video.currentTime);
    assert.equal(await page.locator('video').evaluate(video=>video===window.doorVideo&&getComputedStyle(video).opacity==='1'&&video.controls),true,'buffering retains the same visible video and native controls');
    assert.equal(await page.locator('.door-alert.ready').count(),1);
    await page.waitForTimeout(1000);
    assert.equal(await page.locator('.camera.has-frame').count(),1,'waiting must never clear the first-frame latch');
    assert.equal(await page.locator('.loading-indicator').count(),1,'buffering spinner stays visible until playback actually resumes');
    await page.screenshot({path:output+'/buffering-desktop.png'});
    releaseBuffer();
    await page.waitForFunction(time=>document.querySelector('video').currentTime>time+.5,stalledTime,{timeout:8000});
    await page.unroute(mediaURL,holdBuffer);
    await page.locator('video').evaluate(video=>video.pause());
    await page.getByText('Live view paused · press Play to resume',{exact:true}).waitFor();
    await page.locator('video').evaluate(video=>{video.muted=false;});
    await page.waitForFunction(()=>document.querySelector('video').muted);
    await page.locator('video').evaluate(video=>video.play());
    await page.getByText('Live video · muted',{exact:true}).waitFor({state:'attached'});
    await page.waitForFunction(()=>document.querySelector('.camera .feedback')?.classList.contains('quiet'));
    const assertFullscreen=async()=>{
      const geometry=await page.locator('video').evaluate(video=>{
        const rect=video.getBoundingClientRect(),style=getComputedStyle(video);
        const alertStyle=getComputedStyle(document.querySelector('.door-alert'));
        return {left:rect.left,top:rect.top,width:rect.width,height:rect.height,viewportWidth:innerWidth,viewportHeight:innerHeight,fit:style.objectFit,border:style.borderWidth,radius:style.borderRadius,padding:alertStyle.padding,overflow:document.documentElement.scrollWidth>innerWidth};
      });
      assert.equal(geometry.left,0);assert.equal(geometry.top,0);
      assert.equal(geometry.width,geometry.viewportWidth);assert.equal(geometry.height,geometry.viewportHeight);
      assert.equal(geometry.fit,'cover');assert.equal(geometry.border,'0px');assert.equal(geometry.radius,'0px');
      assert.equal(geometry.padding,'0px');assert.equal(geometry.overflow,false);
      assert.equal(await page.locator('.door-alert header, .door-alert footer').count(),0);
      assert.equal(await page.locator('.camera .feedback.quiet').evaluate(status=>status.getBoundingClientRect().width),1,'playing status is available to screen readers without covering the camera');
    };
    await assertFullscreen();
    await page.screenshot({path:output+'/live-desktop.png'});
    await page.setViewportSize({width:390,height:844});
    await assertFullscreen();
    await page.screenshot({path:output+'/live-mobile.png'});
    await page.setViewportSize({width:1920,height:1080});
    await assertFullscreen();
    assert.equal(await page.locator('video').evaluate(video=>video.muted),true);
    await page.route(url=>url.pathname==='/api/collections/door_events/records',route=>route.fulfill({status:401,contentType:'application/json',body:JSON.stringify({message:'Transient authorization fixture'})}),{times:1});
    await page.waitForFunction(()=>!document.querySelector('.door-alert'),{},{timeout:6000});
    let releaseRemount;
    const remountHeld=new Promise(done=>{releaseRemount=done;});
    const holdRemount=async route=>{await remountHeld;await route.continue();};
    await page.route(mediaURL,holdRemount);
    await page.getByRole('region',{name:'Someone is at the door'}).waitFor();
    await assertDashboardLoading(page);
    assert.equal(await page.locator('video').evaluate(video=>video!==window.doorVideo),true,'same-event remount creates a fresh player without inheriting fullscreen readiness');
    await page.waitForTimeout(800);await assertDashboardLoading(page);
    releaseRemount();
    await page.waitForFunction(()=>document.querySelector('.door-alert.ready')&&document.querySelector('video')?.currentTime>.5,{},{timeout:10000});
    await page.unroute(mediaURL,holdRemount);
    assert.deepEqual(await page.evaluate(()=>window.doorStartupViolations),[]);
    await page.getByRole('button',{name:'Back to dashboard'}).click();
    await page.waitForTimeout(2500);
    assert.equal(await page.locator('video').count(),0,'dismissed live view must not reopen');
    closing=true;await uploading;
    await relay.send('/api/frame/door-stream/'+live.id+'/stop',{method:'POST'});
    const blocked=await context.newPage();
    blocked.on('pageerror',error=>errors.push(error.message));
    await blocked.addInitScript(()=>{
      const play=HTMLMediaElement.prototype.play;
      window.blockedDoorAttempts=0;window.gestureDoorAttempts=0;window.allowDoorPlay=false;
      document.addEventListener('click',event=>{
        if(event.isTrusted&&event.target instanceof Element&&event.target.closest('button')?.textContent==='Play doorbell video')window.allowDoorPlay=true;
      },true);
      HTMLMediaElement.prototype.play=function(){
        if(this.matches('.camera video')){
          if(!window.allowDoorPlay){window.blockedDoorAttempts++;return Promise.reject(new DOMException('Playback rejection fixture',window.doorPlayFailure||'NotAllowedError'));}
          window.gestureDoorAttempts++;
        }
        return play.call(this);
      };
      Object.defineProperty(HTMLVideoElement.prototype,'requestVideoFrameCallback',{configurable:true,value:undefined});
    });
    await blocked.goto(origin+'/display');
    await blocked.getByRole('main',{name:'Published dashboard'}).waitFor();
    const manual=await relay.send('/api/frame/door-events',{method:'POST',body:{eventId:'synthetic-autoplay-blocked',kind:'person',occurredAt:new Date().toISOString()}});
    closing=false;uploading=uploadVideo(manual.id);
    const playAction=blocked.getByRole('button',{name:'Play doorbell video',exact:true});
    await playAction.waitFor();
    assert.equal(await blocked.locator('video').evaluate(video=>!video.controls&&getComputedStyle(video).opacity==='0'&&video.getAttribute('aria-hidden')==='true'),true);
    assert.equal(await blocked.locator('.loading-indicator').count(),0);
    assert.equal(await blocked.locator('.door-alert.ready').count(),0);
    await blocked.waitForTimeout(6500);
    await playAction.waitFor();
    assert.equal(await blocked.getByText('Tap Play to open the live camera.',{exact:true}).isVisible(),true,'watchdog must preserve the user-action fallback');
    await blocked.screenshot({path:output+'/autoplay-blocked.png'});
    await playAction.focus();await playAction.press('Enter');
    await blocked.waitForFunction(()=>{const video=document.querySelector('video');return video?.currentTime>.5&&!video.paused&&video.controls&&getComputedStyle(video).opacity==='1'&&document.querySelector('.door-alert.ready');},{},{timeout:15000});
    assert.equal(await blocked.locator('video').evaluate(video=>video.muted&&video.videoWidth>0),true);
    assert.equal(await blocked.evaluate(()=>window.blockedDoorAttempts>0&&window.gestureDoorAttempts>0),true);
    assert.equal(await playAction.count(),0);
    await blocked.keyboard.press('Escape');
    await blocked.waitForFunction(()=>!document.querySelector('.door-alert'));
    closing=true;await uploading;
    await relay.send('/api/frame/door-stream/'+manual.id+'/stop',{method:'POST'});
    await blocked.evaluate(()=>{window.allowDoorPlay=false;window.doorPlayFailure='NotSupportedError';});
    const unavailable=await relay.send('/api/frame/door-events',{method:'POST',body:{eventId:'synthetic-unavailable',kind:'ring',occurredAt:new Date().toISOString()}});
    closing=false;uploading=uploadVideo(unavailable.id);
    await blocked.getByText('Unable to start live video. Check the connection and Windows bridge.',{exact:true}).waitFor();
    assert.equal(await blocked.getByRole('button',{name:'Play doorbell video',exact:true}).count(),0,'non-policy playback failures must not be labelled as blocked autoplay');
    assert.equal(await blocked.locator('.loading-indicator').count(),0);
    assert.equal(await blocked.locator('.door-alert.ready').count(),0);
    assert.equal(await blocked.locator('video').evaluate(video=>!video.controls&&getComputedStyle(video).visibility==='hidden'),true);
    await blocked.getByRole('button',{name:'Back to dashboard',exact:true}).click();
    await blocked.waitForFunction(()=>!document.querySelector('.door-alert'));
    closing=true;await uploading;
    await relay.send('/api/frame/door-stream/'+unavailable.id+'/stop',{method:'POST'});
    await blocked.close();
    const expires=await relay.send('/api/frame/door-events',{method:'POST',body:{eventId:'synthetic-expiry',kind:'ring',occurredAt:new Date().toISOString()}});
    await page.getByRole('region',{name:'Someone is at the door'}).waitFor();
    await assertDashboardLoading(page);
    await admin.collection('door_events').update(expires.id,{expiresAt:new Date(Date.now()-1000).toISOString()});
    await page.waitForFunction(()=>!document.querySelector('.door-alert'),{},{timeout:6000});
    assert.equal(await page.locator('video').count(),0,'expired event closes automatically');
    const eink=await context.newPage();
    await eink.goto(origin+'/display?mode=eink');
    const active=await relay.send('/api/frame/door-events',{method:'POST',body:{eventId:'synthetic-eink',kind:'person',occurredAt:new Date().toISOString()}});
    await eink.waitForTimeout(1000);assert.equal(await eink.locator('video').count(),0);
    await relay.send('/api/frame/door-stream/'+active.id+'/stop',{method:'POST'});
    const editor=await context.newPage();
    await editor.goto(origin+'/editor');
    await editor.evaluate(({token,record})=>localStorage.setItem('frame-editor',JSON.stringify({token,record})),{token:api.authStore.token,record:user});
    await editor.reload();await editor.getByRole('button',{name:'Integrations',exact:true}).click();
    await editor.getByText('Bridge credentials created',{exact:true}).waitFor();
    await context.grantPermissions(['clipboard-read','clipboard-write'],{origin});
    assert.equal(await editor.locator('.ai-setup button').count(),1,'Windows setup is the only AI prompt action');
    assert.equal(await editor.locator('.ai-setup .setup-prompt').count(),1);
    assert.equal(await editor.getByRole('button',{name:'Copy deployment prompt',exact:true}).count(),0);
    await editor.getByRole('button',{name:'Copy Windows setup prompt',exact:true}).click();
    const copied=await editor.evaluate(()=>navigator.clipboard.readText());
    assert.equal(copied,await readFile(resolve('public/setup/eufy-windows.txt'),'utf8'));
    assert.ok(!copied.includes(credentials.password),'AI prompt must never include the generated bridge password');
    assert.equal(await (await fetch(origin+'/setup/eufy-windows.txt')).text(),copied,'public download and copied prompt agree');
    await editor.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw new Error('Clipboard denied for test');}}}));
    await editor.getByRole('button',{name:'Copy Windows setup prompt',exact:true}).click();
    const selected=editor.getByLabel('Windows setup prompt',{exact:true});
    await selected.waitFor();
    assert.equal(await selected.evaluate(field=>document.activeElement===field&&field.selectionEnd-field.selectionStart===field.value.length),true,'blocked clipboard opens and selects the prompt for manual copy');
    await editor.locator('.ai-setup summary').click();
    await editor.evaluate(()=>{delete navigator.clipboard;});
    await editor.getByRole('button',{name:'Copy Windows setup prompt',exact:true}).click();
    await editor.evaluate(()=>window.scrollTo(0,0));
    await editor.screenshot({path:output+'/settings-desktop.png'});
    await editor.setViewportSize({width:390,height:844});
    await editor.screenshot({path:output+'/settings-mobile.png',fullPage:true});
    assert.ok(await editor.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'mobile setup must not overflow');
    assert.deepEqual(errors,[]);
    console.log('Door browser checks passed: dashboard corner loading on delayed startup, no empty/native player before a real frame, frame-aware fullscreen transition, last-frame buffering, keyboard autoplay fallback without requestVideoFrameCallback, moving muted protected HLS, auth refresh, pause/resume, dismissal, expiry, e-ink exclusion, responsive setup and safe prompt copying. Synthetic video only; no real credentials or private display links.');
  }
} catch(error) {
  console.error(playlists.slice(-5));
  for(const context of browser?.contexts()||[])for(const page of context.pages()){
    console.error(await page.evaluate(()=>({text:document.body.innerText,video:[...document.querySelectorAll('video')].map(video=>({currentTime:video.currentTime,readyState:video.readyState,error:video.error?.message,streamError:video.dataset.streamError,paused:video.paused}))})));
    await page.screenshot({path:output+'/failure.png'});
  }
  throw error;
} finally {
  closing=true;await uploading?.catch(()=>{});await browser?.close();
  if(server.exitCode===null){server.kill('SIGTERM');await new Promise(done=>server.once('exit',done));}
  await rm(dir,{recursive:true,force:true});
}
