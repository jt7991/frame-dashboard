import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {weatherIcon} from '../src/lib/weather.ts';
const codes=[0,1,2,3,45,48,51,53,55,56,57,61,63,65,66,67,71,73,75,77,80,81,82,85,86,95,96,99];
test('known WMO codes resolve to locally vendored static SVG icons',()=>{
 const icons=new Set(codes.flatMap(code=>[weatherIcon(code,true),weatherIcon(code,false)]));icons.add(weatherIcon(null));
 for(const icon of icons){
  const svg=readFileSync(new URL(`../public/weather-icons/${icon}.svg`,import.meta.url),'utf8');
  assert.match(svg,/<svg\b/);assert.match(svg,/viewBox="0 0 128 128"/);
  assert.doesNotMatch(svg,/<(?:script|animate\w*|set|foreignObject)\b|\bon\w+=/i);
  assert.doesNotMatch(svg,/(?:href|src)\s*=\s*["'](?:https?:|\/\/|data:)/i);
 }
 assert.match(readFileSync(new URL('../public/weather-icons/LICENSE',import.meta.url),'utf8'),/MIT License[\s\S]*Bas Milius/);
});
test('weather icons distinguish night, freezing precipitation, hail and unknown data',()=>{
 assert.equal(weatherIcon(0,false),'clear-night');assert.equal(weatherIcon(2,false),'partly-cloudy-night');
 assert.equal(weatherIcon(0,true),'clear-day');assert.equal(weatherIcon(51),'drizzle');
 assert.equal(weatherIcon(67),'sleet');assert.equal(weatherIcon(95),'thunderstorms-rain');
 assert.equal(weatherIcon(99),'thunderstorms-hail');assert.equal(weatherIcon(75),'snow');
 for(const value of [null,-1,999])assert.equal(weatherIcon(value),'not-available');
});
