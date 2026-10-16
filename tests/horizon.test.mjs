import {test} from 'node:test';
import assert from 'node:assert/strict';
import validator from '../pb_hooks/lib/layout.js';
import weather from '../pb_hooks/lib/weather.js';
import {initialLayout} from '../src/lib/layout.ts';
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
test('weather includes today and three future days with a separate cache version',()=>{
  const settings={latitude:0,longitude:0,location:'Test',unit:'celsius'};
  assert.match(weather.forecastURL(settings),/forecast_days=4/);
  assert.match(weather.key(settings),/^forecast-v2:/);
  const data=weather.forecast({current:{temperature_2m:20,weather_code:0},daily:{time:[1,2,3,4,5],temperature_2m_max:[21,22,23,24,25],precipitation_probability_max:[0,10,null,80]}});
  assert.equal(data.days.length,4);assert.equal(data.days[3].high,24);assert.equal(data.days[0].rain,0);assert.equal(data.days[2].rain,null);
});
