import {chromium} from '@playwright/test';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import PocketBase from 'pocketbase';
import {initialLayout,sharedPreferences} from '../src/lib/layout.ts';

const dir=await mkdtemp(resolve(tmpdir(),'frame-unified-schedule-'));
const output=resolve('.impeccable/review/unified-schedule',process.env.SCHEDULE_BASELINE?'before':'after');await mkdir(output,{recursive:true});
const origin='http://127.0.0.1:18106',password=randomBytes(24).toString('hex');
const binary=resolve('.tools/pocketbase');
const options=['--dir='+dir,'--migrationsDir='+resolve('pb_migrations'),'--hooksDir='+resolve('pb_hooks')];
const init=spawnSync(binary,['superuser','create','admin@example.test',password,...options],{encoding:'utf8',windowsHide:true});
assert.equal(init.status,0,init.stderr);
const server=spawn(binary,['serve','--http=127.0.0.1:18106','--publicDir='+resolve('dist'),'--hooksWatch=false',...options],{stdio:'ignore',windowsHide:true});
let browser;
try{
  for(let attempt=0;attempt<100;attempt++){
    try{if((await fetch(origin+'/api/health')).ok)break;}catch{}
    await new Promise(done=>setTimeout(done,100));
  }
  const admin=new PocketBase(origin);await admin.collection('_superusers').authWithPassword('admin@example.test',password);
  const owner=await admin.collection('users').create({email:'owner@example.test',password,passwordConfirm:password});
  const api=new PocketBase(origin);await api.collection('users').authWithPassword(owner.email,password);
  const kitchen=await api.collection('dashboards').create({owner:owner.id,title:'Kitchen',draft:initialLayout()});
  browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||undefined,headless:true,args:['--no-sandbox']});
  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>{errors.push(error.message);console.error('Browser error:',error.message);});
  page.on('console',message=>{if(message.type()==='error')console.error('Browser console:',message.text());});


  const baseline=Boolean(process.env.SCHEDULE_BASELINE);
  const layout=initialLayout();
  layout.theme.presentation='horizon';layout.theme.horizonView='forecast';layout.theme.rotateScreens=true;layout.theme.rotationInterval=120;
  layout.preferences={...sharedPreferences(layout),clock:{title:'Time',timezone:'UTC',format:'24'}};
  await api.collection('dashboards').update(kitchen.id,{draft:layout});
  await page.addInitScript(data=>localStorage.setItem('frame-editor',JSON.stringify(data)),{token:api.authStore.token,record:api.authStore.record});
  await page.goto(origin+'/editor/layout?surface='+kitchen.id);
  await page.getByLabel('Surface name',{exact:true}).waitFor();
  if(!baseline){
    assert.equal(await page.getByLabel('Rotate screens',{exact:true}).count(),0);
    assert.equal(await page.getByLabel('Change screen every',{exact:true}).count(),0);
  }
  for(const [width,height,name] of [[1440,1000,'desktop'],[390,844,'mobile']]){
    await page.setViewportSize({width,height});
    await page.screenshot({path:output+'/'+name+'-layout.png',fullPage:true});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  layout.schedule={enabled:true,interval:60,rotation:['forecast'],windows:[
    {id:'work',days:[1,2,3,4,5],start:'09:00',end:'17:00',screens:['dashboard','everyday','forecast','calendar'],...(!baseline?{interval:20}:{})},
    {id:'evening',days:[1,2,3,4,5],start:'18:00',end:'19:00',screens:['calendar']}
  ]};
  await api.collection('dashboards').update(kitchen.id,{draft:layout});
  await page.goto(origin+'/editor/schedule?surface='+kitchen.id);
  await page.getByRole('heading',{name:baseline?'Default rotation':'Default rule',exact:true}).waitFor();
  for(const [width,height,name] of [[1440,1000,'desktop'],[390,844,'mobile']]){
    await page.setViewportSize({width,height});
    await page.screenshot({path:output+'/'+name+'-schedule.png',fullPage:true});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  if(!baseline){
    await page.getByLabel('Block 1 loop interval (seconds)',{exact:true}).fill('25');
    await page.getByRole('button',{name:'Save draft',exact:true}).click();
    await page.getByText('Draft saved. Your displays are unchanged.').waitFor();
    const saved=(await api.collection('dashboards').getOne(kitchen.id)).draft;
    assert.equal(saved.schedule.windows[0].interval,25);
    assert.equal(saved.theme.rotateScreens,undefined);
    await page.reload();
    assert.equal(await page.getByLabel('Block 1 loop interval (seconds)',{exact:true}).inputValue(),'25');
    await api.send('/api/frame/publish/'+kitchen.id,{method:'POST'});
    const pairing=await api.send('/api/frame/devices/'+kitchen.id,{method:'POST'});
    const display=await context.newPage();
    display.on('pageerror',error=>errors.push(error.message));
    await display.clock.install({time:new Date('2026-11-09T08:59:59Z')});
    await display.goto(origin+'/display#'+new URLSearchParams({email:pairing.email,password:pairing.password}));
    await display.getByLabel('Three-day forecast',{exact:true}).waitFor();
    await display.clock.runFor(1000);await display.locator('main.display').waitFor();
    await display.clock.runFor(25000);await display.getByLabel('Photo clock',{exact:true}).waitFor();
    await display.clock.runFor(25000);await display.getByLabel('Three-day forecast',{exact:true}).waitFor();
    await display.clock.runFor(25000);await display.getByLabel('Photo calendar',{exact:true}).waitFor();
    for(const [time,label] of [['17:00:00','Three-day forecast'],['18:00:00','Photo calendar'],['19:00:00','Three-day forecast']]){
      await display.clock.setSystemTime(new Date('2026-11-09T'+time+'Z'));await display.clock.runFor(1000);
      await display.getByLabel(label,{exact:true}).waitFor();
    }
  }
  assert.deepEqual(errors,[]);
  console.log('Unified Schedule screenshots and checks passed ('+(baseline?'before':'after')+').');
}catch(error){
  for(const context of browser?.contexts()||[])for(const page of context.pages()){
    console.error(await page.evaluate(()=>({url:location.pathname+location.search,text:document.body.innerText})));
    await page.screenshot({path:output+'/failure.png',fullPage:true});
  }
  throw error;
}finally{
  await browser?.close();
  if(server.exitCode===null){server.kill('SIGTERM');await new Promise(done=>server.once('exit',done));}
  await rm(dir,{recursive:true,force:true});
}

