import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialLayout} from '../src/lib/layout.ts';
import validator from '../pb_hooks/lib/layout.js';
const validate=validator.validateLayout;
test('surface holiday, independent effects and all approved photo treatments validate',()=>{
 const layout=initialLayout();layout.theme.holiday='auto';layout.theme.effects={level:'standard',bats:true,spider:false,webs:true,snow:false};
 for(const treatment of ['frame','filmstrip','window','mantel','wrapped','tree']){layout.widgets[0].settings.photoTreatment=treatment;assert.deepEqual(validate(layout),[]);}
 const note=layout.widgets.find(w=>w.type==='note');note.settings.date='2028-02-29';assert.deepEqual(validate(layout),[]);
});
test('invalid seasonal configuration is rejected server-side',()=>{
 for(const change of [l=>l.theme.holiday='unknown',l=>l.theme.effects=null,l=>l.theme.effects=[],l=>l.theme.effects.level='loud',l=>l.theme.effects.bats='yes',l=>l.widgets[0].settings.photoTreatment='remote-url',l=>l.widgets.find(w=>w.type==='note').settings.date='2026-02-31']){const l=initialLayout();change(l);assert.throws(()=>validate(l));}
});
test('legacy saved data is accepted without mutation or automatic holiday opt-in',()=>{
 for(const appearance of [undefined,'classic','photo-first']){const l=initialLayout();delete l.theme.effects;delete l.theme.holiday;l.theme.appearance=appearance;const before=JSON.stringify(l);validate(l);assert.equal(JSON.stringify(l),before);}
});
