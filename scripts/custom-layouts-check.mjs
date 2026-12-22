import {chromium} from '@playwright/test';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,rm,mkdir,copyFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import PocketBase from 'pocketbase';
import {initialLayout} from '../src/lib/layout.ts';

const dir=await mkdtemp(resolve(tmpdir(),'frame-layouts-'));
const shots=resolve('docs/screenshots/custom-layouts');
const artifacts=resolve('/opt/cursor/artifacts');
await mkdir(shots,{recursive:true});
await mkdir(artifacts,{recursive:true});
const origin='http://127.0.0.1:18121',password=randomBytes(24).toString('hex');
const binary=resolve('.tools/pocketbase');
const options=['--dir='+dir,'--migrationsDir='+resolve('pb_migrations'),'--hooksDir='+resolve('pb_hooks')];
const init=spawnSync(binary,['superuser','create','admin@example.test',password,...options],{encoding:'utf8',windowsHide:true});
assert.equal(init.status,0,init.stderr);
const server=spawn(binary,['serve','--http=127.0.0.1:18121','--publicDir='+resolve('dist'),'--hooksWatch=false',...options],{stdio:'ignore',windowsHide:true});
let browser;
const files=[];
async function shot(page,name){
  const path=resolve(shots,name);
  await page.screenshot({path,fullPage:true});
  await copyFile(path,resolve(artifacts,name));
  files.push(name);
}
try{
  for(let attempt=0;attempt<100;attempt++){
    try{if((await fetch(origin+'/api/health')).ok)break;}catch{}
    await new Promise(done=>setTimeout(done,100));
  }
  const admin=new PocketBase(origin);await admin.collection('_superusers').authWithPassword('admin@example.test',password);
  const owner=await admin.collection('users').create({email:'owner@example.test',password,passwordConfirm:password});
  const api=new PocketBase(origin);await api.collection('users').authWithPassword(owner.email,password);
  const original=initialLayout();
  const surface=await api.collection('dashboards').create({owner:owner.id,title:'Kitchen',draft:original});
  const before=structuredClone(original.widgets);
  browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||undefined,headless:true,args:['--no-sandbox']});
  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>{errors.push(error.message);console.error('Browser error:',error.message);});
  await page.goto(origin+'/');
  await page.getByLabel('Email',{exact:true}).fill(owner.email);
  await page.getByLabel('Password',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('group',{name:'Custom layouts'}).waitFor();
  assert.equal(new URL(page.url()).pathname,'/editor/layout');
  assert.equal(await page.locator('nav[aria-label="Workspace"] button').first().innerText(),'Layout');
  assert.equal(await page.getByRole('button',{name:'Layout',exact:true}).getAttribute('aria-current'),'page');
  await page.getByRole('button',{name:'Schedule',exact:true}).click();
  await page.getByRole('heading',{name:'Screen schedule',exact:true}).waitFor();
  await page.locator('.brand').click();
  await page.getByRole('group',{name:'Custom layouts'}).waitFor();
  assert.equal(new URL(page.url()).pathname,'/editor/layout');
  await shot(page,'editor-layout-first.png');

  await page.getByLabel('Layout name',{exact:true}).fill('No drive time');
  await page.getByRole('button',{name:'Add layout',exact:true}).click();
  await page.getByRole('menuitem',{name:'Blank',exact:true}).click();
  await page.getByLabel('Layout name',{exact:true}).fill('With drive time');
  await page.getByRole('button',{name:'With drive time',exact:true}).waitFor();
  const canvas=page.locator('.canvas');
  const shelf=page.locator('.widget-list button').filter({hasText:'Drive time'});
  const box=await canvas.boundingBox();
  const dropX=box.x+box.width*0.78,dropY=box.y+box.height*0.42;
  await shelf.hover();
  await page.mouse.down();
  await page.mouse.move(dropX,dropY,{steps:18});
  await page.waitForTimeout(150);
  await shot(page,'drag-from-shelf.png');
  await page.mouse.up();
  await page.locator('.canvas-widget').first().waitFor();
  const placed=await page.locator('.canvas-widget').first().getAttribute('style');
  assert.match(placed,/grid-area:\s*\d+\s*\/\s*9\s*\/\s*span 2\s*\/\s*span 4/,'a shelf drag lands on the dropped grid cell');
  await page.locator('.widget-list button').filter({hasText:'Note'}).click();
  await page.getByRole('button',{name:'Select Note',exact:true}).waitFor();
  assert.match(await page.locator('.canvas-widget').nth(1).getAttribute('style'),/grid-area:\s*1\s*\/\s*1\s*\//,'clicking the shelf still adds a widget');
  await shot(page,'layouts-two-custom.png');
  assert.equal(await page.getByRole('group',{name:'Custom layouts'}).getByRole('button',{name:/^Add /}).count(),0,'layout tabs do not include add actions');
  await page.getByRole('button',{name:'Add layout',exact:true}).click();
  await page.getByRole('menu',{name:'Add layout'}).waitFor();
  await shot(page,'add-layout-menu.png');
  await page.keyboard.press('Escape');
  await page.getByRole('menu',{name:'Add layout'}).waitFor({state:'hidden'});
  await page.getByRole('button',{name:'No drive time',exact:true}).click();
  await page.getByRole('button',{name:'Select Time & date',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Select Drive time',exact:true}).count(),0);
  await shot(page,'layout-without-drive.png');

  await page.getByRole('button',{name:'Schedule',exact:true}).click();
  await page.getByRole('heading',{name:'Default rule',exact:true}).waitFor();
  const rule=page.locator('.usual');
  const custom=rule.getByRole('button',{name:'With drive time',exact:true});
  if(await custom.getAttribute('aria-pressed')!=='true')await custom.click();
  const home=rule.getByRole('button',{name:'No drive time',exact:true});
  if(await home.getAttribute('aria-pressed')==='true')await home.click();
  assert.equal(await custom.getAttribute('aria-pressed'),'true');
  await shot(page,'schedule-custom-layout.png');
  await page.getByRole('button',{name:'Save draft',exact:true}).click();
  await page.getByText('Draft saved. Your displays are unchanged.').waitFor();
  await page.getByRole('button',{name:'Publish surface',exact:true}).click();
  await page.getByText(/Published revision/).waitFor();

  const saved=(await api.collection('dashboards').getOne(surface.id)).draft;
  assert.equal(saved.boards[0].name,'No drive time');
  assert.equal(saved.boards[1].name,'With drive time');
  assert.deepEqual(saved.boards[0].widgets,before);
  assert.equal(saved.widgets.some(widget=>widget.type==='commute'),false);
  assert.equal(saved.boards[1].widgets.some(widget=>widget.type==='commute'),true);
  assert.deepEqual(saved.schedule.rotation,[saved.boards[1].id]);
  const pairing=await api.send('/api/frame/devices/'+surface.id,{method:'POST'});
  const display=await context.newPage();
  display.on('pageerror',error=>{errors.push(error.message);console.error('Display error:',error.message);});
  await display.setViewportSize({width:1440,height:810});
  await display.goto(origin+'/display#'+new URLSearchParams({email:pairing.email,password:pairing.password}));
  await display.getByRole('heading',{name:'Drive time',exact:true}).waitFor();
  assert.equal(await display.getByRole('heading',{name:'Photo slideshow',exact:true}).count(),0);
  await display.screenshot({path:resolve(shots,'display-custom-layout.png')});
  await copyFile(resolve(shots,'display-custom-layout.png'),resolve(artifacts,'display-custom-layout.png'));
  assert.deepEqual(errors,[]);
  await page.getByRole('button',{name:'Layout',exact:true}).click();
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  await click('Add layout');
  await page.getByRole('menuitem',{name:'Calendar'}).click();
  const view=page.getByLabel('Calendar view',{exact:true});
  await view.selectOption('day');
  await click('Copy screen');
  await page.getByText('Calendar copy is outside the schedule.').waitFor();
  assert.equal(await view.inputValue(),'day');
  await view.selectOption('week');
  await click('Calendar');
  assert.equal(await view.inputValue(),'day');
  await click('Calendar copy');
  await click('Save draft');
  await page.getByText('Draft saved. Your displays are unchanged.').waitFor();
  await page.reload();
  await page.locator('.layout-list .chosen',{hasText:'Calendar copy'}).waitFor();
  assert.equal(await view.inputValue(),'week');
  await click('Edit widgets on the grid');
  await click('Save draft');
  await page.getByText('Draft saved. Your displays are unchanged.').waitFor();
  const updated=(await api.collection('dashboards').getOne(surface.id)).draft;
  const copy=updated.boards.find(board=>board.name==='Calendar copy');
  assert.equal(copy.widgets.find(widget=>widget.type==='calendar').settings.calendarView,'week');
  assert.equal(updated.presets.calendar.calendar.calendarView,'day');
  assert.deepEqual(updated.schedule,saved.schedule);
  assert.deepEqual(errors,[]);
  console.log('Custom layout checks passed.',files.join(', '));
}catch(error){
  if(browser)for(const context of browser.contexts())for(const page of context.pages()){
    console.error(await page.evaluate(()=>({url:location.pathname+location.search,text:document.body.innerText.slice(0,2000)})));
    await page.screenshot({path:resolve(shots,'failure.png'),fullPage:true}).catch(()=>{});
  }
  throw error;
}finally{
  await browser?.close();
  if(server.exitCode===null){server.kill('SIGTERM');await new Promise(done=>server.once('exit',done));}
  await rm(dir,{recursive:true,force:true});
}
