import {test} from 'node:test';import assert from 'node:assert/strict';
import weather from '../pb_hooks/lib/weather.js';import validator from '../pb_hooks/lib/layout.js';
import {readdirSync} from 'node:fs';
import {initialLayout,newWidget,freePosition} from '../src/lib/layout.ts';import {conditions,weatherDay,weatherIcon,einkIcon,weatherCodes} from '../src/lib/weather.ts';
const settings={latitude:51.5074,longitude:-.1278,location:'London',unit:'celsius'};
const base=()=>{const l=initialLayout();l.widgets=[newWidget('weather')];return l;};
test('weather may be unconfigured without inventing a location',()=>{const l=base();assert.deepEqual(validator.validateLayout(l),[]);assert.equal(l.widgets[0].settings.latitude,undefined);assert.equal(weather.configured(l.widgets[0].settings),false);});
test('weather validates complete bounded coordinates and units',()=>{for(const extra of [{latitude:100,longitude:0,location:'Bad'},{latitude:1},{latitude:'51',longitude:0,location:'Bad'},{latitude:0,longitude:0,location:''},{unit:'kelvin'}]){const l=base();Object.assign(l.widgets[0].settings,extra);assert.throws(()=>validator.validateLayout(l));}});
test('weather URL is fixed and never accepts a caller URL',()=>{const url=weather.forecastURL({...settings,url:'http://localhost'});assert.match(url,/^https:\/\/api.open-meteo.com\/v1\/forecast\?/);assert.doesNotMatch(url,/localhost/);assert.match(url,/temperature_unit=celsius/);assert.match(weather.forecastURL({...settings,unit:'fahrenheit'}),/wind_speed_unit=mph/);});
test('normalization retains missing values as missing, not zero weather',()=>{const data=weather.forecast({current:{temperature_2m:0,weather_code:0},daily:{time:[1],temperature_2m_max:[null]}});assert.equal(data.temperature,0);assert.equal(data.wind,null);assert.equal(data.days[0].high,null);assert.equal(data.utcOffsetSeconds,0);assert.throws(()=>weather.forecast({current:{temperature_2m:null,weather_code:0}}));});
test('forecast keeps the provider zone offset for day labels',()=>{const data=weather.forecast({utc_offset_seconds:-14400,timezone:'America/New_York',current:{temperature_2m:64,weather_code:0,is_day:1},daily:{time:[1792728000],weather_code:[0],temperature_2m_max:[61],temperature_2m_min:[42]}});assert.equal(data.utcOffsetSeconds,-14400);assert.equal(data.days[0].time,1792728000);});
test('fresh cache prevents an upstream request',()=>{const value=weather.cached({payload:{temperature:12},fetchedAt:100,retryAt:0},200,()=>{throw Error('must not fetch');},()=>{});assert.equal(value.data.temperature,12);assert.equal(value.stale,false);});
test('failed upstream serves only bounded stale data and records backoff',()=>{let saved;const entry={payload:{temperature:12},fetchedAt:100,retryAt:0};const value=weather.cached(entry,weather.FRESH+101,()=>{throw Error('offline');},v=>saved=v);assert.equal(value.stale,true);assert.ok(saved.retryAt>weather.FRESH+101);assert.throws(()=>weather.cached(entry,weather.MAX_STALE+101,()=>{throw Error('offline');},()=>{}));});
test('backoff prevents hammering an unavailable upstream',()=>{assert.throws(()=>weather.cached({payload:null,fetchedAt:0,retryAt:1000},200,()=>{throw Error('must not fetch');},()=>{}),/temporarily unavailable/);});
test('unknown weather code and timezone fail honestly',()=>{assert.equal(conditions(1000).label,'Conditions unavailable');assert.equal(weatherIcon(1000,true),'not-available');assert.equal(weatherIcon(null,false),'not-available');assert.equal(weatherDay(null,'invalid',2),'—');});
test('every handled Open-Meteo code maps to a bundled Meteocons icon',()=>{
  const flat=new Set(readdirSync(new URL('../src/lib/meteocons/flat',import.meta.url)));
  const mono=new Set(readdirSync(new URL('../src/lib/meteocons/mono',import.meta.url)));
  assert.deepEqual([...flat],[...mono]);
  for(const code of weatherCodes){
    assert.notEqual(conditions(code).label,'Conditions unavailable');
    for(const day of [true,false]){
      const file=`${einkIcon(code,day)}.svg`;
      assert.equal(flat.has(file),true,file);
      assert.equal(mono.has(file),true,file);
    }
  }
  assert.equal(einkIcon(0,true),'clear-day');
  assert.equal(einkIcon(0,false),'clear-night');
  assert.equal(einkIcon(2,false),'partly-cloudy-night');
  assert.equal(einkIcon(51,true),'drizzle');
  assert.equal(einkIcon(56,true),'sleet');
  assert.equal(einkIcon(66,false),'sleet');
  assert.equal(einkIcon(95,false),'thunderstorms-night');
  assert.equal(einkIcon(96,true),'thunderstorms-day-hail');
  assert.equal(einkIcon(99,true),'extreme-thunderstorms-hail');
});
test('free position honors weather widget height',()=>{const obstacle=newWidget('note');obstacle.w=12;obstacle.h=5;assert.equal(freePosition([obstacle],4,4),null);assert.deepEqual(freePosition([obstacle],4,2),{x:0,y:5});});
test('photo presentation is optional, validated and backwards compatible',()=>{for(const photoStyle of [undefined,'full-bleed','polaroid']){const l=initialLayout();l.widgets.find(w=>w.type==='photos').settings.photoStyle=photoStyle;assert.deepEqual(validator.validateLayout(l),[]);}const l=initialLayout();l.widgets.find(w=>w.type==='photos').settings.photoStyle='url(evil)';assert.throws(()=>validator.validateLayout(l),/presentation/);});
