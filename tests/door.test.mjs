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

test('manual events require a matching command and a fresh occurrence',()=>{
  const now=Date.now(),commandId='abc123def456ghi';
  const input={eventId:commandId,kind:'manual',commandId,occurredAt:new Date(now).toISOString()};
  assert.deepEqual(door.eventInput(input,now),input);
  for(const body of [{...input,commandId:undefined},{...input,commandId:'other'},{...input,eventId:'different'},{...input,occurredAt:new Date(now-90001).toISOString()}])assert.throws(()=>door.eventInput(body,now));
});

test('live-view requests constrain cameras and canonicalize UUIDs',()=>{
  const requestId='12345678-1234-4234-ABCD-123456789ABC';
  assert.deepEqual(door.commandInput({camera:'top',requestId}),{camera:'top',requestId:requestId.toLowerCase()});
  assert.equal(door.commandInput({camera:'bottom',requestId}).camera,'bottom');
  for(const body of [null,{camera:'side',requestId},{camera:'top',requestId:'invalid'},{camera:'top',requestId:'12345678-1234-4234-1234-123456789abc'}])assert.throws(()=>door.commandInput(body));
});
