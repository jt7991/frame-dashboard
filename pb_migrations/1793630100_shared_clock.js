// Use the Photo clock as the source, retaining each screen's overlay geometry.
migrate((app)=>{
  for(const [collection,field] of [['dashboards','draft'],['publications','layout']]){
    let offset=0;
    while(true){
      const records=app.findRecordsByFilter(collection,'','id',200,offset);
      for(const record of records){
        const layout=JSON.parse(record.getString(field)||'null');
        if(!layout?.preferences || layout.preferences.clock!==undefined)continue;
        layout.preferences.clock=layout.presets?.everyday?.clock
          || layout.widgets.find(w=>w.type==='clock')?.settings
          || layout.presets?.forecast?.clock || {title:'Time',timezone:'',format:'12'};
        record.set(field,layout);
        if(collection==='publications')record.set('revision',record.getInt('revision')+1);
        app.save(record);
      }
      if(records.length<200)break;
      offset+=records.length;
    }
  }
},()=>{/* Keep the shared clock when rolling back. */});
