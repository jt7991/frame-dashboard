migrate((app) => {
  const users = app.findCollectionByNameOrId('users');
  users.fields.add(new RelationField({name:'householdMember',collectionId:users.id,maxSelect:1}));
  users.indexes.push('CREATE UNIQUE INDEX idx_household_member ON users (householdMember) WHERE householdMember != \'\'');
  users.updateRule = 'id = @request.auth.id && @request.body.householdMember:changed = false';
  app.save(users);
  const oauth=app.findCollectionByNameOrId('calendar_oauth');
  oauth.fields.add(new RelationField({name:'initiator',collectionId:users.id,maxSelect:1,cascadeDelete:true}));app.save(oauth);
  app.save(new Collection({name:'household_invites',type:'base',
    listRule:null,viewRule:null,createRule:null,updateRule:null,deleteRule:null,
    fields:[{name:'owner',type:'relation',collectionId:users.id,required:true,maxSelect:1,cascadeDelete:true},
      {name:'tokenHash',type:'text',required:true,max:64},{name:'expiresAt',type:'number',required:true}],
    indexes:['CREATE UNIQUE INDEX idx_household_invite_owner ON household_invites (owner)',
      'CREATE UNIQUE INDEX idx_household_invite_token ON household_invites (tokenHash)']}));
  app.save(new Collection({name:'household_limits',type:'base',
    listRule:null,viewRule:null,createRule:null,updateRule:null,deleteRule:null,
    fields:[{name:'key',type:'text',required:true,max:64},{name:'until',type:'number',required:true},{name:'count',type:'number',required:true}],
    indexes:['CREATE UNIQUE INDEX idx_household_limit_key ON household_limits (key)','CREATE INDEX idx_household_limit_expiry ON household_limits (until)']}));
  // Extend only the editor clause; device and bridge clauses stay as they were.
  for (const name of ['dashboards','albums','photos','devices','publications','door_bridges','door_events','door_segments']) {
    const collection = app.findCollectionByNameOrId(name);
    for (const key of ['listRule','viewRule','createRule','updateRule','deleteRule']) {
      if (collection[key]) collection[key] = collection[key]
        .replace(/event\.owner = @request.auth.id/g, '(event.owner = @request.auth.id || event.owner.householdMember = @request.auth.id)')
        .replace(/(?<!event\.)\bowner = @request.auth.id/g, '(owner = @request.auth.id || owner.householdMember = @request.auth.id)');
    }
    app.save(collection);
  }
}, (app) => {
  for (const name of ['dashboards','albums','photos','devices','publications','door_bridges','door_events','door_segments']) {
    const collection = app.findCollectionByNameOrId(name);
    for (const key of ['listRule','viewRule','createRule','updateRule','deleteRule']) {
      if (collection[key]) collection[key] = collection[key]
        .replace('(event.owner = @request.auth.id || event.owner.householdMember = @request.auth.id)', 'event.owner = @request.auth.id')
        .replace('(owner = @request.auth.id || owner.householdMember = @request.auth.id)', 'owner = @request.auth.id');
    }
    app.save(collection);
  }
  app.delete(app.findCollectionByNameOrId('household_invites'));
  app.delete(app.findCollectionByNameOrId('household_limits'));
  const oauth=app.findCollectionByNameOrId('calendar_oauth');oauth.fields.removeByName('initiator');app.save(oauth);
  const users = app.findCollectionByNameOrId('users');
  users.indexes = users.indexes.filter(index => !index.includes('idx_household_member'));
  users.fields.removeByName('householdMember');
  users.updateRule = 'id = @request.auth.id';
  app.save(users);
});
