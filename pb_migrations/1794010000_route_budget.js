migrate(app=>{
  app.save(new Collection({name:'route_usage',type:'base',listRule:null,viewRule:null,createRule:null,updateRule:null,deleteRule:null,
    fields:[{name:'period',type:'text',required:true,max:24},{name:'count',type:'number',min:0,onlyInt:true}],
    indexes:['CREATE UNIQUE INDEX idx_route_usage_period ON route_usage (period)']
  }));
},app=>app.delete(app.findCollectionByNameOrId('route_usage')));
