import {chromium} from '@playwright/test';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import PocketBase from 'pocketbase';
import {initialLayout} from '../src/lib/layout.ts';

const dir=await mkdtemp(resolve(tmpdir(),'frame-navigation-'));
const output=resolve('.impeccable/review/schedule-central',process.env.SCHEDULE_BASELINE?'before':'after');await mkdir(output,{recursive:true});
const origin='http://127.0.0.1:18103',password=randomBytes(24).toString('hex');
const binary=resolve('.tools/pocketbase');
const options=['--dir='+dir,'--migrationsDir='+resolve('pb_migrations'),'--hooksDir='+resolve('pb_hooks')];
const init=spawnSync(binary,['superuser','create','admin@example.test',password,...options],{encoding:'utf8',windowsHide:true});
assert.equal(init.status,0,init.stderr);
const server=spawn(binary,['serve','--http=127.0.0.1:18103','--publicDir='+resolve('dist'),'--hooksWatch=false',...options],{stdio:'ignore',windowsHide:true});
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
  const office=await api.collection('dashboards').create({owner:owner.id,title:'Office',draft:initialLayout()});
  browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||undefined,headless:true,args:['--no-sandbox']});
  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>{errors.push(error.message);console.error('Browser error:',error.message);});
  page.on('console',message=>{if(message.type()==='error')console.error('Browser console:',message.text());});

  const baseline=Boolean(process.env.SCHEDULE_BASELINE);
  await page.goto(origin+'/editor');
  await page.getByLabel('Email',{exact:true}).fill(owner.email);
  await page.getByLabel('Password',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('button',{name:'Layout',exact:true}).waitFor();
  if(!baseline){
    await page.getByRole('group',{name:'Custom layouts'}).waitFor();
    assert.equal(new URL(page.url()).pathname,'/editor/layout');
    assert.equal(await page.locator('nav[aria-label="Workspace"] button').first().innerText(),'Layout');
    assert.equal(await page.getByRole('button',{name:'Layout',exact:true}).getAttribute('aria-current'),'page');
    const draft=(await api.collection('dashboards').getOne(kitchen.id)).draft;
    assert.equal(draft.schedule,undefined,'landing must not enable or create a schedule');
    assert.equal(draft.boards,undefined,'opening Layout must not rewrite a saved grid');
  }
  for(const [width,height,label] of [[1440,1000,'desktop'],[390,844,'mobile']]){
    await page.setViewportSize({width,height});
    await page.screenshot({path:output+'/'+label+'-landing.png',fullPage:true});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await page.getByRole('button',{name:'Schedule',exact:true}).click();
  await page.getByRole('heading',{name:'Screen schedule',exact:true}).waitFor();
  if(!baseline){
    await page.getByRole('button',{name:'Customize screen layouts',exact:true}).click();
    await page.getByLabel('Surface name',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Select Time & date',exact:true}).click();
    await page.getByLabel('Title',{exact:true}).waitFor();
    await page.getByRole('dialog').getByRole('button',{name:'Done'}).click();
    await page.getByRole('button',{name:'Schedule',exact:true}).click();
    await page.getByRole('heading',{name:'Screen schedule',exact:true}).waitFor();
    await page.getByLabel('Choose surface').selectOption(office.id);
    await page.waitForURL(url=>url.searchParams.get('surface')===office.id);
    await page.getByRole('heading',{name:'Screen schedule',exact:true}).waitFor();
  }
  if(baseline)await page.getByRole('button',{name:'Create schedule',exact:true}).click();
  await page.getByRole('heading',{name:baseline?'Default rotation':'Default rule',exact:true}).waitFor();
  for(const [width,height,label] of [[1440,1000,'desktop'],[390,844,'mobile'],[320,700,'small-mobile']]){
    await page.setViewportSize({width,height});
    await page.screenshot({path:output+'/'+label+'-schedule.png',fullPage:true});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  if(!baseline){
    await page.getByRole('button',{name:'Customize screen layouts',exact:true}).click();
    await page.getByLabel('Surface name',{exact:true}).waitFor();
    page.once('dialog',dialog=>dialog.accept());
    await page.getByLabel('Surface type',{exact:true}).selectOption('eink');
    await page.getByRole('button',{name:'Schedule',exact:true}).click();
    await page.getByText('Schedules are available on color displays.',{exact:false}).waitFor();
    await page.getByRole('button',{name:'Customize screen layouts',exact:true}).click();
    await page.getByLabel('E-ink panel size',{exact:true}).waitFor();
    for(const [tab,heading] of [['Photos','Your photo library'],['Displays','Displays'],['Integrations','Integrations']]){
      await page.getByRole('button',{name:tab,exact:true}).click();
      await page.getByRole('heading',{name:heading,exact:true}).waitFor();
    }
  }
  assert.deepEqual(errors,[]);
  console.log('Schedule central checks passed ('+(baseline?'before':'after')+').');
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

