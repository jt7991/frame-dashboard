// Isolated renderer fixture; never authenticates or modifies saved surfaces.
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const output = '.impeccable/review/thanksgiving';
await mkdir(output, { recursive: true });
const fixture = `${output}/fixture-${randomUUID()}.html`;
await writeFile(fixture, `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}*{box-sizing:border-box}</style></head><body><div id="app"></div><div id="settings"></div><script type="module">
import {mount,unmount} from 'svelte';
import Surface from '/src/lib/Surface.svelte';
import SeasonalSettings from '/src/lib/SeasonalSettings.svelte';
import {initialLayout} from '/src/lib/layout.ts';
// Preload the lazy effect module before advancing the mocked animation clock.
await import('/src/lib/seasonal-effects.ts');
window.stopFixture=async()=>{await unmount(window.surface);window.surface=null;};
window.ready=async (options={})=>{
 if(window.surface)await unmount(window.surface);if(window.settings)await unmount(window.settings);
 const layout=initialLayout();layout.theme.holiday=options.holiday||'thanksgiving';layout.theme.effects={level:'standard',...options.effects};
 if(options.view){layout.theme.presentation='horizon';layout.theme.horizonView=options.view;}
 layout.widgets.find(w=>w.type==='photos').settings.photoIds=['fixture'];
 window.fixtureLayout=layout;
 window.surface=mount(Surface,{target:document.querySelector('#app'),props:{layout,urls:{fixture:'/seasonal/sky.jpg'}}});
 window.settings=mount(SeasonalSettings,{target:document.querySelector('#settings'),props:{theme:layout.theme}});
};
await window.ready();
</script></body></html>`);
let server, browser;
const errors = [];
try {
 server = await createServer({configFile:false, plugins:[svelte()], logLevel:'error',
  define:{__FRAME_BUILD_ID__:JSON.stringify('thanksgiving-check')}, server:{host:'127.0.0.1',port:0}});
 await server.listen();
 const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
 browser = await chromium.launch({headless:true,channel:process.env.PLAYWRIGHT_CHANNEL || undefined});
 const context = await browser.newContext({viewport:{width:1920,height:1080}});
 const page = await context.newPage(); page.on('pageerror', error=>errors.push(error.message));
 // Keep leaf placement and visit intervals reproducible in screenshots.
 await page.addInitScript(()=>{let seed=42;Math.random=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296);});
 await page.clock.install({time:new Date('2026-11-02T17:00:00Z')});
 await page.clock.pauseAt(new Date('2026-11-02T17:00:01Z'));
 await page.goto(`${origin}/${fixture}`); await page.waitForFunction(()=>window.surface);
 assert.deepEqual(await page.getByLabel('Seasonal theme',{exact:true}).locator('option').evaluateAll(options=>options.map(o=>o.value).sort()),['auto','christmas','halloween','none','thanksgiving']);
 // Load the sprite before advancing mocked time, so asynchronous decoding is deterministic.
 await page.evaluate(async()=>{await (await import('/src/lib/thanksgiving-canvas.ts')).prepareTurkeyAtlas();});
 const sprite=await page.evaluate(async()=>{
  const image=await (await import('/src/lib/thanksgiving-canvas.ts')).prepareTurkeyAtlas();
  const {TURKEY_SPRITE:s}=await import('/src/lib/turkey-sprite.ts');
  const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
  const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  let transparentEdges=true,whiteDetails=0;
  for(let frame=0;frame<s.frames;frame++){
   const x=frame%s.columns*s.cell,y=Math.floor(frame/s.columns)*s.cell;
   for(let i=0;i<s.cell;i++)for(const [px,py] of [[x+i,y],[x+i,y+s.cell-1],[x,y+i],[x+s.cell-1,y+i]])if(pixels[(py*canvas.width+px)*4+3])transparentEdges=false;
  }
  for(let i=0;i<pixels.length;i+=4)if(pixels[i+3]>200&&pixels[i]>245&&pixels[i+1]>245&&pixels[i+2]>245)whiteDetails++;
  return {dimensions:[canvas.width,canvas.height],transparentEdges,whiteDetails};
 });
 assert.deepEqual(sprite.dimensions,[1920,2720]);assert.equal(sprite.transparentEdges,true,'all 198 frames have clear edges, without an opaque background');
 assert.ok(sprite.whiteDetails>100,'white sneaker details survive background conversion');
 const hasInk = () => {
  const c=document.querySelector('canvas'),pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
  return pixels.some((value,i)=>i%4===3&&value>0);
 };
 const effect = () => document.querySelector('canvas').dataset.effect || null;
 await page.clock.runFor(5500);
 assert.equal(await page.evaluate(effect),'leaves'); assert.equal(await page.evaluate(hasInk),true);
 assert.deepEqual(await page.locator('canvas').evaluate(c=>[c.width,c.height,c.dataset.count]),[1280,720,'34']);
 await page.screenshot({path:`${output}/leaves-desktop.png`});
 await page.clock.runFor(13000);
 assert.equal(await page.evaluate(effect),'leaves');assert.equal(await page.evaluate(hasInk),true,'leaves recycle beyond the old 16-second pass');
 await page.clock.runFor(15000);
 assert.equal(await page.evaluate(effect),'leaves');assert.equal(await page.evaluate(hasInk),true,'leaves remain visible after 30 seconds');
 await page.screenshot({path:`${output}/leaves-desktop-extended.png`});
 await page.clock.runFor(9000);assert.equal(await page.evaluate(effect),null);assert.equal(await page.evaluate(hasInk),false);
 await page.clock.runFor(18000);assert.equal(await page.evaluate(effect),null,'quiet interval after leaves');
 for(let i=0;i<20&&await page.evaluate(effect)!=='turkey';i++)await page.clock.runFor(1000);
 assert.equal(await page.evaluate(effect),'turkey');
 await page.clock.runFor(3500);assert.equal(await page.evaluate(hasInk),true);
 const turkeyBounds=await page.locator('canvas').evaluate(c=>{
  const p=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let min=720,max=0;
  for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++)if(p[(y*c.width+x)*4+3]){min=Math.min(min,y);max=Math.max(max,y);}
  return {min,max};
 });
 assert.ok(turkeyBounds.min>480&&turkeyBounds.min<550&&turkeyBounds.max<720,'larger turkey stays within the bottom third');
 await page.screenshot({path:`${output}/turkey-desktop.png`});
 await page.emulateMedia({reducedMotion:'reduce'});await page.clock.runFor(100);
 assert.equal(await page.evaluate(effect),null);assert.equal(await page.evaluate(hasInk),false);
 await page.clock.runFor(100000);assert.equal(await page.evaluate(effect),null);
 await page.emulateMedia({reducedMotion:'no-preference'});

 // Independent switches, all full-screen presets, smaller screens and subtle density.
 await page.setViewportSize({width:390,height:844});
 await page.evaluate(()=>window.ready({effects:{level:'subtle',turkey:false}}));
 await page.clock.runFor(5000);assert.equal(await page.evaluate(effect),'leaves');
 assert.equal(await page.locator('canvas').getAttribute('data-count'),'16');
 await page.screenshot({path:`${output}/leaves-mobile.png`});
 await page.setViewportSize({width:1920,height:1080});
 for(const view of [undefined,'everyday','forecast']){
  await page.evaluate(view=>window.ready({view,holiday:'auto',effects:{leaves:false}}),view);
  await page.clock.runFor(5000);assert.equal(await page.evaluate(effect),'turkey');assert.equal(await page.evaluate(hasInk),true);
  assert.equal(await page.locator('.seasonal-settings strong').textContent(),'Thanksgiving','Automatic selects Thanksgiving on November 2 in every full-screen view');
  if(view)await page.screenshot({path:`${output}/turkey-${view}.png`});
 }
 await page.setViewportSize({width:390,height:844});
 await page.evaluate(()=>window.ready({effects:{leaves:false}}));await page.clock.runFor(5000);
 const physicalRatio=await page.locator('canvas').evaluate(c=>{
  const p=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let x1=c.width,x2=0,y1=c.height,y2=0;
  for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++)if(p[(y*c.width+x)*4+3]>64){x1=Math.min(x1,x);x2=Math.max(x2,x);y1=Math.min(y1,y);y2=Math.max(y2,y);}
  const r=c.getBoundingClientRect();return ((x2-x1)*r.width/c.width)/((y2-y1)*r.height/c.height);
 });
 assert.ok(physicalRatio>.65&&physicalRatio<1.5,'portrait preview preserves turkey proportions');
 await page.screenshot({path:`${output}/turkey-mobile.png`});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);

 // Visibility cancellation and a fresh quiet interval on resuming.
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});
 assert.equal(await page.evaluate(effect),null);assert.equal(await page.evaluate(hasInk),false);
 await page.clock.runFor(100000);assert.equal(await page.evaluate(effect),null);
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));});
 await page.clock.runFor(19000);assert.equal(await page.evaluate(effect),null);
 for(let i=0;i<17&&await page.evaluate(effect)!=='turkey';i++)await page.clock.runFor(1000);
 assert.equal(await page.evaluate(effect),'turkey');

 for(const options of [{effects:{leaves:false,turkey:false}},{effects:{level:'off'}},{holiday:'none'},{holiday:'valentine'}]){
  await page.evaluate(options=>window.ready(options),options);await page.clock.runFor(100000);
  assert.equal(await page.evaluate(effect),null);assert.equal(await page.evaluate(hasInk),false);
 }
 await page.evaluate(()=>window.ready({effects:{leaves:false}}));await page.clock.runFor(5000);
 await page.evaluate(()=>window.stopFixture());
 assert.equal(await page.locator('canvas').count(),0);await page.clock.runFor(100000);
 const settings=page.locator('.seasonal-settings');await settings.locator('summary').click();
 await page.getByRole('checkbox',{name:'Falling leaves',exact:true}).check();
 await page.getByRole('checkbox',{name:'Running turkey',exact:true}).uncheck();
 assert.deepEqual(await page.evaluate(()=>[window.fixtureLayout.theme.effects.leaves,window.fixtureLayout.theme.effects.turkey]),[true,false]);
 assert.deepEqual(errors,[]);
 console.log('Thanksgiving browser checks passed: leaves, sprite cycle, bounded passes, quiet intervals, independent controls, all views, mobile, reduced motion, visibility and teardown.');
} finally {
 await browser?.close();await server?.close();await unlink(fixture);
}
