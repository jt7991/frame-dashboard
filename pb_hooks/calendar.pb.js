routerAdd('GET','/api/frame/calendar/status',(e)=>{
  const owner=require(__hooks+'/lib/household.js').owner(e.app,e.auth);
  const lib=require(__hooks+'/lib/calendar.js'),accounts=lib.connections(e.app,owner).map(lib.accountView);
  e.response.header().set('Cache-Control','private, no-store');
  return e.json(200,{configured:lib.config().ready,status:accounts.some(c=>c.status==='connected')?'connected':accounts.length?'reconnect':'disconnected',accounts});
},$apis.requireAuth('users'));

routerAdd('POST','/api/frame/calendar/connect',(e)=>{
  const owner=require(__hooks+'/lib/household.js').owner(e.app,e.auth);
  const lib=require(__hooks+'/lib/calendar.js'),cfg=lib.config();
  if(!cfg.ready)throw new BadRequestError('Ask the server owner to complete Google Calendar production OAuth setup.');
  const body=e.requestInfo().body||{},target=body.connection?lib.connection(e.app,owner,body.connection):null;
  if(Object.keys(body).some(k=>!['connection','label'].includes(k))||body.label!==undefined&&(typeof body.label!=='string'||body.label.length>80)||body.connection!==undefined&&(typeof body.connection!=='string'||!/^[a-z0-9]{15}$/.test(body.connection)))throw new BadRequestError('Choose a valid account and label.');
  if(body.connection&&!target)throw new NotFoundError('No connected account.');
  if(!target){const accounts=lib.connections(e.app,owner);if(accounts.length>=8)throw new BadRequestError('Up to eight Google accounts can be connected.');try{for(const c of accounts)lib.identify(e.app,c);}catch{throw new BadRequestError('Reconnect your existing Google account before adding another.');}}
  const rate='calendar-connect:'+owner;if(e.app.store().get(rate)>Date.now())throw new ApiError(429,'Wait a moment before connecting again.');e.app.store().set(rate,Date.now()+10000);
  for(const pending of e.app.findRecordsByFilter('calendar_oauth','owner = {:owner}','',100,0,{owner:owner}))e.app.delete(pending);
  const state=$security.randomString(64),r=new Record(e.app.findCollectionByNameOrId('calendar_oauth'));
  r.set('owner',owner);r.set('initiator',e.auth.id);r.set('state',$security.sha256(state));r.set('expiresAt',Date.now()+600000);r.set('connection',target?.id||'');r.set('generation',target?.getString('generation')||'');r.set('label',String(body.label||'').trim());e.app.save(r);
  e.response.header().set('Cache-Control','private, no-store');
  // HttpOnly state cookie binds the callback to the editor browser that started it.
  e.response.header().add('Set-Cookie','__Host-frame-calendar-state='+state+'; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax');
  return e.json(200,{url:'https://accounts.google.com/o/oauth2/v2/auth?'+lib.query({client_id:cfg.id,redirect_uri:cfg.origin+'/api/frame/google/callback',response_type:'code',scope:lib.SCOPES.join(' '),access_type:'offline',prompt:'consent select_account',...(target?.getString('account')?{login_hint:target.getString('account')}:{}),state})});
},$apis.requireAuth('users'));

routerAdd('GET','/api/frame/google/callback',(e)=>{
  const lib=require(__hooks+'/lib/calendar.js'),cfg=lib.config(),q=e.request.url.query(),state=q.get('state');
  e.response.header().set('Cache-Control','private, no-store');e.response.header().set('Referrer-Policy','no-referrer');
  const cookie=(e.request.header.get('Cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('__Host-frame-calendar-state='));
  if(!cfg.ready||!state||state.length!==64||!cookie||!$security.equal(cookie.slice('__Host-frame-calendar-state='.length),state))throw new BadRequestError('Calendar authorization expired. Start again in Integrations.');
  e.response.header().add('Set-Cookie','__Host-frame-calendar-state=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax');
  let owner='',pendingId='';
  e.app.runInTransaction(app=>{const pending=lib.find(app,'calendar_oauth','state = {:state}',{state:$security.sha256(state)});if(!pending||pending.getFloat('expiresAt')<Date.now())throw new BadRequestError('Calendar authorization expired.');require(__hooks+'/lib/household.js').authorizeOAuth(app,pending);owner=pending.getString('owner');pendingId=pending.id;pending.set('expiresAt',0);app.save(pending);});
  if(q.get('error')){e.app.delete(e.app.findRecordById('calendar_oauth',pendingId));return e.redirect(303,cfg.origin+'/editor/integrations?calendar=cancelled');}
  try{
    const r=lib.tokenRequest({client_id:cfg.id,client_secret:cfg.secret,redirect_uri:cfg.origin+'/api/frame/google/callback',grant_type:'authorization_code',code:q.get('code')});
    if(r.statusCode!==200||!r.json.refresh_token||!r.json.access_token||!lib.SCOPES.every(scope=>String(r.json.scope||'').split(' ').includes(scope)))throw Error('Authorization incomplete');
    const account=lib.primary(r.json.access_token);
    e.app.runInTransaction(app=>{
      const pending=app.findRecordById('calendar_oauth',pendingId); // Disconnect cancels an exchange already in flight.
      require(__hooks+'/lib/household.js').authorizeOAuth(app,pending);
      const target=pending.getString('connection')?lib.connection(app,owner,pending.getString('connection')):null;
      if(pending.getString('connection')&&(!target||target.getString('generation')!==pending.getString('generation')||target.getString('account')&&target.getString('account')!==account))throw Error('Reconnect the same Google account');
      const existing=lib.find(app,'calendar_connections','owner = {:owner} && account = {:account}',{owner,account});
      if(target&&existing&&target.id!==existing.id)throw Error('Account already connected');
      if(!target&&!existing&&lib.connections(app,owner).length>=8)throw Error('Account limit');
      const c=target||existing||new Record(app.findCollectionByNameOrId('calendar_connections'));
      const previousLabel=c.getString('label')&&c.getString('label')!=='Existing Google account'?c.getString('label'):account;
      const label=existing&&!target?previousLabel:pending.getString('label')||previousLabel;
      if(!c.isNew())lib.clear(app,owner,c);else lib.clearPending(app,owner);
      c.set('owner',owner);c.set('account',account);c.set('label',label);c.set('generation',$security.randomString(32));c.set('status','connected');
      c.set('credentials',$security.encrypt(JSON.stringify({refresh:r.json.refresh_token,access:r.json.access_token,expiresAt:Date.now()+(Number(r.json.expires_in)||3600)*1000}),cfg.key));app.save(c);
    });
    return e.redirect(303,cfg.origin+'/editor/integrations?calendar=connected');
  }catch{try{e.app.delete(e.app.findRecordById('calendar_oauth',pendingId));}catch{}return e.html(400,'<p>Google Calendar could not connect. Allow both read-only permissions and offline access. When reconnecting, choose the same Google account. Work accounts may require approval from your administrator.</p><p><a href="/editor/integrations?calendar=failed">Return to the editor and try again</a></p>');}
});

routerAdd('GET','/api/frame/calendar/calendars',(e)=>{
  const owner=require(__hooks+'/lib/household.js').owner(e.app,e.auth);
  e.response.header().set('Cache-Control','private, no-store');
  try{return e.json(200,require(__hooks+'/lib/calendar.js').calendars(e.app,owner));}catch{throw new ApiError(503,'Calendars unavailable. Retry or reconnect in Integrations.');}
},$apis.requireAuth('users'));

routerAdd('DELETE','/api/frame/calendar/connection',(e)=>{
  const owner=require(__hooks+'/lib/household.js').owner(e.app,e.auth);
  const lib=require(__hooks+'/lib/calendar.js'),c=lib.connection(e.app,owner);
  if(!c)throw new NotFoundError('No connected account.');
  e.response.header().set('Cache-Control','private, no-store');
  return e.json(200,lib.disconnect(e.app,owner,c.id));
},$apis.requireAuth('users'));

routerAdd('DELETE','/api/frame/calendar/connection/{connection}',(e)=>{
  const owner=require(__hooks+'/lib/household.js').owner(e.app,e.auth);
  const lib=require(__hooks+'/lib/calendar.js'),id=e.request.pathValue('connection');
  if(!lib.connection(e.app,owner,id))throw new NotFoundError('No connected account.');
  e.response.header().set('Cache-Control','private, no-store');
  return e.json(200,lib.disconnect(e.app,owner,id));
},$apis.requireAuth('users'));

routerAdd('POST','/api/frame/calendar-preview',(e)=>{
  const owner=require(__hooks+'/lib/household.js').owner(e.app,e.auth);
  const lib=require(__hooks+'/lib/calendar.js'),s=e.requestInfo().body;
  if(!lib.configured(s))throw new BadRequestError('Choose calendar view, timezone and up to eight calendars.');
  const bucket='calendar-preview:'+owner,minute=Math.floor(Date.now()/60000),previous=JSON.parse(e.app.store().get(bucket)||'null'),count=previous&&previous.minute===minute?previous.count:0;
  if(count>=60)throw new ApiError(429,'Wait a moment before refreshing calendar previews.');e.app.store().set(bucket,JSON.stringify({minute,count:count+1}));
  e.response.header().set('Cache-Control','private, no-store');
  return e.json(200,lib.refresh(e.app,owner,s));
},$apis.requireAuth('users'));

routerAdd('GET','/api/frame/calendar/{widget}',(e)=>{
  const publication=e.app.findFirstRecordByFilter('publications','dashboard = {:dashboard} && owner = {:owner}',{dashboard:e.auth.getString('dashboard'),owner:e.auth.getString('owner')});
  const layout=JSON.parse(publication.getString('layout'));
  const w=require(__hooks+'/lib/published-calendars.js').widgets(layout).find(w=>w.id===e.request.pathValue('widget'));
  if(!w)throw new NotFoundError('No published calendar widget.');
  e.response.header().set('Cache-Control','private, no-store');
  return e.json(200,require(__hooks+'/lib/calendar.js').read(e.app,publication.getString('owner'),w.settings));
},$apis.requireAuth('devices'));

routerAdd('GET','/api/frame/preset-calendar',(e)=>{
  const publication=e.app.findFirstRecordByFilter('publications','dashboard = {:dashboard} && owner = {:owner}',{dashboard:e.auth.getString('dashboard'),owner:e.auth.getString('owner')});
  const settings=JSON.parse(publication.getString('layout')).presets?.calendar?.calendar;
  if(!settings)throw new NotFoundError('No published photo calendar.');
  e.response.header().set('Cache-Control','private, no-store');
  return e.json(200,require(__hooks+'/lib/calendar.js').read(e.app,publication.getString('owner'),settings));
},$apis.requireAuth('devices'));

cronAdd('calendar-refresh','*/5 * * * *',()=>{
  const lib=require(__hooks+'/lib/calendar.js');
  const published=require(__hooks+'/lib/published-calendars.js');
  const refreshed=new Set();
  let offset=0;
  while(true){
    const rows=$app.findRecordsByFilter('publications','','id',100,offset);
    for(const p of rows){
      try{
        const layout=JSON.parse(p.getString('layout')),owner=p.getString('owner');
        const settings=published.widgets(layout).map(w=>w.settings);
        settings.push(layout.presets?.calendar?.calendar);
        for(const s of settings){
          try{
            if(!lib.configured(s)||!s.calendars.length)continue;
            // Snapshots are shared across views and colors, and calendar order does not affect their key.
            const calendars=s.calendars.map(c=>JSON.stringify([c.connection||'',c.id])).sort();
            const key=JSON.stringify([owner,s.timezone,calendars]);
            if(refreshed.has(key))continue;
            refreshed.add(key);
            lib.refresh($app,owner,s);
          }catch{/* One calendar must not stop the remaining calendars. */}
        }
      }catch{/* A broken publication must not stop other surfaces. */}
    }
    if(rows.length<100)break;
    offset+=100;
  }
});
cronAdd('calendar-cleanup','25 3 * * *',()=>{
  for(const [name,filter] of [['calendar_cache','touchedAt < {:cutoff}'],['calendar_oauth','expiresAt < {:now}']])for(const r of $app.findRecordsByFilter(name,filter,'',500,0,{cutoff:Date.now()-3*86400000,now:Date.now()}))$app.delete(r);
});
