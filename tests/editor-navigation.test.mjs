import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editorLocationURL,readEditorLocation} from '../src/lib/editor-navigation.ts';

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
  for(const tab of ['layout','schedule','photos','displays','integrations']){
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

test('photo calendar settings have a bookmarkable editor view',()=>{
  const url=new URL(origin+'/editor?surface='+surface+'&view=calendar');
  const state=readEditorLocation(url);assert.equal(state.view,'calendar');
  assert.equal(editorLocationURL(url,state).searchParams.get('view'),'calendar');
});

test('editor home opens Layout while explicit schedule bookmarks remain available',()=>{
  for(const path of ['/', '/editor', '/editor/layout', '/editor/unknown'])assert.equal(readEditorLocation(new URL(origin+path)).tab,'layout');
  assert.equal(readEditorLocation(new URL(origin+'/editor/schedule')).tab,'schedule');
  assert.equal(readEditorLocation(new URL(origin+'/editor?tab=schedule')).tab,'schedule');
});
