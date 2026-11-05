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
function connection(app,owner){return find(app,'calendar_connections','owner = {:owner}',{owner});}
function configured(s){return s&&['agenda','day','week'].includes(s.calendarView)&&typeof s.timezone==='string'&&Boolean(require('./calendar-vendor/timezone.js').tz.zone(s.timezone))&&Array.isArray(s.calendars)&&s.calendars.length<=8&&s.calendars.every(c=>c&&typeof c.id==='string'&&c.id.length>0&&c.id.length<=256&&/^#[0-9a-f]{6}$/i.test(c.color))&&new Set(s.calendars.map(c=>c.id)).size===s.calendars.length;}
function credentials(c){const raw=$security.decrypt(c.getString('credentials'),config().key);return JSON.parse(typeof raw==='string'?raw:toString(raw));}
function store(app,c,value){app.runInTransaction(tx=>{const current=connection(tx,c.getString('owner'));if(!c.isNew()&&(!current||current.getString('generation')!==c.getString('generation')||current.getString('status')!=='connected'))throw Error('Connection changed');c.set('credentials',$security.encrypt(JSON.stringify(value),config().key));tx.save(c);});}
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
function reconnect(app,c){app.runInTransaction(tx=>{const current=connection(tx,c.getString('owner'));if(current&&current.getString('generation')===c.getString('generation')){current.set('status','reconnect');current.set('credentials','');tx.save(current);}});}
function get(app,c,path){
  const r=$http.send({url:'https://www.googleapis.com/calendar/v3/'+path,method:'GET',timeout:8,headers:{Authorization:'Bearer '+access(app,c),Accept:'application/json'}});
  if(r.statusCode===401)reconnect(app,c);
  if(r.statusCode!==200)throw Error('Calendar unavailable');
  return r.json;
}
function cacheKey(c,s){return c.getString('owner')+':'+c.getString('generation')+':'+$security.sha256(JSON.stringify({timezone:s.timezone,ids:s.calendars.map(x=>x.id).sort()}));}
function entry(app,c,s){return find(app,'calendar_cache','key = {:key}',{key:cacheKey(c,s)});}
function read(app,owner,s){
  if(!configured(s))return {status:'setup',events:[]};
  if(!s.calendars.length)return {status:'setup',events:[]};
  const c=connection(app,owner);
  if(!c)return {status:'disconnected',events:[]};
  if(c.getString('status')!=='connected')return {status:'reconnect',events:[]};
  const r=entry(app,c,s),age=r?Date.now()-r.getFloat('fetchedAt'):Infinity;
  if(!r||age<0||age>MAX_STALE||!r.getFloat('fetchedAt'))return {status:'error',events:[]};
  return {...JSON.parse(r.getString('payload')),status:'ready',fetchedAt:r.getFloat('fetchedAt'),stale:age>=FRESH||r.getFloat('retryAt')>Date.now()};
}
function normalize(raw,id){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||raw.items!==undefined&&!Array.isArray(raw.items))throw Error('Invalid calendar response');
  return (raw.items||[]).filter(e=>e.status!=='cancelled'&&e.start&&e.end).map(e=>{
    const allDay=Boolean(e.start.date),start=allDay?e.start.date:e.start.dateTime,end=allDay?e.end.date:e.end.dateTime;
    if(typeof start!=='string'||typeof end!=='string'||!Number.isFinite(Date.parse(start))||!Number.isFinite(Date.parse(end)))throw Error('Invalid event date');
    return {id:String(e.id).slice(0,256),calendarId:id,title:typeof e.summary==='string'?e.summary.slice(0,200):'Busy',start,end,allDay};
  });
}
function refresh(app,owner,s){
  if(!config().ready||!configured(s)||!s.calendars.length)return read(app,owner,s);
  const c=connection(app,owner);if(!c||c.getString('status')!=='connected')return read(app,owner,s);
  let r=entry(app,c,s),now=Date.now();
  if(r&&(now-r.getFloat('fetchedAt')<FRESH||r.getFloat('retryAt')>now))return read(app,owner,s);
  const lock='calendar-fetch:'+cacheKey(c,s);
  if(app.store().get(lock)>now)return read(app,owner,s);
  app.store().set(lock,now+60000);
  try{
    const events=[];let truncated=false;
    for(const calendar of s.calendars){
      let pageToken='';
      for(let page=0;page<4;page++){
        const raw=get(app,c,'calendars/'+encodeURIComponent(calendar.id)+'/events?'+query({singleEvents:true,orderBy:'startTime',showDeleted:false,timeMin:new Date(now-8*86400000).toISOString(),timeMax:new Date(now+9*86400000).toISOString(),timeZone:s.timezone,maxResults:250,fields:'items(id,summary,status,start,end),nextPageToken',...(pageToken?{pageToken}:{})}));
        events.push(...normalize(raw,calendar.id));pageToken=raw.nextPageToken||'';if(!pageToken)break;
      }
      truncated=truncated||Boolean(pageToken);
    }
    // A disconnect/reconnect while fetching must not restore old credentials or cache.
    const current=connection(app,owner);if(!current||current.getString('generation')!==c.getString('generation')||current.getString('status')!=='connected')return read(app,owner,s);
    events.sort((a,b)=>a.start.localeCompare(b.start));
    const bounded=[];let size=0;for(const event of events){size+=JSON.stringify(event).length;if(size>100000||bounded.length>=500){truncated=true;break;}bounded.push(event);}
    app.runInTransaction(tx=>{const latest=connection(tx,owner);if(!latest||latest.getString('generation')!==c.getString('generation')||latest.getString('status')!=='connected')return;r=r||new Record(tx.findCollectionByNameOrId('calendar_cache'));r.set('owner',owner);r.set('key',cacheKey(c,s));r.set('payload',{events:bounded,truncated});r.set('fetchedAt',now);r.set('retryAt',0);r.set('touchedAt',now);tx.save(r);});
  }catch{
    try{app.runInTransaction(tx=>{const current=connection(tx,owner);if(!current||current.getString('generation')!==c.getString('generation')||current.getString('status')!=='connected')return;r=r||new Record(tx.findCollectionByNameOrId('calendar_cache'));r.set('owner',owner);r.set('key',cacheKey(c,s));r.set('retryAt',now+60000);r.set('touchedAt',now);tx.save(r);});}catch{/* A later request retries. */}
  }finally{app.store().remove(lock);}
  return read(app,owner,s);
}
function calendars(app,owner){
  if(!config().ready)return [];
  const c=connection(app,owner);if(!c||c.getString('status')!=='connected')return [];
  let items=[],pageToken='';
  for(let page=0;page<10;page++){
    const raw=get(app,c,'users/me/calendarList?'+query({maxResults:100,minAccessRole:'reader',fields:'items(id,summary,summaryOverride,backgroundColor,timeZone,deleted),nextPageToken',...(pageToken?{pageToken}:{})}));
    items.push(...(raw.items||[]).filter(x=>!x.deleted).map(x=>({id:x.id,label:String(x.summaryOverride||x.summary||'Calendar').slice(0,160),color:/^#[0-9a-f]{6}$/i.test(x.backgroundColor)?x.backgroundColor:'#8465b0',timezone:x.timeZone||'UTC'})));
    pageToken=raw.nextPageToken||'';if(!pageToken)return items;
  }
  throw Error('Too many calendars');
}
function clear(app,owner){for(const name of ['calendar_cache','calendar_oauth']){while(true){const rows=app.findRecordsByFilter(name,'owner = {:owner}','',500,0,{owner});for(const r of rows)app.delete(r);if(rows.length<500)break;}}}
module.exports={SCOPES,FRESH,MAX_STALE,query,config,find,connection,configured,credentials,store,tokenRequest,read,normalize,refresh,calendars,clear};
