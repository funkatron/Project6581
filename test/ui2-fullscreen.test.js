import test from 'node:test';
import assert from 'node:assert/strict';
import {bindFullscreen} from '../src/ui2/fullscreen.js';

function setup(){
 const doc=new globalThis.EventTarget();
 const button=new globalThis.EventTarget();
 const labels=new Map();
 const status={textContent:''};
 doc.fullscreenEnabled=true;
 doc.fullscreenElement=null;
 doc.documentElement={};
 button.setAttribute=(key,value)=>labels.set(key,value);
 button.classList={toggle(){}};
 return {doc,button,status,labels};
}

test('full screen starts in the click and tracks both browser and button exits',async()=>{
 const {doc,button,status,labels}=setup();
 let entries=0,exits=0;
 const change=element=>{
  doc.fullscreenElement=element;
  doc.dispatchEvent(new Event('fullscreenchange'));
 };
 doc.documentElement.requestFullscreen=async()=>{entries++;change(doc.documentElement)};
 doc.exitFullscreen=async()=>{exits++;change(null)};
 const cleanup=bindFullscreen(doc,button,status);
 assert.equal(entries,0);
 assert.equal(labels.get('aria-label'),'Enter Full Screen');
 button.dispatchEvent(new Event('click'));
 assert.equal(entries,1);
 assert.equal(labels.get('aria-label'),'Exit Full Screen');
 await Promise.resolve();
 change(null);
 assert.equal(labels.get('aria-label'),'Enter Full Screen');
 button.dispatchEvent(new Event('click'));
 await Promise.resolve();
 button.dispatchEvent(new Event('click'));
 assert.equal(exits,1);
 assert.equal(labels.get('aria-label'),'Enter Full Screen');
 cleanup();
 button.dispatchEvent(new Event('click'));
 assert.equal(entries,2);
});

test('blocked requests recover on the next tap',async()=>{
 const {doc,button,status,labels}=setup();
 let attempts=0;
 doc.documentElement.requestFullscreen=async()=>{
  if(++attempts===1)throw new TypeError('Fullscreen denied');
  doc.fullscreenElement=doc.documentElement;
 };
 doc.exitFullscreen=async()=>{};
 bindFullscreen(doc,button,status);
 button.dispatchEvent(new Event('click'));
 await Promise.resolve();
 assert.match(status.textContent,/unavailable/);
 assert.equal(labels.get('aria-label'),'Enter Full Screen');
 button.dispatchEvent(new Event('click'));
 await Promise.resolve();
 assert.equal(status.textContent,'');
 assert.equal(labels.get('aria-label'),'Exit Full Screen');
});

test('unsupported documents omit the control',()=>{
 const {doc,button,status}=setup();
 doc.fullscreenEnabled=false;
 assert.equal(bindFullscreen(doc,button,status),null);
});
