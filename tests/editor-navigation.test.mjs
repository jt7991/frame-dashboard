import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editorLocationURL,readEditorLocation} from '../src/lib/editor-navigation.ts';
import {rememberCalendarReturn,takeCalendarReturn} from '../src/lib/calendar-return.ts';

const origin='https://frame.example.test';
const surface='abcdefghijklmno',album='ponmlkjihgfedcb';
const empty=()=>readEditorLocation(new URL(origin+'/editor'));

test('editor routes validate bookmark values and omit secrets and draft content',()=>{
  const parsed=readEditorLocation(new URL(`${origin}/editor/photos?surface=${surface}&album=${album}&widget=clock-1&inspector=theme&view=forecast`));
  assert.deepEqual(parsed,{surface,tab:'photos',album,widget:'clock-1',inspector:'theme',view:'forecast'});
  const malformed=readEditorLocation(new URL(origin+'/editor?surface=../../private&tab=admin&widget=%3Cscript%3E&inspector=no&view=no&album=bad'));
  assert.deepEqual(malformed,empty());
  const url=editorLocationURL(new URL(origin+'/editor?password=private&token=private&text=private&release=release-1#password=private'),parsed);
  assert.equal(url.pathname,'/editor/photos');assert.equal(url.hash,'');
  assert.equal(url.searchParams.get('release'),'release-1');
  for(const key of ['password','token','text','tab'])assert.equal(url.searchParams.has(key),false);
  assert.deepEqual(readEditorLocation(url),parsed);
  assert.equal(editorLocationURL(new URL(origin),empty()).href,origin+'/editor/layout');
});

test('legacy query tabs canonicalize to explicit Kit paths',()=>{
  for(const tab of ['layout','schedule','photos','share','displays','integrations']){
    const base=new URL(`${origin}/editor?surface=${surface}&tab=${tab}`);
    const parsed=readEditorLocation(base);
    const url=editorLocationURL(base,parsed);
    assert.equal(url.pathname,`/editor/${tab}`);
    assert.equal(url.searchParams.has('tab'),false);
    assert.deepEqual(readEditorLocation(url),parsed);
  }
  assert.equal(readEditorLocation(new URL(origin+'/editor/photos?tab=displays')).tab,'photos');
  assert.equal(readEditorLocation(new URL(origin+'/editor?surface=new')).surface,'new');
  assert.equal(readEditorLocation(new URL(origin+'/editor?surface=eink')).surface,'');
});

test('switching to Share keeps the current surface and editor selection',()=>{
  const base=new URL(`${origin}/editor/layout?surface=${surface}&widget=clock-1&inspector=theme&view=forecast&album=${album}`);
  const share={...readEditorLocation(base),tab:'share'};
  const url=editorLocationURL(base,share);
  assert.equal(url.pathname,'/editor/share');
  assert.deepEqual(readEditorLocation(url),share);
});

test('photo calendar settings have a bookmarkable editor view',()=>{
  const url=new URL(origin+'/editor?surface='+surface+'&view=calendar');
  const state=readEditorLocation(url);assert.equal(state.view,'calendar');
  assert.equal(editorLocationURL(url,state).searchParams.get('view'),'calendar');
});

test('Google sign-in returns once to the initiating editor, surface, copied screen and widget',()=>{
  const store=new Map();
  const tab={
    setItem:(key,item)=>store.set(key,item),
    getItem:key=>store.get(key),removeItem:key=>store.delete(key),
  };
  const view=crypto.randomUUID();
  const route={...empty(),surface,view,widget:'calendar-2',album,unsaved:'private draft'};
  const callback=new URL(origin+'/editor/integrations?calendar=connected&token=private');
  const remember=()=>rememberCalendarReturn(tab,'editor',route);
  remember();
  assert.doesNotMatch([...store.values()][0],/private draft|ponmlkjihgfedcb/);
  assert.equal(takeCalendarReturn(tab,'editor',new URL(origin+'/editor/integrations')),undefined);
  const target=takeCalendarReturn(tab,'editor',callback);
  assert.equal(target,`/editor/layout?surface=${surface}&widget=calendar-2&view=${view}&calendar=connected`);
  assert.equal(takeCalendarReturn(tab,'editor',callback),undefined);
  remember();
  assert.equal(takeCalendarReturn(tab,'someone-else',callback),undefined);
  assert.equal(store.size,0);
  remember();
  const key=[...store.keys()][0];
  store.set(key,JSON.stringify({...JSON.parse(store.get(key)),expires:Date.now()-1}));
  assert.equal(takeCalendarReturn(tab,'editor',callback),undefined);
  remember();
  store.set(key,JSON.stringify({...JSON.parse(store.get(key)),tab:'https://example.net'}));
  assert.equal(takeCalendarReturn(tab,'editor',callback),undefined);
  rememberCalendarReturn(tab,'editor',{...route,view:'calendar',widget:''});
  callback.searchParams.set('calendar','cancelled');
  assert.equal(takeCalendarReturn(tab,'editor',callback),`/editor/layout?surface=${surface}&view=calendar&calendar=cancelled`);
});

test('editor home opens Layout while explicit schedule bookmarks remain available',()=>{
  for(const path of ['/', '/editor', '/editor/layout', '/editor/unknown'])assert.equal(readEditorLocation(new URL(origin+path)).tab,'layout');
  assert.equal(readEditorLocation(new URL(origin+'/editor/schedule')).tab,'schedule');
  assert.equal(readEditorLocation(new URL(origin+'/editor?tab=schedule')).tab,'schedule');
});
