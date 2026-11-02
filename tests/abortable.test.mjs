import {test} from 'node:test';
import assert from 'node:assert/strict';
import {abortable} from '../src/lib/abortable.ts';
test('an unresponsive operation cannot hold the refresh lock past cancellation',async()=>{
  const controller=new AbortController();let finish;
  const pending=abortable(()=>new Promise(resolve=>finish=resolve),controller.signal);
  controller.abort();await assert.rejects(pending,error=>error.name==='AbortError');
  finish('late response');
});
test('cancelled requests never start, and normal failures remain identifiable',async()=>{
  const controller=new AbortController();controller.abort();let started=false;
  await assert.rejects(abortable(async()=>{started=true;},controller.signal),error=>error.name==='AbortError');
  assert.equal(started,false);
  const active=new AbortController(),failure=Object.assign(new Error('Rejected'),{status:400});
  await assert.rejects(abortable(()=>Promise.reject(failure),active.signal),error=>error===failure);
  assert.equal(await abortable(async()=>42,active.signal),42);
});
