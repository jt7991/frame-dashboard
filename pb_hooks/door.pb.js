routerAdd('POST','/api/frame/door-bridges/{dashboard}',(e)=>{
  const dashboard=e.app.findRecordById('dashboards',e.request.pathValue('dashboard'));
  if(dashboard.getString('owner')!==require(__hooks+'/lib/household.js').owner(e.app,e.auth))throw new ForbiddenError();
  if(e.app.findRecordsByFilter('door_bridges','dashboard = {:id}','',1,0,{id:dashboard.id}).length)throw new BadRequestError('Revoke the existing bridge before creating a replacement.');
  const password=$security.randomString(48);
  const bridge=new Record(e.app.findCollectionByNameOrId('door_bridges'));
  bridge.set('owner',dashboard.getString('owner'));bridge.set('dashboard',dashboard.id);
  bridge.set('label',dashboard.getString('title')+' doorbell');
  bridge.set('email',$security.randomString(24).toLowerCase()+'@bridges.invalid');
  bridge.set('password',password);bridge.set('passwordConfirm',password);
  e.app.save(bridge);
  e.response.header().set('Cache-Control','no-store');
  return e.json(201,{id:bridge.id,email:bridge.getString('email'),password});
},$apis.requireAuth('users'));

routerAdd('POST','/api/frame/door-events',(e)=>{
  let input;
  try{input=require(__hooks+'/lib/door.js').eventInput(e.requestInfo().body);}catch(error){throw new BadRequestError(String(error.message));}
  let record;
  e.app.runInTransaction((app)=>{
    const door=require(__hooks+'/lib/door.js');
    let command;
    if(input.kind==='manual'){
      command=app.findRecordById('door_commands',input.commandId);
      if(command.getString('bridge')!==e.auth.id)throw new ForbiddenError();
      const bridge=app.findRecordById('door_bridges',e.auth.id);
      const streaming=command.getString('state')==='streaming'&&bridge.getString('latestCommand')===command.id;
      if(!door.canStart(command,bridge)&&!streaming)throw new ApiError(410,'This live view request is no longer available.');
    }
    const existing=app.findRecordsByFilter('door_events','bridge = {:bridge} && eventId = {:eventId}','',1,0,{bridge:e.auth.id,eventId:input.eventId});
    if(existing.length){
      record=existing[0];
      if(command&&(record.getString('command')!==command.id||record.getString('state')==='ended'||Date.parse(record.getString('expiresAt'))<=Date.now()))throw new ApiError(410,'This live view has ended.');
      return;
    }
    if(command&&command.getString('event'))throw new ApiError(410,'This live view has ended.');
    const active=app.findRecordsByFilter('door_events','dashboard = {:dashboard} && expiresAt > {:now} && state != "ended"','',0,0,{dashboard:e.auth.getString('dashboard'),now:new Date().toISOString().replace('T',' ')});
    if(active.length&&!command)throw new ApiError(409,'A door stream is already active.');
    for(const previous of active){
      if(previous.getString('command')){
        const old=app.findRecordById('door_commands',previous.getString('command'));
        door.finishCommand(app,old,previous.getInt('targetDuration')?'ended':'failed');
      }
      previous.set('state','ended');app.save(previous);
    }
    record=new Record(app.findCollectionByNameOrId('door_events'));
    for(const key of ['owner','dashboard'])record.set(key,e.auth.getString(key));
    record.set('bridge',e.auth.id);record.set('eventId',input.eventId);record.set('kind',input.kind);
    record.set('occurredAt',input.occurredAt);record.set('expiresAt',new Date(Date.now()+60000).toISOString());record.set('state','opening');
    if(command){record.set('camera',command.getString('camera'));record.set('command',command.id);record.set('requestId',command.getString('requestId'));}
    app.save(record);
    if(command){command.set('event',record.id);app.save(command);}
  });
  e.response.header().set('Cache-Control','no-store');
  return e.json(200,{id:record.id,expiresAt:record.getString('expiresAt')});
},$apis.requireAuth('door_bridges'),$apis.bodyLimit(4096));

routerAdd('POST','/api/frame/door-stream/{event}/segments',(e)=>{
  let input;
  try{input=require(__hooks+'/lib/door.js').segmentInput(e.requestInfo().body);}catch(error){throw new BadRequestError(String(error.message));}
  const files=e.findUploadedFiles('video');
  if(files.length!==1)throw new BadRequestError('Upload one MPEG-TS video segment.');
  e.app.runInTransaction((app)=>{
    const event=app.findRecordById('door_events',e.request.pathValue('event'));
    if(event.getString('bridge')!==e.auth.id)throw new ForbiddenError();
    if(Date.parse(event.getString('expiresAt'))<=Date.now()||event.getString('state')==='ended')throw new ApiError(410,'This door stream has ended.');
    let command;
    if(event.getString('kind')==='manual'){
      command=app.findRecordById('door_commands',event.getString('command'));
      const door=require(__hooks+'/lib/door.js');
      const bridge=app.findRecordById('door_bridges',e.auth.id);
      if(command.getString('state')!=='streaming'&&!door.canStart(command,bridge))throw new ApiError(410,'This live view request is no longer available.');
    }
    const previous=app.findRecordsByFilter('door_segments','event = {:event} && sequence = {:sequence}','',1,0,{event:event.id,sequence:input.sequence});
    if(previous.length)return;
    const latest=app.findRecordsByFilter('door_segments','event = {:event}','-sequence',1,0,{event:event.id});
    const expected=latest.length?latest[0].getInt('sequence')+1:0;
    if(input.sequence!==expected)throw new BadRequestError('Upload stream segments in order, starting at zero.');
    const target=event.getInt('targetDuration')||Math.ceil(input.duration);
    if(input.duration>target)throw new BadRequestError('Segment duration exceeds this stream’s fixed HLS target.');
    const segment=new Record(app.findCollectionByNameOrId('door_segments'));
    segment.set('event',event.id);segment.set('sequence',input.sequence);segment.set('duration',input.duration);segment.set('video',files);
    app.save(segment);
    if(event.getString('state')!=='streaming'){event.set('state','streaming');event.set('targetDuration',target);app.save(event);}
    if(command&&command.getString('state')!=='streaming'){command.set('state','streaming');app.save(command);}
    const old=app.findRecordsByFilter('door_segments','event = {:event} && sequence < {:cutoff}','',60,0,{event:event.id,cutoff:input.sequence-7});
    for(const record of old)app.delete(record);
  });
  return e.json(200,{accepted:true});
},$apis.requireAuth('door_bridges'),$apis.bodyLimit(2200000));

routerAdd('POST','/api/frame/door-stream/{event}/stop',(e)=>{
  e.app.runInTransaction((app)=>{
    const event=app.findRecordById('door_events',e.request.pathValue('event'));
    if(event.getString('bridge')!==e.auth.id)throw new ForbiddenError();
    if(event.getString('command')){
      const command=app.findRecordById('door_commands',event.getString('command'));
      require(__hooks+'/lib/door.js').finishCommand(app,command,event.getInt('targetDuration')?'ended':'failed');
    }
    event.set('state','ended');app.save(event);
  });
  return e.json(200,{stopped:true});
},$apis.requireAuth('door_bridges'),$apis.bodyLimit(4096));

routerAdd('GET','/api/frame/door-stream/{event}/playlist',(e)=>{
  const event=e.app.findRecordById('door_events',e.request.pathValue('event'));
  const editor=e.auth.collection().name==='users'&&event.getString('owner')===require(__hooks+'/lib/household.js').owner(e.app,e.auth);
  const device=e.auth.collection().name==='devices'&&event.getString('dashboard')===e.auth.getString('dashboard');
  if(!editor&&!device)throw new ForbiddenError();
  if(Date.parse(event.getString('expiresAt'))<=Date.now())throw new ApiError(410,'This door stream has expired.');
  const segments=e.app.findRecordsByFilter('door_segments','event = {:event}','sequence',8,0,{event:event.id}).slice(-6);
  if(!segments.length)throw new ApiError(503,'Waiting for live video from the bridge.');
  const lines=['#EXTM3U','#EXT-X-VERSION:3','#EXT-X-TARGETDURATION:'+event.getInt('targetDuration'),'#EXT-X-MEDIA-SEQUENCE:'+segments[0].getInt('sequence')];
  for(const segment of segments){lines.push('#EXTINF:'+segment.getFloat('duration')+',','/api/files/'+segment.collection().id+'/'+segment.id+'/'+segment.getString('video'));}
  if(event.getString('state')==='ended')lines.push('#EXT-X-ENDLIST');
  e.response.header().set('Cache-Control','no-store');
  return e.string(200,lines.join('\n')+'\n');
},$apis.requireAuth('users','devices'));

cronAdd('door-stream-cleanup','* * * * *',()=>{
  const records=$app.findRecordsByFilter('door_events','expiresAt < {:now}','',100,0,{now:new Date().toISOString().replace('T',' ')});
  for(const record of records)$app.delete(record);
});

onFileDownloadRequest((e)=>{
  e.requestEvent.response.header().set('Cache-Control','private, no-store');
  e.requestEvent.response.header().set('Content-Type','video/mp2t');
  e.requestEvent.response.header().set('X-Content-Type-Options','nosniff');
  return e.next();
},'door_segments');
