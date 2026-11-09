// All provider traffic and credentials stay in this backend module. Devices call read(), never refresh().
const SCOPES=['https://www.googleapis.com/auth/calendar.events.readonly','https://www.googleapis.com/auth/calendar.calendarlist.readonly'];
const FRESH=300000,MAX_STALE=21600000;
const query=o=>Object.keys(o).map(k=>encodeURIComponent(k)+'='+encodeURIComponent(o[k])).join('&');
function config(){
  const c={id:$os.getenv('GOOGLE_CALENDAR_CLIENT_ID'),secret:$os.getenv('GOOGLE_CALENDAR_CLIENT_SECRET'),origin:$os.getenv('FRAME_PUBLIC_ORIGIN'),key:$os.getenv('CALENDAR_TOKEN_KEY')};
  c.ready=Boolean(c.id&&c.secret&&/^[\x20-\x7e]{32}$/.test(c.key)&&/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(c.origin)&&$os.getenv('GOOGLE_CALENDAR_PRODUCTION')==='true');
  return c;
}
function find(app,collection,filter,params){try{return app.findFirstRecordByFilter(collection,filter,params);}catch{return null;}}
function connections(app,owner){return app.findRecordsByFilter('calendar_connections','owner = {:owner}','id',8,0,{owner});}
function connection(app,owner,id){return id?find(app,'calendar_connections','owner = {:owner} && id = {:id}',{owner,id}):find(app,'calendar_connections','owner = {:owner} && legacy = true',{owner});}
function accountView(c){return {id:c.id,label:c.getString('label')||c.getString('account')||'Google account',account:c.getString('account'),status:c.getString('status'),legacy:c.getString('legacy')==='true'};}
function configured(s){return s&&['agenda','day','week'].includes(s.calendarView)&&typeof s.timezone==='string'&&Boolean(require('./calendar-vendor/timezone.js').tz.zone(s.timezone))&&Array.isArray(s.calendars)&&s.calendars.length<=8&&s.calendars.every(c=>c&&typeof c.id==='string'&&c.id.length>0&&c.id.length<=256&&/^#[0-9a-f]{6}$/i.test(c.color)&&(c.connection===undefined||typeof c.connection==='string'&&/^[a-z0-9]{15}$/.test(c.connection)))&&new Set(s.calendars.map(c=>JSON.stringify([c.connection||'',c.id]))).size===s.calendars.length;}
function credentials(c){const raw=$security.decrypt(c.getString('credentials'),config().key);return JSON.parse(typeof raw==='string'?raw:toString(raw));}
function store(app,c,value){app.runInTransaction(tx=>{const current=connection(tx,c.getString('owner'),c.id);if(!c.isNew()&&(!current||current.getString('generation')!==c.getString('generation')||current.getString('status')!=='connected'))throw Error('Connection changed');c.set('credentials',$security.encrypt(JSON.stringify(value),config().key));tx.save(c);});}
function tokenRequest(body){return $http.send({url:'https://oauth2.googleapis.com/token',method:'POST',timeout:8,headers:{'Content-Type':'application/x-www-form-urlencoded'},body:query(body)});}
function access(app,c){
  const value=credentials(c);
  if(value.access&&value.expiresAt>Date.now()+60000)return value.access;
  const cfg=config(),r=tokenRequest({client_id:cfg.id,client_secret:cfg.secret,grant_type:'refresh_token',refresh_token:value.refresh});
  if(r.statusCode!==200){if(r.json&&r.json.error==='invalid_grant')reconnect(app,c);throw Error('Token unavailable');}
  if(!r.json.access_token)throw Error('Token unavailable');
  value.access=r.json.access_token;value.expiresAt=Date.now()+Math.min(Number(r.json.expires_in)||3600,3600)*1000;
  if(r.json.refresh_token)value.refresh=r.json.refresh_token;
  store(app,c,value);return value.access;
}
function reconnect(app,c){app.runInTransaction(tx=>{const current=connection(tx,c.getString('owner'),c.id);if(current&&current.getString('generation')===c.getString('generation')){current.set('status','reconnect');current.set('credentials','');tx.save(current);}});}
function get(app,c,path){
  const r=$http.send({url:'https://www.googleapis.com/calendar/v3/'+path,method:'GET',timeout:8,headers:{Authorization:'Bearer '+access(app,c),Accept:'application/json'}});
  if(r.statusCode===401)reconnect(app,c);
  if(r.statusCode!==200)throw Error('Calendar unavailable');
  return r.json;
}
function selection(app,owner,s){
  // Reuse one Record per account so rotated tokens are shared by every selected calendar.
  const accounts=connections(app,owner),legacy=accounts.find(c=>c.getString('legacy')==='true');
  return s.calendars.map(calendar=>{const c=calendar.connection?accounts.find(c=>c.id===calendar.connection):legacy;return {calendar,c,generation:c?.getString('generation')};});
}
function active(app,owner,selected){return selected.every(({c,generation})=>{const current=c&&connection(app,owner,c.id);return current&&current.getString('generation')===generation&&current.getString('status')==='connected';});}
function cacheKey(owner,s,selected){
  // Preserve existing single-account snapshots through the migration.
  if(s.calendars.every(c=>!c.connection))return owner+':'+selected[0].generation+':'+$security.sha256(JSON.stringify({timezone:s.timezone,ids:s.calendars.map(x=>x.id).sort()}));
  const refs=selected.map(({calendar,c,generation})=>[calendar.connection||'',calendar.id,c.id,generation]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
  return owner+':multi:'+$security.sha256(JSON.stringify({timezone:s.timezone,refs}));
}
function read(app,owner,s){
  if(!configured(s))return {status:'setup',events:[]};
  if(!s.calendars.length)return {status:'setup',events:[]};
  const selected=selection(app,owner,s);
  if(selected.some(x=>!x.c))return {status:'disconnected',events:[]};
  if(selected.some(x=>x.c.getString('status')!=='connected'))return {status:'reconnect',events:[]};
  const r=find(app,'calendar_cache','key = {:key}',{key:cacheKey(owner,s,selected)}),age=r?Date.now()-r.getFloat('fetchedAt'):Infinity;
  if(!r||age<0||age>MAX_STALE||!r.getFloat('fetchedAt'))return {status:'error',events:[]};
  return {...JSON.parse(r.getString('payload')),status:'ready',fetchedAt:r.getFloat('fetchedAt'),stale:age>=FRESH||r.getFloat('retryAt')>Date.now()};
}
function normalize(raw,id,connectionId){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||raw.items!==undefined&&!Array.isArray(raw.items))throw Error('Invalid calendar response');
  return (raw.items||[]).filter(e=>e.status!=='cancelled'&&e.start&&e.end).map(e=>{
    const allDay=Boolean(e.start.date),start=allDay?e.start.date:e.start.dateTime,end=allDay?e.end.date:e.end.dateTime;
    if(typeof start!=='string'||typeof end!=='string'||!Number.isFinite(Date.parse(start))||!Number.isFinite(Date.parse(end)))throw Error('Invalid event date');
    return {id:String(e.id).slice(0,256),calendarId:id,...(connectionId?{connectionId}:{}),title:typeof e.summary==='string'?e.summary.slice(0,200):'Busy',start,end,allDay};
  });
}
function refresh(app,owner,s){
  if(!config().ready||!configured(s)||!s.calendars.length)return read(app,owner,s);
  const selected=selection(app,owner,s);if(!active(app,owner,selected))return read(app,owner,s);
  const key=cacheKey(owner,s,selected),ids=[...new Set(selected.map(x=>x.c.id))];
  let r=find(app,'calendar_cache','key = {:key}',{key}),now=Date.now();
  if(r&&(now-r.getFloat('fetchedAt')<FRESH||r.getFloat('retryAt')>now))return read(app,owner,s);
  const lock='calendar-fetch:'+key;
  if(app.store().get(lock)>now)return read(app,owner,s);
  app.store().set(lock,now+60000);
  try{
    const events=[];let truncated=false;
    for(const {calendar,c} of selected){
      let pageToken='';
      for(let page=0;page<4;page++){
        const raw=get(app,c,'calendars/'+encodeURIComponent(calendar.id)+'/events?'+query({singleEvents:true,orderBy:'startTime',showDeleted:false,timeMin:new Date(now-8*86400000).toISOString(),timeMax:new Date(now+9*86400000).toISOString(),timeZone:s.timezone,maxResults:250,fields:'items(id,summary,status,start,end),nextPageToken',...(pageToken?{pageToken}:{})}));
        events.push(...normalize(raw,calendar.id,calendar.connection));pageToken=raw.nextPageToken||'';if(!pageToken)break;
      }
      truncated=truncated||Boolean(pageToken);
    }
    // A disconnect/reconnect while fetching must not restore old credentials or cache.
    if(!active(app,owner,selected))return read(app,owner,s);
    events.sort((a,b)=>a.start.localeCompare(b.start));
    const bounded=[];let size=0;for(const event of events){size+=JSON.stringify(event).length;if(size>100000||bounded.length>=500){truncated=true;break;}bounded.push(event);}
    app.runInTransaction(tx=>{if(!active(tx,owner,selected))return;r=r||new Record(tx.findCollectionByNameOrId('calendar_cache'));r.set('owner',owner);r.set('key',key);r.set('connections',ids);r.set('payload',{events:bounded,truncated});r.set('fetchedAt',now);r.set('retryAt',0);r.set('touchedAt',now);tx.save(r);});
  }catch{
    try{app.runInTransaction(tx=>{if(!active(tx,owner,selected))return;r=r||new Record(tx.findCollectionByNameOrId('calendar_cache'));r.set('owner',owner);r.set('key',key);r.set('connections',ids);r.set('retryAt',now+60000);r.set('touchedAt',now);tx.save(r);});}catch{/* A later request retries. */}
  }finally{app.store().remove(lock);}
  return read(app,owner,s);
}
function primary(accessToken){
  const r=$http.send({url:'https://www.googleapis.com/calendar/v3/users/me/calendarList/primary?fields=id,primary',method:'GET',timeout:8,headers:{Authorization:'Bearer '+accessToken,Accept:'application/json'}});
  if(r.statusCode!==200||!r.json||r.json.primary!==true||typeof r.json.id!=='string'||!r.json.id.length||r.json.id.length>256)throw Error('Could not identify Google account');
  return r.json.id;
}
function identify(app,c){
  if(c.getString('account'))return;
  const account=primary(access(app,c));
  app.runInTransaction(tx=>{const current=connection(tx,c.getString('owner'),c.id);if(!current||current.getString('generation')!==c.getString('generation'))throw Error('Connection changed');current.set('account',account);if(!current.getString('label')||current.getString('label')==='Existing Google account')current.set('label',account);tx.save(current);});
}
function accountCalendars(app,c){
  let items=[],pageToken='';
  for(let page=0;page<10;page++){
    const raw=get(app,c,'users/me/calendarList?'+query({maxResults:100,minAccessRole:'reader',fields:'items(id,summary,summaryOverride,backgroundColor,timeZone,deleted),nextPageToken',...(pageToken?{pageToken}:{})}));
    items.push(...(raw.items||[]).filter(x=>!x.deleted).map(x=>({id:x.id,label:String(x.summaryOverride||x.summary||'Calendar').slice(0,160),color:/^#[0-9a-f]{6}$/i.test(x.backgroundColor)?x.backgroundColor:'#8465b0',timezone:x.timeZone||'UTC',connection:c.id,legacy:c.getString('legacy')==='true'})));
    pageToken=raw.nextPageToken||'';if(!pageToken)return items;
  }
  throw Error('Too many calendars');
}
function calendars(app,owner){
  const accounts=connections(app,owner),result={calendars:[],accounts:accounts.map(accountView)};
  if(!config().ready)return result;
  for(const c of accounts){if(c.getString('status')!=='connected')continue;try{result.calendars.push(...accountCalendars(app,c));}catch{const view=result.accounts.find(x=>x.id===c.id),current=connection(app,owner,c.id);view.status=current?.getString('status')==='reconnect'?'reconnect':'error';}}
  return result;
}
function clearPending(app,owner){while(true){const rows=app.findRecordsByFilter('calendar_oauth','owner = {:owner}','',500,0,{owner});for(const r of rows)app.delete(r);if(rows.length<500)break;}}
function disconnect(app,owner,id){
  let revoked=true,token='';
  app.runInTransaction(tx=>{const c=connection(tx,owner,id);if(!c)throw Error('Connection changed');try{if(c.getString('credentials'))token=credentials(c).refresh;else revoked=false;}catch{revoked=false;}clear(tx,owner,c);tx.delete(c);});
  if(token){try{const r=$http.send({url:'https://oauth2.googleapis.com/revoke',method:'POST',timeout:8,headers:{'Content-Type':'application/x-www-form-urlencoded'},body:query({token})});revoked=r.statusCode===200;}catch{revoked=false;}}
  return {revoked};
}
function clear(app,owner,c){
  clearPending(app,owner);
  let offset=0;
  while(true){
    const rows=app.findRecordsByFilter('calendar_cache','owner = {:owner}','id',500,offset,{owner});let kept=0;
    for(const r of rows){const raw=JSON.parse(r.getString('connections')||'null'),ids=Array.isArray(raw)?raw:[];if(!c||ids.includes(c.id)||r.getString('key').startsWith(owner+':'+c.getString('generation')+':'))app.delete(r);else kept++;}
    if(rows.length<500)break;offset+=kept;
  }
}
module.exports={SCOPES,FRESH,MAX_STALE,query,config,find,connections,connection,accountView,configured,credentials,store,tokenRequest,primary,identify,read,normalize,refresh,calendars,clear,clearPending,disconnect};
