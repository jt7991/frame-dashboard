migrate((app) => {
  const bridges=app.findCollectionByNameOrId('door_bridges');
  const events=app.findCollectionByNameOrId('door_events');
  const commands=new Collection({name:'door_commands',type:'base',listRule:null,viewRule:null,createRule:null,updateRule:null,deleteRule:null,
    fields:[
      {name:'owner',type:'relation',collectionId:app.findCollectionByNameOrId('users').id,required:true,maxSelect:1,cascadeDelete:true},
      {name:'dashboard',type:'relation',collectionId:app.findCollectionByNameOrId('dashboards').id,required:true,maxSelect:1,cascadeDelete:true},
      {name:'bridge',type:'relation',collectionId:bridges.id,required:true,maxSelect:1,cascadeDelete:true},
      {name:'device',type:'relation',collectionId:app.findCollectionByNameOrId('devices').id,maxSelect:1,cascadeDelete:true},
      {name:'requestId',type:'text',required:true,max:36},
      {name:'camera',type:'select',required:true,maxSelect:1,values:['top','bottom']},
      {name:'state',type:'select',required:true,maxSelect:1,values:['queued','claimed','streaming','failed','superseded','ended']},
      {name:'requestedAt',type:'date',required:true},{name:'expiresAt',type:'date',required:true},
      {name:'event',type:'text',max:15}
    ],indexes:['CREATE UNIQUE INDEX idx_door_command_request ON door_commands (device, requestId) WHERE device != \'\'',
      'CREATE UNIQUE INDEX idx_door_command_editor_request ON door_commands (owner, dashboard, requestId) WHERE device = \'\'',
      'CREATE INDEX idx_door_command_retention ON door_commands (requestedAt)',
      'CREATE INDEX idx_door_command_bridge_state ON door_commands (bridge, state)']
  });
  app.save(commands);
  bridges.fields.add(new DateField({name:'manualPolledAt'}));
  bridges.fields.add(new RelationField({name:'latestCommand',collectionId:commands.id,maxSelect:1}));
  app.save(bridges);
  events.fields.getByName('kind').values=['ring','person','manual'];
  events.fields.add(new SelectField({name:'camera',maxSelect:1,values:['top','bottom']}));
  events.fields.add(new RelationField({name:'command',collectionId:commands.id,maxSelect:1}));
  events.fields.add(new TextField({name:'requestId',max:36}));
  app.save(events);
}, (app) => {
  const events=app.findCollectionByNameOrId('door_events');
  for(const event of app.findRecordsByFilter('door_events','kind = "manual"','',0,0))app.delete(event);
  events.fields.removeByName('camera');events.fields.removeByName('command');events.fields.removeByName('requestId');
  events.fields.getByName('kind').values=['ring','person'];app.save(events);
  const bridges=app.findCollectionByNameOrId('door_bridges');
  bridges.fields.removeByName('manualPolledAt');bridges.fields.removeByName('latestCommand');app.save(bridges);
  app.delete(app.findCollectionByNameOrId('door_commands'));
});
