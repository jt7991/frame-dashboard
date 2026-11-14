import {test} from 'node:test';
import assert from 'node:assert/strict';
import validator from '../pb_hooks/lib/layout.js';
import weather from '../pb_hooks/lib/weather.js';
import {initialLayout,newPresetSettings,newCalendarPreset,photoScreenOrder,layoutPhotoIds} from '../src/lib/layout.ts';
test('presets validate without changing widget content or legacy defaults',()=>{
  const layout=initialLayout(),widgets=JSON.stringify(layout.widgets);
  assert.equal(layout.theme.presentation,undefined);
  for(const presentation of ['grid','horizon'])for(const horizonView of ['everyday','forecast','rotate']){
    Object.assign(layout.theme,{presentation,horizonView});validator.validateLayout(layout);
    assert.equal(JSON.stringify(layout.widgets),widgets);
  }
  layout.theme.presentation='unknown';assert.throws(()=>validator.validateLayout(layout),/presentation/);
  layout.theme.presentation='horizon';layout.theme.horizonView='unknown';assert.throws(()=>validator.validateLayout(layout),/horizon view/);
});
test('preset settings are independent, local-time by default, and include protected photos',()=>{
  const layout=initialLayout(),original=JSON.stringify(layout.widgets);
  layout.presets={everyday:newPresetSettings(),forecast:newPresetSettings()};
  layout.presets.everyday.photos.photoIds=['aaaaaaaaaaaaaaa'];
  layout.presets.forecast.photos.photoIds=['bbbbbbbbbbbbbbb'];
  layout.presets.forecast.clock.format='24';
  assert.equal(layout.presets.everyday.clock.timezone,'');
  assert.equal(layout.presets.everyday.clock.format,'12');
  assert.equal(JSON.stringify(layout.widgets),original);
  assert.deepEqual(validator.validateLayout(layout),['aaaaaaaaaaaaaaa','bbbbbbbbbbbbbbb']);
  assert.deepEqual(layoutPhotoIds(layout),['aaaaaaaaaaaaaaa','bbbbbbbbbbbbbbb']);
  layout.widgets=[];
  assert.deepEqual(validator.validateLayout(layout),['aaaaaaaaaaaaaaa','bbbbbbbbbbbbbbb']);
});
test('malformed independent settings are rejected',()=>{
  for(const mutate of [p=>p.weather.unit='kelvin',p=>p.weather.latitude=500,p=>p.photos.photoIds=['https://evil.test'],p=>p.clock.format='30',p=>delete p.clock]){
    const layout=initialLayout();layout.presets={everyday:newPresetSettings()};mutate(layout.presets.everyday);
    assert.throws(()=>validator.validateLayout(layout));
  }
});

test('next event is opt-in and its layout contains only validated display preferences',()=>{
  const layout=initialLayout();layout.presets={everyday:newPresetSettings()};
  assert.equal(layout.presets.everyday.showNextEvent,undefined);
  Object.assign(layout.presets.everyday,{showNextEvent:true,positions:{nextEvent:{x:5,y:-4,scale:.8,align:'right'}}});
  validator.validateLayout(layout);
  layout.presets.everyday.showNextEvent='yes';assert.throws(()=>validator.validateLayout(layout),/Next event/);
  layout.presets.everyday.showNextEvent=false;layout.presets.everyday.positions.nextEvent.token='secret';assert.throws(()=>validator.validateLayout(layout),/overlay/);
});

test('photo calendars validate display preferences and join rotation only when selected or configured',()=>{
  const layout=initialLayout();layout.presets={calendar:newCalendarPreset()};
  assert.deepEqual(validator.validateLayout(layout),[]);
  assert.deepEqual(photoScreenOrder(layout),['everyday','forecast']);
  layout.theme.horizonView='calendar';
  assert.deepEqual(photoScreenOrder(layout),['everyday','forecast','calendar']);
  layout.theme.horizonView='everyday';
  layout.presets.calendar.calendar.calendars=[{id:'household',color:'#123456'}];
  for(const view of ['agenda','day','week']){layout.presets.calendar.calendar.calendarView=view;validator.validateLayout(layout);}
  for(const photoLayout of ['columns','stack','frost','card']){layout.presets.calendar.calendar.photoLayout=photoLayout;validator.validateLayout(layout);} // legacy values stay readable and unused
  assert.deepEqual(photoScreenOrder(layout),['everyday','forecast','calendar']);
  layout.presets.calendar.calendar.photoLayout='spreadsheet';assert.throws(()=>validator.validateLayout(layout),/photo layout/);
  layout.presets.calendar.calendar.photoLayout='stack';
  layout.presets.calendar.calendar.refresh_token='secret';assert.throws(()=>validator.validateLayout(layout),/only display preferences/);
  delete layout.presets.calendar.calendar.refresh_token;layout.presets.calendar.calendar.timezone='Invalid/Zone';assert.throws(()=>validator.validateLayout(layout),/calendar timezone/);
});
test('weather includes today and three future days with a separate cache version',()=>{
  const settings={latitude:0,longitude:0,location:'Test',unit:'celsius'};
  assert.match(weather.forecastURL(settings),/forecast_days=4/);
  assert.match(weather.key(settings),/^forecast-v2:/);
  const data=weather.forecast({current:{temperature_2m:20,weather_code:0},daily:{time:[1,2,3,4,5],temperature_2m_max:[21,22,23,24,25],precipitation_probability_max:[0,10,null,80]}});
  assert.equal(data.days.length,4);assert.equal(data.days[3].high,24);assert.equal(data.days[0].rain,0);assert.equal(data.days[2].rain,null);
});
