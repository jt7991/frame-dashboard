import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { holidays, holidayTheme, holidayStyle, motifs } from '../src/lib/holidays.ts';
import { initialLayout, newWidget } from '../src/lib/layout.ts';
import validator from '../pb_hooks/lib/layout.js';
const luminance = hex => { const channels=hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722; };
const contrast=(a,b)=>{const values=[luminance(a),luminance(b)].sort((a,b)=>b-a);return (values[0]+.05)/(values[1]+.05);};

test('only developed themes and their artwork remain available',()=>{
 assert.deepEqual(holidays.map(h=>h.id).sort(),['christmas','halloween','thanksgiving']);
 assert.deepEqual(readdirSync(new URL('../public/holidays/',import.meta.url)).sort(),['christmas.svg','halloween.svg','thanksgiving.svg']);
});
test('retired saved selections can still be edited, with original styling as the fallback',()=>{
 const layout=initialLayout();layout.theme.holiday='veterans-us';layout.widgets[0].settings.holiday='new-year';
 const before=JSON.stringify(layout);assert.deepEqual(validator.validateLayout(layout),[]);
 assert.equal(JSON.stringify(layout),before);assert.equal(holidayTheme(layout.theme.holiday),undefined);
});
test('every celebration works on every widget and passes the server contract',()=>{
 assert.equal(new Set(holidays.map(h=>h.id)).size,holidays.length);
 for(const holiday of holidays)for(const type of ['clock','photos','note','weather','countdown']){
  const layout=initialLayout(); const widget=newWidget(type); widget.settings.holiday=holiday.id;widget.settings.holidayArtwork=true;layout.widgets=[widget];
  assert.deepEqual(validator.validateLayout(layout),[]);assert.ok(motifs[holiday.motif]);
  assert.ok(contrast(holiday.foreground,holiday.surface)>=4.5,`${holiday.id} body contrast`);
  assert.ok(contrast(holiday.foreground,holiday.soft)>=4.5,`${holiday.id} soft contrast`);
  assert.ok(contrast(holiday.accent,holiday.surface)>=3,`${holiday.id} accent contrast`);
 }
});
test('off and legacy layouts retain their original styling',()=>{assert.equal(holidayStyle(holidayTheme('none')),undefined);assert.equal(holidayStyle(holidayTheme(undefined)),undefined);assert.deepEqual(validator.validateLayout(initialLayout()),[]);});
test('unknown themes and malformed illustration settings cannot be published',()=>{const layout=initialLayout();layout.widgets[0].settings.holiday='url(https://example.com)';assert.throws(()=>validator.validateLayout(layout),/holiday/);layout.widgets[0].settings.holiday='halloween';layout.widgets[0].settings.holidayArtwork='true';assert.throws(()=>validator.validateLayout(layout),/artwork/);});
test('every holiday has local SVG artwork without scripts or external references',()=>{for(const {id} of holidays){const svg=readFileSync(new URL(`../public/holidays/${id}.svg`,import.meta.url),'utf8');assert.match(svg,/<svg/);assert.doesNotMatch(svg,/<script|href=|<foreignObject/);}});
