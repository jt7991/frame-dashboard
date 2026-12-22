import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash,randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
function harness(){
  const records=new Map(),routes=new Map(),memory=new Map();let id=0,calls=[];
  class Record{constructor(collection){this.collection=collection;this.id=String(++id).padStart(15,'0');this.values={};this.fresh=true;}getString(k){const v=this.values[k];return v==null?'':typeof v==='string'?v:JSON.stringify(v);}getFloat(k){return Number(this.values[k])||0;}set(k,v){this.values[k]=v;}isNew(){return this.fresh;}}
  const matches=(r,n,f,p={})=>r.collection===n&&Object.entries(p).every(([k,v])=>(k==='id'?r.id:r.values[k])===v)&&(!f.includes('legacy = true')||r.values.legacy===true);
  const app={findCollectionByNameOrId:n=>n,store:()=>({get:k=>memory.get(k),set:(k,v)=>memory.set(k,v),remove:k=>memory.delete(k)}),save:r=>{records.set(r.id,r);r.fresh=false;},delete:r=>records.delete(r.id),runInTransaction:fn=>fn(app),findRecordById:(n,id)=>{const r=records.get(id);if(!r||r.collection!==n)throw Error('missing');return r;},findFirstRecordByFilter:(n,f,p)=>{const r=[...records.values()].find(r=>matches(r,n,f,p));if(!r)throw Error('missing');return r;},findRecordsByFilter:(n,f,s,l,o,p)=>[...records.values()].filter(r=>matches(r,n,f,p)).slice(o,o+l)};
  const env={GOOGLE_CALENDAR_CLIENT_ID:'client',GOOGLE_CALENDAR_CLIENT_SECRET:'secret',FRAME_PUBLIC_ORIGIN:'https://frame.example',CALENDAR_TOKEN_KEY:'12345678901234567890123456789012',GOOGLE_CALENDAR_PRODUCTION:'true'};
  let respond=()=>({statusCode:200,json:{items:[]}});
  const security={sha256:s=>createHash('sha256').update(s).digest('hex'),encrypt:s=>'encrypted:'+s,decrypt:s=>{if(!s.startsWith('encrypted:'))throw Error('invalid');return s.slice(10);},randomString:n=>randomBytes(n).toString('hex').slice(0,n),equal:(a,b)=>a===b};
  const context=vm.createContext({module:{exports:{}},require:path=>require('../pb_hooks/lib/'+path.slice(2)),Date,JSON,Number,Set,Record,Error,encodeURIComponent,$os:{getenv:k=>env[k]||''},$security:security,$http:{send:r=>{calls.push(r);return respond(r);}}});
  vm.runInContext(readFileSync('pb_hooks/lib/calendar.js','utf8'),context);const lib=context.module.exports;
  const hook=vm.createContext({require:path=>path.endsWith('/household.js')?{owner:(_app,auth)=>auth.id,authorizeOAuth:()=>{}}:lib,__hooks:'.',routerAdd:(method,path,fn)=>routes.set(method+' '+path,fn),cronAdd:()=>{},Record,$apis:{requireAuth:()=>{}},$security:security,BadRequestError:Error,NotFoundError:Error,ApiError:Error,Date,JSON,Number});
  vm.runInContext(readFileSync('pb_hooks/calendar.pb.js','utf8'),hook);
  const event=(body={},params={})=>{const headers={};return {app,auth:{id:'owner'},requestInfo:()=>({body}),request:{url:{query:()=>({get:k=>params[k]||''})},header:{get:k=>params[k]||''}},response:{header:()=>({set:(k,v)=>headers[k]=v,add:(k,v)=>headers[k]=v})},json:(status,data)=>({status,data,headers}),redirect:(status,url)=>({status,url}),html:(status,html)=>({status,html})};};
  const seed=(name,values)=>{const r=new Record(name);if(name==='calendar_connections')r.set('legacy',values.legacy??true);for(const [k,v]of Object.entries(values))r.set(k,v);app.save(r);return r;};
  return {lib,routes,event,seed,app,calls,records,env,setResponse:fn=>respond=fn};
}
const settings={calendarView:'agenda',timezone:'America/New_York',calendars:[{id:'a/b@calendar',color:'#8465b0'}]};
test('OAuth state is browser-bound, single-use, expires; code and tokens never go in the return URL',()=>{
  const h=harness();const start=h.routes.get('POST /api/frame/calendar/connect')(h.event());const url=new URL(start.data.url),state=url.searchParams.get('state');
  assert.equal(url.searchParams.get('access_type'),'offline');assert.equal(url.searchParams.get('prompt'),'consent select_account');assert.equal(url.searchParams.get('scope'),h.lib.SCOPES.join(' '));assert.match(start.headers['Set-Cookie'],/HttpOnly; Secure; SameSite=Lax/);
  assert.equal(url.searchParams.get('redirect_uri'),'https://frame.example/api/frame/google/callback');
  assert.equal([...h.records.values()][0].getString('state'),createHash('sha256').update(state).digest('hex'));
  const callback=h.routes.get('GET /api/frame/google/callback');
  assert.throws(()=>callback(h.event({}, {state,code:'code'})),/expired/);assert.equal(h.calls.length,0);
  h.setResponse(r=>({statusCode:200,json:r.url.includes('/token')?{refresh_token:'private-refresh',access_token:'private-access',expires_in:3600,scope:h.lib.SCOPES.join(' ')}:{id:'personal@example.test',primary:true}}));
  const result=callback(h.event({}, {state,code:'code',Cookie:'__Host-frame-calendar-state='+state}));
  assert.equal(new URLSearchParams(h.calls[0].body).get('redirect_uri'),url.searchParams.get('redirect_uri'),'the token exchange must use the exact authorized redirect URI');
  assert.equal(result.url,'https://frame.example/editor/integrations?calendar=connected');const c=h.lib.connections(h.app,'owner')[0];assert.match(c.getString('credentials'),/^encrypted:/);assert.equal(h.lib.credentials(c).refresh,'private-refresh');
  assert.throws(()=>callback(h.event({}, {state,code:'code',Cookie:'__Host-frame-calendar-state='+state})),/expired/);
  const expired=h.seed('calendar_oauth',{owner:'owner',state:createHash('sha256').update('x'.repeat(64)).digest('hex'),expiresAt:Date.now()-1});
  assert.throws(()=>callback(h.event({}, {state:'x'.repeat(64),Cookie:'__Host-frame-calendar-state='+'x'.repeat(64)})),/expired/);assert.ok(expired);
});
test('cancelled Google sign-in returns a fixed result without forwarding provider fields',()=>{
  const h=harness();
  const start=h.routes.get('POST /api/frame/calendar/connect')(h.event());
  const state=new URL(start.data.url).searchParams.get('state');
  const result=h.routes.get('GET /api/frame/google/callback')(h.event({},{
    state,error:'access_denied',code:'private',returnTo:'https://other.example',
    Cookie:'__Host-frame-calendar-state='+state,
  }));
  assert.equal(result.status,303);
  assert.equal(result.url,'https://frame.example/editor/integrations?calendar=cancelled');
  assert.equal(h.calls.length,0);
  assert.equal(h.lib.connections(h.app,'owner').length,0);
});
test('refresh stores rotated offline tokens, expands recurrence, paginates, and device cache reads never fetch',()=>{
  const h=harness(),c=h.seed('calendar_connections',{owner:'owner',generation:'g',status:'connected',credentials:'encrypted:'+JSON.stringify({refresh:'offline',expiresAt:0})});
  h.setResponse(r=>r.url.includes('/token')?{statusCode:200,json:{access_token:'access',refresh_token:'rotated',expires_in:3600}}:{statusCode:200,json:{items:[],...(r.url.includes('pageToken=next')?{}:{nextPageToken:'next'})}});
  const result=h.lib.refresh(h.app,'owner',settings);assert.equal(result.status,'ready');assert.equal(result.events.length,0);assert.equal(h.calls.length,3);assert.equal(h.lib.credentials(c).refresh,'rotated');
  assert.match(h.calls[1].url,/calendars\/a%2Fb%40calendar\/events/);assert.match(h.calls[1].url,/singleEvents=true/);assert.match(h.calls[2].url,/pageToken=next/);
  h.lib.refresh(h.app,'owner',settings);h.lib.read(h.app,'owner',settings);assert.equal(h.calls.length,3);
});
test('provider failures back off and retain only bounded stale data; invalid grant suppresses all cached events',()=>{
  const h=harness(),c=h.seed('calendar_connections',{owner:'owner',generation:'g',status:'connected',credentials:'encrypted:'+JSON.stringify({refresh:'offline',access:'a',expiresAt:Date.now()+3600000})});
  h.lib.refresh(h.app,'owner',settings);const cache=[...h.records.values()].find(r=>r.collection==='calendar_cache');cache.set('fetchedAt',Date.now()-600000);
  h.setResponse(()=>({statusCode:503,json:{}}));assert.equal(h.lib.refresh(h.app,'owner',settings).stale,true);const calls=h.calls.length;h.lib.refresh(h.app,'owner',settings);assert.equal(h.calls.length,calls);
  cache.set('fetchedAt',Date.now()-21600001);assert.equal(h.lib.read(h.app,'owner',settings).status,'error');
  cache.set('retryAt',0);c.set('credentials','encrypted:'+JSON.stringify({refresh:'offline',expiresAt:0}));h.setResponse(()=>({statusCode:400,json:{error:'invalid_grant'}}));
  assert.equal(h.lib.refresh(h.app,'owner',settings).status,'reconnect');assert.equal(c.getString('credentials'),'');
});
test('partial calendar fetch failure preserves the previous complete snapshot',()=>{
  const h=harness();h.seed('calendar_connections',{owner:'owner',generation:'g',status:'connected',credentials:'encrypted:'+JSON.stringify({refresh:'offline',access:'a',expiresAt:Date.now()+3600000})});
  const s={...settings,calendars:[...settings.calendars,{id:'second',color:'#ffffff'}]};h.lib.refresh(h.app,'owner',s);
  const cache=[...h.records.values()].find(r=>r.collection==='calendar_cache');cache.set('fetchedAt',Date.now()-600000);
  h.setResponse(r=>r.url.includes('/second/')?{statusCode:503,json:{}}:{statusCode:200,json:{items:[{id:'new',summary:'Test-only',start:{date:'2026-11-05'},end:{date:'2026-11-06'}}]}});
  const result=h.lib.refresh(h.app,'owner',s);assert.equal(result.stale,true);assert.equal(result.events.length,0);
});

function authorize(h,account,body={}){
  h.app.store().remove('calendar-connect:owner');
  const start=h.routes.get('POST /api/frame/calendar/connect')(h.event(body)),url=new URL(start.data.url),state=url.searchParams.get('state');
  h.setResponse(r=>({statusCode:200,json:r.url.includes('/token')?{refresh_token:'refresh:'+account,access_token:'access:'+account,expires_in:3600,scope:h.lib.SCOPES.join(' ')}:{id:account,primary:true}}));
  return {url,result:h.routes.get('GET /api/frame/google/callback')(h.event({}, {state,code:'code',Cookie:'__Host-frame-calendar-state='+state}))};
}
test('personal, work and family authorize independently; duplicate sign-in updates the same account',()=>{
  const h=harness();
  for(const [account,label]of [['personal@example.test','Personal'],['work@example.test','Work'],['family@example.test','Family']])assert.equal(authorize(h,account,{label}).result.status,303);
  const accounts=h.lib.connections(h.app,'owner');assert.equal(accounts.length,3);
  const personal=accounts.find(c=>c.getString('label')==='Personal'),work=accounts.find(c=>c.getString('label')==='Work'),family=accounts.find(c=>c.getString('label')==='Family');
  assert.equal(h.lib.credentials(personal).refresh,'refresh:personal@example.test');assert.equal(h.lib.credentials(work).refresh,'refresh:work@example.test');assert.equal(h.lib.credentials(family).refresh,'refresh:family@example.test');
  const generation=personal.getString('generation');authorize(h,'personal@example.test',{label:'Accidentally chose Personal again'});assert.equal(h.lib.connections(h.app,'owner').length,3);assert.notEqual(personal.getString('generation'),generation);assert.equal(personal.getString('label'),'Personal');assert.equal(work.getString('label'),'Work');
  const status=h.routes.get('GET /api/frame/calendar/status')(h.event()).data;assert.equal(status.accounts.length,3);assert.doesNotMatch(JSON.stringify(status),/credentials|refresh:|access:/);
});
test('reconnect is bound to account identity and owner; disconnect cancels in-flight authorization',()=>{
  const h=harness();authorize(h,'personal@example.test');authorize(h,'work@example.test');
  const personal=h.lib.connections(h.app,'owner').find(c=>c.getString('account')==='personal@example.test'),before=personal.getString('credentials');
  const wrong=authorize(h,'work@example.test',{connection:personal.id});assert.equal(wrong.url.searchParams.get('login_hint'),'personal@example.test');assert.equal(wrong.result.status,400);assert.equal(personal.getString('credentials'),before);
  const foreign=h.seed('calendar_connections',{owner:'stranger',account:'foreign@example.test',generation:'foreign',status:'connected'});h.app.store().remove('calendar-connect:owner');assert.throws(()=>h.routes.get('POST /api/frame/calendar/connect')(h.event({connection:foreign.id})),/No connected account/);
  h.app.store().remove('calendar-connect:owner');const start=h.routes.get('POST /api/frame/calendar/connect')(h.event({connection:personal.id})),state=new URL(start.data.url).searchParams.get('state');
  h.lib.disconnect(h.app,'owner',personal.id);
  assert.throws(()=>h.routes.get('GET /api/frame/google/callback')(h.event({}, {state,code:'code',Cookie:'__Host-frame-calendar-state='+state})),/expired/);
  assert.equal(h.lib.connections(h.app,'owner').length,1);assert.equal(h.lib.connections(h.app,'owner')[0].getString('account'),'work@example.test');
});
test('mixed accounts fetch with their own tokens, preserve complete stale snapshots and keep unrelated caches on removal',()=>{
  const h=harness();
  const personal=h.seed('calendar_connections',{owner:'owner',account:'personal',generation:'p',status:'connected',credentials:'encrypted:'+JSON.stringify({refresh:'p',access:'personal-access',expiresAt:Date.now()+3600000})});
  const work=h.seed('calendar_connections',{owner:'owner',account:'work',legacy:false,generation:'w',status:'connected',credentials:'encrypted:'+JSON.stringify({refresh:'w',access:'work-access',expiresAt:Date.now()+3600000})});
  const shared={id:'same-calendar',color:'#000000'},s={...settings,calendars:[{...shared,connection:personal.id},{...shared,connection:work.id}]},personalOnly={...settings,calendars:[shared]};
  h.setResponse(r=>({statusCode:200,json:{items:[{id:'same-event',summary:r.headers.Authorization,start:{date:'2026-11-05'},end:{date:'2026-11-06'}}]}}));
  const combined=h.lib.refresh(h.app,'owner',s);assert.equal(combined.status,'ready');assert.equal(combined.events.length,2);assert.deepEqual(Array.from(combined.events,e=>e.connectionId).sort(),[personal.id,work.id].sort());assert.deepEqual(h.calls.map(r=>r.headers.Authorization),['Bearer personal-access','Bearer work-access']);
  h.lib.refresh(h.app,'owner',personalOnly);const single=[...h.records.values()].find(r=>r.collection==='calendar_cache'&&r.getString('key').startsWith('owner:p:'));
  const cache=[...h.records.values()].find(r=>r.collection==='calendar_cache'&&r.getString('key').startsWith('owner:multi:'));cache.set('fetchedAt',Date.now()-600000);
  h.setResponse(r=>r.headers.Authorization==='Bearer work-access'?{statusCode:503,json:{}}:{statusCode:200,json:{items:[]}});
  assert.equal(h.lib.refresh(h.app,'owner',s).events.length,2,'partial account failure retains the previous complete snapshot');assert.equal(h.lib.read(h.app,'owner',s).stale,true);
  h.lib.disconnect(h.app,'owner',work.id);assert.ok(h.records.has(single.id));assert.equal(h.records.has(cache.id),false);assert.equal(h.lib.read(h.app,'owner',personalOnly).status,'ready');assert.equal(h.lib.read(h.app,'owner',s).status,'disconnected');
  assert.equal(h.lib.connection(h.app,'owner').id,personal.id,'legacy selection never switches to another account');
});
test('disconnect during mixed-account refresh cannot restore credentials or cached work events',()=>{
  const h=harness(),personal=h.seed('calendar_connections',{owner:'owner',generation:'p',status:'connected',credentials:'encrypted:'+JSON.stringify({access:'p',expiresAt:Date.now()+3600000})}),work=h.seed('calendar_connections',{owner:'owner',generation:'w',legacy:false,status:'connected',credentials:'encrypted:'+JSON.stringify({access:'w',expiresAt:Date.now()+3600000})});
  const s={...settings,calendars:[{id:'personal',color:'#000000',connection:personal.id},{id:'work',color:'#000000',connection:work.id}]};
  h.setResponse(r=>{if(r.url.includes('/work/')){h.lib.clear(h.app,'owner',work);h.app.delete(work);}return {statusCode:200,json:{items:[]}};});
  assert.equal(h.lib.refresh(h.app,'owner',s).status,'disconnected');assert.equal([...h.records.values()].filter(r=>r.collection==='calendar_cache').length,0);assert.equal(h.lib.connection(h.app,'owner',work.id),null);
});
test('account calendar-list failure leaves healthy account choices available',()=>{
  const h=harness();for(const [account,access]of [['personal','p'],['work','w']])h.seed('calendar_connections',{owner:'owner',account,label:account,generation:account,legacy:account==='personal',status:'connected',credentials:'encrypted:'+JSON.stringify({access,expiresAt:Date.now()+3600000})});
  h.setResponse(r=>r.headers.Authorization==='Bearer w'?{statusCode:503,json:{}}:{statusCode:200,json:{items:[{id:'a',summary:'Personal calendar'}]}});
  const result=h.lib.calendars(h.app,'owner');assert.equal(result.calendars.length,1);assert.equal(result.accounts.find(a=>a.label==='work').status,'error');assert.equal(result.accounts.find(a=>a.label==='personal').status,'connected');
});

test('calendars from one account reuse a rotated token even when database reads return separate Records',()=>{
  const h=harness(),c=h.seed('calendar_connections',{owner:'owner',generation:'g',status:'connected',credentials:'encrypted:'+JSON.stringify({refresh:'old',expiresAt:0})});
  const find=h.app.findRecordsByFilter;h.app.findRecordsByFilter=(...args)=>find(...args).map(r=>Object.assign(Object.create(Object.getPrototypeOf(r)),r,{values:{...r.values}}));
  const s={...settings,calendars:[{id:'one',color:'#123456',connection:c.id},{id:'two',color:'#654321',connection:c.id}]};let tokens=0;
  h.setResponse(r=>r.url.includes('/token')?++tokens===1?{statusCode:200,json:{refresh_token:'rotated',access_token:'current',expires_in:3600}}:{statusCode:400,json:{error:'invalid_grant'}}:{statusCode:200,json:{items:[]}});
  assert.equal(h.lib.refresh(h.app,'owner',s).status,'ready');assert.equal(tokens,1);assert.equal(h.calls.filter(r=>r.headers?.Authorization==='Bearer current').length,2);
});

test('adding Work identifies the migrated personal account without replacing credentials or legacy generation',()=>{
  const h=harness(),personal=h.seed('calendar_connections',{owner:'owner',generation:'original',status:'connected',credentials:'encrypted:'+JSON.stringify({refresh:'personal-offline',access:'personal-access',expiresAt:Date.now()+3600000})});
  h.setResponse(r=>{assert.equal(r.headers.Authorization,'Bearer personal-access');return {statusCode:200,json:{id:'personal@example.test',primary:true}};});
  assert.equal(authorize(h,'work@example.test',{label:'Work'}).result.status,303);
  assert.equal(personal.getString('account'),'personal@example.test');assert.equal(personal.getString('generation'),'original');assert.equal(h.lib.credentials(personal).refresh,'personal-offline');assert.equal(h.lib.connection(h.app,'owner').id,personal.id);assert.equal(h.lib.connections(h.app,'owner').length,2);
});
