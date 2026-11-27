import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialLayout} from '../src/lib/layout.ts';
import validator from '../pb_hooks/lib/layout.js';
import {holidays,horizonSeasonStyle} from '../src/lib/holidays.ts';
const validate=validator.validateLayout;
test('every seasonal photo palette uses a bounded dark scrim and None clears it',()=>{
 assert.equal(horizonSeasonStyle(undefined),undefined);
 for(const holiday of holidays){
   const style=horizonSeasonStyle(holiday);
   assert.ok(style.includes(`--horizon-bg:${holiday.surface}`));
   const channels=style.split('--horizon-shade:')[1].split(',').map(Number);
   assert.equal(channels.length,3);
   assert.ok(channels.every(value=>Number.isInteger(value)&&value>=0&&value<=110));
   assert.ok(!style.includes('color-mix'));
 }
});
test('surface holiday, independent effects and all approved photo treatments validate',()=>{
 const layout=initialLayout();layout.theme.holiday='auto';layout.theme.effects={level:'standard',bats:true,spider:false,webs:true,snow:false,santa:true};
 for(const treatment of ['frame','filmstrip','window','mantel','wrapped','tree']){layout.widgets[0].settings.photoTreatment=treatment;assert.deepEqual(validate(layout),[]);}
 const note=layout.widgets.find(w=>w.type==='note');note.settings.date='2028-02-29';assert.deepEqual(validate(layout),[]);
});
test('invalid seasonal configuration is rejected server-side',()=>{
 for(const change of [l=>l.theme.holiday='unknown',l=>l.theme.effects=null,l=>l.theme.effects=[],l=>l.theme.effects.level='loud',l=>l.theme.effects.bats='yes',l=>l.theme.effects.santa='yes',l=>l.widgets[0].settings.photoTreatment='remote-url',l=>l.widgets.find(w=>w.type==='note').settings.date='2026-02-31']){const l=initialLayout();change(l);assert.throws(()=>validate(l));}
});
test('legacy saved data is accepted without mutation or automatic holiday opt-in',()=>{
 for(const appearance of [undefined,'classic','photo-first']){const l=initialLayout();delete l.theme.effects;delete l.theme.holiday;l.theme.appearance=appearance;const before=JSON.stringify(l);validate(l);assert.equal(JSON.stringify(l),before);}
});

test('Thanksgiving effects are independent, optional booleans that survive publishing validation',()=>{
 const layout=initialLayout(); layout.theme.holiday='thanksgiving';
 for(const leaves of [true,false])for(const turkey of [true,false]){
  layout.theme.effects={level:'standard',leaves,turkey};
  assert.deepEqual(validate(layout),[]);
  assert.deepEqual(layout.theme.effects,{level:'standard',leaves,turkey});
 }
 for(const key of ['leaves','turkey'])for(const value of ['true',1,null,[]]){
  layout.theme.effects={level:'standard',[key]:value};assert.throws(()=>validate(layout));
 }
 layout.theme.effects={level:'subtle'};assert.deepEqual(validate(layout),[]);
});
