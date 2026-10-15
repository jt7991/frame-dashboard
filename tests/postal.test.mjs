import {test} from 'node:test';
import assert from 'node:assert/strict';
import weather from '../pb_hooks/lib/weather.js';
const raw={ 'country abbreviation':'US', places:[{'place name':'Boston',state:'Massachusetts',latitude:'42.3576',longitude:'-71.0728'}] };
test('US ZIP recognition preserves leading zeros and supports ZIP+4',()=>{
  assert.equal(weather.usZip(' 02108 '),'02108');
  assert.equal(weather.usZip('02108-1234'),'02108');
  for(const input of ['London','SW1A 1AA','2108','021080','http://localhost','02108/../admin'])assert.equal(weather.usZip(input),null);
});
test('postal results use real provider coordinates and clearly identify their country',()=>{
  assert.deepEqual(weather.postalLocations(raw,'02108'),[{label:'Boston, Massachusetts 02108, United States',latitude:42.3576,longitude:-71.0728}]);
  assert.deepEqual(weather.postalLocations(null,'02108'),[]);
  assert.deepEqual(weather.postalLocations({...raw,'country abbreviation':'CA'},'02108'),[]);
  for(const bad of [null,{}, {...raw.places[0],latitude:''}, {...raw.places[0],latitude:'91'}, {...raw.places[0],longitude:'not-a-number'}])assert.deepEqual(weather.postalLocations({...raw,places:[bad]},'02108'),[]);
});
test('postal 404 means no matches; a failed provider is not disguised as no matches',()=>{
  const previous=globalThis.$http,app={findFirstRecordByFilter(){throw Error('cache miss');}};
  try {
    globalThis.$http={send:()=>({statusCode:404})};
    assert.deepEqual(weather.request(app,'postal:test','https://api.zippopotam.us/us/00000',()=>{throw Error('do not normalize a 404');},86400000,86400000,true).data,[]);
    assert.throws(()=>weather.request(app,'forecast:test','https://api.open-meteo.com/v1/forecast',x=>x));
    globalThis.$http={send:()=>({statusCode:503})};
    assert.throws(()=>weather.request(app,'postal:test','https://api.zippopotam.us/us/00000',x=>x,86400000,86400000,true));
  }finally{if(previous===undefined)delete globalThis.$http;else globalThis.$http=previous;}
});
