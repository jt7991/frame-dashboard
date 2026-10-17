routerAdd('GET','/api/frame/door-view',(event)=>{
  const scope=require(__hooks+'/lib/door.js').commandScope(event.app,event.auth,event.request.url.query().get('dashboard'));
  const bridges=event.app.findRecordsByFilter('door_bridges','dashboard = {:dashboard} && owner = {:owner}','',1,0,scope);
  event.response.header().set('Cache-Control','no-store');
  return event.json(200,{configured:!!bridges.length,online:!!bridges.length&&Date.parse(bridges[0].getString('manualPolledAt'))>Date.now()-15000});
},$apis.requireAuth('users','devices'));

routerAdd('POST','/api/frame/door-view',(event)=>{
  const door=require(__hooks+'/lib/door.js');
  let input;
  try{input=door.commandInput(event.requestInfo().body);}catch(error){throw new BadRequestError(String(error.message));}
  let command;
  event.app.runInTransaction((app)=>{
    const scope=door.commandScope(app,event.auth,event.requestInfo().body.dashboard);
    const requester=scope.device?'device = {:device}':'device = "" && owner = {:owner} && dashboard = {:dashboard}';
    const existing=app.findRecordsByFilter('door_commands',requester+' && requestId = {:requestId}','',1,0,{...scope,requestId:input.requestId});
    if(existing.length){
      command=existing[0];
      if(command.getString('camera')!==input.camera)throw new ApiError(409,'This request ID already selected another camera.');
      door.refreshCommand(app,command);return;
    }
    const bridges=app.findRecordsByFilter('door_bridges','dashboard = {:dashboard} && owner = {:owner}','',1,0,scope);
    if(!bridges.length)throw new NotFoundError('No door bridge is configured.');
    const bridge=bridges[0];
    if(!(Date.parse(bridge.getString('manualPolledAt'))>Date.now()-15000))throw new ApiError(503,'The door bridge is offline.');
    const recent=app.findRecordsByFilter('door_commands',requester+' && requestedAt > {:since}','',1,0,{...scope,since:new Date(Date.now()-1000).toISOString().replace('T',' ')});
    if(recent.length)throw new ApiError(429,'Wait a moment before requesting another live view.');
    const older=app.findRecordsByFilter('door_commands','bridge = {:bridge} && (state = "queued" || state = "claimed")','',0,0,{bridge:bridge.id});
    for(const old of older)door.finishCommand(app,old,'superseded');
    command=new Record(app.findCollectionByNameOrId('door_commands'));
    command.set('owner',bridge.getString('owner'));command.set('dashboard',bridge.getString('dashboard'));
    command.set('bridge',bridge.id);command.set('device',scope.device);
    command.set('camera',input.camera);command.set('requestId',input.requestId);command.set('state','queued');
    command.set('requestedAt',new Date().toISOString());command.set('expiresAt',new Date(Date.now()+25000).toISOString());
    app.save(command);bridge.set('latestCommand',command.id);app.save(bridge);
  });
  event.response.header().set('Cache-Control','no-store');
  return event.json(200,door.commandResponse(command));
},$apis.requireAuth('users','devices'),$apis.bodyLimit(4096));

routerAdd('GET','/api/frame/door-view/{command}',(event)=>{
  const door=require(__hooks+'/lib/door.js');
  let command;
  event.app.runInTransaction((app)=>{
    command=app.findRecordById('door_commands',event.request.pathValue('command'));
    if(event.auth.collection().name==='devices'){
      if(command.getString('device')!==event.auth.id)throw new ForbiddenError();
    }else{
      const scope=door.commandScope(app,event.auth,command.getString('dashboard'));
      if(command.getString('owner')!==scope.owner)throw new ForbiddenError();
    }
    door.refreshCommand(app,command);
  });
  event.response.header().set('Cache-Control','no-store');
  return event.json(200,door.commandResponse(command));
},$apis.requireAuth('users','devices'));

routerAdd('POST','/api/frame/door-commands/poll',(event)=>{
  if(event.requestInfo().body.version!==1)throw new BadRequestError('Use command protocol version 1.');
  let command=null;
  event.app.runInTransaction((app)=>{
    const bridge=app.findRecordById('door_bridges',event.auth.id);
    bridge.set('manualPolledAt',new Date().toISOString());app.save(bridge);
    if(!bridge.getString('latestCommand'))return;
    const current=app.findRecordById('door_commands',bridge.getString('latestCommand'));
    require(__hooks+'/lib/door.js').refreshCommand(app,current);
    if(!['queued','claimed'].includes(current.getString('state'))||current.getString('event'))return;
    current.set('state','claimed');app.save(current);
    command={id:current.id,camera:current.getString('camera'),expiresAt:current.getString('expiresAt')};
  });
  event.response.header().set('Cache-Control','no-store');
  return event.json(200,{command});
},$apis.requireAuth('door_bridges'),$apis.bodyLimit(4096));

routerAdd('POST','/api/frame/door-commands/{command}/fail',(event)=>{
  event.app.runInTransaction((app)=>{
    const command=app.findRecordById('door_commands',event.request.pathValue('command'));
    if(command.getString('bridge')!==event.auth.id)throw new ForbiddenError();
    if(['queued','claimed'].includes(command.getString('state')))require(__hooks+'/lib/door.js').finishCommand(app,command,'failed');
  });
  return event.json(200,{accepted:true});
},$apis.requireAuth('door_bridges'),$apis.bodyLimit(4096));

cronAdd('door-command-cleanup','* * * * *',()=>{
  const door=require(__hooks+'/lib/door.js');
  const pending=$app.findRecordsByFilter('door_commands','state = "queued" || state = "claimed" || state = "streaming"','',500,0);
  for(const command of pending)door.refreshCommand($app,command);
  const old=$app.findRecordsByFilter('door_commands','requestedAt < {:before}','',500,0,{before:new Date(Date.now()-3600000).toISOString().replace('T',' ')});
  for(const command of old)$app.delete(command);
});
