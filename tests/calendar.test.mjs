import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import lib from '../pb_hooks/lib/calendar.js';
import validator from '../pb_hooks/lib/layout.js';
import painter from '../pb_hooks/lib/calendar-page.js';
import {civilDay,calendarDays,onDay} from '../src/lib/calendar.ts';
const require=createRequire(import.meta.url);
const moment=require('../pb_hooks/lib/calendar-vendor/timezone.js');
const settings={title:'Calendar',calendarView:'agenda',timezone:'America/New_York',calendars:[{id:'household',color:'#8465b0'}]};
const layout=()=>({version:1,theme:{background:'#ffffff',foreground:'#000000',surface:'#ffffff',accent:'#8465b0',gap:16,radius:16,font:'system'},widgets:[{id:'calendar',type:'calendar',x:0,y:0,w:12,h:8,settings:structuredClone(settings)}]});
test('calendar layout allows all three views on color and e-ink, rejects secrets and invalid preferences',()=>{
  for(const view of ['agenda','day','week'])for(const eink of [false,true]){const l=layout();l.widgets[0].settings.calendarView=view;if(eink)l.theme.kind='eink';assert.deepEqual(validator.validateLayout(l),[]);}
  for(const mutation of [s=>s.refresh_token='secret',s=>s.calendars[0].token='secret',s=>s.timezone='Invalid/Zone',s=>s.calendars[0].color='url(evil)',s=>s.calendars.push(s.calendars[0]),s=>s.calendars=Array.from({length:9},(_,i)=>({id:String(i),color:'#000000'}))]){const l=layout();mutation(l.widgets[0].settings);assert.throws(()=>validator.validateLayout(l));}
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
});
