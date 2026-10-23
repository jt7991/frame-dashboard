// Fixed provider URLs only. Shared with deterministic Node tests; no user-supplied URL is fetched.
const FRESH = 15 * 60 * 1000;
const MAX_STALE = 6 * 60 * 60 * 1000;
function configured(s) { return s && Number.isFinite(s.latitude) && Math.abs(s.latitude)<=90 && Number.isFinite(s.longitude) && Math.abs(s.longitude)<=180 && typeof s.location==='string' && s.location.trim().length>0 && s.location.length<=160 && ['celsius','fahrenheit'].includes(s.unit); }
function key(s) { return 'forecast-v2:'+s.latitude.toFixed(4)+':'+s.longitude.toFixed(4)+':'+s.unit; }
function forecastURL(s) {
  if(!configured(s))throw new Error('Choose a weather location first.');
  return 'https://api.open-meteo.com/v1/forecast?latitude='+s.latitude.toFixed(4)+'&longitude='+s.longitude.toFixed(4)+'&temperature_unit='+s.unit+'&wind_speed_unit='+(s.unit==='fahrenheit'?'mph':'kmh')+'&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=4&timezone=auto&timeformat=unixtime';
}
const number = value => typeof value==='number' && Number.isFinite(value) ? value : null;
function forecast(raw) {
  if(!raw || !raw.current || number(raw.current.temperature_2m)===null || number(raw.current.weather_code)===null)throw new Error('Invalid weather response.');
  const c=raw.current,d=raw.daily||{};
  return { temperature:c.temperature_2m, feelsLike:number(c.apparent_temperature), code:c.weather_code, isDay:c.is_day!==0, wind:number(c.wind_speed_10m), observedAt:number(c.time)===null?null:c.time*1000, timezone:typeof raw.timezone==='string'?raw.timezone:'UTC', utcOffsetSeconds:number(raw.utc_offset_seconds)||0, days:(Array.isArray(d.time)?d.time:[]).slice(0,4).map((time,i)=>({time:number(time),code:number((d.weather_code||[])[i]),high:number((d.temperature_2m_max||[])[i]),low:number((d.temperature_2m_min||[])[i]),rain:number((d.precipitation_probability_max||[])[i])})) };
}
function locations(raw) { return (raw && Array.isArray(raw.results)?raw.results:[]).slice(0,6).filter(r=>Number.isFinite(r.latitude)&&Number.isFinite(r.longitude)&&typeof r.name==='string').map(r=>({label:[r.name,r.admin1,r.country].filter((v,i,a)=>typeof v==='string'&&v&&a.indexOf(v)===i).join(', ').slice(0,160),latitude:r.latitude,longitude:r.longitude})); }
function usZip(query) { const match=/^(\d{5})(?:-\d{4})?$/.exec(query.trim());return match?match[1]:null; }
function postalLocations(raw,zip) {
  if(!raw||raw['country abbreviation']!=='US'||!Array.isArray(raw.places))return [];
  const coordinate=value=>typeof value==='number'?value:typeof value==='string'&&value.trim()?Number(value):NaN;
  return raw.places.filter(place=>place&&typeof place['place name']==='string'&&place['place name'].trim()).slice(0,6).map(place=>({label:[place['place name'],[place.state,zip].filter(Boolean).join(' '),'United States'].filter(Boolean).join(', ').slice(0,160),latitude:coordinate(place.latitude),longitude:coordinate(place.longitude)})).filter(place=>Number.isFinite(place.latitude)&&Math.abs(place.latitude)<=90&&Number.isFinite(place.longitude)&&Math.abs(place.longitude)<=180);
}
function cached(entry, now, load, save, fresh=FRESH, maxStale=MAX_STALE) {
  const age=entry?now-entry.fetchedAt:Infinity;
  if(entry && entry.payload && age>=0 && age<fresh)return {data:entry.payload,fetchedAt:entry.fetchedAt,stale:false};
  const fallback=()=>{if(entry && entry.payload && age>=0 && age<=maxStale)return {data:entry.payload,fetchedAt:entry.fetchedAt,stale:true};throw new Error('Weather service is temporarily unavailable. Please try again shortly.');};
  if(entry && entry.retryAt>now)return fallback();
  try { const data=load();save({payload:data,fetchedAt:now,retryAt:0});return {data,fetchedAt:now,stale:false}; }
  catch { save({payload:entry?entry.payload:null,fetchedAt:entry?entry.fetchedAt:0,retryAt:now+60000});return fallback(); }
}
function request(app, cacheKey, url, normalize, fresh, maxStale, missingIsEmpty=false) {
  let record=null;
  try {record=app.findFirstRecordByFilter('weather_cache','key = {:key}',{key:cacheKey});}catch { /* cache miss */ }
  const entry=record?{payload:JSON.parse(record.getString('payload')||'null'),fetchedAt:record.getFloat('fetchedAt'),retryAt:record.getFloat('retryAt')}:null;
  return cached(entry,Date.now(),()=>{const response=$http.send({url,method:'GET',timeout:8,headers:{'Accept':'application/json'}});if(response.statusCode===404&&missingIsEmpty)return [];if(response.statusCode!==200)throw new Error('Provider unavailable');return normalize(response.json);},value=>{
    try {const target=record||new Record(app.findCollectionByNameOrId('weather_cache'));target.set('key',cacheKey);target.set('payload',value.payload);target.set('fetchedAt',value.fetchedAt);target.set('retryAt',value.retryAt);target.set('touchedAt',Date.now());app.save(target);}catch { /* Cache writes must not hide usable weather. */ }
  },fresh,maxStale);
}
function weather(app,s) {const result=request(app,key(s),forecastURL(s),forecast);return {...result.data,fetchedAt:result.fetchedAt,stale:result.stale,unit:s.unit};}
module.exports={configured,key,forecastURL,forecast,locations,usZip,postalLocations,cached,request,weather,FRESH,MAX_STALE};
