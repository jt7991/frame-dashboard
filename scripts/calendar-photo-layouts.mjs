// Final photo day captures. Event titles start with "Example:". No Google account or credential is used.
import {chromium} from '@playwright/test';
import {createServer} from 'vite';
import {svelte} from '@sveltejs/vite-plugin-svelte';
import {mkdir,writeFile,rm,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const output=resolve('docs/screenshots/calendar-photo-layouts');
const artifacts='/opt/cursor/artifacts';
const fixture=resolve('.local/calendar-layout-fixture.html');
await mkdir(output,{recursive:true});
await mkdir(artifacts,{recursive:true});
await mkdir(resolve('.local'),{recursive:true});
await writeFile(fixture,`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>
@font-face{font-family:'Frame Device';src:url('/fonts/nunito-sans.woff2') format('woff2');font-weight:400 800;font-style:normal;font-display:block}
html,body,#app{margin:0;width:1920px;height:1080px;background:#253e49}*{box-sizing:border-box}
</style></head><body><div id="app"></div><script type="module">
import {mount,unmount} from 'svelte';
import Horizon from '/src/lib/Horizon.svelte';
import {initialLayout,newCalendarPreset} from '/src/lib/layout.ts';
function build(){
  const layout=initialLayout();
  layout.theme.presentation='horizon';
  layout.theme.horizonView='calendar';
  layout.theme.holiday='none';
  layout.theme.effects={level:'off',bats:false,spider:false,webs:false,snow:false,leaves:false,turkey:false};
  const preset=newCalendarPreset();
  preset.calendar={title:'Example day',calendarView:'day',timezone:'America/New_York',photoLayout:'stack',calendars:[{id:'example-home',color:'#8465b0'},{id:'example-school',color:'#087f83'}]};
  layout.presets={calendar:preset};
  layout.preferences={clock:{title:'Time',timezone:'America/New_York',format:'12'},weather:{title:'Weather',unit:'fahrenheit'},photos:{title:'Example photos',photoIds:['fixture'],interval:30,fit:'cover',shuffle:false}};
  return layout;
}
window.show=async photo=>{
  if(window.view)await unmount(window.view);
  window.view=mount(Horizon,{target:document.querySelector('#app'),props:{layout:build(),urls:{fixture:photo},mode:'display'}});
};
</script></body></html>`);

const day=[
  {id:'ex-1',calendarId:'example-home',title:'Example: family photos',start:'2026-11-06',end:'2026-11-07',allDay:true},
  {id:'ex-2',calendarId:'example-school',title:'Example: school run',start:'2026-11-06T07:30:00-05:00',end:'2026-11-06T08:00:00-05:00',allDay:false},
  {id:'ex-3',calendarId:'example-school',title:'Example: morning standup',start:'2026-11-06T09:00:00-05:00',end:'2026-11-06T09:30:00-05:00',allDay:false},
  {id:'ex-4',calendarId:'example-home',title:'Example: dentist',start:'2026-11-06T10:30:00-05:00',end:'2026-11-06T11:15:00-05:00',allDay:false},
  {id:'ex-5',calendarId:'example-home',title:'Example: lunch with grandparents',start:'2026-11-06T12:00:00-05:00',end:'2026-11-06T13:00:00-05:00',allDay:false},
  {id:'ex-6',calendarId:'example-school',title:'Example: soccer practice',start:'2026-11-06T14:00:00-05:00',end:'2026-11-06T15:30:00-05:00',allDay:false},
  {id:'ex-7',calendarId:'example-home',title:'Example: grocery run',start:'2026-11-06T16:00:00-05:00',end:'2026-11-06T17:00:00-05:00',allDay:false},
  {id:'ex-8',calendarId:'example-home',title:'Example: birthday party',start:'2026-11-06T18:30:00-05:00',end:'2026-11-06T20:00:00-05:00',allDay:false},
];
const many=[{id:'ex-0',calendarId:'example-home',title:'Example: family photos',start:'2026-11-06',end:'2026-11-07',allDay:true},
  ...Array.from({length:14},(_,i)=>{const hour=7+i;return {id:'ex-'+(i+1),calendarId:i%2?'example-school':'example-home',title:'Example: event '+(i+1),start:`2026-11-06T${String(hour).padStart(2,'0')}:00:00-05:00`,end:`2026-11-06T${String(hour).padStart(2,'0')}:30:00-05:00`,allDay:false};})];
const shots=[['day-final-bright.jpg','/seasonal/winter.jpg',day],['day-final-busy.jpg','/seasonal/christmas-room.jpg',day],['day-final-many.jpg','/seasonal/winter.jpg',many]];
let server,browser,page,events=day;
const errors=[],external=[];
try{
  server=await createServer({configFile:false,plugins:[svelte()],logLevel:'error',root:process.cwd(),server:{host:'127.0.0.1',port:0}});
  await server.listen();
  const origin=`http://127.0.0.1:${server.httpServer.address().port}`;
  browser=await chromium.launch({headless:true,channel:process.env.PLAYWRIGHT_CHANNEL||undefined});
  const context=await browser.newContext({viewport:{width:1920,height:1080},timezoneId:'America/New_York',deviceScaleFactor:1});
  page=await context.newPage();
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{const url=request.url();if(!url.startsWith(origin)&&!url.startsWith('data:'))external.push(url);});
  await page.route('**/api/frame/preset-calendar',route=>route.fulfill({json:{status:'ready',events,fetchedAt:Date.parse('2026-11-06T14:42:00Z')}}));
  await page.clock.install({time:new Date('2026-11-06T14:42:00Z')});
  await page.clock.pauseAt(new Date('2026-11-06T14:42:00Z'));
  await page.goto(`${origin}/.local/calendar-layout-fixture.html`);
  await page.waitForFunction(()=>typeof window.show==='function');
  for(const [file,photo,fixtureEvents] of shots){
    events=fixtureEvents;
    await page.evaluate(src=>window.show(src),photo);
    await page.locator('.backdrop').waitFor();
    await page.locator('.calendar.day-detail .calendar-event strong').first().waitFor();
    await page.evaluate(()=>document.fonts.ready);
    const titles=await page.locator('.calendar-event strong').evaluateAll(nodes=>nodes.filter(el=>getComputedStyle(el).visibility!=='hidden'&&el.getClientRects().length).map(el=>el.textContent));
    assert.ok(titles.length>0&&titles.every(title=>title.startsWith('Example:')),file+' must show example events');
    assert.equal(await page.locator('.calendar.week').count(),0);
    assert.equal(await page.locator('.horizon.open-photo').count(),1);
    assert.equal(await page.locator('.calendar.day-detail .calendar-day-list').evaluate(el=>getComputedStyle(el).display),'flex');
    if(file==='day-final-many.jpg'){
      assert.ok(fixtureEvents.length>=8);
      await page.locator('.calendar-overflow:not(.omitted)').waitFor();
      assert.match(await page.locator('.calendar-overflow:not(.omitted)').innerText(),/\+\d+ more/);
    }
    await page.screenshot({path:resolve(output,file),type:'jpeg',quality:85});
    await copyFile(resolve(output,file),resolve(artifacts,file));
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
  await writeFile(resolve(output,'verification.json'),JSON.stringify({viewport:'1920x1080',clock:'2026-11-06T14:42:00Z',view:'day',note:'Synthetic example events for the stacked photo day. A saved photoLayout value is present and ignored. No Google account, credential, token or live calendar was used.',errors,externalRequests:external},null,2));
  console.log('Final photo day captures written');
}catch(error){
  if(page)await page.screenshot({path:resolve('.local/calendar-layout-failure.png'),fullPage:true}).catch(()=>{});
  throw error;
}finally{
  if(browser)await browser.close();
  if(server)await server.close();
  await rm(fixture,{force:true});
}
