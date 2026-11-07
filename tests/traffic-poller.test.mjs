import {test} from 'node:test';
import assert from 'node:assert/strict';
import {trafficPoller,TRAFFIC_REFRESH_MS} from '../src/lib/traffic-poller.ts';
const flush=async()=>{for(let i=0;i<5;i++)await Promise.resolve();};
function fakeClock(){
  let now=0,id=0;const timers=new Map();
  return {now:()=>now,setTimeout:(callback,delay)=>{timers.set(++id,{at:now+delay,callback});return id;},clearTimeout:id=>timers.delete(id),
    async advance(ms){const until=now+ms;let count=0;while(true){const next=[...timers.entries()].filter(([,timer])=>timer.at<=until).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;assert.ok(++count<1000,'no timer burst');now=next[1].at;timers.delete(next[0]);next[1].callback();await flush();}now=until;await flush();}};
}
function setup(load=async()=>42){
  const clock=fakeClock(),seen={starts:0,data:[],errors:[],pauses:0,expires:0};
  const poller=trafficPoller({load,onStart:()=>seen.starts++,onData:data=>seen.data.push(data),onError:error=>seen.errors.push(error),onPause:()=>seen.pauses++,onExpire:()=>seen.expires++},clock);
  return {clock,seen,poller};
}
test('traffic checks begin only when visible and repeat at ten-minute wall-clock intervals',async()=>{
  const {clock,seen,poller}=setup();assert.equal(TRAFFIC_REFRESH_MS,600000);
  await clock.advance(3600000);assert.equal(seen.starts,0);
  poller.setActive(true);await flush();assert.equal(seen.starts,1);assert.deepEqual(seen.data,[42]);
  await clock.advance(599999);assert.equal(seen.starts,1);
  await clock.advance(1);assert.equal(seen.starts,2);poller.dispose();
});
test('hiding cancels pending work and resumes without catching up or resetting the ten-minute cadence',async()=>{
  const {clock,seen,poller}=setup();poller.setActive(true);await flush();await clock.advance(60000);
  poller.setActive(false);await clock.advance(60000);poller.setActive(true);await flush();assert.equal(seen.starts,1,'switching back early makes no new request');
  await clock.advance(480000);assert.equal(seen.starts,2);
  poller.setActive(false);await clock.advance(3600000);assert.equal(seen.starts,2,'hidden for an hour sends no requests');
  poller.setActive(true);await flush();assert.equal(seen.starts,3,'resume makes one overdue check, no catch-up burst');
  assert.equal(seen.errors.length,0);poller.dispose();
});
test('late and aborted requests cannot render after the overlay disappears',async()=>{
  let signal,resolve;const {clock,seen,poller}=setup(current=>{signal=current;return new Promise(done=>resolve=done);});
  poller.setActive(true);await flush();poller.setActive(false);assert.equal(signal.aborted,true);
  resolve(999);await flush();assert.deepEqual(seen.data,[]);assert.equal(seen.errors.length,0);
  await clock.advance(599999);poller.setActive(true);await flush();assert.equal(seen.starts,1);
  await clock.advance(1);assert.equal(seen.starts,2);poller.dispose();
});
test('a hung provider times out without blocking or hammering later checks',async()=>{
  const {clock,seen,poller}=setup(()=>new Promise(()=>{}));poller.setActive(true);await flush();
  await clock.advance(15000);assert.equal(seen.errors.length,1);
  await clock.advance(599999);assert.equal(seen.starts,1);
  await clock.advance(1);assert.equal(seen.starts,2);
  poller.dispose();await clock.advance(3600000);assert.equal(seen.starts,2);
});
test('the ten-minute gap begins after completion, avoiding premature server-throttle retries',async()=>{
  let complete;const {clock,seen,poller}=setup(()=>new Promise(resolve=>complete=resolve));
  poller.setActive(true);await flush();await clock.advance(5000);complete(42);await flush();
  await clock.advance(599999);assert.equal(seen.starts,1);
  await clock.advance(1);assert.equal(seen.starts,2);poller.dispose();
});
