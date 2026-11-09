// Upgrade draft and published playback independently. Never publish a draft,
// change photo ownership/pairing, or replace a screen's appearance/content.
migrate(app=>{
  app.runInTransaction(tx=>{
    for(const [collection,field] of [['dashboards','draft'],['publications','layout']]){
      let offset=0;
      while(true){
        const records=tx.findRecordsByFilter(collection,'','id',200,offset);
        for(const record of records){
          const layout=JSON.parse(record.getString(field)||'null');
          if(!layout||layout.theme.kind==='eink')continue;
          const theme=layout.theme,saved=layout.schedule;
          if(saved?.version===2&&theme.rotateScreens===undefined&&theme.rotationInterval===undefined&&theme.horizonView!=='rotate')continue;
          if(saved?.version!==2){
            const start=theme.horizonView==='forecast'?'forecast':theme.horizonView==='calendar'?'calendar':'everyday';
            const screens=['everyday','forecast'];
            if(layout.presets?.calendar?.calendar?.calendars?.length||theme.horizonView==='calendar')screens.push('calendar');
            const index=screens.indexOf(start),ordered=screens.slice(index).concat(screens.slice(0,index));
            const rotation=theme.presentation!=='horizon'?['dashboard']:(theme.rotateScreens??theme.horizonView==='rotate')?ordered:[start];
            const interval=theme.rotationInterval||60;
            layout.schedule=saved?{...saved,version:2,...(!saved.enabled?{rotation,interval}:{}),windows:saved.windows.map(w=>({...w,interval:w.interval??saved.interval}))}
              :{version:2,enabled:true,rotation,interval,windows:[]};
          }
          delete theme.rotateScreens;delete theme.rotationInterval;
          if(theme.horizonView==='rotate')theme.horizonView='everyday';
          record.set(field,layout);
          if(collection==='publications')record.set('revision',record.getInt('revision')+1);
          tx.save(record);
        }
        if(records.length<200)break;
        offset+=records.length;
      }
    }
  });
},()=>{/* Forward-only data conversion: keep rules and edits on rollback. */});
