import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,mkdir,readdir,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
import {createServer} from 'node:net';
import PocketBase from 'pocketbase';

test('multi-account migration preserves legacy pairing/cache and isolates mixed-account removal',{timeout:45000},async()=>{
  const dir=await mkdtemp(resolve(tmpdir(),'frame-calendar-migration-')),old=resolve(dir,'old');await mkdir(old);
  for(const name of await readdir('pb_migrations'))if(name!=='1794000100_calendar_accounts.js')await copyFile(resolve('pb_migrations',name),resolve(old,name));
  const probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
  const binary=resolve('.tools/pocketbase'),origin='http://127.0.0.1:'+port,password=randomBytes(24).toString('hex');
  const args=migrations=>['--dir='+resolve(dir,'data'),'--migrationsDir='+migrations,'--hooksDir='+resolve('pb_hooks')];
  const init=spawnSync(binary,['superuser','create','admin@example.test',password,...args(old)],{encoding:'utf8',windowsHide:true});assert.equal(init.status,0,init.stdout+init.stderr);
  let server,logs='';
  async function start(migrations){
    server=spawn(binary,['serve','--http=127.0.0.1:'+port,'--hooksWatch=false',...args(migrations)],{windowsHide:true,env:{...process.env,GOOGLE_CALENDAR_CLIENT_ID:'',GOOGLE_CALENDAR_CLIENT_SECRET:'',GOOGLE_CALENDAR_PRODUCTION:'false',FRAME_PUBLIC_ORIGIN:'',CALENDAR_TOKEN_KEY:''}});server.stdout.on('data',d=>logs+=d);server.stderr.on('data',d=>logs+=d);
    for(let i=0;i<100;i++){try{if((await fetch(origin+'/api/health')).ok)return;}catch{}await new Promise(r=>setTimeout(r,100));}assert.fail(logs);
  }
  async function stop(){if(server){server.kill();await new Promise(r=>server.once('exit',r));server=null;}}
  try{
    await start(old);const admin=new PocketBase(origin);await admin.collection('_superusers').authWithPassword('admin@example.test',password);
    const owner=await admin.collection('users').create({email:'owner@example.test',password,passwordConfirm:password}),other=await admin.collection('users').create({email:'other@example.test',password,passwordConfirm:password}),editor=new PocketBase(origin);await editor.collection('users').authWithPassword(owner.email,password);
    const personal=await admin.collection('calendar_connections').create({owner:owner.id,credentials:'opaque-personal',generation:'original',status:'connected'});
    const settings={title:'Calendar',calendarView:'week',timezone:'America/New_York',calendars:[{id:'personal',color:'#123456'}]};
    const layout={version:1,theme:{background:'#ffffff',foreground:'#000000',surface:'#ffffff',accent:'#123456',gap:16,radius:16,font:'system'},widgets:[{id:'cal',type:'calendar',x:0,y:0,w:12,h:8,settings}]};
    const surface=await editor.collection('dashboards').create({owner:owner.id,title:'Existing surface',draft:layout});await editor.send('/api/frame/publish/'+surface.id,{method:'POST'});
    const pairing=await editor.send('/api/frame/devices/'+surface.id,{method:'POST'}),device=new PocketBase(origin);await device.collection('devices').authWithPassword(pairing.email,pairing.password);
    const publication=await device.collection('publications').getFirstListItem('');
    const legacyKey=owner.id+':original:'+createHash('sha256').update(JSON.stringify({timezone:settings.timezone,ids:['personal']})).digest('hex');
    const legacy=await admin.collection('calendar_cache').create({owner:owner.id,key:legacyKey,payload:{events:[]},fetchedAt:Date.now(),touchedAt:Date.now()});
    await admin.collection('calendar_oauth').create({owner:owner.id,state:'old-state',expiresAt:Date.now()+600000});
    await stop();await start(resolve('pb_migrations'));
    const migrated=await admin.collection('calendar_connections').getOne(personal.id);assert.equal(migrated.legacy,true);assert.equal(migrated.credentials,'opaque-personal');assert.equal(migrated.generation,'original');
    assert.deepEqual((await editor.collection('dashboards').getOne(surface.id)).draft,layout);const after=await device.collection('publications').getOne(publication.id);assert.deepEqual(after.layout,publication.layout);assert.equal(after.revision,publication.revision);
    assert.equal((await device.send('/api/frame/calendar/cal',{})).status,'ready');assert.equal((await admin.collection('calendar_oauth').getFullList()).length,0);
    const work=await admin.collection('calendar_connections').create({owner:owner.id,account:'work@example.test',label:'Work',credentials:'opaque-work',generation:'work',status:'connected'});
    await assert.rejects(()=>admin.collection('calendar_connections').create({owner:owner.id,account:'work@example.test'}));await assert.rejects(()=>admin.collection('calendar_connections').create({owner:owner.id,legacy:true}));
    const foreign=await admin.collection('calendar_connections').create({owner:other.id,account:'foreign@example.test',generation:'foreign',status:'connected'});
    await assert.rejects(()=>editor.send('/api/frame/calendar/connection/'+foreign.id,{method:'DELETE'}),e=>e.status===404);
    const mixed=structuredClone(layout);mixed.widgets[0].settings.calendars.push({id:'work',color:'#654321',connection:work.id});await editor.collection('dashboards').update(surface.id,{draft:mixed});await editor.send('/api/frame/publish/'+surface.id,{method:'POST'});
    const refs=[['','personal',personal.id,'original'],[work.id,'work',work.id,'work']].sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
    const key=owner.id+':multi:'+createHash('sha256').update(JSON.stringify({timezone:settings.timezone,refs})).digest('hex');
    const event={id:'test-instance',calendarId:'work',connectionId:work.id,title:'Synthetic API fixture only',start:'2026-11-05',end:'2026-11-06',allDay:true};
    const combined=await admin.collection('calendar_cache').create({owner:owner.id,key,connections:[personal.id,work.id],payload:{events:[event]},fetchedAt:Date.now(),touchedAt:Date.now()});
    assert.deepEqual((await device.send('/api/frame/calendar/cal?connection='+foreign.id,{})).events,[event]);
    const status=await editor.send('/api/frame/calendar/status',{});assert.equal(status.accounts.length,2);assert.doesNotMatch(JSON.stringify(status),/opaque-|credentials/);
    const removed=await editor.send('/api/frame/calendar/connection/'+work.id,{method:'DELETE'});assert.equal(removed.revoked,false);await assert.rejects(()=>admin.collection('calendar_cache').getOne(combined.id),e=>e.status===404);assert.ok(await admin.collection('calendar_cache').getOne(legacy.id));assert.equal((await admin.collection('calendar_connections').getOne(personal.id)).status,'connected');assert.equal((await device.send('/api/frame/calendar/cal',{})).status,'disconnected');
    await editor.collection('dashboards').update(surface.id,{draft:layout});await editor.send('/api/frame/publish/'+surface.id,{method:'POST'});assert.equal((await device.send('/api/frame/calendar/cal',{})).status,'ready');
    await editor.send('/api/frame/calendar/connection/'+personal.id,{method:'DELETE'});await admin.collection('calendar_connections').create({owner:owner.id,account:'replacement@example.test',generation:'new',status:'connected'});assert.equal((await device.send('/api/frame/calendar/cal',{})).status,'disconnected','removing the original account must not rebind legacy selections');
    assert.doesNotMatch(logs,/opaque-personal|opaque-work/);
  }finally{await stop();await rm(dir,{recursive:true,force:true});}
});
