import {test} from 'node:test';
import assert from 'node:assert/strict';
import {guardKioskLinks} from '../src/lib/kiosk-links.ts';
function setup(t){
 const previous=Object.getOwnPropertyDescriptor(globalThis,'Element');
 class Element {constructor(link){this.link=link;}matches(){return this.link;}}
 Object.defineProperty(globalThis,'Element',{value:Element,configurable:true});
 t.after(()=>{if(previous)Object.defineProperty(globalThis,'Element',previous);else delete globalThis.Element;});
 const document=new EventTarget();const remove=guardKioskLinks(document);
 function event(type,link){const e=new Event(type,{cancelable:true});e.composedPath=()=>[new Element(false),new Element(link),document];return e;}
 return {document,remove,event};
}
for(const type of ['click','auxclick','contextmenu'])test(`kiosk blocks ${type} on a nested link`,t=>{
 const {document,remove,event}=setup(t);const e=event(type,true);let escaped=false;
 document.addEventListener(type,()=>escaped=true);document.dispatchEvent(e);
 assert.equal(e.defaultPrevented,true);assert.equal(escaped,false);remove();
});
test('non-link events remain usable and teardown removes all guards',t=>{
 const {document,remove,event}=setup(t);
 for(const type of ['click','auxclick','contextmenu']){const e=event(type,false);document.dispatchEvent(e);assert.equal(e.defaultPrevented,false);}
 remove();
 for(const type of ['click','auxclick','contextmenu']){const e=event(type,true);document.dispatchEvent(e);assert.equal(e.defaultPrevented,false);}
});
