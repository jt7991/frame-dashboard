import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,copyFile,writeFile,rm} from 'node:fs/promises';
import {spawn,spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {randomBytes} from 'node:crypto';
import PocketBase from 'pocketbase';
import budget from '../pb_hooks/lib/route-budget.js';

test('daily and monthly budget buckets roll independently and remain below the free allowance',()=>{
  assert.equal(budget.DAILY_LIMIT,150);assert.equal(budget.MONTHLY_LIMIT,4500);
  assert.ok(budget.DAILY_LIMIT*31<5000);assert.ok(budget.MONTHLY_LIMIT<5000);
  const before=budget.periods(Date.parse('2026-11-30T23:59:59Z'));
  const after=budget.periods(Date.parse('2026-12-01T00:00:00Z'));
  assert.equal(before[0].period,'day:2026-11-30');assert.equal(before[1].period,'month:2026-11');
  assert.equal(after[0].period,'day:2026-12-01');assert.equal(after[1].period,'month:2026-12');
  let sent=false;
  assert.throws(()=>{budget.reserve({runInTransaction:()=>{throw Error('Database unavailable');}});sent=true;});
  assert.equal(sent,false,'a counter failure cannot fall through to Google');
});

test('PocketBase atomically enforces request budgets, locks counters and preserves limits after restart',{timeout:30000},async()=>{
  const dir=await mkdtemp(resolve(tmpdir(),'frame-route-budget-')),hooks=resolve(dir,'hooks');
  await mkdir(resolve(hooks,'lib'),{recursive:true});
  await copyFile('pb_hooks/lib/route-budget.js',resolve(hooks,'lib/route-budget.js'));
  // Test hook calls the production reservation function, never an external API.
  await writeFile(resolve(hooks,'budget.pb.js'),`routerAdd('POST','/api/test/reserve-budget',e=>{try{require(__hooks+'/lib/route-budget.js').reserve(e.app);return e.json(200,{reserved:true});}catch{throw new ApiError(429,'Budget exhausted');}},$apis.requireAuth('users'));`);
  const binary=resolve('.tools/pocketbase'),origin='http://127.0.0.1:18107',password=randomBytes(24).toString('hex');
  const args=['--dir='+resolve(dir,'data'),'--migrationsDir='+resolve('pb_migrations'),'--hooksDir='+hooks];
  const init=spawnSync(binary,['superuser','create','admin@example.test',password,...args],{encoding:'utf8',windowsHide:true});
  assert.equal(init.status,0,init.stdout+init.stderr);
  let server;
  async function start(){
    server=spawn(binary,['serve','--http=127.0.0.1:18107','--hooksWatch=false','--hooksPool=4',...args],{stdio:'ignore',windowsHide:true});
    for(let i=0;i<100;i++){try{if((await fetch(origin+'/api/health')).ok)return;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
    assert.fail('Budget test server did not start');
  }
  async function stop(){if(server&&server.exitCode===null){const done=new Promise(resolve=>server.once('exit',resolve));server.kill();await done;}server=null;}
  try{
    await start();const admin=new PocketBase(origin);await admin.collection('_superusers').authWithPassword('admin@example.test',password);
    const user=await admin.collection('users').create({email:'budget@example.test',password,passwordConfirm:password});
    const editor=new PocketBase(origin);await editor.collection('users').authWithPassword(user.email,password);
    const periods=budget.periods(Date.now());
    const day=await admin.collection('route_usage').create({period:periods[0].period,count:149});
    const month=await admin.collection('route_usage').create({period:periods[1].period,count:4499});
    const reserve=()=>editor.send('/api/test/reserve-budget',{method:'POST',requestKey:null});
    const results=await Promise.allSettled(Array.from({length:16},reserve));
    assert.equal(results.filter(result=>result.status==='fulfilled').length,1,'only one concurrent request can reserve the last allowance');
    assert.ok(results.filter(result=>result.status==='rejected').every(result=>result.reason.status===429));
    assert.equal((await admin.collection('route_usage').getOne(day.id)).count,150);
    assert.equal((await admin.collection('route_usage').getOne(month.id)).count,4500);
    await assert.rejects(()=>editor.collection('route_usage').getFullList());
    await assert.rejects(()=>editor.collection('route_usage').create({period:'other',count:1}));
    await assert.rejects(()=>editor.collection('route_usage').update(month.id,{count:0}));
    await assert.rejects(()=>editor.collection('route_usage').delete(day.id));
    await stop();await start();
    await assert.rejects(reserve,error=>error.status===429,'restarting does not reset the budget');
    await admin.collection('route_usage').update(day.id,{count:0});
    await assert.rejects(reserve,error=>error.status===429,'a new day cannot bypass an exhausted monthly allowance');
    assert.equal((await admin.collection('route_usage').getOne(day.id)).count,0,'failed reservations roll back both counters');
    await admin.collection('route_usage').update(month.id,{count:0});
    await reserve();assert.equal((await admin.collection('route_usage').getOne(month.id)).count,1);
  }finally{await stop();await rm(dir,{recursive:true,force:true});}
});
