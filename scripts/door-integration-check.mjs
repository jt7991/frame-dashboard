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
    page.on('pageerror',error=>errors.push(error.message));
    page.on('response',async response=>{
      if(new URL(response.url()).pathname.endsWith('/playlist'))playlists.push({status:response.status(),body:await response.text().catch(()=>'<unreadable>')});
    });
    await page.goto(pairedURL);
    await page.getByRole('main',{name:'Published dashboard'}).waitFor();
    assert.equal(await page.locator('video').count(),0);
    const live=await relay.send('/api/frame/door-events',{method:'POST',body:{eventId:'synthetic-live',kind:'person',occurredAt:new Date().toISOString()}});
    await page.getByRole('region',{name:'Someone is at the door'}).waitFor();
    uploading=(async()=>{
      for(let sequence=0;sequence<15&&!closing;sequence++){
        const form=new FormData();form.set('sequence',String(sequence));form.set('duration','2');
        form.set('video',new Blob([await readFile(resolve(dir,`segment-${String(sequence).padStart(3,'0')}.ts`))],{type:'video/mp2t'}),'segment.ts');
        await relay.send('/api/frame/door-stream/'+live.id+'/segments',{method:'POST',body:form});
        await new Promise(done=>setTimeout(done,2000));
      }
    })();
    await page.waitForFunction(()=>{const video=document.querySelector('video');return video&&video.currentTime>1&&!video.paused;},{},{timeout:20000});
    const before=await page.locator('video').evaluate(video=>video.currentTime);
    await page.waitForFunction(time=>document.querySelector('video').currentTime>time+1,before,{timeout:8000});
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
    await page.locator('video').evaluate(video=>video.pause());
    await page.getByText('Live view paused · press Play to resume',{exact:true}).waitFor();
    await page.locator('video').evaluate(video=>{video.muted=false;});
    await page.waitForFunction(()=>document.querySelector('video').muted);
    await page.locator('video').evaluate(video=>video.play());
    await page.getByText('Live video · muted',{exact:true}).waitFor();
    await page.screenshot({path:output+'/live-desktop.png'});
    assert.equal(await page.locator('video').evaluate(video=>video.muted),true);
    await page.getByRole('button',{name:'Back to dashboard'}).click();
    await page.waitForTimeout(2500);
    assert.equal(await page.locator('video').count(),0,'dismissed live view must not reopen');
    closing=true;await uploading;
    await relay.send('/api/frame/door-stream/'+live.id+'/stop',{method:'POST'});
    const expires=await relay.send('/api/frame/door-events',{method:'POST',body:{eventId:'synthetic-expiry',kind:'ring',occurredAt:new Date().toISOString()}});
    await page.getByRole('region',{name:'Someone is at the door'}).waitFor();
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
    for(const [button,file] of [['Copy deployment prompt','eufy-deploy.txt'],['Copy Windows setup prompt','eufy-windows.txt']]){
      await editor.getByRole('button',{name:button,exact:true}).click();
      const copied=await editor.evaluate(()=>navigator.clipboard.readText());
      assert.equal(copied,await readFile(resolve('public/setup',file),'utf8'));
      assert.ok(!copied.includes(credentials.password),'AI prompt must never include the generated bridge password');
      assert.equal(await (await fetch(origin+'/setup/'+file)).text(),copied,'public download and copied prompt agree');
    }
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
    console.log('Door browser checks passed: moving muted HLS, uninterrupted auth refresh, pause/resume, dismissal, expiry, e-ink exclusion, responsive setup, safe AI prompt copying and manual clipboard fallback. Synthetic video only; not a hardware test.');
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
