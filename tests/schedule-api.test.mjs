import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import PocketBase from 'pocketbase';
import {initialLayout} from '../src/lib/layout.ts';

test('published schedules pass the real PocketBase runtime and remain isolated from drafts',{timeout:30000},async()=>{
  const dir=await mkdtemp(resolve(tmpdir(),'frame-schedule-'));
  const options=['--dir='+dir,'--migrationsDir='+resolve('pb_migrations'),'--hooksDir='+resolve('pb_hooks')];
  const binary=resolve('.tools/pocketbase'),password=randomBytes(24).toString('hex'),origin='http://127.0.0.1:18095';
  const init=spawnSync(binary,['superuser','create','admin@example.test',password,...options],{encoding:'utf8',windowsHide:true});
  assert.equal(init.status,0,init.stderr);
  const server=spawn(binary,['serve','--http=127.0.0.1:18095','--hooksWatch=false',...options],{stdio:'ignore',windowsHide:true});
  try{
    for(let i=0;i<100;i++){try{if((await fetch(origin+'/api/health')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
    const admin=new PocketBase(origin);await admin.collection('_superusers').authWithPassword('admin@example.test',password);
    const owner=await admin.collection('users').create({email:'owner@example.test',password,passwordConfirm:password});
    const editor=new PocketBase(origin);await editor.collection('users').authWithPassword(owner.email,password);
    const draft=initialLayout();
    draft.schedule={enabled:true,interval:15,rotation:['dashboard','everyday','forecast'],windows:[{id:'morning',days:[1,2,3,4,5],start:'05:00',end:'09:00',screens:['calendar']}]};
    const surface=await editor.collection('dashboards').create({owner:owner.id,title:'Scheduled surface',draft});
    const credentials=await editor.send('/api/frame/devices/'+surface.id,{method:'POST'});
    const device=new PocketBase(origin);await device.collection('devices').authWithPassword(credentials.email,credentials.password);
    await editor.send('/api/frame/publish/'+surface.id,{method:'POST'});
    assert.deepEqual((await device.send('/api/frame/display')).layout.schedule,draft.schedule);
    const changed=structuredClone(draft);changed.schedule.windows[0].screens=['forecast'];
    await editor.collection('dashboards').update(surface.id,{draft:changed});
    assert.deepEqual((await device.send('/api/frame/display')).layout.schedule.windows[0].screens,['calendar']);
    changed.schedule.windows.push({id:'conflict',days:[1],start:'06:00',end:'10:00',screens:['everyday']});
    await editor.collection('dashboards').update(surface.id,{draft:changed});
    await assert.rejects(()=>editor.send('/api/frame/publish/'+surface.id,{method:'POST'}),e=>e.status===400&&/overlap/.test(e.response.message));
    assert.deepEqual((await device.send('/api/frame/display')).layout.schedule,draft.schedule);
    await editor.collection('devices').delete(device.authStore.record.id);
    await assert.rejects(()=>device.send('/api/frame/display'),e=>e.status===401);
  }finally{
    const exited=new Promise(resolve=>server.once('exit',resolve));server.kill();await exited;
    await rm(dir,{recursive:true,force:true});
  }
});
