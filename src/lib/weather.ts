import type { PresetView, Widget } from './layout';

export interface WeatherSource {
  widget: Widget;
  preset?: PresetView;
}

export interface WeatherData {
  temperature:number; feelsLike:number|null; code:number; isDay:boolean; wind:number|null; observedAt:number|null;
  timezone:string; fetchedAt:number; stale:boolean; unit:'celsius'|'fahrenheit';
  days:{time:number|null;code:number|null;high:number|null;low:number|null;rain:number|null}[];
}
export function conditions(code:number|null) {
  if(code===0)return {label:'Clear sky',icon:'clear' as const};
  if(code===1||code===2)return {label:code===1?'Mostly clear':'Partly cloudy',icon:'partly' as const};
  if(code===3)return {label:'Cloudy',icon:'cloud' as const};
  if(code===45||code===48)return {label:'Fog',icon:'fog' as const};
  if(code!==null&&[51,53,55].includes(code))return {label:'Drizzle',icon:'rain' as const};
  if(code!==null&&[56,57].includes(code))return {label:'Freezing drizzle',icon:'rain' as const};
  if(code!==null&&[66,67].includes(code))return {label:'Freezing rain',icon:'rain' as const};
  if(code!==null&&[61,63,65,80,81,82].includes(code))return {label:code>=80?'Rain showers':'Rain',icon:'rain' as const};
  if(code!==null&&[71,73,75,77,85,86].includes(code))return {label:'Snow',icon:'snow' as const};
  if(code!==null&&[95,96,99].includes(code))return {label:'Thunderstorms',icon:'storm' as const};
  return {label:'Conditions unavailable',icon:'cloud' as const};
}
/** Monochrome Meteocons slug for e-ink, as [day, night]. Wind has no WMO code. */
const einkGlyphs:Record<number,readonly [string,string]>={
  0:['clear-day','clear-night'],1:['mostly-clear-day','mostly-clear-night'],2:['partly-cloudy-day','partly-cloudy-night'],
  3:['overcast','overcast'],45:['fog-day','fog-night'],48:['fog','fog'],
  51:['drizzle','drizzle'],53:['drizzle','drizzle'],55:['extreme-drizzle','extreme-drizzle'],
  56:['sleet','sleet'],57:['extreme-sleet','extreme-sleet'],
  61:['rain','rain'],63:['rain','rain'],65:['extreme-rain','extreme-rain'],
  66:['sleet','sleet'],67:['extreme-sleet','extreme-sleet'],
  71:['snow','snow'],73:['snow','snow'],75:['extreme-snow','extreme-snow'],77:['snow','snow'],
  80:['partly-cloudy-day-rain','partly-cloudy-night-rain'],81:['overcast-rain','overcast-rain'],82:['extreme-rain','extreme-rain'],
  85:['partly-cloudy-day-snow','partly-cloudy-night-snow'],86:['extreme-snow','extreme-snow'],
  95:['thunderstorms-day','thunderstorms-night'],96:['thunderstorms-day-hail','thunderstorms-night-hail'],
  99:['extreme-thunderstorms-hail','extreme-thunderstorms-hail'],
};
export const weatherCodes=Object.keys(einkGlyphs).map(Number);
export function einkIcon(code:number|null,isDay:boolean){
  const pair=code===null?undefined:einkGlyphs[code];
  return pair?pair[isDay?0:1]:'not-available';
}
export function weatherDay(time:number|null,zone:string,index:number) {
  if(index===0)return 'Today';if(time===null)return '—';
  try{return new Intl.DateTimeFormat('en',{weekday:'short',timeZone:zone}).format(new Date(time*1000));}
  catch{return new Intl.DateTimeFormat('en',{weekday:'short',timeZone:'UTC'}).format(new Date(time*1000));}
}
// Locally hosted Meteocons fill icons. Never derive asset paths from untrusted strings.
export function weatherIcon(code:number|null,isDay=true):string {
  if(code===0)return isDay?'clear-day':'clear-night';
  if(code===1||code===2)return isDay?'partly-cloudy-day':'partly-cloudy-night';
  if(code===3)return 'overcast';
  if(code===45||code===48)return 'fog';
  if(code!==null&&[51,53,55].includes(code))return 'drizzle';
  if(code!==null&&[56,57,66,67].includes(code))return 'sleet';
  if(code!==null&&[61,63,65,80,81,82].includes(code))return 'rain';
  if(code!==null&&[71,73,75,77,85,86].includes(code))return 'snow';
  if(code===95)return 'thunderstorms-rain';
  if(code===96||code===99)return 'thunderstorms-hail';
  return 'not-available';
}
export const degrees=(value:number|null)=>value===null?'—':`${Math.round(value)}°`;
