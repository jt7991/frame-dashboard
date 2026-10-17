// Snapshot the old photo presets once. After this migration no preset reads widgets.
// Clock deliberately starts with device-local time rather than the dashboard timezone.
migrate((app) => {
  for (const [collection,field] of [['dashboards','draft'],['publications','layout']]) {
    let offset=0;
    while(true) {
      const records=app.findRecordsByFilter(collection,'','id',200,offset);
      for(const record of records) {
        const layout=JSON.parse(record.getString(field)||'null');
        if(!layout || layout.theme?.presentation!=='horizon' || layout.presets!==undefined)continue;
        const photos=layout.widgets.find(w=>w.type==='photos')?.settings;
        const weather=layout.widgets.find(w=>w.type==='weather')?.settings;
        const preset={
          clock:{title:'Time',timezone:'',format:'12'},
          photos:photos || {title:'Background photos',photoIds:[],interval:30,fit:'cover',shuffle:false},
          weather:weather || {title:'Weather',unit:'celsius'},
        };
        layout.presets={everyday:JSON.parse(JSON.stringify(preset)),forecast:JSON.parse(JSON.stringify(preset))};
        record.set(field,layout);
        // A new revision ensures connected devices pick up the independent settings.
        if(collection==='publications')record.set('revision',record.getInt('revision')+1);
        app.save(record);
      }
      if(records.length<200)break;
      offset+=records.length;
    }
  }
}, () => {
  // Intentionally retain user settings on rollback rather than destroying them.
});
