import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,rm,cp,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes,createHash} from 'node:crypto';
import PocketBase from 'pocketbase';
const secret=()=>randomBytes(24).toString('hex');
test('calendar credentials are locked; device reads only published owner cache and revocation removes data',{timeout:45000},async()=>{
  const dir=await mkdtemp(resolve(tmpdir(),'frame-calendar-')),binary=resolve('.tools/pocketbase');
  const hooks=resolve(dir,'test-hooks');await cp(resolve('pb_hooks'),hooks,{recursive:true});
  await writeFile(resolve(hooks,'test-encryption.pb.js'),`routerAdd('POST','/api/test/calendar-encryption',(e)=>{const lib=require(__hooks+'/lib/calendar.js'),c=new Record(e.app.findCollectionByNameOrId('calendar_connections'));c.set('owner',e.requestInfo().body.owner);c.set('generation','encryption-test');c.set('status','connected');lib.store(e.app,c,{refresh:'private-test-token',expiresAt:0});return e.json(200,{roundTrip:lib.credentials(c).refresh==='private-test-token',ciphertext:c.getString('credentials')});},$apis.requireAuth('_superusers'));`);
  const args=['--dir='+dir,'--hooksDir='+hooks,'--migrationsDir='+resolve('pb_migrations')],password=secret();
  const init=spawnSync(binary,['superuser','create','admin@example.test',password,...args],{encoding:'utf8'});assert.equal(init.status,0,init.stdout+init.stderr);
  const server=spawn(binary,['serve','--http=127.0.0.1:18092','--hooksWatch=false',...args],{env:{...process.env,GOOGLE_CALENDAR_CLIENT_ID:'',GOOGLE_CALENDAR_CLIENT_SECRET:'',GOOGLE_CALENDAR_PRODUCTION:'false',FRAME_PUBLIC_ORIGIN:'',CALENDAR_TOKEN_KEY:'12345678901234567890123456789012'}});let logs='';server.stdout.on('data',d=>logs+=d);server.stderr.on('data',d=>logs+=d);
  try{
    let ready=false;for(let i=0;i<100;i++){try{if((await fetch('http://127.0.0.1:18092/api/health')).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,100));}assert.ok(ready,logs);
    const admin=new PocketBase('http://127.0.0.1:18092');await admin.collection('_superusers').authWithPassword('admin@example.test',password);
    const owner=await admin.collection('users').create({email:'owner@example.test',password,passwordConfirm:password}),other=await admin.collection('users').create({email:'other@example.test',password,passwordConfirm:password});
    const editor=new PocketBase(admin.baseURL),stranger=new PocketBase(admin.baseURL);await editor.collection('users').authWithPassword(owner.email,password);await stranger.collection('users').authWithPassword(other.email,password);
    const encryption=await admin.send('/api/test/calendar-encryption',{method:'POST',body:{owner:other.id}});assert.equal(encryption.roundTrip,true);assert.doesNotMatch(encryption.ciphertext,/private-test-token/);await admin.collection('calendar_connections').delete((await admin.collection('calendar_connections').getFirstListItem('owner="'+other.id+'"')).id);
    assert.deepEqual(await editor.send('/api/frame/calendar/status',{}),{configured:false,status:'disconnected'});
    await assert.rejects(()=>editor.send('/api/frame/calendar/connect',{method:'POST'}),e=>e.status===400);
    const settings={title:'Calendar',calendarView:'week',timezone:'America/New_York',calendars:[{id:'household',color:'#8465b0'}]};
    const layout={version:1,theme:{background:'#ffffff',foreground:'#000000',surface:'#ffffff',accent:'#8465b0',gap:16,radius:16,font:'system'},widgets:[{id:'cal',type:'calendar',x:0,y:0,w:12,h:8,settings}]};
    const surface=await editor.collection('dashboards').create({owner:owner.id,title:'Calendar test',draft:layout});await editor.send('/api/frame/publish/'+surface.id,{method:'POST'});
    const pairing=await editor.send('/api/frame/devices/'+surface.id,{method:'POST'}),device=new PocketBase(admin.baseURL);await device.collection('devices').authWithPassword(pairing.email,pairing.password);
    for(const name of ['calendar_connections','calendar_oauth','calendar_cache'])for(const client of [editor,stranger,device]){
      await assert.rejects(()=>client.collection(name).getFullList(),e=>e.status===403);
      await assert.rejects(()=>client.collection(name).create({owner:owner.id}),e=>[400,403].includes(e.status));
    }
    for(const path of ['/api/frame/calendar/status','/api/frame/calendar/calendars'])await assert.rejects(()=>device.send(path,{}));
    await assert.rejects(()=>device.send('/api/frame/calendar-preview',{method:'POST',body:settings}));
    assert.equal((await device.send('/api/frame/calendar/cal',{})).status,'disconnected');
    await assert.rejects(()=>device.send('/api/frame/calendar/not-published',{}),e=>e.status===404);
    const connection=await admin.collection('calendar_connections').create({owner:owner.id,status:'connected',generation:'test-generation',credentials:'opaque-test-ciphertext'});
    const key=owner.id+':test-generation:'+createHash('sha256').update(JSON.stringify({timezone:settings.timezone,ids:['household']})).digest('hex');
    const event={id:'instance',calendarId:'household',title:'<test-only fixture>',start:'2026-11-05',end:'2026-11-06',allDay:true};
    const cache=await admin.collection('calendar_cache').create({owner:owner.id,key,payload:{events:[event]},fetchedAt:Date.now(),retryAt:0,touchedAt:Date.now()});
    const response=await fetch(admin.baseURL+'/api/frame/calendar/cal?owner='+other.id+'&calendar=evil',{headers:{Authorization:device.authStore.token}});assert.equal(response.headers.get('cache-control'),'private, no-store');assert.deepEqual((await response.json()).events,[event]);
    const publication=await device.collection('publications').getFirstListItem('');assert.doesNotMatch(JSON.stringify(publication),/opaque-test-ciphertext|credentials|refresh_token/);
    const draft=structuredClone(layout);draft.widgets[0].settings.calendars=[{id:'draft-only',color:'#000000'}];await editor.collection('dashboards').update(surface.id,{draft});assert.deepEqual((await device.send('/api/frame/calendar/cal',{})).events,[event]);
    assert.equal((await stranger.send('/api/frame/calendar-preview',{method:'POST',body:settings})).status,'disconnected');
    await admin.collection('calendar_cache').update(cache.id,{fetchedAt:Date.now()-600000});assert.equal((await device.send('/api/frame/calendar/cal',{})).stale,true);
    await admin.collection('calendar_cache').update(cache.id,{fetchedAt:Date.now()-21600001});assert.equal((await device.send('/api/frame/calendar/cal',{})).status,'error');
    await admin.collection('calendar_connections').update(connection.id,{status:'reconnect'});assert.deepEqual(await device.send('/api/frame/calendar/cal',{}),{status:'reconnect',events:[]});
    const painted=await fetch(admin.baseURL+'/display?mode=eink',{headers:{Authorization:'Basic '+Buffer.from(pairing.email+':'+pairing.password).toString('base64')}});assert.match(await painted.text(),/Reconnect Google Calendar/);
    const revoked=await editor.send('/api/frame/calendar/connection',{method:'DELETE'});assert.equal(revoked.revoked,false);assert.equal((await admin.collection('calendar_cache').getFullList()).length,0);assert.equal((await device.send('/api/frame/calendar/cal',{})).status,'disconnected');
    assert.doesNotMatch(logs,/opaque-test-ciphertext/);
  }finally{server.kill();await new Promise(r=>server.once('exit',r));await rm(dir,{recursive:true,force:true});}
});
