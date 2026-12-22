// Follows the disposable PocketBase + Playwright workflow in device-integration-check.mjs.
import {chromium,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {startCalendarQA} from './calendar-qa-setup.mjs';
const qa=await startCalendarQA(),output=resolve('docs/screenshots/google-calendar');await mkdir(output,{recursive:true});
let browser,page;const errors=[],external=[],checks=[];
try{
  browser=await chromium.launch({headless:true,channel:'chromium'});
  const context=await browser.newContext({viewport:{width:1920,height:1080},deviceScaleFactor:1});
  page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(!r.url().startsWith(qa.result.origin)&&!r.url().startsWith('data:'))external.push(r.url());});
  async function capture(key,text){
    const size=key.includes('eink')||key.includes('static')?{width:800,height:480}:{width:1920,height:1080};await page.setViewportSize(size);
    await page.goto('about:blank');await page.goto(qa.result.displays[key]);await page.getByText(text,{exact:false}).first().waitFor();await page.evaluate(()=>document.fonts.ready);
    const overflow=await page.locator('.calendar').evaluateAll(nodes=>nodes.flatMap(node=>{const rect=node.getBoundingClientRect();return [...node.querySelectorAll('header,footer,.calendar-status')].filter(el=>{const r=el.getBoundingClientRect();return r.right>rect.right+1||r.bottom>rect.bottom+1;}).map(el=>el.textContent);}));
    assert.deepEqual(overflow,[],key+' clipped header/status/footer');
    await page.screenshot({path:resolve(output,key+'.png')});checks.push(key);
  }
  await capture('empty','No events in the next 7 days.');
  await capture('empty-eink','No events in the next 7 days.');
  await capture('empty-static','No events in the next 7 days.');
  for(const key of ['error','reconnect','setup','disconnected']){
    const text={error:'Calendar unavailable.',reconnect:'Reconnect Google Calendar',setup:'Choose calendars in widget settings.',disconnected:'Connect Google Calendar'}[key];
    await capture(key,text);await capture(key+'-eink',text);
  }
  // Mark an existing empty snapshot stale without inventing event content.
  const cache=(await qa.admin.collection('calendar_cache').getFullList())[0];await qa.admin.collection('calendar_cache').update(cache.id,{fetchedAt:Date.now()-600000});
  await page.setViewportSize({width:1280,height:720});await page.goto('about:blank');await page.goto(qa.result.displays.empty);await page.getByText('Saved calendar · update unavailable',{exact:false}).first().waitFor();await page.screenshot({path:resolve(output,'stale-1280.png')});checks.push('stale-1280');
  await page.goto(qa.result.origin+'/editor/integrations?surface='+qa.result.editor.surface);
  await page.getByLabel('Email',{exact:true}).fill(qa.result.editor.email);await page.getByLabel('Password',{exact:true}).fill(qa.result.editor.password);await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('heading',{name:'Google Calendar',exact:true}).waitFor();await expect(page.getByRole('button',{name:'Connect Google Calendar',exact:true})).toBeDisabled();
  await page.setViewportSize({width:1440,height:900});await page.screenshot({path:resolve(output,'integrations-desktop.png')});
  await page.setViewportSize({width:390,height:844});await page.screenshot({path:resolve(output,'integrations-mobile.png'),fullPage:true});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.getByRole('button',{name:'Layout',exact:true}).click();await page.getByRole('button',{name:'Select Agenda',exact:true}).click();await page.getByLabel('Calendar view',{exact:true}).selectOption('day');await expect(page.getByLabel('Calendar view',{exact:true})).toHaveValue('day');await page.getByLabel('Calendar timezone',{exact:true}).fill('Invalid/Zone');await page.getByLabel('Calendar timezone',{exact:true}).blur();await page.getByRole('alert').filter({hasText:'Enter a valid IANA timezone'}).waitFor();
  await page.getByLabel('Calendar timezone',{exact:true}).fill('America/Los_Angeles');await page.getByLabel('Calendar timezone',{exact:true}).blur();await page.screenshot({path:resolve(output,'settings-mobile.png'),fullPage:true});checks.push('editor connection and widget settings, mobile overflow, timezone validation');
  // Synthetic metadata only: exercise selection/colors without adding any event fixtures to the UI.
  await page.route('**/api/frame/calendar/status',route=>route.fulfill({json:{configured:true,accounts:[]}}));
  await page.route('**/api/frame/calendar/calendars',route=>route.fulfill({json:{calendars:[{id:'qa-calendar-a',label:'QA calendar A (metadata fixture)',color:'#8465b0'},{id:'qa-calendar-b',label:'QA calendar B (metadata fixture)',color:'#087f83'}]}}));
  await page.getByRole('button',{name:'Refresh calendars',exact:true}).click();await page.getByRole('checkbox',{name:'QA calendar A (metadata fixture)',exact:true}).check();await page.getByRole('checkbox',{name:'QA calendar B (metadata fixture)',exact:true}).check();await page.getByLabel('Color · QA calendar A (metadata fixture)',{exact:true}).fill('#123456');
  await page.getByRole('button',{name:'Done',exact:true}).click();
  await page.getByRole('button',{name:'Save draft',exact:true}).click();await page.getByText('Draft saved. Your displays are unchanged.').waitFor();
  const saved=await qa.admin.collection('dashboards').getOne(qa.result.editor.surface),selection=saved.draft.widgets.find(w=>w.id==='agenda').settings;
  assert.deepEqual(selection.calendars,[{id:'qa-calendar-a',color:'#123456'},{id:'qa-calendar-b',color:'#087f83'}]);assert.equal(selection.timezone,'America/Los_Angeles');assert.equal(selection.calendarView,'day');
  checks.push('multiple calendar selection, configurable color and saved preferences');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[],'No frame/editor browser request may reach Google');
  await writeFile(resolve(output,'verification.json'),JSON.stringify({checks,errors,externalRequests:external,note:'Isolated empty cache and state fixtures; no Google account, credentials or invented events. Actual OAuth consent requires owner setup.'},null,2));
  console.log('Calendar browser checks passed: '+checks.join(', '));
}catch(e){if(page){await page.screenshot({path:resolve('.local/calendar-browser-failure.png'),fullPage:true});console.error(page.url(),(await page.locator('body').innerText()).slice(-10000));}throw e;}finally{if(browser)await browser.close();await qa.cleanup();}
