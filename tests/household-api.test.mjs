import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,rm,mkdir,readdir,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes,createHash} from 'node:crypto';
import {createServer} from 'node:net';
import PocketBase from 'pocketbase';
import {initialLayout} from '../src/lib/layout.ts';

test('household migration, single-use invites, shared access and immediate revocation',{timeout:45000},async()=>{
  const dir=await mkdtemp(resolve(tmpdir(),'frame-household-'));
  const oldMigrations=resolve(dir,'old-migrations');await mkdir(oldMigrations);
  for(const name of await readdir('pb_migrations'))if(!name.includes('household'))await copyFile(resolve('pb_migrations',name),resolve(oldMigrations,name));
  const probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
  const origin='http://127.0.0.1:'+port,binary=resolve('.tools/pocketbase'),password=randomBytes(24).toString('hex');
  const options=migrations=>['--dir='+resolve(dir,'data'),'--migrationsDir='+migrations,'--hooksDir='+resolve('pb_hooks')];
  const init=spawnSync(binary,['superuser','create','admin@example.test',password,...options(oldMigrations)],{encoding:'utf8',windowsHide:true});
  assert.equal(init.status,0,init.stdout+init.stderr);
  let server,logs='';
  async function start(migrations){
    server=spawn(binary,['serve','--http=127.0.0.1:'+port,'--hooksWatch=false','--hooksPool=4',...options(migrations)],{stdio:['ignore','pipe','pipe'],windowsHide:true,env:{...process.env,GOOGLE_CALENDAR_CLIENT_ID:'fixture-client',GOOGLE_CALENDAR_CLIENT_SECRET:'fixture-secret',GOOGLE_CALENDAR_PRODUCTION:'true',FRAME_PUBLIC_ORIGIN:'https://frame.example.test',CALENDAR_TOKEN_KEY:'12345678901234567890123456789012'}});
    server.stdout.on('data',x=>logs+=x);server.stderr.on('data',x=>logs+=x);
    for(let i=0;i<100;i++){try{if((await fetch(origin+'/api/health')).ok)return;}catch{}await new Promise(r=>setTimeout(r,100));}assert.fail(logs);
  }
  async function stop(){if(server&&server.exitCode===null){const exited=new Promise(r=>server.once('exit',r));server.kill();await exited;}}
  const admin=new PocketBase(origin),owner=new PocketBase(origin),stranger=new PocketBase(origin),member=new PocketBase(origin),anonymous=new PocketBase(origin),device=new PocketBase(origin);
  const post=(pb,path,body={})=>pb.send('/api/frame/household/'+path,{method:'POST',body,requestKey:null});
  const denied=work=>assert.rejects(work,e=>[400,401,403,404].includes(e.status));
  try{
    await start(oldMigrations);
    await admin.collection('_superusers').authWithPassword('admin@example.test',password);
    const account=await admin.collection('users').create({email:'owner@example.test',password,passwordConfirm:password});
    const outsider=await admin.collection('users').create({email:'other@example.test',password,passwordConfirm:password});
    await owner.collection('users').authWithPassword(account.email,password);
    await stranger.collection('users').authWithPassword(outsider.email,password);
    const surface=await owner.collection('dashboards').create({owner:account.id,title:'Kitchen',draft:initialLayout()});
    const album=await owner.collection('albums').create({owner:account.id,title:'Family'});
    const body=new FormData();body.set('owner',account.id);body.set('album',album.id);body.set('caption','Family photo');
    body.set('image',new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQAQMAAAAlPW0iAAAAA1BMVEUsfoYjSvAzAAAADElEQVQI12NgIA0AAAAwAAHHqoWOAAAAAElFTkSuQmCC','base64')],{type:'image/png'}),'family.png');
    const photo=await owner.collection('photos').create(body);
    const devicePassword=randomBytes(24).toString('hex');
    const legacyDevice=await admin.collection('devices').create({owner:account.id,dashboard:surface.id,label:'Existing frame',email:'frame@devices.invalid',password:devicePassword,passwordConfirm:devicePassword});
    const legacyPublication=await admin.collection('publications').create({owner:account.id,dashboard:surface.id,layout:initialLayout(),revision:1,publishedAt:new Date().toISOString()});
    await device.collection('devices').authWithPassword(legacyDevice.email,devicePassword);
    // Upgrade a populated database; IDs, drafts, files and owner IDs must survive.
    await stop();await start(resolve('pb_migrations'));
    assert.deepEqual((await owner.collection('dashboards').getOne(surface.id)).draft,surface.draft);
    assert.equal((await owner.collection('photos').getOne(photo.id)).image,photo.image);
    assert.equal((await owner.collection('albums').getOne(album.id)).owner,account.id);
    assert.equal((await device.collection('publications').getOne(legacyPublication.id)).revision,1);
    const before=await device.send('/api/frame/display');
    await denied(()=>post(anonymous,'invites'));await denied(()=>post(device,'invites'));
    await denied(()=>owner.collection('users').update(account.id,{householdMember:outsider.id}));
    await denied(()=>anonymous.collection('users').create({email:'public@example.test',password,passwordConfirm:password}));
    await denied(()=>owner.collection('household_invites').create({owner:account.id,tokenHash:'x',expiresAt:Date.now()+100000}));
    let invite=await post(owner,'invites');
    assert.match(invite.token,/^[a-zA-Z0-9]{64}$/);
    assert.ok(invite.expiresAt>Date.now()+23*3600000&&invite.expiresAt<=Date.now()+24*3600000);
    let stored=await admin.collection('household_invites').getFirstListItem('');
    assert.equal(stored.tokenHash,createHash('sha256').update(invite.token).digest('hex'));
    assert.ok(!JSON.stringify(stored).includes(invite.token));
    await denied(()=>owner.collection('household_invites').getFullList());
    await denied(()=>post(anonymous,'accept',{token:randomBytes(32).toString('hex'),email:'bad@example.test',password,passwordConfirm:password}));
    await admin.collection('household_invites').update(stored.id,{expiresAt:Date.now()-1});
    await denied(()=>post(anonymous,'accept',{token:invite.token,email:'expired@example.test',password,passwordConfirm:password}));
    invite=await post(owner,'invites');
    const cancelled=invite.token;await owner.send('/api/frame/household/member',{method:'DELETE'});
    await denied(()=>post(anonymous,'accept',{token:cancelled,email:'cancelled@example.test',password,passwordConfirm:password}));
    invite=await post(owner,'invites');
    const replaced=invite.token;invite=await post(owner,'invites');
    await denied(()=>post(anonymous,'accept',{token:replaced,email:'replaced@example.test',password,passwordConfirm:password}));
    await denied(()=>post(anonymous,'accept',{token:invite.token,email:outsider.email,password,passwordConfirm:password}));
    await denied(()=>post(anonymous,'accept',{token:invite.token,email:'member@example.test',password:'short',passwordConfirm:'short'}));
    const responses=await Promise.allSettled(['member@example.test','racer@example.test'].map(email=>post(anonymous,'accept',{token:invite.token,email,password,passwordConfirm:password,householdMember:outsider.id,owner:outsider.id})));
    assert.equal(responses.filter(r=>r.status==='fulfilled').length,1,'only one concurrent acceptance creates an account');
    assert.ok(responses.filter(r=>r.status==='rejected').every(r=>r.reason.status===400));
    const accepted=responses.find(r=>r.status==='fulfilled').value;
    member.authStore.save(accepted.token,accepted.record);
    await assert.rejects(()=>admin.collection('users').update(outsider.id,{householdMember:accepted.record.id}),'member cannot belong to two owners even through administrative writes');
    assert.equal(accepted.record.householdMember,'','untrusted body fields are not assigned');
    await denied(()=>post(anonymous,'accept',{token:invite.token,email:'replay@example.test',password,passwordConfirm:password}));
    assert.equal((await admin.collection('household_invites').getFullList()).length,0);
    assert.deepEqual((await owner.send('/api/frame/household')).members,[{id:accepted.record.id,email:accepted.record.email}]);
    assert.equal((await member.send('/api/frame/household')).owner,account.id);
    await denied(()=>post(member,'invites'));
    await denied(()=>member.send('/api/frame/household/member',{method:'DELETE'}));
    await denied(()=>member.collection('users').update(accepted.record.id,{householdMember:account.id}));
    assert.equal((await member.collection('dashboards').getOne(surface.id)).owner,account.id);
    await member.collection('dashboards').update(surface.id,{title:'Shared kitchen'});
    const created=await member.collection('dashboards').create({owner:account.id,title:'Office',draft:initialLayout()});
    await member.collection('albums').update(album.id,{title:'Our family'});
    await member.collection('photos').update(photo.id,{caption:'Shared photo'});
    await denied(()=>stranger.collection('photos').getOne(photo.id));
    await denied(()=>stranger.collection('albums').getOne(album.id));
    const foreignAlbum=await stranger.collection('albums').create({owner:outsider.id,title:'Private'});
    await denied(()=>member.collection('photos').update(photo.id,{album:foreignAlbum.id}));
    const memberPhoto=await member.collection('photos').create(body);
    const fileToken=await member.files.getToken(),url=member.files.getURL(photo,photo.image,{token:fileToken});
    assert.equal((await fetch(url)).status,200);
    const published=await member.send('/api/frame/publish/'+surface.id,{method:'POST'});
    assert.equal(published.revision,before.revision+1);
    const paired=await member.send('/api/frame/devices/'+surface.id,{method:'POST'});
    assert.equal((await member.collection('devices').getOne(paired.id)).owner,account.id);
    await member.collection('devices').delete(paired.id);
    const bridge=await member.send('/api/frame/door-bridges/'+surface.id,{method:'POST'});
    assert.equal((await member.collection('door_bridges').getOne(bridge.id)).owner,account.id);
    assert.equal((await member.send('/api/frame/door-view',{query:{dashboard:surface.id}})).configured,true);
    let calendar=await admin.collection('calendar_connections').create({owner:account.id,account:'calendar@example.test',label:'Family calendar',status:'reconnect',generation:'fixture'});
    assert.equal((await member.send('/api/frame/calendar/status')).accounts[0].id,calendar.id);
    assert.equal((await stranger.send('/api/frame/calendar/status')).accounts.length,0);
    await denied(()=>stranger.send('/api/frame/calendar/connection/'+calendar.id,{method:'DELETE'}));
    await member.send('/api/frame/calendar/connection/'+calendar.id,{method:'DELETE'});
    assert.equal((await owner.send('/api/frame/calendar/status')).accounts.length,0,'member can manage the shared integration');
    calendar=await admin.collection('calendar_connections').create({owner:account.id,account:'calendar@example.test',label:'Family calendar',status:'reconnect',generation:'fixture'});
    const pending=await admin.collection('calendar_oauth').create({owner:account.id,state:'pending-fixture',expiresAt:Date.now()+100000});
    for(const pb of [stranger,device]){
      await denied(()=>pb.collection('dashboards').update(surface.id,{title:'Bad'}));
      await denied(()=>pb.collection('photos').update(photo.id,{caption:'Bad'}));
      await denied(()=>pb.send('/api/frame/publish/'+surface.id,{method:'POST'}));
    }
    await owner.send('/api/frame/household/member',{method:'DELETE'});
    assert.deepEqual((await owner.send('/api/frame/household')).members,[]);
    assert.equal((await admin.collection('calendar_oauth').getFullList()).length,0,'revocation cancels OAuth callbacks');
    // Even if a slow connect request saves a pending exchange after revocation,
    // its initiating member must still have live access at callback time.
    const oauthState=randomBytes(32).toString('hex');
    await admin.collection('calendar_oauth').create({owner:account.id,initiator:accepted.record.id,state:createHash('sha256').update(oauthState).digest('hex'),expiresAt:Date.now()+100000});
    await assert.rejects(()=>anonymous.send('/api/frame/google/callback',{query:{state:oauthState,error:'access_denied'},headers:{Cookie:'__Host-frame-calendar-state='+oauthState}}),e=>e.status===403);
    // Keep the old session and protected file token: no logout/refresh should be required.
    for(const collection of ['dashboards','photos','albums','devices','publications','door_bridges'])assert.equal((await member.collection(collection).getFullList()).length,0,collection+' hidden after revoke');
    await denied(()=>member.collection('dashboards').getOne(surface.id));
    await denied(()=>member.collection('dashboards').update(surface.id,{title:'Revoked'}));
    await denied(()=>member.collection('photos').update(photo.id,{caption:'Revoked'}));
    await denied(()=>member.collection('photos').create(body));
    await denied(()=>member.send('/api/frame/publish/'+surface.id,{method:'POST'}));
    await denied(()=>member.send('/api/frame/devices/'+surface.id,{method:'POST'}));
    await denied(()=>member.send('/api/frame/door-bridges/'+surface.id,{method:'POST'}));
    await denied(()=>member.send('/api/frame/door-view',{query:{dashboard:surface.id}}));
    await denied(()=>member.send('/api/frame/calendar/connection/'+calendar.id,{method:'DELETE'}));
    assert.equal((await member.send('/api/frame/calendar/status')).accounts.length,0);
    assert.equal((await fetch(url)).status,404,'old protected file token loses shared access immediately');
    assert.equal((await device.send('/api/frame/display')).revision,published.revision,'existing device session survives household revocation');
    assert.equal((await device.collection('publications').getFullList()).length,1);
    await denied(()=>post(device,'accept',{token:invite.token,email:'device@example.test',password,passwordConfirm:password}));
    await denied(()=>anonymous.collection('users').create({email:'still-closed@example.test',password,passwordConfirm:password}));
    await member.collection('users').authWithPassword(accepted.record.email,password);
    await denied(()=>member.collection('dashboards').getOne(surface.id));
    // Replaced/expired failures have not provisioned any users.
    assert.equal((await admin.collection('users').getFullList()).length,3);
    assert.equal((await owner.collection('dashboards').getOne(created.id)).owner,account.id);
    await owner.collection('photos').delete(memberPhoto.id);
    // Both creation and acceptance are throttled, including invalid-token attempts.
    for(let i=0;i<2;i++)await post(owner,'invites');
    await assert.rejects(()=>post(owner,'invites'),e=>e.status===429);
    const limiter=await admin.collection('household_limits').getFirstListItem(admin.filter('key = {:key}',{key:createHash('sha256').update('accept:127.0.0.1').digest('hex')}));
    await admin.collection('household_limits').update(limiter.id,{count:9});
    const attempts=await Promise.all(Array.from({length:8},()=>post(anonymous,'accept',{token:'invalid'}).then(()=>200,e=>e.status)));
    assert.equal(attempts.filter(status=>status===400).length,1,'only one parallel request gets the last rate allowance');
    assert.equal(attempts.filter(status=>status===429).length,7);
    await stop();await start(resolve('pb_migrations'));
    await assert.rejects(()=>post(owner,'invites'),e=>e.status===429,'create rate limit survives restart');
    await assert.rejects(()=>post(anonymous,'accept',{token:'invalid'}),e=>e.status===429);
  }catch(error){console.error(logs.slice(-7000));throw error;}
  finally{await stop();await rm(dir,{recursive:true,force:true});}
});
