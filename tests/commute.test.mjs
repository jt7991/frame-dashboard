import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import vm from 'node:vm';
import PocketBase from 'pocketbase';
import commute from '../pb_hooks/lib/commute.js';
import validator from '../pb_hooks/lib/layout.js';
import { initialLayout, newWidget, newPresetSettings, newCalendarPreset, sharedPreferences, surfaceCommute, withSurfacePreferences, asEink } from '../src/lib/layout.ts';
import { driveArrival, driveCheckedTime, driveDuration, mapsRoute } from '../src/lib/commute.ts';

const settings={origin:'123 Example Street, Example City, NY',destination:'456 Sample Road, Example City, NY'};
const layout=()=>({...initialLayout(), widgets:[{...newWidget('commute'),settings:{title:'Home to work',...settings}}]});

test('drive time supports an unset route and validates address bounds', () => {
  const empty={...initialLayout(),widgets:[newWidget('commute')]};
  assert.deepEqual(validator.validateLayout(empty),[]);
  assert.equal(commute.configured(empty.widgets[0].settings),false);
  assert.deepEqual(validator.validateLayout(layout()),[]);
  for (const invalid of [{origin:undefined}, {origin:1}, {origin:'x'.repeat(301)}, {destination:'bad\naddress'}]) {
    const value=layout(); Object.assign(value.widgets[0],{settings:{title:'Route',...settings,...invalid}});
    assert.throws(()=>validator.validateLayout(value));
  }
  assert.equal(asEink(layout()).widgets.some(w=>w.type==='commute'),false);
  const eink=layout();eink.theme.kind='eink';assert.throws(()=>validator.validateLayout(eink),/color/);
});

test('request uses a fixed Google endpoint, current traffic and minimal fields without client-controlled credentials', () => {
  let sent;
  const context={module:{exports:{}},$http:{send:options=>{sent=options;return {statusCode:200,json:{routes:[{duration:'1200.5s',distanceMeters:10000}]}};}}};
  vm.runInNewContext(readFileSync('pb_hooks/lib/commute.js','utf8'),context);
  const result=context.module.exports.estimate({...settings,url:'http://localhost',apiKey:'untrusted'},'server-key');
  assert.equal(sent.url,'https://routes.googleapis.com/directions/v2:computeRoutes');
  assert.equal(sent.timeout,10);
  assert.equal(sent.headers['X-Goog-Api-Key'],'server-key');
  assert.equal(sent.headers['X-Goog-FieldMask'],'routes.duration,routes.distanceMeters');
  const body=JSON.parse(sent.body);
  assert.deepEqual(body,{origin:{address:settings.origin},destination:{address:settings.destination},travelMode:'DRIVE',routingPreference:'TRAFFIC_AWARE_OPTIMAL',computeAlternativeRoutes:false,routeModifiers:{avoidTolls:false}});
  assert.equal(context.module.exports.requestBody({...settings,avoidTolls:true}).routeModifiers.avoidTolls,true);
  assert.equal(commute.REFRESH_MS,600000);
  assert.equal(commute.configured({...settings,avoidTolls:'yes'}),false);
  assert.equal(result.seconds,1200.5);
  assert.equal(result.distanceMeters,10000);
  assert.ok(result.fetchedAt>0);
  assert.equal(JSON.stringify(result).includes('server-key'),false);
});

test('missing, invalid and failed provider data never become invented drive times or expose upstream secrets', () => {
  for(const raw of [{},{routes:[]},{routes:[{duration:null,distanceMeters:20}]},{routes:[{duration:'NaNs',distanceMeters:20}]},{routes:[{duration:'120s',distanceMeters:-1}]}]) assert.throws(()=>commute.normalize(raw));
  assert.equal(commute.normalize({routes:[{duration:'0s',distanceMeters:0}]}).seconds,0);
  for(const status of [400,401,403,429,500]) {
    const context={module:{exports:{}},$http:{send:()=>({statusCode:status,json:{error:{message:'private-secret'}}})}};
    vm.runInNewContext(readFileSync('pb_hooks/lib/commute.js','utf8'),context);
    assert.throws(()=>context.module.exports.estimate(settings,'server-key'),error=>!error.message.includes('private-secret')&&!error.message.includes('server-key'));
  }
  const context={module:{exports:{}},$http:{send:()=>{throw Error('private-secret');}}};
  vm.runInNewContext(readFileSync('pb_hooks/lib/commute.js','utf8'),context);
  assert.throws(()=>context.module.exports.estimate(settings,'server-key'),error=>error.message==='Drive time is unavailable. Try again later.');
});

test('duration formatting and route links handle long drives and escaped addresses', () => {
  assert.equal(driveDuration(60),'1 min');assert.equal(driveDuration(61),'2 min');
  assert.equal(driveDuration(3600),'1 hr');assert.equal(driveDuration(3660),'1 hr 1 min');
  const url=new URL(mapsRoute('A & B #2','C? D'));
  assert.equal(url.origin,'https://www.google.com');assert.equal(url.searchParams.get('origin'),'A & B #2');
  assert.equal(url.searchParams.get('destination'),'C? D');assert.equal(url.searchParams.get('travelmode'),'driving');
});

test('arrival time uses the supplied departure clock, timezone and format across date/DST changes',()=>{
  const clock={timezone:'America/New_York'};
  assert.equal(driveArrival(1500,Date.parse('2026-11-06T13:00:00Z'),clock),'8:25 AM');
  assert.equal(driveArrival(1500,Date.parse('2026-11-06T13:01:00Z'),clock),'8:26 AM');
  assert.equal(driveArrival(1500,Date.parse('2026-11-07T04:50:00Z'),clock),'Nov 7, 12:15 AM');
  assert.equal(driveArrival(1500,Date.parse('2026-11-06T13:00:00Z'),{...clock,format:'24'}),'08:25');
  assert.equal(driveArrival(1800,Date.parse('2026-03-08T06:50:00Z'),clock),'3:20 AM');
  assert.doesNotThrow(()=>driveArrival(1500,Date.now(),{timezone:'invalid'}));
});

test('traffic check time shares the ETA timezone and clock format even on a UTC frame',()=>{
  const previous=process.env.TZ;
  process.env.TZ='UTC';
  try {
    const checkedAt=Date.parse('2026-11-09T12:03:00Z'), clock={timezone:'America/New_York'};
    assert.equal(driveCheckedTime(checkedAt),'12:03 PM');
    assert.equal(driveCheckedTime(checkedAt,clock),'7:03 AM');
    assert.equal(driveArrival(36*60,checkedAt,clock),'7:39 AM');
    assert.equal(driveCheckedTime(checkedAt,{...clock,format:'24'}),'07:03');
    assert.equal(driveCheckedTime(checkedAt,{timezone:'invalid'}),'12:03 PM');
    assert.equal(driveCheckedTime(checkedAt,{timezone:''}),'12:03 PM');
    assert.equal(driveCheckedTime(Date.parse('2026-03-08T06:59:00Z'),clock),'1:59 AM');
    assert.equal(driveCheckedTime(Date.parse('2026-03-08T07:00:00Z'),clock),'3:00 AM');
    assert.equal(driveCheckedTime(Date.parse('2026-11-01T05:30:00Z'),clock),'1:30 AM');
    assert.equal(driveCheckedTime(Date.parse('2026-11-01T06:30:00Z'),clock),'1:30 AM');
    assert.equal(driveCheckedTime(Date.parse('2026-11-10T05:00:00Z'),{...clock,format:'24'}),'00:00');
  } finally {
    if(previous===undefined)delete process.env.TZ;else process.env.TZ=previous;
  }
});

test('photo screens share the published route without needing a Dashboard widget', () => {
  const value=initialLayout();value.widgets=[];
  value.preferences={...sharedPreferences(value),commute:{title:'Home to work',...settings}};
  value.presets={everyday:{...newPresetSettings(),showDriveTime:true,positions:{driveTime:{x:5,y:-10,scale:.8,align:'left'}}},forecast:{...newPresetSettings(),showDriveTime:false}};
  assert.deepEqual(validator.validateLayout(value),[]);
  assert.deepEqual(commute.photoSettings(value),value.preferences.commute);
  assert.deepEqual(surfaceCommute(value),value.preferences.commute);
  const widget=newWidget('commute');widget.settings.origin='Old address';
  value.widgets=[widget];
  assert.equal(withSurfacePreferences(value,widget).settings.origin,settings.origin);
  assert.equal(commute.publishedSettings(value,widget.id).origin,settings.origin);
  value.presets.everyday.showDriveTime=false;
  assert.throws(()=>commute.photoSettings(value),/not enabled/);
  for(const invalid of ['true',1,null]){value.presets.everyday.showDriveTime=invalid;assert.throws(()=>validator.validateLayout(value),/visibility/);}
  value.presets.everyday.showDriveTime=true;value.preferences.commute.destination='x'.repeat(301);
  assert.throws(()=>validator.validateLayout(value),/addresses/);
  value.preferences.commute={title:'Work',...settings,avoidTolls:true};
  assert.deepEqual(validator.validateLayout(value),[]);
  value.preferences.commute.avoidTolls='true';assert.throws(()=>validator.validateLayout(value),/toll/);
});

test('drive time and next-event overlays coexist with Calendar and scheduled screens',()=>{
  const value=layout(),calendar=newWidget('calendar',4,0);
  calendar.settings.timezone='America/New_York';
  calendar.settings.calendars=[{id:'primary',color:'#123456'}];
  value.widgets.push(calendar);
  value.preferences={...sharedPreferences(value),commute:{title:'Home to work',...settings,avoidTolls:true}};
  value.presets={
    everyday:{...newPresetSettings(),showDriveTime:true,showNextEvent:true,positions:{driveTime:{x:2,y:-2},nextEvent:{x:0,y:0}}},
    calendar:{...newCalendarPreset(),calendar:calendar.settings},
  };
  value.schedule={enabled:true,interval:60,rotation:['everyday','calendar','dashboard'],windows:[]};
  assert.deepEqual(validator.validateLayout(value),[]);
  assert.equal(commute.photoSettings(value).avoidTolls,true);
  assert.equal(commute.publishedSettings(value,value.widgets[0].id).destination,settings.destination);
  value.presets.everyday.showNextEvent='true';
  assert.throws(()=>validator.validateLayout(value),/Next event/);
});

test('published route lookup excludes draft/other widget ids; throttle prevents repeat billed requests', () => {
  const value=layout();assert.equal(commute.publishedSettings(value,value.widgets[0].id).origin,settings.origin);
  assert.throws(()=>commute.publishedSettings(value,'other-id'));
  const handlers=new Map(),store=new Map();let calls=0;
  class APIError extends Error { constructor(status,message){super(message);this.status=status;} }
  let budgetBlocked=false;
  const context={routerAdd:(method,path,handler)=>handlers.set(method+path,handler),__hooks:'hooks',require:path=>path.endsWith('route-budget.js')?{reserve:()=>{if(budgetBlocked)throw Error('Budget reached');}}:({...commute,estimate:()=>{calls++;return {seconds:900,fetchedAt:Date.now()};}}),
    $apis:{requireAuth:()=>null},$os:{getenv:()=>'test-key'},$app:{store:()=>({get:key=>store.get(key),set:(key,value)=>store.set(key,value)})},ApiError:APIError,NotFoundError:class extends Error{},BadRequestError:class extends Error{}};
  vm.runInNewContext(readFileSync('pb_hooks/commute.pb.js','utf8'),context);
  const headers={},event={auth:{id:'device',getString:()=>'surface'},app:{findFirstRecordByFilter:()=>({getString:()=>JSON.stringify(value)})},request:{pathValue:()=>value.widgets[0].id},response:{header:()=>({set:(key,value)=>headers[key]=value})},json:(_status,data)=>data};
  const handler=handlers.get('GET/api/frame/commute/{widget}');handler(event);
  assert.equal(calls,1);assert.equal(headers['Cache-Control'],'private, no-store');
  assert.throws(()=>handler(event),error=>error.status===429);assert.equal(calls,1);
  assert.ok([...store.values()].every(value=>typeof value==='number'),'only throttle timestamps are stored');
  store.clear();budgetBlocked=true;assert.throws(()=>handler(event),error=>error.status===429);assert.equal(calls,1,'exhausted budget never contacts Google');
  assert.throws(()=>handlers.get('POST/api/frame/commute-preview')({...event,auth:{id:'editor'},requestInfo:()=>({body:settings})}),error=>error.status===429);
  assert.equal(calls,1,'manual editor checks cannot bypass the budget');
});

test('real PocketBase rejects unauthorized routes, draft access, and client route overrides', {timeout:30000}, async () => {
  const dir=await mkdtemp(resolve(tmpdir(),'frame-commute-'));
  const binary=resolve('.tools/pocketbase'),options=['--dir='+dir,'--migrationsDir='+resolve('pb_migrations'),'--hooksDir='+resolve('pb_hooks')];
  const password=randomBytes(24).toString('hex'),env={...process.env,GOOGLE_MAPS_ROUTES_API_KEY:''};
  const init=spawnSync(binary,['superuser','create','admin@example.test',password,...options],{encoding:'utf8',env});
  assert.equal(init.status,0,init.stdout+init.stderr);
  const server=spawn(binary,['serve','--http=127.0.0.1:18105','--hooksWatch=false',...options],{env,stdio:['ignore','pipe','pipe']});
  let logs='';server.stdout.on('data',value=>logs+=value);server.stderr.on('data',value=>logs+=value);
  try {
    const origin='http://127.0.0.1:18105';let ready=false;
    for(let i=0;i<100;i++){try{if((await fetch(origin+'/api/health')).ok){ready=true;break;}}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
    assert.ok(ready,logs);
    const admin=new PocketBase(origin);await admin.collection('_superusers').authWithPassword('admin@example.test',password);
    const user=await admin.collection('users').create({email:'commute@example.test',password,passwordConfirm:password});
    const editor=new PocketBase(origin);await editor.collection('users').authWithPassword(user.email,password);
    const anonymous=new PocketBase(origin),value=layout(),id=value.widgets[0].id;
    const surface=await editor.collection('dashboards').create({owner:user.id,title:'Route test',draft:value});
    const pair=await editor.send('/api/frame/devices/'+surface.id,{method:'POST'}),device=new PocketBase(origin);
    await device.collection('devices').authWithPassword(pair.email,pair.password);
    await editor.send('/api/frame/publish/'+surface.id,{method:'POST'});
    for(const client of [anonymous,device]) await assert.rejects(()=>client.send('/api/frame/commute-preview',{method:'POST',body:settings}),error=>[401,403].includes(error.status));
    await assert.rejects(()=>editor.send('/api/frame/commute/'+id),error=>[401,403].includes(error.status));
    const status=await editor.send('/api/frame/commute-status');assert.deepEqual(status,{configured:false});
    await assert.rejects(()=>device.send('/api/frame/commute-status'),error=>[401,403].includes(error.status));
    await assert.rejects(()=>editor.send('/api/frame/commute-preview',{method:'POST',body:{origin:''}}),error=>error.status===400);
    await assert.rejects(()=>editor.send('/api/frame/commute-preview',{method:'POST',body:settings}),error=>error.status===503&&/API key/.test(error.message));
    // New draft route cannot be queried until it is published.
    const draft=layout();await editor.collection('dashboards').update(surface.id,{draft});
    await assert.rejects(()=>device.send('/api/frame/commute/'+draft.widgets[0].id),error=>error.status===404);
    const other=await editor.collection('dashboards').create({owner:user.id,title:'Another route',draft});
    await editor.send('/api/frame/publish/'+other.id,{method:'POST'});
    await assert.rejects(()=>device.send('/api/frame/commute/'+draft.widgets[0].id,{query:{dashboard:other.id}}),error=>error.status===404);
    // Query-supplied endpoints never replace an unconfigured published route.
    const empty={...value,widgets:[{...newWidget('commute'),id}]};await editor.collection('dashboards').update(surface.id,{draft:empty});
    await editor.send('/api/frame/publish/'+surface.id,{method:'POST'});
    await assert.rejects(()=>device.send('/api/frame/commute/'+id,{query:settings}),error=>error.status===400);
    await assert.rejects(()=>device.send('/api/frame/photo-commute'),error=>error.status===404);
    const photo={...initialLayout(),widgets:[],preferences:{...sharedPreferences(initialLayout()),commute:{title:'Work',...settings}},presets:{everyday:{...newPresetSettings(),showDriveTime:true}}};
    await editor.collection('dashboards').update(surface.id,{draft:photo});
    await assert.rejects(()=>device.send('/api/frame/photo-commute'),error=>error.status===404,'draft-only photo route stays private');
    await editor.send('/api/frame/publish/'+surface.id,{method:'POST'});
    await assert.rejects(()=>device.send('/api/frame/photo-commute'),error=>error.status===503&&/API key/.test(error.message));
    for(const client of [anonymous,editor])await assert.rejects(()=>client.send('/api/frame/photo-commute'),error=>[401,403].includes(error.status));
    const response=await fetch(origin+'/api/frame/commute-status',{headers:{Authorization:editor.authStore.token}});
    assert.equal(response.headers.get('cache-control'),'private, no-store');
  } finally {
    const exited=new Promise(resolve=>server.once('exit',resolve));server.kill();await exited;
    await rm(dir,{recursive:true,force:true});
  }
});
