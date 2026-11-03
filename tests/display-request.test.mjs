import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readDisplaySnapshot} from '../src/lib/display-request.ts';
function fixture(t){
 const requests=[];
 class Request {
  constructor(){requests.push(this);}headers={};status=200;responseText='{"photos":[]}';aborted=false;
  open(method,url){this.method=method;this.url=url;}setRequestHeader(key,value){this.headers[key]=value;}
  send(){}abort(){this.aborted=true;this.onabort?.();}
 }
 const old={XMLHttpRequest:globalThis.XMLHttpRequest,location:globalThis.location};
 Object.assign(globalThis,{XMLHttpRequest:Request,location:{href:'https://frame.test/display'}});
 t.after(()=>Object.assign(globalThis,old));return requests;
}
test('snapshot reads retain device authorization, bypass stale caches and parse the body',async t=>{
 const requests=fixture(t),controller=new AbortController();
 const result=readDisplaySnapshot('/api/frame/display','private',controller.signal),request=requests[0];
 assert.equal(request.headers.Authorization,'private');assert.equal(request.timeout,15000);
 assert.ok(new URL(request.url).searchParams.has('sync'));request.onload();
 assert.deepEqual(await result,{photos:[]});
});
test('cancellation aborts the native request and consumes late callbacks',async t=>{
 const requests=fixture(t),controller=new AbortController();
 const result=readDisplaySnapshot('/api/frame/display','private',controller.signal),late=requests[0].onload;
 controller.abort();assert.equal(requests[0].aborted,true);late();
 await assert.rejects(result,{name:'AbortError'});assert.equal(requests[0].onload,null);
});
test('timeouts, revocation and malformed responses remain distinguishable',async t=>{
 const requests=fixture(t);
 const timeout=readDisplaySnapshot('/api/frame/display','private',new AbortController().signal);requests[0].ontimeout();await assert.rejects(timeout,{name:'TimeoutError'});
 const revoked=readDisplaySnapshot('/api/frame/display','private',new AbortController().signal);requests[1].status=401;requests[1].onload();await assert.rejects(revoked,{status:401});
 const malformed=readDisplaySnapshot('/api/frame/display','private',new AbortController().signal);requests[2].responseText='<html>';requests[2].onload();await assert.rejects(malformed,SyntaxError);
});
