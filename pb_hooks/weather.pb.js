routerAdd('GET','/api/frame/locations',(e)=>{
  const weather=require(__hooks+'/lib/weather.js');
  const query=e.request.url.query().get('q').trim();
  if(query.length<2||query.length>100)throw new BadRequestError('Enter between 2 and 100 characters.');
  const rateKey='location-search:'+e.auth.id,now=Date.now();
  if(now-($app.store().get(rateKey)||0)<1000)throw new ApiError(429,'Wait a moment before searching again.');
  $app.store().set(rateKey,now);
  try {
    const zip=weather.usZip(query);
    const result=zip
      ?weather.request(e.app,'postal:us:'+zip,'https://api.zippopotam.us/us/'+zip,raw=>weather.postalLocations(raw,zip),86400000,86400000,true)
      :weather.request(e.app,'search:'+query.toLowerCase(),'https://geocoding-api.open-meteo.com/v1/search?name='+encodeURIComponent(query)+'&count=6&language=en&format=json',weather.locations,86400000,86400000);
    return e.json(200,{results:result.data,attribution:zip?'Zippopotam.us / GeoNames':'Open-Meteo / GeoNames'});
  }catch {throw new ApiError(503,'Location search is unavailable. Please try again shortly.');}
},$apis.requireAuth('users'));

routerAdd('POST','/api/frame/weather-preview',(e)=>{
  const weather=require(__hooks+'/lib/weather.js');
  const s=e.requestInfo().body;
  if(!weather.configured(s))throw new BadRequestError('Choose a valid weather location and temperature unit.');
  try {return e.json(200,weather.weather(e.app,s));}catch {throw new ApiError(503,'Weather is temporarily unavailable. Retrying automatically.');}
},$apis.requireAuth('users'));

routerAdd('GET','/api/frame/weather/{widget}',(e)=>{
  const weather=require(__hooks+'/lib/weather.js');
  const publication=e.app.findFirstRecordByFilter('publications','dashboard = {:dashboard}',{dashboard:e.auth.getString('dashboard')});
  const layout=JSON.parse(publication.getString('layout'));
  const widget=layout.widgets.find(w=>w.id===e.request.pathValue('widget')&&w.type==='weather');
  if(!widget)throw new NotFoundError('No published weather widget is available.');
  const settings=require(__hooks+'/lib/preferences.js').weatherSettings(layout);
  if(!weather.configured(settings))throw new BadRequestError('Choose a shared weather location in the editor, then publish.');
  try {return e.json(200,weather.weather(e.app,settings));}catch {throw new ApiError(503,'Weather is temporarily unavailable. Retrying automatically.');}
},$apis.requireAuth('devices'));

routerAdd('GET','/api/frame/preset-weather/{view}',(e)=>{
  const view=e.request.pathValue('view');
  if(!['everyday','forecast'].includes(view))throw new NotFoundError('Unknown preset view.');
  const weather=require(__hooks+'/lib/weather.js');
  const publication=e.app.findFirstRecordByFilter('publications','dashboard = {:dashboard}',{dashboard:e.auth.getString('dashboard')});
  const layout=JSON.parse(publication.getString('layout'));
  const settings=require(__hooks+'/lib/preferences.js').weatherSettings(layout);
  if(!weather.configured(settings))throw new BadRequestError('Choose a shared weather location in the editor, then publish.');
  try {return e.json(200,weather.weather(e.app,settings));}catch {throw new ApiError(503,'Weather is temporarily unavailable. Retrying automatically.');}
},$apis.requireAuth('devices'));

cronAdd('weather-cache-cleanup','15 3 * * *',()=>{
  const records=$app.findRecordsByFilter('weather_cache','touchedAt < {:cutoff}','',500,0,{cutoff:Date.now()-3*86400000});
  for(const record of records)$app.delete(record);
});
