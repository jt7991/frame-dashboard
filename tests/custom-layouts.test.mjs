import {test} from 'node:test';
import assert from 'node:assert/strict';
import validator from '../pb_hooks/lib/layout.js';
import {initialLayout,initialEinkLayout,newWidget,newPresetSettings,asEink,boardsOf,materializeBoards,addBoard,duplicateBoard,removeBoard,widgetsFor,isPhotoScreen,migratePhotoBoards,presetFromBoard} from '../src/lib/layout.ts';
import {newSchedule,scheduleAt,scheduleProblems,screenChoicesFor} from '../src/lib/schedule.ts';
import {readEditorLocation} from '../src/lib/editor-navigation.ts';

const photo=(id='abcdefghijklmno')=>({id:'photo-'+id.slice(0,8),type:'photos',x:0,y:0,w:4,h:2,settings:{title:'Photos',photoIds:[id],interval:15,fit:'cover'}});

test('old layouts stay a single Dashboard grid until a layout is added',()=>{
  const layout=initialLayout();
  const widgets=structuredClone(layout.widgets);
  assert.equal(layout.boards,undefined);
  const virtual=boardsOf(layout);
  assert.equal(virtual.length,1);
  assert.equal(virtual[0].id,'dashboard');
  assert.equal(virtual[0].name,'Dashboard');
  assert.equal(virtual[0].widgets,layout.widgets);
  assert.deepEqual(layout.widgets,widgets);
  assert.equal(layout.boards,undefined,'reading a legacy layout does not rewrite it');
  assert.deepEqual(validator.validateLayout(layout),[]);
  assert.equal(widgetsFor(layout,'dashboard'),layout.widgets);
  materializeBoards(layout);
  assert.equal(layout.boards[0].widgets,layout.widgets);
  assert.deepEqual(layout.widgets,widgets);
  assert.deepEqual(validator.validateLayout(JSON.parse(JSON.stringify(layout))),[]);
});

test('layouts can be added, renamed, duplicated and deleted without losing the original grid',()=>{
  const layout=initialLayout();
  const original=structuredClone(layout.widgets);
  const evening=addBoard(layout,'Evening');
  assert.equal(layout.boards[0].id,'dashboard');
  assert.equal(layout.boards[0].name,'Dashboard');
  assert.deepEqual(layout.widgets,original);
  assert.equal(evening.name,'Evening');
  assert.deepEqual(evening.widgets,[]);
  layout.boards[0].name='No drive time';
  const drive=newWidget('commute',8,0);
  evening.widgets.push(drive);
  const copy=duplicateBoard(layout,evening.id);
  assert.equal(copy.widgets.length,1);
  assert.equal(copy.widgets[0].type,'commute');
  assert.notEqual(copy.widgets[0].id,drive.id);
  assert.equal(evening.widgets.some(widget=>widget.type==='commute'),true);
  assert.equal(layout.boards[0].widgets.some(widget=>widget.type==='commute'),false);
  while(addBoard(layout)){}
  assert.equal(layout.boards.length,12);
  assert.equal(addBoard(layout),null);
  const saved=JSON.parse(JSON.stringify(layout));
  saved.widgets=saved.boards[0].widgets;
  validator.validateLayout(saved);
  assert.deepEqual(saved.boards[0].widgets.map(widget=>widget.type),original.map(widget=>widget.type));
});

test('deleting a layout removes it from the default rule and time windows',()=>{
  const layout=initialLayout();
  const evening=addBoard(layout,'Evening');
  evening.widgets.push(newWidget('commute'));
  layout.schedule=newSchedule(layout);
  layout.schedule.rotation=[evening.id];
  layout.schedule.windows=[{id:'night',days:[1,2,3,4,5],start:'18:00',end:'21:00',screens:[evening.id,'everyday'],interval:60},{id:'only',days:[6],start:'10:00',end:'11:00',screens:[evening.id],interval:60}];
  assert.equal(removeBoard(layout,'dashboard'),true);
  assert.equal(layout.boards[0].id,evening.id);
  assert.equal(layout.widgets,evening.widgets);
  assert.deepEqual(layout.schedule.rotation,[evening.id]);
  assert.deepEqual(layout.schedule.windows[0].screens,[evening.id,'everyday']);
  assert.equal(removeBoard(layout,evening.id),false,'the last layout stays');
  const morning=addBoard(layout,'Morning');
  assert.equal(removeBoard(layout,evening.id),true);
  assert.ok(!JSON.stringify(layout.schedule).includes(evening.id));
  assert.deepEqual(layout.schedule.rotation,[morning.id]);
  assert.deepEqual(layout.schedule.windows[0].screens,['everyday']);
  assert.deepEqual(layout.schedule.windows[1].screens,[morning.id]);
  assert.equal(widgetsFor(layout,morning.id).some(widget=>widget.type==='commute'),false);
});

test('a schedule can target a custom layout and a deleted id cannot be published',()=>{
  const layout=initialLayout();
  const drive=addBoard(layout,'With drive time');
  drive.widgets.push(newWidget('commute',0,0));
  const quiet=addBoard(layout,'No drive time');
  quiet.widgets.push(newWidget('note',0,0));
  layout.widgets=layout.boards[0].widgets;
  layout.schedule={version:2,enabled:true,interval:60,rotation:[drive.id],windows:[{id:'day',days:[1,2,3,4,5],start:'09:00',end:'17:00',screens:[quiet.id],interval:60}]};
  const choices=screenChoicesFor(layout).map(choice=>choice.id);
  assert.deepEqual(scheduleProblems(layout.schedule,choices),[]);
  validator.validateLayout(layout);
  assert.deepEqual(scheduleAt(layout.schedule,1,8*60).screens,[drive.id]);
  assert.deepEqual(scheduleAt(layout.schedule,1,10*60).screens,[quiet.id]);
  assert.equal(widgetsFor(layout,drive.id).some(widget=>widget.type==='commute'),true);
  assert.equal(widgetsFor(layout,quiet.id).some(widget=>widget.type==='commute'),false);
  assert.equal(isPhotoScreen(drive.id),false);
  assert.equal(isPhotoScreen('forecast'),true);
  assert.equal(screenChoicesFor(layout).find(choice=>choice.id===drive.id).label,'With drive time');
  layout.schedule.rotation=['missing-layout'];
  assert.throws(()=>validator.validateLayout(layout),/screen/);
  assert.ok(scheduleProblems(layout.schedule,choices).some(problem=>problem.includes('layout or photo screen')));
});

test('server accepts each layout grid and keeps legacy widgets as the first layout',()=>{
  const layout=initialLayout();
  const extra=addBoard(layout,'Album');
  extra.widgets.push(photo());
  layout.widgets=layout.boards[0].widgets;
  assert.deepEqual(validator.validateLayout(layout),['abcdefghijklmno']);
  const divergent=structuredClone(layout);
  divergent.widgets=[];
  assert.deepEqual(validator.validateLayout(divergent),['abcdefghijklmno']);
  const reserved=structuredClone(layout);
  reserved.boards.push({id:reserved.boards[0].id,name:'Nope',widgets:[]});
  assert.throws(()=>validator.validateLayout(reserved),/unique/);
  const eink=initialEinkLayout();
  eink.boards=[{id:'dashboard',name:'Dashboard',widgets:eink.widgets}];
  assert.throws(()=>validator.validateLayout(eink),/single panel/);
  const converted=asEink(layout);
  assert.equal(converted.boards,undefined);
  assert.equal(converted.schedule,undefined);
  validator.validateLayout(converted);
});

test('saved photo screens become editable preset layouts without dropping settings',()=>{
  const layout=initialLayout();
  const original=structuredClone(layout.widgets);
  layout.theme.presentation='horizon';
  layout.presets={everyday:newPresetSettings(),forecast:newPresetSettings(),calendar:{...newPresetSettings(),calendar:{title:'Calendar',calendarView:'week',calendars:[{id:'qa',color:'#123456'}],timezone:'UTC'}}};
  layout.presets.everyday.showDriveTime=true;
  layout.presets.everyday.showNextEvent=true;
  layout.presets.everyday.positions={clock:{x:2,y:-1,scale:.9,align:'right'},driveTime:{x:1,y:3}};
  layout.presets.forecast.showDriveTime=false;
  layout.schedule={version:2,enabled:true,interval:60,rotation:['everyday','forecast','calendar'],windows:[{id:'morning',days:[1],start:'08:00',end:'09:00',screens:['forecast'],interval:60}]};
  migratePhotoBoards(layout);
  migratePhotoBoards(layout);
  assert.deepEqual(layout.widgets,original);
  assert.deepEqual(layout.boards.map(board=>board.id),['dashboard','everyday','forecast','calendar']);
  assert.equal(layout.boards[1].face,'everyday');
  assert.equal(layout.boards[1].widgets.some(widget=>widget.type==='commute'),true);
  assert.equal(layout.boards[2].widgets.some(widget=>widget.type==='commute'),false);
  assert.equal(layout.boards[1].widgets.find(widget=>widget.type==='clock').overlay.align,'right');
  assert.equal(presetFromBoard(layout,layout.boards[1]).showNextEvent,true);
  assert.equal(layout.boards[3].widgets.find(widget=>widget.type==='calendar').settings.calendarView,'week');
  assert.deepEqual(layout.schedule.rotation,['everyday','forecast','calendar']);
  validator.validateLayout(layout);
  const round=JSON.parse(JSON.stringify(layout));
  validator.validateLayout(round);
  assert.equal(round.boards[1].preset.positions.clock.x,2);
});

test('Layout is the editor home tab',()=>{
  for(const path of ['https://frame.example.test/','https://frame.example.test/editor','https://frame.example.test/editor/not-a-tab']){
    assert.equal(readEditorLocation(new URL(path)).tab,'layout');
  }
  assert.equal(readEditorLocation(new URL('https://frame.example.test/editor/schedule')).tab,'schedule');
});
