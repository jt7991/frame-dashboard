import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {initialLayout,newPresetSettings,sharedPreferences,surfaceClock,layoutPhotoIds,withSurfacePreferences,asEink,asNormal} from '../src/lib/layout.ts';
import validator from '../pb_hooks/lib/layout.js';
import server from '../pb_hooks/lib/preferences.js';

const place={title:'Weather',latitude:42.36,longitude:-71.07,location:'Boston',unit:'fahrenheit'};
function legacy(){
  const layout=initialLayout();
  layout.theme.presentation='horizon';layout.theme.horizonView='rotate';
  layout.presets={everyday:newPresetSettings(),forecast:newPresetSettings()};
  layout.presets.everyday.weather={...place};
  layout.presets.everyday.photos.photoIds=['aaaaaaaaaaaaaaa'];
  layout.presets.forecast.photos.photoIds=['bbbbbbbbbbbbbbb','aaaaaaaaaaaaaaa'];
  layout.presets.forecast.positions={clock:{x:5,y:10,scale:.8}};
  return layout;
}
test('both screens and weather widgets inherit the surface location and units',()=>{
  const layout=legacy();layout.preferences=sharedPreferences(layout);
  layout.presets.forecast.weather={...place,location:'Another place',latitude:1};
  assert.deepEqual(server.weatherSettings(layout),place);
  assert.deepEqual(sharedPreferences(layout).weather,place);
  const widget=layout.widgets.find(w=>w.type==='weather');
  assert.deepEqual(withSurfacePreferences(layout,widget).settings,{...place,title:widget.settings.title});
  layout.preferences.weather={title:'Weather',unit:'celsius'};
  assert.equal(server.weatherSettings(layout).location,undefined,'clearing a shared location must not resurrect old settings');
  assert.equal(withSurfacePreferences(layout,widget).settings.latitude,undefined);
});
test('legacy location fallback finds a configured forecast or dashboard without losing selected backgrounds',()=>{
  const layout=legacy();delete layout.presets.everyday.weather.latitude;
  layout.presets.forecast.weather={...place};
  assert.deepEqual(sharedPreferences(layout).weather,server.weatherSettings(layout));
  assert.deepEqual(sharedPreferences(layout).photos.photoIds,['aaaaaaaaaaaaaaa','bbbbbbbbbbbbbbb']);
  delete layout.presets;Object.assign(layout.widgets.find(w=>w.type==='weather').settings,place);
  assert.deepEqual(sharedPreferences(layout).weather,server.weatherSettings(layout));
});
test('shared-only photo IDs participate in publishing authorization and remain strictly validated',()=>{
  const layout=initialLayout();layout.preferences=sharedPreferences(layout);
  layout.preferences.photos.photoIds=['ccccccccccccccc'];
  assert.deepEqual(validator.validateLayout(layout),['ccccccccccccccc']);
  assert.deepEqual(layoutPhotoIds(layout),['ccccccccccccccc']);
  for(const mutate of [s=>s.photos.photoIds=['https://evil.test'],s=>s.weather.latitude=1000,s=>s.weather.unit='kelvin',s=>s.photos.interval=0,s=>delete s.photos]){
    const invalid=structuredClone(layout);mutate(invalid.preferences);assert.throws(()=>validator.validateLayout(invalid));
  }
  for(const invalid of ['yes',1,null]){layout.theme.rotateScreens=invalid;assert.throws(()=>validator.validateLayout(layout));}
  layout.theme.rotateScreens=true;
  for(const interval of [0,14,3601,NaN,'60']){layout.theme.rotationInterval=interval;assert.throws(()=>validator.validateLayout(layout));}
});
test('migration preserves independent overlays, combines photos and converts old rotation once',()=>{
  let up;runInNewContext(readFileSync(new URL('../pb_migrations/1793630000_shared_preferences.js',import.meta.url),'utf8'),{migrate:fn=>up=fn});
  const layout=legacy(),before=JSON.stringify({widgets:layout.widgets,presets:layout.presets});
  const values={layout:JSON.stringify(layout),revision:8};
  const record={getString:k=>typeof values[k]==='string'?values[k]:JSON.stringify(values[k]),getInt:k=>values[k],set:(k,v)=>values[k]=v};
  let saves=0;const app={findRecordsByFilter:name=>name==='publications'?[record]:[],save:()=>saves++};
  up(app);
  const expected=sharedPreferences(layout);delete expected.clock;
  assert.equal(JSON.stringify(values.layout.preferences),JSON.stringify(expected));
  assert.equal(JSON.stringify({widgets:values.layout.widgets,presets:values.layout.presets}),before);
  assert.equal(values.layout.theme.horizonView,'everyday');assert.equal(values.layout.theme.rotateScreens,true);
  assert.equal(values.layout.theme.rotationInterval,60);assert.equal(values.revision,9);
  validator.validateLayout(values.layout);
  values.layout.preferences.weather.location='Changed after migration';up(app);
  assert.equal(saves,1);assert.equal(values.layout.preferences.weather.location,'Changed after migration');
});
test('switching surface type retains the global location',()=>{
  const layout=legacy();layout.preferences=sharedPreferences(layout);
  const eink=asEink(layout);validator.validateLayout(eink);
  assert.deepEqual(eink.preferences.weather,place);assert.deepEqual(eink.preferences.photos.photoIds,[]);
  const normal=asNormal(eink);validator.validateLayout(normal);assert.deepEqual(normal.preferences.weather,place);
});
test('one shared clock overrides conflicting screen and widget timezones, including a blank local zone',()=>{
  const layout=legacy();
  layout.presets.everyday.clock={title:'Time',timezone:'America/New_York',format:'24'};
  layout.presets.forecast.clock={title:'Time',timezone:'Pacific/Honolulu',format:'12'};
  layout.preferences=sharedPreferences(layout);
  const clock=layout.widgets.find(w=>w.type==='clock');clock.settings.timezone='UTC';
  assert.equal(surfaceClock(layout).timezone,'America/New_York');
  assert.equal(withSurfacePreferences(layout,clock).settings.format,'24');
  assert.equal(withSurfacePreferences(layout,clock).settings.timezone,'America/New_York');
  layout.preferences.clock.timezone='';
  assert.equal(surfaceClock(layout).timezone,'','blank means device local, never fall back to an old per-view zone');
  assert.equal(asNormal(asEink(layout)).preferences.clock.timezone,'');
  for(const mutate of [s=>s.clock.format='30',s=>s.clock.timezone=5,s=>s.clock.timezone='x'.repeat(81)]){
    const invalid=structuredClone(layout);mutate(invalid.preferences);assert.throws(()=>validator.validateLayout(invalid));
  }
});
test('shared clock migration preserves Photo clock time and format and never overwrites later changes',()=>{
  let up;runInNewContext(readFileSync(new URL('../pb_migrations/1793630100_shared_clock.js',import.meta.url),'utf8'),{migrate:fn=>up=fn});
  for(const preset of [true,false]){
    const layout=legacy();layout.preferences={weather:{...place},photos:newPresetSettings().photos};
    layout.presets.everyday.clock.timezone='America/New_York';layout.presets.forecast.clock.timezone='Pacific/Honolulu';
    const widget=layout.widgets.find(w=>w.type==='clock');widget.settings.timezone='Asia/Tokyo';
    if(!preset)delete layout.presets;
    const before=JSON.stringify({widgets:layout.widgets,presets:layout.presets});
    const values={layout:JSON.stringify(layout),revision:4};
    const record={getString:k=>typeof values[k]==='string'?values[k]:JSON.stringify(values[k]),getInt:k=>values[k],set:(k,v)=>values[k]=v};
    let saves=0;const app={findRecordsByFilter:name=>name==='publications'?[record]:[],save:()=>saves++};
    up(app);assert.equal(values.layout.preferences.clock.timezone,preset?'America/New_York':'Asia/Tokyo');
    assert.equal(JSON.stringify({widgets:values.layout.widgets,presets:values.layout.presets}),before);
    assert.equal(values.revision,5);validator.validateLayout(values.layout);
    values.layout.preferences.clock.timezone='';up(app);
    assert.equal(saves,1);assert.equal(values.layout.preferences.clock.timezone,'');
  }
});
