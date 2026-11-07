// Keep old selections pinned to their original connection. New selections name an account explicitly.
migrate((app)=>{
  const connections=app.findCollectionByNameOrId('calendar_connections');
  connections.fields.add(new TextField({name:'account',max:256}));
  connections.fields.add(new TextField({name:'label',max:256}));
  connections.fields.add(new BoolField({name:'legacy'}));
  connections.indexes=[
    "CREATE UNIQUE INDEX idx_calendar_account ON calendar_connections (owner, account) WHERE account != ''",
    'CREATE UNIQUE INDEX idx_calendar_legacy ON calendar_connections (owner) WHERE legacy = TRUE',
  ];
  app.save(connections);
  let offset=0;
  while(true){const rows=app.findRecordsByFilter('calendar_connections','','id',200,offset);for(const r of rows){r.set('legacy',true);r.set('label','Existing Google account');app.save(r);}if(rows.length<200)break;offset+=rows.length;}
  const oauth=app.findCollectionByNameOrId('calendar_oauth');
  oauth.fields.add(new TextField({name:'connection',max:15}));
  oauth.fields.add(new TextField({name:'generation',max:64}));
  oauth.fields.add(new TextField({name:'label',max:80}));app.save(oauth);
  // States issued by the older callback must not accidentally replace a different account.
  while(true){const rows=app.findRecordsByFilter('calendar_oauth','','',200,0);for(const r of rows)app.delete(r);if(rows.length<200)break;}
  const cache=app.findCollectionByNameOrId('calendar_cache');
  cache.fields.add(new JSONField({name:'connections',maxSize:4096}));app.save(cache);
},(app)=>{
  const rows=app.findRecordsByFilter('calendar_connections','','',10000,0),owners=new Set();
  for(const r of rows){if(owners.has(r.getString('owner')))throw Error('Disconnect additional Google accounts before downgrading.');owners.add(r.getString('owner'));}
  const connections=app.findCollectionByNameOrId('calendar_connections');
  connections.indexes=['CREATE UNIQUE INDEX idx_calendar_connections ON calendar_connections (owner)'];
  for(const name of ['account','label','legacy'])connections.fields.removeByName(name);app.save(connections);
  const oauth=app.findCollectionByNameOrId('calendar_oauth');for(const name of ['connection','generation','label'])oauth.fields.removeByName(name);app.save(oauth);
  const cache=app.findCollectionByNameOrId('calendar_cache');cache.fields.removeByName('connections');app.save(cache);
});
