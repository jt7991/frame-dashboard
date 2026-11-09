import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,mkdir,readdir,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import PocketBase from 'pocketbase';
import {initialLayout,newPresetSettings,sharedPreferences} from '../src/lib/layout.ts';

test('PocketBase migrates existing drafts and publications without losing overlays, photos or pairing',{timeout:45000},async()=>{
  const prefix=resolve(tmpdir(),'frame-shared-migration-'),dir=await mkdtemp(prefix);
  assert.ok(resolve(dir).startsWith(prefix));
  const old=resolve(dir,'old-migrations');await mkdir(old);
  const filename='1793630000_shared_preferences.js';
  for(const file of await readdir('pb_migrations'))if(file!==filename && file!=='1793630100_shared_clock.js' && file!=='1794250000_unified_schedule.js')await copyFile(resolve('pb_migrations',file),resolve(old,file));
  const probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
  const binary=resolve('.tools/pocketbase'),origin='http://127.0.0.1:'+port,password=randomBytes(24).toString('hex');
  const options=migrations=>['--dir='+resolve(dir,'data'),'--migrationsDir='+migrations,'--hooksDir='+resolve('pb_hooks')];
  const init=spawnSync(binary,['superuser','create','admin@example.test',password,...options(old)],{encoding:'utf8',windowsHide:true});
  assert.equal(init.status,0,init.stderr);
  let server,logs='';
  async function start(migrations){
    server=spawn(binary,['serve','--http=127.0.0.1:'+port,'--hooksWatch=false',...options(migrations)],{windowsHide:true});
    server.stdout.on('data',chunk=>logs+=chunk);server.stderr.on('data',chunk=>logs+=chunk);
    for(let i=0;i<100;i++){
      try{if((await fetch(origin+'/api/health')).ok)return;}catch{}
      await new Promise(done=>setTimeout(done,100));
    }
    assert.fail('Migration server failed to start: '+logs);
  }
  async function stop(){if(server && server.exitCode===null){const child=server;await new Promise(done=>{child.once('exit',done);child.kill();});}server=null;}
  try{
    await start(old);
    const admin=new PocketBase(origin);await admin.collection('_superusers').authWithPassword('admin@example.test',password);
    const user=await admin.collection('users').create({email:'owner@example.test',password,passwordConfirm:password});
    const editor=new PocketBase(origin);await editor.collection('users').authWithPassword(user.email,password);
    const photoIds=[];
    for(let i=0;i<2;i++){
      const body=new FormData();body.set('owner',user.id);
      body.set('image',new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQAQMAAAAlPW0iAAAAA1BMVEUsfoYjSvAzAAAADElEQVQI12NgIA0AAAAwAAHHqoWOAAAAAElFTkSuQmCC','base64')],{type:'image/png'}),'photo.png');
      photoIds.push((await editor.collection('photos').create(body)).id);
    }
    const layout=initialLayout();Object.assign(layout.theme,{presentation:'horizon',horizonView:'rotate'});
    layout.presets={everyday:newPresetSettings(),forecast:newPresetSettings()};
    Object.assign(layout.presets.everyday.weather,{latitude:42.36,longitude:-71.07,location:'Boston',unit:'fahrenheit'});
    layout.presets.everyday.photos.photoIds=[photoIds[0]];layout.presets.forecast.photos.photoIds=[photoIds[1]];
    layout.presets.everyday.clock.timezone='America/New_York';
    layout.presets.forecast.clock.timezone='Pacific/Honolulu';
    layout.presets.forecast.positions={clock:{x:4,y:2,scale:.75,align:'right'}};
    const surface=await editor.collection('dashboards').create({owner:user.id,title:'Existing frame',draft:layout});
    await editor.send('/api/frame/publish/'+surface.id,{method:'POST'});
    const credentials=await editor.send('/api/frame/devices/'+surface.id,{method:'POST'});
    const device=new PocketBase(origin);await device.collection('devices').authWithPassword(credentials.email,credentials.password);
    const before=await device.collection('publications').getFirstListItem('');
    layout.presets.everyday.clock.format='24';
    await editor.collection('dashboards').update(surface.id,{draft:layout});
    const expected=sharedPreferences(layout);
    await stop();await start(resolve('pb_migrations'));
    const draft=(await editor.collection('dashboards').getOne(surface.id)).draft;
    const publication=await device.collection('publications').getOne(before.id);
    assert.deepEqual(draft.preferences,expected);
    assert.deepEqual(draft.widgets,layout.widgets);assert.deepEqual(draft.presets,layout.presets);
    assert.deepEqual(publication.layout.presets,before.layout.presets,'unpublished clock changes remain private');
    assert.equal(publication.layout.preferences.clock.timezone,'America/New_York');
    assert.equal(publication.layout.preferences.clock.format,'12');
    assert.equal(draft.preferences.clock.format,'24');
    assert.equal(publication.revision,before.revision+3);
    assert.equal(publication.layout.theme.horizonView,'everyday');assert.equal(publication.layout.theme.rotateScreens,undefined);assert.deepEqual(publication.layout.schedule.rotation,['everyday','forecast']);
    assert.deepEqual([...publication.photos].sort(),[...before.photos].sort());
    for(const id of photoIds)await device.collection('photos').getOne(id);
    await editor.send('/api/frame/publish/'+surface.id,{method:'POST'});
    await stop();await start(resolve('pb_migrations'));
    const unchanged=await device.collection('publications').getOne(before.id);
    assert.equal(unchanged.revision,publication.revision+1,'restarting must not repeat the migration');
    assert.deepEqual(unchanged.layout.preferences,expected);
  }finally{await stop();await rm(dir,{recursive:true,force:true});}
});
