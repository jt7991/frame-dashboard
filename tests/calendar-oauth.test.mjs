import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash,randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
function harness(){
  const records=new Map(),routes=new Map(),memory=new Map();let id=0,calls=[];
  class Record{constructor(collection){this.collection=collection;this.id='id'+(++id);this.values={};this.fresh=true;}getString(k){const v=this.values[k];return typeof v==='string'?v:JSON.stringify(v??'');}getFloat(k){return Number(this.values[k])||0;}set(k,v){this.values[k]=v;}isNew(){return this.fresh;}}
  const app={findCollectionByNameOrId:n=>n,store:()=>({get:k=>memory.get(k),set:(k,v)=>memory.set(k,v),remove:k=>memory.delete(k)}),save:r=>{records.set(r.id,r);r.fresh=false;},delete:r=>records.delete(r.id),runInTransaction:fn=>fn(app),findRecordById:(n,id)=>{const r=records.get(id);if(!r||r.collection!==n)throw Error('missing');return r;},findFirstRecordByFilter:(n,f,p)=>{const field=Object.keys(p)[0];const r=[...records.values()].find(r=>r.collection===n&&r.values[field]===p[field]);if(!r)throw Error('missing');return r;},findRecordsByFilter:(n,f,s,l,o,p)=>[...records.values()].filter(r=>r.collection===n&&r.values.owner===p.owner)};
  const env={GOOGLE_CALENDAR_CLIENT_ID:'client',GOOGLE_CALENDAR_CLIENT_SECRET:'secret',FRAME_PUBLIC_ORIGIN:'https://frame.example',CALENDAR_TOKEN_KEY:'12345678901234567890123456789012',GOOGLE_CALENDAR_PRODUCTION:'true'};
  let respond=()=>({statusCode:200,json:{items:[]}});
  const security={sha256:s=>createHash('sha256').update(s).digest('hex'),encrypt:s=>'encrypted:'+s,decrypt:s=>{if(!s.startsWith('encrypted:'))throw Error('invalid');return s.slice(10);},randomString:n=>randomBytes(n).toString('hex').slice(0,n),equal:(a,b)=>a===b};
  const context=vm.createContext({module:{exports:{}},require:path=>require('../pb_hooks/lib/'+path.slice(2)),Date,JSON,Number,Set,Record,Error,encodeURIComponent,$os:{getenv:k=>env[k]||''},$security:security,$http:{send:r=>{calls.push(r);return respond(r);}}});
  vm.runInContext(readFileSync('pb_hooks/lib/calendar.js','utf8'),context);const lib=context.module.exports;
  const hook=vm.createContext({require:()=>lib,__hooks:'.',routerAdd:(method,path,fn)=>routes.set(method+' '+path,fn),cronAdd:()=>{},Record,$apis:{requireAuth:()=>{}},$security:security,BadRequestError:Error,ApiError:Error,Date,JSON,Number});
  vm.runInContext(readFileSync('pb_hooks/calendar.pb.js','utf8'),hook);
  const event=(body={},params={})=>{const headers={};return {app,auth:{id:'owner'},requestInfo:()=>({body}),request:{url:{query:()=>({get:k=>params[k]||''})},header:{get:k=>params[k]||''}},response:{header:()=>({set:(k,v)=>headers[k]=v,add:(k,v)=>headers[k]=v})},json:(status,data)=>({status,data,headers}),redirect:(status,url)=>({status,url}),html:(status,html)=>({status,html})};};
  const seed=(name,values)=>{const r=new Record(name);for(const [k,v]of Object.entries(values))r.set(k,v);app.save(r);return r;};
  return {lib,routes,event,seed,app,calls,records,env,setResponse:fn=>respond=fn};
}
const settings={calendarView:'agenda',timezone:'America/New_York',calendars:[{id:'a/b@calendar',color:'#8465b0'}]};
test('OAuth state is browser-bound, single-use, expires; code and tokens never go in the return URL',()=>{
  const h=harness();const start=h.routes.get('POST /api/frame/calendar/connect')(h.event());const url=new URL(start.data.url),state=url.searchParams.get('state');
  assert.equal(url.searchParams.get('access_type'),'offline');assert.equal(url.searchParams.get('prompt'),'consent');assert.equal(url.searchParams.get('scope'),h.lib.SCOPES.join(' '));assert.match(start.headers['Set-Cookie'],/HttpOnly; Secure; SameSite=Lax/);
  assert.equal(url.searchParams.get('redirect_uri'),'https://frame.example/api/frame/google/callback');
  assert.equal([...h.records.values()][0].getString('state'),createHash('sha256').update(state).digest('hex'));
  const callback=h.routes.get('GET /api/frame/google/callback');
  assert.throws(()=>callback(h.event({}, {state,code:'code'})),/expired/);assert.equal(h.calls.length,0);
  h.setResponse(()=>({statusCode:200,json:{refresh_token:'private-refresh',access_token:'private-access',expires_in:3600,scope:h.lib.SCOPES.join(' ')}}));
  const result=callback(h.event({}, {state,code:'code',Cookie:'__Host-frame-calendar-state='+state}));
  assert.equal(new URLSearchParams(h.calls[0].body).get('redirect_uri'),url.searchParams.get('redirect_uri'),'the token exchange must use the exact authorized redirect URI');
  assert.equal(result.url,'https://frame.example/editor/integrations');const c=h.lib.connection(h.app,'owner');assert.match(c.getString('credentials'),/^encrypted:/);assert.equal(h.lib.credentials(c).refresh,'private-refresh');
  assert.throws(()=>callback(h.event({}, {state,code:'code',Cookie:'__Host-frame-calendar-state='+state})),/expired/);
  const expired=h.seed('calendar_oauth',{owner:'owner',state:createHash('sha256').update('x'.repeat(64)).digest('hex'),expiresAt:Date.now()-1});
  assert.throws(()=>callback(h.event({}, {state:'x'.repeat(64),Cookie:'__Host-frame-calendar-state='+'x'.repeat(64)})),/expired/);assert.ok(expired);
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
