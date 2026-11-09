import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {initialLayout,initialEinkLayout,newPresetSettings} from '../src/lib/layout.ts';
import {upgradeSchedule,scheduleFor,scheduleAt,scheduleProblems,dayTimeline} from '../src/lib/schedule.ts';
import validator from '../pb_hooks/lib/layout.js';

const migration=readFileSync(new URL('../pb_migrations/1794250000_unified_schedule.js',import.meta.url),'utf8');
const plain=value=>JSON.parse(JSON.stringify(value));
function migrated(layout){
  let up;runInNewContext(migration,{migrate:fn=>up=fn});
  const values={layout:plain(layout),revision:4,photos:['private-photo'],publishedAt:'original-date'};
  const record={getString:key=>JSON.stringify(values[key]),getInt:key=>values[key],set:(k,v)=>values[k]=plain(v)};
  let saves=0;
  const app={runInTransaction:fn=>fn(app),findRecordsByFilter:name=>name==='publications'?[record]:[],save:()=>saves++};
  up(app);const first=plain(values);up(app);
  assert.deepEqual(values,first,'conversion is idempotent');
  assert.equal(saves,layout.theme.kind==='eink'?0:1);
  assert.deepEqual(values.photos,['private-photo']);assert.equal(values.publishedAt,'original-date');
  return values;
}

test('unified rules use their own seconds, exact boundaries and the default outside windows',()=>{
  const s={version:2,enabled:true,interval:90,rotation:['forecast','everyday'],windows:[
    {id:'work',days:[1,2,3,4,5],start:'09:00',end:'17:00',screens:['dashboard','everyday','forecast','calendar'],interval:25},
    {id:'evening',days:[1,2,3,4,5],start:'18:00',end:'19:00',screens:['calendar'],interval:60},
  ]};
  for(const [minute,key,interval] of [[539,'usual',90],[540,'block:work',25],[1019,'block:work',25],[1020,'usual',90],[1079,'usual',90],[1080,'block:evening',60],[1139,'block:evening',60],[1140,'usual',90]]){
    const result=scheduleAt(s,1,minute);assert.equal(result.key,key);assert.equal(result.interval,interval);
  }
  assert.equal(scheduleAt(s,0,600).key,'usual');
  const layout=initialLayout();layout.schedule=s;validator.validateLayout(layout);assert.deepEqual(scheduleProblems(s),[]);
  assert.deepEqual(dayTimeline(s,1).map(w=>[w.start,w.end,w.key]),[[0,540,'usual'],[540,1020,'block:work'],[1020,1080,'usual'],[1080,1140,'block:evening'],[1140,1440,'usual']]);
  s.windows=[{id:'overnight',days:[6],start:'23:00',end:'01:00',screens:['everyday','forecast'],interval:30}];
  assert.equal(scheduleAt(s,0,59).interval,30);assert.equal(scheduleAt(s,0,60).interval,90);
  delete s.windows[0].interval;assert.throws(()=>validator.validateLayout(layout),/interval/);assert.ok(scheduleProblems(s).length);
  s.windows[0].interval=14;assert.throws(()=>validator.validateLayout(layout),/interval/);assert.ok(scheduleProblems(s).length);
});

test('migration and cached-data conversion preserve legacy playback, content and screen order',()=>{
  for(const presentation of ['grid','horizon'])for(const view of ['everyday','forecast','calendar','rotate'])for(const rotating of [undefined,false,true])for(const state of ['none','active','paused']){
    const layout=initialLayout();Object.assign(layout.theme,{presentation,horizonView:view,rotationInterval:120});
    if(rotating!==undefined)layout.theme.rotateScreens=rotating;
    layout.presets={everyday:newPresetSettings(),forecast:newPresetSettings()};
    if(state!=='none')layout.schedule={enabled:state==='active',interval:30,rotation:['calendar','dashboard'],windows:[{id:'night',days:[6],start:'23:00',end:'01:00',screens:['forecast','everyday']}]};
    const content=plain({widgets:layout.widgets,presets:layout.presets,preferences:layout.preferences});
    const expectedStart=view==='rotate'?'everyday':view;
    const screens=['everyday','forecast',...(view==='calendar'?['calendar']:[])];
    const start=screens.indexOf(expectedStart);
    const fallback=presentation!=='horizon'?['dashboard']:(rotating??view==='rotate')?[...screens.slice(start),...screens.slice(0,start)]:[expectedStart];
    const converted=migrated(layout);
    const client=structuredClone(layout);upgradeSchedule(client);
    assert.deepEqual(plain(client),converted.layout,'persisted migration and cached publication conversion agree');
    assert.deepEqual(plain(scheduleFor(layout)),client.schedule);
    assert.deepEqual(plain({widgets:client.widgets,presets:client.presets,preferences:client.preferences}),content);
    assert.deepEqual(client.schedule.rotation,state==='active'?['calendar','dashboard']:fallback);
    assert.equal(client.schedule.interval,state==='active'?30:120);
    assert.equal(client.schedule.enabled,state!=='paused');
    if(state!=='none')assert.equal(client.schedule.windows[0].interval,30);
    assert.equal(client.theme.rotateScreens,undefined);assert.equal(client.theme.rotationInterval,undefined);
    validator.validateLayout(client);
  }
  const eink=initialEinkLayout();assert.deepEqual(migrated(eink).layout,eink);
});

test('later schedule edits survive repeated upgrades and Layout selection never changes playback',()=>{
  const layout=initialLayout();upgradeSchedule(layout);
  layout.schedule.rotation=['calendar','forecast'];layout.schedule.interval=47;
  layout.schedule.windows=[{id:'work',days:[1],start:'09:00',end:'17:00',screens:['everyday','dashboard'],interval:23}];
  const saved=plain(layout.schedule);
  layout.theme.presentation='horizon';layout.theme.horizonView='everyday';upgradeSchedule(layout);
  assert.deepEqual(layout.schedule,saved);
  validator.validateLayout(layout);
});

test('migration pages through large collections without repeating or skipping records',()=>{
  let up;runInNewContext(migration,{migrate:fn=>up=fn});
  const records=Array.from({length:205},()=>{
    const values={draft:initialLayout()};
    return {values,getString:k=>JSON.stringify(values[k]),set:(k,v)=>values[k]=plain(v)};
  });
  let saves=0;const offsets=[];
  const app={runInTransaction:fn=>fn(app),findRecordsByFilter:(name,filter,sort,limit,offset)=>{
    if(name!=='dashboards')return [];
    offsets.push(offset);return records.slice(offset,offset+limit);
  },save:()=>saves++};
  up(app);assert.deepEqual(offsets,[0,200]);assert.equal(saves,205);
  for(const record of records)assert.equal(record.values.draft.schedule.version,2);
  up(app);assert.equal(saves,205);
});
