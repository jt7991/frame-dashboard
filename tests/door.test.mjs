import { test } from 'node:test';
import assert from 'node:assert/strict';
import door from '../pb_hooks/lib/door.js';

test('door events require fresh, bounded IDs and ring/person triggers',()=>{
  const now=Date.now();
  const input={eventId:'door-123',kind:'person',occurredAt:new Date(now).toISOString()};
  assert.deepEqual(door.eventInput(input,now),input);
  for(const body of [null,{...input,eventId:''},{...input,eventId:'a'.repeat(101)},{...input,eventId:'../other'},{...input,kind:'motion'},{...input,occurredAt:'bad'},{...input,occurredAt:now},{...input,occurredAt:new Date(now-90001).toISOString()},{...input,occurredAt:new Date(now+15001).toISOString()}])assert.throws(()=>door.eventInput(body,now));
});

test('video uploads have bounded sequences and durations',()=>{
  assert.deepEqual(door.segmentInput({sequence:'0',duration:'2.0'}),{sequence:0,duration:2});
  for(const body of [{},{sequence:'',duration:2},{sequence:-1,duration:2},{sequence:60,duration:2},{sequence:1.5,duration:2},{sequence:0,duration:0},{sequence:0,duration:6.1},{sequence:0,duration:'bad'}])assert.throws(()=>door.segmentInput(body));
});
