migrate((app) => {
  app.save(new Collection({name:'weather_cache',type:'base',listRule:null,viewRule:null,createRule:null,updateRule:null,deleteRule:null,
    fields:[{name:'key',type:'text',required:true,max:220},{name:'payload',type:'json',maxSize:32768},{name:'fetchedAt',type:'number'},{name:'retryAt',type:'number'},{name:'touchedAt',type:'number'}],
    indexes:['CREATE UNIQUE INDEX idx_weather_cache_key ON weather_cache (key)']
  }));
}, (app) => app.delete(app.findCollectionByNameOrId('weather_cache')));
