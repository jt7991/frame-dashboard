migrate((app) => {
  const users = app.findCollectionByNameOrId('users');
  const dashboards = app.findCollectionByNameOrId('dashboards');
  const owner = '@request.auth.collectionName = "users" && owner = @request.auth.id';
  const ownership = () => ({name:'owner',type:'relation',collectionId:users.id,required:true,maxSelect:1,cascadeDelete:true});
  const surface = () => ({name:'dashboard',type:'relation',collectionId:dashboards.id,required:true,maxSelect:1,cascadeDelete:true});
  const bridges = new Collection({name:'door_bridges',type:'auth',listRule:owner,viewRule:owner,createRule:null,updateRule:null,deleteRule:owner,
    passwordAuth:{enabled:true,identityFields:['email']},
    fields:[ownership(),surface(),{name:'label',type:'text',required:true,max:100}]
  });
  app.save(bridges);
  const read = 'expiresAt > @now && (' + owner + ' || (@request.auth.collectionName = "devices" && dashboard = @request.auth.dashboard))';
  const events = new Collection({name:'door_events',type:'base',listRule:read,viewRule:read,createRule:null,updateRule:null,deleteRule:null,
    fields:[ownership(),surface(),{name:'bridge',type:'relation',collectionId:bridges.id,required:true,maxSelect:1,cascadeDelete:true},
      {name:'eventId',type:'text',required:true,max:100},{name:'kind',type:'select',required:true,maxSelect:1,values:['ring','person']},
      {name:'occurredAt',type:'date',required:true},{name:'expiresAt',type:'date',required:true},
      {name:'targetDuration',type:'number',onlyInt:true,min:0,max:6},
      {name:'state',type:'select',required:true,maxSelect:1,values:['opening','streaming','ended']}],
    indexes:['CREATE UNIQUE INDEX idx_door_event_source ON door_events (bridge, eventId)','CREATE INDEX idx_door_event_expiry ON door_events (expiresAt)']
  });
  app.save(events);
  const segmentRead = 'event.expiresAt > @now && ((@request.auth.collectionName = "users" && event.owner = @request.auth.id) || (@request.auth.collectionName = "devices" && event.dashboard = @request.auth.dashboard))';
  app.save(new Collection({name:'door_segments',type:'base',listRule:segmentRead,viewRule:segmentRead,createRule:null,updateRule:null,deleteRule:null,
    fields:[{name:'event',type:'relation',collectionId:events.id,required:true,maxSelect:1,cascadeDelete:true},
      {name:'sequence',type:'number',onlyInt:true,min:0,max:59},
      {name:'duration',type:'number',required:true,min:0.1,max:6},
      {name:'video',type:'file',required:true,maxSelect:1,maxSize:2097152,protected:true}],
    indexes:['CREATE UNIQUE INDEX idx_door_segment_sequence ON door_segments (event, sequence)']
  }));
}, (app) => {
  for (const name of ['door_segments','door_events','door_bridges']) app.delete(app.findCollectionByNameOrId(name));
});
