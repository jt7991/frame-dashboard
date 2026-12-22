// Disposable local screenshot environment. No real account, Google credential or invented event.
import {spawn,spawnSync} from 'node:child_process';
import {mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes,createHash} from 'node:crypto';
import {createServer} from 'node:net';
import PocketBase from 'pocketbase';
import {newCalendarPreset} from '../src/lib/layout.ts';
export async function startCalendarQA(){
const probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
const password=randomBytes(24).toString('hex'),origin='http://127.0.0.1:'+port,dir=resolve('.local/calendar-qa-'+Date.now());
await mkdir(dir,{recursive:true});
const binary=resolve('.tools/pocketbase'),args=['--dir='+dir,'--hooksDir='+resolve('pb_hooks'),'--migrationsDir='+resolve('pb_migrations')];
const init=spawnSync(binary,['superuser','create','admin@example.test',password,...args],{encoding:'utf8'});if(init.status!==0)throw Error(init.stdout+init.stderr);
const server=spawn(binary,['serve','--http=127.0.0.1:'+port,'--publicDir='+resolve('dist'),'--hooksWatch=false',...args],{stdio:'ignore',env:{...process.env,GOOGLE_CALENDAR_CLIENT_ID:'',GOOGLE_CALENDAR_CLIENT_SECRET:'',GOOGLE_CALENDAR_PRODUCTION:'false',FRAME_PUBLIC_ORIGIN:'',CALENDAR_TOKEN_KEY:''}});
try{
  for(let i=0;i<100;i++){try{if((await fetch(origin+'/api/health')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
  const admin=new PocketBase(origin);await admin.collection('_superusers').authWithPassword('admin@example.test',password);
  const result={origin,dir,pid:server.pid,displays:{},photoSurfaces:{},adminToken:admin.authStore.token};
  const theme={background:'#262c30',foreground:'#f4f5ee',surface:'#3c4b53',accent:'#cfdbdb',gap:24,radius:24,font:'rounded',appearance:'device'};
  for(const state of ['empty','error','reconnect','setup','disconnected']){
    const owner=await admin.collection('users').create({email:state+'@example.test',password,passwordConfirm:password});
    const api=new PocketBase(origin);await api.collection('users').authWithPassword(owner.email,password);
    if(state!=='disconnected'&&state!=='setup')await admin.collection('calendar_connections').create({owner:owner.id,status:state==='reconnect'?'reconnect':'connected',legacy:true,generation:'qa',credentials:'test-only-placeholder'});
    const widgets=['agenda','day','week'].map((view,i)=>({id:view,type:'calendar',x:i===0?0:4,y:i===2?4:0,w:i===0?4:8,h:i===0?8:4,settings:{title:{agenda:'Agenda',day:'Today',week:'This week'}[view],calendarView:view,timezone:'America/New_York',calendars:state==='setup'?[]:[{id:'qa-empty',color:'#8465b0'}]}}));
    if(state==='empty'){
      const key=owner.id+':qa:'+createHash('sha256').update(JSON.stringify({timezone:'America/New_York',ids:['qa-empty']})).digest('hex');
      await admin.collection('calendar_cache').create({owner:owner.id,key,payload:{events:[]},fetchedAt:Date.now(),touchedAt:Date.now()});
    }
    for(const eink of [false,true]){
      const layout={version:1,theme:eink?{...theme,kind:'eink',gap:0,radius:0,panel:{width:800,height:480}}:theme,widgets};
      const surface=await api.collection('dashboards').create({owner:owner.id,title:'Calendar QA · '+state+(eink?' · e-ink':''),draft:layout});
      await api.send('/api/frame/publish/'+surface.id,{method:'POST'});
      const device=await api.send('/api/frame/devices/'+surface.id,{method:'POST'});
      result.displays[state+(eink?'-eink':'')]=origin+'/display#'+new URLSearchParams({email:device.email,password:device.password});
      if(state==='setup'&&!eink)result.editor={email:owner.email,password,surface:surface.id,token:api.authStore.token,record:api.authStore.record};
      if(eink)result.displays[state+'-static']=origin+'/display?'+new URLSearchParams({mode:'eink',email:device.email,password:device.password});
    }
    const upload=new FormData();upload.set('owner',owner.id);upload.set('caption','QA background: bundled sky photograph');upload.set('image',new Blob([await readFile('public/seasonal/sky.jpg')],{type:'image/jpeg'}),'sky.jpg');
    const photo=await api.collection('photos').create(upload),preset=newCalendarPreset();preset.calendar={...widgets[0].settings,title:'Calendar'};
    const layout={version:1,theme:{...theme,presentation:'horizon',horizonView:'calendar'},widgets:[],preferences:{clock:{title:'Time',timezone:'America/New_York',format:'12'},weather:{title:'Weather',unit:'celsius'},photos:{title:'Background photos',photoIds:[photo.id],interval:30,fit:'cover',shuffle:false}},presets:{calendar:preset}};
    const surface=await api.collection('dashboards').create({owner:owner.id,title:'Photo Calendar QA · '+state,draft:layout});await api.send('/api/frame/publish/'+surface.id,{method:'POST'});
    const paired=await api.send('/api/frame/devices/'+surface.id,{method:'POST'});
    result.displays['photo-'+state]=origin+'/display#'+new URLSearchParams({email:paired.email,password:paired.password});
    result.photoSurfaces[state]={id:surface.id,owner:owner.id,token:api.authStore.token,record:api.authStore.record};
  }
  return {result,admin,server,async cleanup(){server.kill();await new Promise(r=>server.once('exit',r));if(!dir.startsWith(resolve('.local')+sep))throw Error('Invalid cleanup path');await rm(dir,{recursive:true,force:true});}};
}catch(e){server.kill();throw e;}
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
  const qa=await startCalendarQA();
  await writeFile('.local/calendar-qa.json',JSON.stringify(qa.result));
  console.log('Calendar QA ready at '+qa.result.origin+'; temporary configuration in .local/calendar-qa.json. No Google requests or events.');
  process.on('SIGINT',()=>{qa.server.kill();process.exit();});
  await new Promise(r=>qa.server.once('exit',r));
}
