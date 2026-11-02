import { test } from 'node:test';
import assert from 'node:assert/strict';
import { automaticHoliday, resolveHoliday } from '../src/lib/holiday-calendar.ts';
import { initialLayout } from '../src/lib/layout.ts';
import validator from '../pb_hooks/lib/layout.js';
const at = date => new Date(`${date}T12:00:00`);
const holiday = date => automaticHoliday(at(date))?.id;
test('30-day window is inclusive and restores ordinary styling outside it',()=>{
 assert.equal(holiday('2026-09-30'), undefined);
 assert.equal(holiday('2026-10-01'), 'halloween');
 assert.equal(holiday('2026-10-31'), 'halloween');
 assert.equal(holiday('2026-07-05'), undefined);
 assert.equal(holiday('2026-01-14'), undefined);
 assert.equal(holiday('2026-01-15'), undefined);
});
test('nearest upcoming holiday wins; an elapsed holiday does not linger',()=>{
 assert.equal(holiday('2026-11-01'), 'thanksgiving');
 assert.equal(holiday('2026-11-02'), 'thanksgiving','Automatic must activate leaves and turkey instead of an unfinished Veterans Day theme');
 assert.equal(holiday('2026-11-11'), 'thanksgiving');
 assert.equal(holiday('2026-11-12'), 'thanksgiving');
 assert.equal(holiday('2026-11-26'), 'thanksgiving');
 assert.equal(holiday('2026-11-27'), 'christmas');
 assert.equal(holiday('2026-12-25'), 'christmas');
 assert.equal(holiday('2026-12-26'), undefined);
 assert.equal(holiday('2027-01-01'), undefined);
 assert.equal(holiday('2027-01-02'), undefined);
});
test('Thanksgiving is recomputed as the fourth Thursday each year',()=>{
 for(const date of ['2026-11-26','2027-11-25','2028-11-23','2029-11-22']){
  assert.equal(holiday(date),'thanksgiving');
  const following=at(date);following.setDate(following.getDate()+1);
  assert.equal(automaticHoliday(following)?.id,following.getMonth()===10&&following.getDate()>=25?'christmas':undefined);
 }
});
test('unfinished occasions never interrupt the supported theme season',()=>{
 for(const date of ['2026-02-14','2026-03-17','2026-04-05','2026-05-10','2026-07-04','2026-09-07'])assert.equal(holiday(date),undefined);
 for(const id of ['veterans-us','new-year','birthday','valentine'])assert.equal(resolveHoliday(id,at('2026-11-02')),undefined);
});
test('local civil dates ignore hour and DST length; invalid dates fail safely',()=>{
 assert.equal(automaticHoliday(new Date(2026,9,1,0,0))?.id,'halloween');
 assert.equal(automaticHoliday(new Date(2026,9,31,23,59))?.id,'halloween');
 assert.equal(automaticHoliday(new Date(NaN)),undefined);
 assert.equal(holiday('2028-02-29'),undefined);
});
test('manual choice and None override the calendar, and auto persists through validation',()=>{
 assert.equal(resolveHoliday('christmas',at('2026-10-15'))?.id,'christmas');
 assert.equal(resolveHoliday('none',at('2026-10-15')),undefined);
 assert.equal(resolveHoliday(undefined,at('2026-10-15')),undefined);
 assert.equal(resolveHoliday('auto',at('2026-10-15'))?.id,'halloween');
 const layout=initialLayout();for(const widget of layout.widgets)widget.settings.holiday='auto';
 assert.deepEqual(validator.validateLayout(JSON.parse(JSON.stringify(layout))),[]);
});
