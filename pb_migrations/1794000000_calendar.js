migrate((app) => {
  const users=app.findCollectionByNameOrId('users');
  for (const name of ['calendar_connections','calendar_oauth','calendar_cache']) {
    const fields=[{name:'owner',type:'relation',collectionId:users.id,required:true,cascadeDelete:true,maxSelect:1}];
    if(name==='calendar_connections')fields.push({name:'credentials',type:'text',max:20000},{name:'status',type:'text',max:30},{name:'generation',type:'text',max:64});
    if(name==='calendar_oauth')fields.push({name:'state',type:'text',required:true,max:128},{name:'expiresAt',type:'number'});
    if(name==='calendar_cache')fields.push({name:'key',type:'text',required:true,max:300},{name:'payload',type:'json',maxSize:524288},{name:'fetchedAt',type:'number'},{name:'retryAt',type:'number'},{name:'touchedAt',type:'number'});
    const unique=name==='calendar_connections'?'owner':name==='calendar_oauth'?'state':'key';
    app.save(new Collection({name,type:'base',listRule:null,viewRule:null,createRule:null,updateRule:null,deleteRule:null,fields,indexes:['CREATE UNIQUE INDEX idx_'+name+' ON '+name+' ('+unique+')']}));
  }
}, (app) => {for(const name of ['calendar_cache','calendar_oauth','calendar_connections'])app.delete(app.findCollectionByNameOrId(name));});
