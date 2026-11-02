// Preserve screen layouts and selections while moving location and the continuous
// background slideshow to surface preferences. Publications change atomically.
migrate((app)=>{
  for(const [collection,field] of [['dashboards','draft'],['publications','layout']]){
    let offset=0;
    while(true){
      const records=app.findRecordsByFilter(collection,'','id',200,offset);
      for(const record of records){
        const layout=JSON.parse(record.getString(field)||'null');
        if(!layout || layout.preferences)continue;
        const presets=[layout.presets?.everyday,layout.presets?.forecast];
        const weather=[...presets.map(p=>p?.weather),layout.widgets.find(w=>w.type==='weather')?.settings];
        const photos=presets.map(p=>p?.photos).filter(Boolean);
        if(!photos.length){const widget=layout.widgets.find(w=>w.type==='photos');if(widget)photos.push(widget.settings);}
        layout.preferences={
          weather:weather.find(s=>Number.isFinite(s?.latitude)&&Number.isFinite(s?.longitude)&&s?.location) || weather.find(Boolean) || {title:'Weather',unit:'celsius'},
          photos:{...(photos.find(s=>s.photoIds?.length)||photos[0]||{title:'Background photos',interval:30,fit:'cover',shuffle:false}),photoIds:[...new Set(photos.flatMap(s=>s.photoIds||[]))]},
        };
        if(layout.theme.kind==='eink')layout.preferences.photos={title:'Background photos',photoIds:[],interval:30,fit:'cover',shuffle:false};
        layout.theme.rotateScreens=layout.theme.horizonView==='rotate';
        layout.theme.rotationInterval=60;
        if(layout.theme.horizonView==='rotate')layout.theme.horizonView='everyday';
        record.set(field,layout);
        if(collection==='publications')record.set('revision',record.getInt('revision')+1);
        app.save(record);
      }
      if(records.length<200)break;
      offset+=records.length;
    }
  }
},()=>{/* Retain preferences on rollback rather than discarding user changes. */});
