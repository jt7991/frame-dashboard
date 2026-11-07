// Isolated, publication-backed photo/calendar QA. No Google requests or invented events.
import {chromium,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import PocketBase from 'pocketbase';
import {startCalendarQA} from './calendar-qa-setup.mjs';
const qa=await startCalendarQA(),output=resolve('docs/screenshots/calendar-photo');await mkdir(output,{recursive:true});
let browser,page;const errors=[],external=[],checks=[];
try{
  browser=await chromium.launch({headless:true,channel:'chromium'});
  const context=await browser.newContext({viewport:{width:1920,height:1080},timezoneId:'America/New_York'});
  context.on('page',p=>{p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(!r.url().startsWith(qa.result.origin)&&!r.url().startsWith('data:'))external.push(r.url());});});
  page=await context.newPage();await page.clock.install({time:new Date('2026-11-06T14:42:00Z')});
  async function inspect(name){
    await page.evaluate(()=>document.fonts.ready);await page.locator('.backdrop').waitFor();
    const clipped=await page.locator('.calendar.photo').evaluate(node=>{const r=node.getBoundingClientRect();return [...node.querySelectorAll('header,footer,h3,.calendar-status,.calendar-empty')].filter(el=>{const e=el.getBoundingClientRect();return e.left<r.left-1||e.right>r.right+1||e.bottom>r.bottom+1;}).map(el=>el.textContent);});
    assert.deepEqual(clipped,[],name+' must fit');
    assert.equal(await page.locator('.calendar.photo').evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
    await page.screenshot({path:resolve(output,name+'.jpg'),type:'jpeg',quality:85});checks.push(name);
  }
  for(const state of ['empty','error','reconnect','setup','disconnected']){
    await page.goto('about:blank');await page.goto(qa.result.displays['photo-'+state]);
    await page.getByText({empty:'No events in the next 7 days.',error:'Calendar unavailable.',reconnect:'Reconnect Google Calendar',setup:'Choose calendars in View settings.',disconnected:'Connect Google Calendar'}[state],{exact:false}).first().waitFor();
    await inspect(state);
  }
  const fixture=qa.result.photoSurfaces.empty,api=new PocketBase(qa.result.origin);api.authStore.save(fixture.token,fixture.record);
  let surface=await api.collection('dashboards').getOne(fixture.id),layout=surface.draft;
  async function publish(){await api.collection('dashboards').update(fixture.id,{draft:layout});await api.send('/api/frame/publish/'+fixture.id,{method:'POST'});}
  for(const view of ['day','week']){
    layout.presets.calendar.calendar.calendarView=view;await publish();await page.goto('about:blank');await page.goto(qa.result.displays['photo-empty']);await page.locator('.calendar-days section').first().waitFor();
    assert.equal(await page.locator('.calendar-days section').count(),view==='week'?7:1);await inspect(view);
  }
  await page.setViewportSize({width:1280,height:720});await inspect('week-1280');
  const cache=await qa.admin.collection('calendar_cache').getFirstListItem('owner="'+fixture.owner+'"');
  await qa.admin.collection('calendar_cache').update(cache.id,{fetchedAt:Date.now()-600000});await page.goto('about:blank');await page.goto(qa.result.displays['photo-empty']);await page.getByText('Saved calendar · update unavailable',{exact:true}).waitFor();await inspect('stale');
  await qa.admin.collection('calendar_cache').update(cache.id,{fetchedAt:Date.now()});
  // The background element and the shared clock survive every rotation.
  layout.theme.rotateScreens=true;layout.theme.rotationInterval=15;layout.presets.calendar.calendar.calendarView='agenda';await publish();
  await page.goto('about:blank');await page.goto(qa.result.displays['photo-empty']);await page.getByLabel('Photo calendar',{exact:true}).waitFor();await page.locator('.backdrop').waitFor();
  const backdrop=await page.locator('.backdrop').elementHandle();
  for(const label of ['Photo clock','Three-day forecast','Photo calendar']){await page.clock.fastForward(15000);await page.getByLabel(label,{exact:true}).waitFor();assert.equal(await backdrop.evaluate(el=>el===document.querySelector('.backdrop')),true,'rotation must retain the background element');}
  checks.push('three-screen rotation retains background');
  const editor=await context.newPage();await editor.addInitScript(auth=>localStorage.setItem('frame-editor',JSON.stringify(auth)),{token:fixture.token,record:fixture.record});
  await editor.goto(qa.result.origin+'/editor?surface='+fixture.id+'&view=calendar');await editor.getByLabel('Screen to customize').waitFor();await expect(editor.getByLabel('Screen to customize')).toHaveValue('calendar');
  await expect(editor.locator('.horizon')).toHaveAttribute('aria-label','Photo calendar');
  await editor.getByLabel('Calendar view',{exact:true}).selectOption('week');
  // Synthetic calendar metadata exercises selection without fabricating any events.
  await editor.route('**/api/frame/calendar/calendars',r=>r.fulfill({json:{calendars:[{id:'qa-a',label:'QA calendar A (metadata fixture)',color:'#8465b0'},{id:'qa-b',label:'QA calendar B (metadata fixture)',color:'#087f83'}]}}));
  await editor.getByRole('button',{name:'Refresh calendars',exact:true}).click();
  await editor.getByRole('button',{name:'Remove selection',exact:true}).click();
  for(const name of ['QA calendar A (metadata fixture)','QA calendar B (metadata fixture)'])await editor.getByRole('checkbox',{name,exact:true}).check();
  await editor.getByLabel('Color · QA calendar A (metadata fixture)',{exact:true}).fill('#123456');
  await editor.getByRole('button',{name:'Save draft',exact:true}).click();await editor.getByText('Draft saved. Your displays are unchanged.').waitFor();
  surface=await api.collection('dashboards').getOne(fixture.id);assert.deepEqual(surface.draft.presets.calendar.calendar.calendars,[{id:'qa-a',color:'#123456'},{id:'qa-b',color:'#087f83'}]);
  const published=await qa.admin.collection('publications').getFirstListItem('dashboard="'+fixture.id+'"');assert.equal(published.layout.presets.calendar.calendar.calendarView,'agenda','unsaved/unpublished settings must not reach display');
  await editor.setViewportSize({width:1440,height:1000});await editor.screenshot({path:resolve(output,'editor-desktop.jpg'),type:'jpeg',quality:85,fullPage:true});
  await editor.setViewportSize({width:390,height:844});assert.equal(await editor.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await editor.screenshot({path:resolve(output,'editor-mobile.jpg'),type:'jpeg',quality:85,fullPage:true});checks.push('calendar bookmark, mobile settings, multiple calendars/colors and draft isolation');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  await writeFile(resolve(output,'verification.json'),JSON.stringify({checks,errors,externalRequests:external,note:'Disposable PocketBase publications with an empty calendar cache and bundled sky photo. No Google credentials or invented events.'},null,2));
  console.log('Photo calendar checks passed: '+checks.join(', '));
}catch(e){if(page)await page.screenshot({path:resolve('.local/calendar-photo-failure.png')});throw e;}finally{if(browser)await browser.close();await qa.cleanup();}
