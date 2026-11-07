import {test} from 'node:test';
import assert from 'node:assert/strict';
import validator from '../pb_hooks/lib/layout.js';
import {initialLayout,asEink,newPresetSettings} from '../src/lib/layout.ts';
import {newSchedule,scheduleAt,scheduleTime,scheduleProblems,dayTimeline,windowActive} from '../src/lib/schedule.ts';

const block=(id,start,end,days=[0,1,2,3,4,5,6],screens=['forecast'])=>({id,start,end,days,screens});
const example=()=>({enabled:true,interval:60,rotation:['everyday','forecast'],windows:[block('early','05:00','06:00',undefined,['everyday']),block('morning','06:00','09:00')]});
test('adjacent overrides use inclusive starts, exclusive ends and an automatic fallback',()=>{
  const s=example();
  for(const [minute,key] of [[299,'usual'],[300,'block:early'],[359,'block:early'],[360,'block:morning'],[539,'block:morning'],[540,'usual'],[1439,'usual']])assert.equal(scheduleAt(s,1,minute).key,key);
  assert.deepEqual(scheduleProblems(s),[]);
  const layout=initialLayout();layout.schedule=s;validator.validateLayout(layout);
  assert.deepEqual(dayTimeline(s,1).map(s=>[s.start,s.end,s.key]),[[0,300,'usual'],[300,360,'block:early'],[360,540,'block:morning'],[540,1440,'usual']]);
});
test('overnight blocks belong to their start day, including Sunday rollover',()=>{
  const w=block('night','22:00','06:00',[0]);
  assert.equal(windowActive(w,0,1320),true);assert.equal(windowActive(w,1,359),true);
  assert.equal(windowActive(w,1,360),false);assert.equal(windowActive(w,0,359),false);
  const s=example();s.windows=[block('sat','22:00','06:00',[6])];
  assert.equal(scheduleAt(s,0,359).key,'block:sat');assert.equal(scheduleAt(s,0,360).key,'usual');
  const layout=initialLayout();layout.schedule=s;validator.validateLayout(layout);
});
test('overlaps are rejected across midnight and the weekly boundary; touching blocks are allowed',()=>{
  for(const windows of [
    [block('a','05:00','07:00'),block('b','06:00','09:00')],
    [block('a','22:00','06:00',[5]),block('b','05:00','08:00',[6])],
    [block('a','22:00','06:00',[6]),block('b','05:00','08:00',[0])],
    [block('a','22:00','06:00',[1]),block('b','23:00','02:00',[1])],
  ]){
    const layout=initialLayout();layout.schedule={...example(),windows};
    assert.throws(()=>validator.validateLayout(layout),/overlap/);
    assert.ok(scheduleProblems(layout.schedule).some(s=>s.includes('overlap')));
  }
  const layout=initialLayout();layout.schedule={...example(),windows:[block('a','22:00','06:00',[6]),block('b','06:00','08:00',[0])]};validator.validateLayout(layout);assert.deepEqual(scheduleProblems(layout.schedule),[]);
});
test('timezone conversion follows civil time through DST and independent device zones',()=>{
  assert.deepEqual(scheduleTime(new Date('2026-11-02T11:30:00Z'),'America/New_York'),{day:1,minute:390});
  assert.deepEqual(scheduleTime(new Date('2026-11-02T11:30:00Z'),'Asia/Tokyo'),{day:1,minute:1230});
  assert.deepEqual(scheduleTime(new Date('2026-11-01T05:30:00Z'),'America/New_York'),{day:0,minute:90});
  assert.deepEqual(scheduleTime(new Date('2026-11-01T06:30:00Z'),'America/New_York'),{day:0,minute:90});
  assert.deepEqual(scheduleTime(new Date('2026-03-08T06:59:00Z'),'America/New_York'),{day:0,minute:119});
  assert.deepEqual(scheduleTime(new Date('2026-03-08T07:00:00Z'),'America/New_York'),{day:0,minute:180});
  const date=new Date('2026-11-02T11:30:00Z');
  assert.deepEqual(scheduleTime(date,'Invalid/Zone'),scheduleTime(date,''));
});
test('new schedules preserve the existing display and rotation order until explicitly changed',()=>{
  const layout=initialLayout();assert.deepEqual(newSchedule(layout).rotation,['dashboard']);
  layout.theme.presentation='horizon';layout.theme.horizonView='forecast';
  assert.deepEqual(newSchedule(layout).rotation,['forecast']);
  layout.theme.rotateScreens=true;layout.theme.rotationInterval=120;
  assert.deepEqual(newSchedule(layout).rotation,['forecast','everyday']);assert.equal(newSchedule(layout).interval,120);
  layout.theme.horizonView='calendar';layout.presets={calendar:{...newPresetSettings(),calendar:{title:'Calendar',calendars:[]}}};
  assert.deepEqual(newSchedule(layout).rotation,['calendar','everyday','forecast']);
  const s=example();s.enabled=false;assert.equal(scheduleAt(s,1,330).key,'usual');
});
test('malformed schedules fail layout validation and e-ink conversion drops scheduling',()=>{
  for(const change of [
    s=>s.rotation=[],s=>s.rotation=['everyday','everyday'],s=>s.rotation=['unknown'],
    s=>s.interval=0,s=>s.interval=15.5,s=>s.enabled='yes',s=>s.windows=null,
    s=>s.windows[0].days=[],s=>s.windows[0].days=[7],s=>s.windows[0].days=[1,1],
    s=>s.windows[0].start='24:00',s=>s.windows[0].start='6:00',s=>s.windows[0].end=s.windows[0].start,
    s=>s.windows[0].screens=[],s=>s.windows[0].screens=['https://bad.test'],s=>s.windows[1].id=s.windows[0].id,
    s=>s.windows=Array.from({length:33},(_,i)=>block(String(i),'05:00','06:00')),
  ]){const layout=initialLayout();layout.schedule=example();change(layout.schedule);assert.throws(()=>validator.validateLayout(layout));}
  const layout=initialLayout();layout.schedule=example();const eink=asEink(layout);assert.equal(eink.schedule,undefined);
  eink.schedule=example();assert.throws(()=>validator.validateLayout(eink),/color displays/);
});
