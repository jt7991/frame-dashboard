import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import lib from '../pb_hooks/lib/calendar.js';
import validator from '../pb_hooks/lib/layout.js';
import painter from '../pb_hooks/lib/calendar-page.js';
import {civilDay,calendarDays,onDay,eventsForDay,eventRange,fittingEventCount,nextCalendarEvent} from '../src/lib/calendar.ts';
const require=createRequire(import.meta.url);
const moment=require('../pb_hooks/lib/calendar-vendor/timezone.js');
const settings={title:'Calendar',calendarView:'agenda',timezone:'America/New_York',calendars:[{id:'household',color:'#8465b0'}]};
const layout=()=>({version:1,theme:{background:'#ffffff',foreground:'#000000',surface:'#ffffff',accent:'#8465b0',gap:16,radius:16,font:'system'},widgets:[{id:'calendar',type:'calendar',x:0,y:0,w:12,h:8,settings:structuredClone(settings)}]});
test('calendar layout allows all three views on color and e-ink, rejects secrets and invalid preferences',()=>{
  for(const view of ['agenda','day','week'])for(const eink of [false,true]){const l=layout();l.widgets[0].settings.calendarView=view;if(eink)l.theme.kind='eink';assert.deepEqual(validator.validateLayout(l),[]);}
  for(const photoLayout of ['columns','stack','frost','card']){const l=layout();l.widgets[0].settings.photoLayout=photoLayout;if(photoLayout==='frost')l.theme.kind='eink';assert.deepEqual(validator.validateLayout(l),[],'a previously saved photo layout must still validate');}
  for(const mutation of [s=>s.refresh_token='secret',s=>s.calendars[0].token='secret',s=>s.timezone='Invalid/Zone',s=>s.calendars[0].color='url(evil)',s=>s.calendars.push(s.calendars[0]),s=>s.calendars=Array.from({length:9},(_,i)=>({id:String(i),color:'#000000'})),s=>s.photoLayout='spreadsheet',s=>s.photoLayout='']){const l=layout();mutation(l.widgets[0].settings);assert.throws(()=>validator.validateLayout(l));}
});
test('normalization drops cancelled events and private provider fields; all-day exclusive end survives',()=>{
  const events=lib.normalize({items:[{id:'one',summary:'Real title',description:'private',attendees:[{email:'private'}],start:{date:'2026-11-05'},end:{date:'2026-11-07'}},{status:'cancelled',id:'deleted'}]},'a');
  assert.deepEqual(events,[{id:'one',calendarId:'a',title:'Real title',start:'2026-11-05',end:'2026-11-07',allDay:true}]);
  assert.deepEqual(lib.normalize({},'a'),[],'Google may omit an empty projected items array');
  assert.equal(onDay(events[0],'2026-11-06','America/New_York'),true);assert.equal(onDay(events[0],'2026-11-07','America/New_York'),false);
  assert.throws(()=>lib.normalize({items:[{start:{dateTime:'invalid'},end:{dateTime:'invalid'}}]},'a'));
});

test('account-scoped selections permit identical calendar IDs from different connections and reject malformed references',()=>{
  const l=layout(),s=l.widgets[0].settings;
  s.calendars=[{id:'shared',color:'#123456',connection:'aaaaaaaaaaaaaaa'},{id:'shared',color:'#654321',connection:'bbbbbbbbbbbbbbb'}];
  validator.validateLayout(l);assert.equal(lib.configured(s),true);
  s.calendars[1].connection='aaaaaaaaaaaaaaa';assert.throws(()=>validator.validateLayout(l));assert.equal(lib.configured(s),false);
  for(const bad of ['https://evil.test','',null,{},'123']){s.calendars[1].connection=bad;assert.throws(()=>validator.validateLayout(l));assert.equal(lib.configured(s),false);}
});
test('timezone midnight, DST, week boundaries and multi-day overlap',()=>{
  assert.equal(civilDay(new Date('2026-11-05T01:00:00Z'),'America/New_York'),'2026-11-04');
  assert.deepEqual(calendarDays(new Date('2026-11-05T12:00:00Z'),'America/New_York','week'),['2026-11-02','2026-11-03','2026-11-04','2026-11-05','2026-11-06','2026-11-07','2026-11-08']);
  assert.equal(moment('2026-03-08T06:59:00Z').tz('America/New_York').format('HH:mm'),'01:59');
  assert.equal(moment('2026-03-08T07:01:00Z').tz('America/New_York').format('HH:mm'),'03:01');
  const event={start:'2026-11-05T23:00:00-05:00',end:'2026-11-07T00:00:00-05:00',allDay:false};
  assert.equal(onDay(event,'2026-11-06','America/New_York'),true);assert.equal(onDay(event,'2026-11-07','America/New_York'),false);
});
test('script-free painter escapes titles and uses the selected timezone even with no events',()=>{
  const esc=s=>String(s).replaceAll('<','&lt;').replaceAll('>','&gt;');
  const widget={settings:{...settings,title:'<script>',calendarView:'day'}};
  const html=painter.render(widget,{status:'ready',events:[]},new Date('2026-11-05T01:00:00Z'),esc);
  assert.match(html,/Wed 4/);assert.match(html,/No events/);assert.doesNotMatch(html,/<script>/);
  const week=painter.render({settings:{...settings,calendarView:'week',photoLayout:'frost'}},{status:'ready',events:[]},new Date('2026-11-06T14:42:00Z'),esc);
  assert.match(week,/cached-week/);assert.doesNotMatch(week,/frost|backdrop/);
});

test('rolling agenda covers seven civil days across the DST change; full day includes every meeting in time order',()=>{
  const now=new Date('2026-11-06T14:42:00Z'),zone='America/New_York';
  assert.deepEqual(calendarDays(now,zone,'agenda'),['2026-11-06','2026-11-07','2026-11-08','2026-11-09','2026-11-10','2026-11-11','2026-11-12']);
  const meetings=Array.from({length:9},(_,i)=>({id:String(i),calendarId:'unit-fixture',title:'Synthetic unit fixture',start:`2026-11-06T${String(9+i).padStart(2,'0')}:00:00-05:00`,end:`2026-11-06T${String(9+i).padStart(2,'0')}:30:00-05:00`,allDay:false}));
  const allDay={id:'all-day',calendarId:'unit-fixture',title:'Synthetic unit fixture',start:'2026-11-06',end:'2026-11-07',allDay:true};
  const result=eventsForDay([...meetings].reverse().concat(allDay),'2026-11-06',zone);
  assert.equal(result.length,10);assert.equal(result[0].id,'all-day');assert.deepEqual(result.slice(1).map(e=>e.id),meetings.map(e=>e.id));
  assert.equal(eventRange(meetings[0],zone),'9:00 AM – 9:30 AM');assert.equal(eventRange(allDay,zone),'All day');
  assert.equal(eventsForDay([allDay],'2026-11-07',zone).length,0,'all-day end remains exclusive');
});

test('day capacity uses rendered event heights and reserves a counter only for genuine overflow',()=>{
  assert.equal(fittingEventCount([60,120,180,240,300,360,420,480],500,30),8,'no arbitrary event cap');
  assert.equal(fittingEventCount([60,120,180,240,300,360,420,480,540],500,30),7);
  assert.equal(fittingEventCount([80,230,310],250,30),1,'wrapped titles consume actual space');
  assert.equal(fittingEventCount([70,70,140,140,210,210],160,20),4,'two-column rows fit together');
  assert.equal(fittingEventCount([],0,30),0);assert.equal(fittingEventCount([100],90,30),0);
  assert.equal(fittingEventCount([100],100,30),1,'do not reserve unnecessary counter space');
});

test('next event uses selected-zone civil days, skips ended events and advances without a new cache',()=>{
  const now=new Date('2026-11-06T14:42:00Z'),zone='America/New_York';
  const event=(id,start,end,allDay=false)=>({id,calendarId:'unit-fixture',title:'Synthetic unit fixture',start,end,allDay});
  const ended=event('ended','2026-11-06T13:00:00Z','2026-11-06T14:00:00Z');
  const ongoing=event('ongoing','2026-11-06T14:00:00Z','2026-11-06T15:00:00Z');
  const upcoming=event('next','2026-11-06T16:00:00Z','2026-11-06T17:00:00Z');
  const allDay=event('all-day','2026-11-06','2026-11-07',true);
  const tomorrow=event('tomorrow','2026-11-07','2026-11-08',true);
  const beyond=event('beyond','2026-11-13T14:00:00Z','2026-11-13T15:00:00Z');
  assert.deepEqual(nextCalendarEvent([beyond,tomorrow,allDay,upcoming,ongoing,ended],now,zone),{event:upcoming,ongoing:false});
  assert.deepEqual(nextCalendarEvent([allDay,ongoing,ended],now,zone),{event:ongoing,ongoing:true});
  assert.deepEqual(nextCalendarEvent([allDay,ended],now,zone),{event:allDay,ongoing:true});
  assert.equal(nextCalendarEvent([ended,beyond],now,zone),null);
  assert.equal(nextCalendarEvent([allDay],new Date('2026-11-07T05:00:00Z'),zone),null,'exclusive end at local midnight');
  assert.equal(nextCalendarEvent([tomorrow,upcoming],new Date('2026-11-06T17:00:00Z'),zone).event.id,'tomorrow');
  const localTomorrow=event('local','2026-11-07T02:00:00Z','2026-11-07T03:00:00Z');
  assert.equal(nextCalendarEvent([tomorrow,localTomorrow],now,zone).event.id,'local','sort in selected timezone');
});
