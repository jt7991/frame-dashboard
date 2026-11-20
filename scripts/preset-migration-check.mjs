import {chromium} from '@playwright/test';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,rm,mkdir,readFile,copyFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import PocketBase from 'pocketbase';
import {initialLayout,newPresetSettings,newCalendarPreset,sharedPreferences} from '../src/lib/layout.ts';

const dir=await mkdtemp(resolve(tmpdir(),'frame-presets-'));
const shots=resolve('docs/screenshots/preset-migration');
const artifacts=resolve('/opt/cursor/artifacts');
await mkdir(shots,{recursive:true});await mkdir(artifacts,{recursive:true});
const origin='http://127.0.0.1:18122',password=randomBytes(24).toString('hex');
const binary=resolve('.tools/pocketbase');
const options=['--dir='+dir,'--migrationsDir='+resolve('pb_migrations'),'--hooksDir='+resolve('pb_hooks')];
assert.equal(spawnSync(binary,['superuser','create','admin@example.test',password,...options],{encoding:'utf8',windowsHide:true}).status,0, 'PocketBase superuser setup failed');
const server=spawn(binary,['serve','--http=127.0.0.1:18122','--publicDir='+resolve('dist'),'--hooksWatch=false',...options],{stdio:'ignore',windowsHide:true});
let browser;
try{
  for(let attempt=0;attempt<100;attempt++){try{if((await fetch(origin+'/api/health')).ok)break;}catch{}await new Promise(done=>setTimeout(done,100));}
  const admin=new PocketBase(origin);await admin.collection('_superusers').authWithPassword('admin@example.test',password);
  const owner=await admin.collection('users').create({email:'owner@example.test',password,passwordConfirm:password});
  const api=new PocketBase(origin);await api.collection('users').authWithPassword(owner.email,password);
  const upload=new FormData();upload.set('owner',owner.id);upload.set('caption','Preset fixture');
  upload.set('image',new Blob([await readFile('public/seasonal/sky.jpg')],{type:'image/jpeg'}),'sky.jpg');
  const photo=await api.collection('photos').create(upload);
  const layout=initialLayout();
  layout.theme.presentation='horizon';
  layout.presets={everyday:newPresetSettings(),forecast:newPresetSettings(),calendar:newCalendarPreset()};
  for(const preset of [layout.presets.everyday,layout.presets.forecast,layout.presets.calendar]) preset.photos.photoIds=[photo.id];
  layout.presets.everyday.showDriveTime=true;
  layout.presets.everyday.positions={clock:{x:1,y:0,align:'left'}};
  layout.presets.calendar.calendar={title:'Calendar',calendarView:'agenda',calendars:[],timezone:'UTC'};
  layout.preferences=sharedPreferences(layout);
  layout.preferences.photos.photoIds=[photo.id];
  layout.preferences.photos.interval=30;
  layout.preferences.clock={title:'Time',timezone:'UTC',format:'12'};
  layout.schedule={version:2,enabled:true,interval:60,rotation:['everyday'],windows:[]};
  const surface=await api.collection('dashboards').create({owner:owner.id,title:'Preset migration',draft:layout});
  await api.send('/api/frame/publish/'+surface.id,{method:'POST'});
  const pairing=await api.send('/api/frame/devices/'+surface.id,{method:'POST'});
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  await page.clock.install({time:new Date('2026-11-20T15:04:00Z')});
  const link=new URLSearchParams({email:pairing.email,password:pairing.password}).toString();
  async function shot(name){
    const path=resolve(shots,name);
    await page.screenshot({path});
    await copyFile(path,resolve(artifacts,name));
  }
  for(const [id,label,ready] of [['everyday','photo-clock','.horizon[aria-label="Photo clock"]'],['forecast','forecast','.horizon[aria-label="Three-day forecast"]'],['calendar','calendar','.horizon[aria-label="Photo calendar"]']]){
    layout.schedule.rotation=[id];
    await api.collection('dashboards').update(surface.id,{draft:layout});
    await api.send('/api/frame/publish/'+surface.id,{method:'POST'});
    await page.goto(origin+'/display?legacy=1#'+link);
    await page.locator(ready).waitFor();
    await page.locator('.backdrop').waitFor();
    await shot('before-'+label+'.png');
    const before=await page.locator('.horizon').innerText();
    await page.goto(origin+'/display#'+link);
    await page.locator(ready).waitFor();
    await page.locator('.backdrop').waitFor();
    await shot('after-'+label+'.png');
    assert.equal(await page.locator('.horizon').innerText(),before,label+' keeps the same text after migration');
  }
  console.log('Preset migration screenshots captured.');
}finally{
  await browser?.close();
  if(server.exitCode===null){server.kill('SIGTERM');await new Promise(done=>server.once('exit',done));}
  await rm(dir,{recursive:true,force:true});
}
