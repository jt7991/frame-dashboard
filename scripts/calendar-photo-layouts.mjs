// Photo-layout comparison. Synthetic events are labelled Example. No Google account, token or credential is used.
import {chromium} from '@playwright/test';
import {createServer} from 'vite';
import {svelte} from '@sveltejs/vite-plugin-svelte';
import {mkdir,writeFile,rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const output=resolve('docs/screenshots/calendar-photo-layouts');
const fixture=resolve('.local/calendar-layout-fixture.html');
await mkdir(output,{recursive:true});
await mkdir(resolve('.local'),{recursive:true});
await writeFile(fixture,`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>
@font-face{font-family:'Frame Device';src:url('/fonts/nunito-sans.woff2') format('woff2');font-weight:400 800;font-style:normal;font-display:block}
html,body,#app{margin:0;width:1920px;height:1080px;background:#253e49}*{box-sizing:border-box}
</style></head><body><div id="app"></div><script type="module">
import {mount,unmount} from 'svelte';
import Horizon from '/src/lib/Horizon.svelte';
import {initialLayout,newCalendarPreset} from '/src/lib/layout.ts';
function build(photoLayout){
  const layout=initialLayout();
  layout.theme.presentation='horizon';
  layout.theme.horizonView='calendar';
  layout.theme.holiday='none';
  layout.theme.effects={level:'off',bats:false,spider:false,webs:false,snow:false,leaves:false,turkey:false};
  const preset=newCalendarPreset();
  preset.calendar={title:'Example week',calendarView:'week',timezone:'America/New_York',calendars:[{id:'example-home',color:'#8465b0'},{id:'example-school',color:'#087f83'}]};
  if(photoLayout&&photoLayout!=='columns')preset.calendar.photoLayout=photoLayout;
  layout.presets={calendar:preset};
  layout.preferences={clock:{title:'Time',timezone:'America/New_York',format:'12'},weather:{title:'Weather',unit:'fahrenheit'},photos:{title:'Example photos',photoIds:['fixture'],interval:30,fit:'cover',shuffle:false}};
  return layout;
}
window.show=async(photoLayout,photo)=>{
  if(window.view)await unmount(window.view);
  window.view=mount(Horizon,{target:document.querySelector('#app'),props:{layout:build(photoLayout),urls:{fixture:photo},mode:'display'}});
};
</script></body></html>`);

const events=[
  {id:'ex-1',calendarId:'example-home',title:'Example: school holiday',start:'2026-11-02',end:'2026-11-03',allDay:true},
  {id:'ex-2',calendarId:'example-school',title:'Example: dentist',start:'2026-11-02T09:00:00-05:00',end:'2026-11-02T10:00:00-05:00',allDay:false},
  {id:'ex-3',calendarId:'example-school',title:'Example: piano lesson',start:'2026-11-03T15:30:00-05:00',end:'2026-11-03T16:30:00-05:00',allDay:false},
  {id:'ex-4',calendarId:'example-home',title:'Example: soccer practice',start:'2026-11-04T18:00:00-05:00',end:'2026-11-04T19:00:00-05:00',allDay:false},
  {id:'ex-5',calendarId:'example-home',title:'Example: family photos',start:'2026-11-06',end:'2026-11-07',allDay:true},
  {id:'ex-6',calendarId:'example-school',title:'Example: school run',start:'2026-11-06T08:30:00-05:00',end:'2026-11-06T09:00:00-05:00',allDay:false},
  {id:'ex-7',calendarId:'example-home',title:'Example: lunch with grandparents',start:'2026-11-06T12:00:00-05:00',end:'2026-11-06T13:00:00-05:00',allDay:false},
  {id:'ex-8',calendarId:'example-home',title:'Example: grocery run',start:'2026-11-06T16:00:00-05:00',end:'2026-11-06T17:00:00-05:00',allDay:false},
  {id:'ex-9',calendarId:'example-school',title:'Example: farmers market',start:'2026-11-07T10:00:00-05:00',end:'2026-11-07T12:00:00-05:00',allDay:false},
  {id:'ex-10',calendarId:'example-home',title:'Example: birthday party',start:'2026-11-07T14:00:00-05:00',end:'2026-11-07T15:30:00-05:00',allDay:false},
  {id:'ex-11',calendarId:'example-home',title:'Example: quiet Sunday',start:'2026-11-08',end:'2026-11-09',allDay:true},
];
const photos=[['bright','/seasonal/winter.jpg'],['busy','/seasonal/christmas-room.jpg']];
const layouts=[['before','columns'],['stack','stack'],['frost','frost'],['card','card']];
let server,browser,page;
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
  async function render(photoLayout,photo){
    await page.evaluate(([layout,src])=>window.show(layout,src),[photoLayout,photo]);
    await page.locator('.backdrop').waitFor();
    await page.locator('.calendar-event strong').first().waitFor();
    await page.evaluate(()=>document.fonts.ready);
    const titles=await page.locator('.calendar-event strong').allTextContents();
    assert.ok(titles.length>0&&titles.every(title=>title.startsWith('Example:')),'visible events must be marked as examples');
    const overflow=await page.locator('.calendar').evaluate(node=>{
      const limit=node.getBoundingClientRect();
      return [...node.querySelectorAll('h2,h3,strong,.calendar-event span,footer')].filter(el=>{
        const box=el.getBoundingClientRect();
        return box.width>0&&(box.left<limit.left-1||box.right>limit.right+1||box.bottom>limit.bottom+1||box.top<limit.top-1);
      }).map(el=>el.textContent);
    });
    assert.deepEqual(overflow,[],'calendar text must stay inside the calendar');
  }
  for(const [name,photoLayout] of layouts){
    for(const [label,photo] of photos){
      await render(photoLayout,photo);
      if(name==='before'){
        assert.equal(await page.locator('.calendar.seven-days').count(),1);
        assert.equal(await page.locator('.calendar-days section').count(),7);
        assert.equal(await page.locator('.horizon.open-photo').count(),0);
        assert.equal(await page.locator('.calendar.photo').evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
      }
      if(name==='stack'){
        assert.equal(await page.locator('.calendar.layout-stack').count(),1);
        assert.equal(await page.locator('.calendar.seven-days').count(),0);
        assert.equal(await page.locator('.horizon.open-photo').count(),1);
      }
      const clippedTitles=await page.locator('.calendar.layout-stack strong,.calendar.layout-frost strong,.calendar.layout-card strong').evaluateAll(nodes=>nodes.filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.textContent));
      assert.deepEqual(clippedTitles,[],'photo layout titles must stay fully readable');
      if(name==='frost'){
        assert.notEqual(await page.locator('.calendar.layout-frost').evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
        assert.equal(await page.locator('.calendar.layout-frost .calendar-days').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),2);
        await page.getByText('Example: school holiday',{exact:true}).waitFor();
        await page.getByText('Example: quiet Sunday',{exact:true}).waitFor();
        const clippedDays=await page.locator('.calendar.layout-frost').evaluate(node=>{
          const days=node.querySelector('.calendar-days').getBoundingClientRect();
          return [...node.querySelectorAll('strong,h3')].filter(el=>{const box=el.getBoundingClientRect();return box.bottom>days.bottom+1||box.top<days.top-1;}).map(el=>el.textContent);
        });
        assert.deepEqual(clippedDays,[],'frost days must stay above the footer');
      }
      if(name==='card'){
        const box=await page.locator('.calendar.layout-card').boundingBox();
        assert.ok(box&&box.width<1920*0.6&&box.x<160,'today card stays compact and to the left');
        await page.getByRole('region',{name:'Coming up',exact:true}).waitFor();
        await page.getByText('Example: farmers market',{exact:true}).waitFor();
        const sunday=await page.getByText('Example: quiet Sunday',{exact:true}).boundingBox();
        const card=await page.locator('.calendar.layout-card').boundingBox();
        assert.ok(sunday&&card&&sunday.y>=card.y&&sunday.y+sunday.height<=card.y+card.height+1,'Sunday stays inside the today card');
      }
      await page.screenshot({path:resolve(output,`${name}-${label}.jpg`),type:'jpeg',quality:85});
    }
  }
  await page.locator('[data-calendar-day="2026-11-06"]').first().click();
  await page.getByRole('region',{name:'Fri, Nov 6 full agenda',exact:true}).waitFor();
  assert.equal(await page.locator('.calendar.layout-card').count(),0,'opening a day keeps the existing day agenda');
  await page.getByRole('button',{name:'Back',exact:true}).click();
  await page.locator('.calendar.layout-card').waitFor();
  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
  await writeFile(resolve(output,'verification.json'),JSON.stringify({
    viewport:'1920x1080',
    clock:'2026-11-06T14:42:00Z',
    photos:{bright:'public/seasonal/winter.jpg',busy:'public/seasonal/christmas-room.jpg'},
    layouts:layouts.map(([name])=>name),
    note:'Synthetic example events rendered by the photo calendar. No Google account, credential, token or live calendar was used.',
    errors,externalRequests:external,
  },null,2));
  console.log('Photo layout captures written to '+output);
}catch(error){
  if(page)await page.screenshot({path:resolve('.local/calendar-layout-failure.png'),fullPage:true}).catch(()=>{});
  throw error;
}finally{
  if(browser)await browser.close();
  if(server)await server.close();
  await rm(fixture,{force:true});
}
