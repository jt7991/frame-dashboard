// Isolated, publication-backed photo/calendar QA. No Google requests or invented events.
import {chromium,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import PocketBase from 'pocketbase';
import {newPresetSettings} from '../src/lib/layout.ts';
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
    if(state==='empty'){
      const dates=await page.locator('[data-calendar-day]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-calendar-day')));
      assert.deepEqual(dates,['2026-11-06','2026-11-07','2026-11-08','2026-11-09','2026-11-10','2026-11-11','2026-11-12'],'photo agenda must show all seven rolling dates');
      let requests=0;const track=r=>{if(r.url().includes('/api/frame/preset-calendar'))requests++;};page.on('request',track);
      await page.locator('[data-calendar-day="2026-11-12"]').click();await page.getByRole('region',{name:'Thu, Nov 12 full agenda',exact:true}).waitFor();
      assert.equal(requests,0,'opening a day uses the already-published cache');assert.equal(await page.locator('.calendar-day-list').evaluate(el=>getComputedStyle(el).overflowY),'hidden');assert.equal(await page.locator('[data-calendar-back]').evaluate(el=>el===document.activeElement),true);
      await inspect('expanded-day');
      await page.getByRole('button',{name:'Back',exact:true}).click();await page.locator('.calendar.seven-days').waitFor();assert.equal(await page.locator('[data-calendar-day="2026-11-12"]').evaluate(el=>el===document.activeElement),true,'Back restores keyboard focus');
      await page.locator('[data-calendar-day="2026-11-12"]').click();await page.clock.fastForward(300001);await page.locator('.calendar.seven-days').waitFor();page.off('request',track);checks.push('seven rolling dates, cached day navigation, focus restoration and five-minute return');
    }
  }
  const fixture=qa.result.photoSurfaces.empty,api=new PocketBase(qa.result.origin);api.authStore.save(fixture.token,fixture.record);
  let surface=await api.collection('dashboards').getOne(fixture.id),layout=surface.draft;
  async function publish(){await api.collection('dashboards').update(fixture.id,{draft:layout});await api.send('/api/frame/publish/'+fixture.id,{method:'POST'});}
  for(const view of ['day','week']){
    layout.presets.calendar.calendar.calendarView=view;await publish();await page.goto('about:blank');await page.goto(qa.result.displays['photo-empty']);
    if(view==='day'){await page.locator('.calendar-day-list').waitFor();assert.equal(await page.locator('[data-day-overflow]').isVisible(),false,'an empty day has no overflow counter');}
    else{await page.locator('.calendar-days section').first().waitFor();assert.equal(await page.locator('.calendar-days section').count(),7);}
    await inspect(view);
  }
  await page.setViewportSize({width:1280,height:720});await inspect('week-1280');
  const cache=await qa.admin.collection('calendar_cache').getFirstListItem('owner="'+fixture.owner+'"');
  await qa.admin.collection('calendar_cache').update(cache.id,{fetchedAt:Date.now()-600000});await page.goto('about:blank');await page.goto(qa.result.displays['photo-empty']);await page.getByText('Saved calendar · update unavailable',{exact:false}).waitFor();await inspect('stale');
  await qa.admin.collection('calendar_cache').update(cache.id,{fetchedAt:Date.now()});
  // The background element and the shared clock survive every rotation.
  layout.theme.rotateScreens=true;layout.theme.rotationInterval=15;layout.presets.calendar.calendar.calendarView='agenda';await publish();
  await page.goto('about:blank');await page.goto(qa.result.displays['photo-empty']);await page.getByLabel('Photo calendar',{exact:true}).waitFor();await page.locator('.backdrop').waitFor();
  const backdrop=await page.locator('.backdrop').elementHandle();
  for(const label of ['Photo clock','Three-day forecast','Photo calendar']){await page.clock.fastForward(15000);await page.getByLabel(label,{exact:true}).waitFor();assert.equal(await backdrop.evaluate(el=>el===document.querySelector('.backdrop')),true,'rotation must retain the background element');}
  checks.push('three-screen rotation retains background');
  const editor=await context.newPage();await editor.addInitScript(auth=>localStorage.setItem('frame-editor',JSON.stringify(auth)),{token:fixture.token,record:fixture.record});
  await editor.goto(qa.result.origin+'/editor?surface='+fixture.id+'&view=calendar');await editor.locator('.horizon').waitFor();await expect(editor.locator('.horizon')).toHaveAttribute('aria-label','Photo calendar');
  await editor.getByLabel('Calendar view',{exact:true}).selectOption('week');
  // Synthetic calendar metadata exercises selection without fabricating any events.
  await editor.route('**/api/frame/calendar/status',r=>r.fulfill({json:{configured:true,accounts:[]}}));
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
  // Next-event overlay reads these same published empty caches; never inject event data.
  await page.setViewportSize({width:1920,height:1080});
  for(const state of ['empty','error','reconnect','setup','disconnected']){
    const f=qa.result.photoSurfaces[state],client=new PocketBase(qa.result.origin);client.authStore.save(f.token,f.record);
    const current=await client.collection('dashboards').getOne(f.id),nextLayout=state==='empty'?layout:current.draft;
    nextLayout.theme.horizonView='everyday';nextLayout.theme.rotateScreens=false;nextLayout.presets.everyday={...newPresetSettings(),showNextEvent:true};
    await client.collection('dashboards').update(f.id,{draft:nextLayout});await client.send('/api/frame/publish/'+f.id,{method:'POST'});
    await page.goto('about:blank');await page.goto(qa.result.displays['photo-'+state]);
    const overlay=page.getByRole('region',{name:'Next event',exact:true});await overlay.waitFor();
    await overlay.getByText({empty:'No upcoming events in the next 7 days.',error:'Calendar unavailable.',reconnect:'Reconnect Google Calendar',setup:'Choose calendars in the Calendar photo screen',disconnected:'Connect Google Calendar'}[state],{exact:false}).waitFor();
    await page.evaluate(()=>document.fonts.ready);await page.locator('.backdrop').waitFor();
    const fits=await overlay.evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight;});assert.equal(fits,true);
    await page.screenshot({path:resolve(output,'next-'+state+'.jpg'),type:'jpeg',quality:85});
    if(state==='empty'){
      await page.setViewportSize({width:1280,height:720});await page.screenshot({path:resolve(output,'next-1280.jpg'),type:'jpeg',quality:85});await page.setViewportSize({width:1920,height:1080});
      await qa.admin.collection('calendar_cache').update(cache.id,{fetchedAt:Date.now()-600000});
      await page.goto('about:blank');await page.goto(qa.result.displays['photo-empty']);await page.locator('.next-event').getByText('Saved calendar · update unavailable',{exact:true}).waitFor();
      await page.screenshot({path:resolve(output,'next-stale.jpg'),type:'jpeg',quality:85});
      await qa.admin.collection('calendar_cache').update(cache.id,{fetchedAt:Date.now()-21600001});
      await page.goto('about:blank');await page.goto(qa.result.displays['photo-empty']);await page.locator('.next-event').getByText('Calendar unavailable.',{exact:false}).waitFor();
      await qa.admin.collection('calendar_cache').update(cache.id,{fetchedAt:Date.now()});checks.push('next-event stale label and six-hour cache expiration');
    }
  }
  checks.push('next event empty/error/reconnect/setup/disconnected states from published cache');
  await editor.setViewportSize({width:1440,height:1000});await editor.goto(qa.result.origin+'/editor?surface='+fixture.id+'&view=everyday');
  const toggle=editor.getByRole('checkbox',{name:'Show next event',exact:true});await expect(toggle).toBeChecked();
  await toggle.uncheck();await expect(editor.locator('.next-event')).toHaveCount(0);
  await editor.getByRole('button',{name:'Save draft',exact:true}).click();await editor.getByText('Draft saved. Your displays are unchanged.').waitFor();
  assert.equal((await api.collection('dashboards').getOne(fixture.id)).draft.presets.everyday.showNextEvent,false);
  assert.equal((await qa.admin.collection('publications').getFirstListItem('dashboard="'+fixture.id+'"')).layout.presets.everyday.showNextEvent,true,'next event toggle respects publication boundary');
  await toggle.check();await editor.getByLabel('Next event alignment',{exact:true}).selectOption('right');
  await editor.getByRole('button',{name:'Move next event. Drag or use arrow keys; Shift moves faster.',exact:true}).press('ArrowUp');
  await editor.getByRole('button',{name:/^Resize next event\./}).press('ArrowLeft');
  await editor.getByRole('button',{name:'Save draft',exact:true}).click();await editor.getByText('Draft saved. Your displays are unchanged.').waitFor();
  const saved=(await api.collection('dashboards').getOne(fixture.id)).draft.presets.everyday;
  assert.equal(saved.showNextEvent,true);assert.equal(saved.positions.nextEvent.align,'right');assert.ok(saved.positions.nextEvent.y<0);assert.ok(saved.positions.nextEvent.scale<1);
  await editor.screenshot({path:resolve(output,'next-editor.jpg'),type:'jpeg',quality:85,fullPage:true});checks.push('next-event opt-in, alignment, keyboard move/resize and draft isolation');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  await writeFile(resolve(output,'verification.json'),JSON.stringify({checks,errors,externalRequests:external,note:'Disposable PocketBase publications with an empty calendar cache and bundled sky photo. No Google credentials or invented events.'},null,2));
  console.log('Photo calendar checks passed: '+checks.join(', '));
}catch(e){if(page)await page.screenshot({path:resolve('.local/calendar-photo-failure.png')});throw e;}finally{if(browser)await browser.close();await qa.cleanup();}
