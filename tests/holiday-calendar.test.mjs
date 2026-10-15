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
 assert.equal(holiday('2026-01-15'), 'valentine');
});
test('nearest upcoming holiday wins; an elapsed holiday does not linger',()=>{
 assert.equal(holiday('2026-11-01'), 'veterans-us');
 assert.equal(holiday('2026-11-12'), 'thanksgiving');
 assert.equal(holiday('2026-11-26'), 'thanksgiving');
 assert.equal(holiday('2026-11-27'), 'christmas');
 assert.equal(holiday('2026-12-25'), 'christmas');
 assert.equal(holiday('2026-12-26'), 'new-year');
 assert.equal(holiday('2027-01-01'), 'new-year');
 assert.equal(holiday('2027-01-02'), undefined);
});
test('movable holidays are recomputed each year',()=>{
 for(const [date,id] of [['2026-04-05','easter'],['2027-03-28','easter'],['2026-05-10','mothers-day'],['2026-05-25','memorial-us'],['2026-06-21','fathers-day'],['2026-09-07','labor-us'],['2027-11-25','thanksgiving']])assert.equal(holiday(date),id);
});
test('local civil dates ignore hour and DST length; invalid dates fail safely',()=>{
 assert.equal(automaticHoliday(new Date(2026,9,1,0,0))?.id,'halloween');
 assert.equal(automaticHoliday(new Date(2026,9,31,23,59))?.id,'halloween');
 assert.equal(automaticHoliday(new Date(NaN)),undefined);
 assert.equal(holiday('2028-02-29'),'st-patrick');
});
test('manual choice and None override the calendar, and auto persists through validation',()=>{
 assert.equal(resolveHoliday('christmas',at('2026-10-15'))?.id,'christmas');
 assert.equal(resolveHoliday('none',at('2026-10-15')),undefined);
 assert.equal(resolveHoliday(undefined,at('2026-10-15')),undefined);
 assert.equal(resolveHoliday('auto',at('2026-10-15'))?.id,'halloween');
 const layout=initialLayout();for(const widget of layout.widgets)widget.settings.holiday='auto';
 assert.deepEqual(validator.validateLayout(JSON.parse(JSON.stringify(layout))),[]);
});
