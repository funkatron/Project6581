// Pages that are not open cost nothing: their scopes wait, and the timing text is written at most
// once per interval. The app writes both many times a second while it plays.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createFakeDocument} from './fixtures/ui2-fake-dom.mjs';
import {createMeterLoop} from '../src/ui2/meter.js';
import {mixDisplay} from '../src/ui2/page-synth.js';
import {atMostEvery} from '../src/audio-timing-panel.js';
import {onChipLevels,publishChipLevels} from '../src/sid-engine-panels-ui.js';

test('a SYNTH scope asks for no repaint while another page is open, and shows the latest level when SYNTH opens',()=>{
 const frames=[];
 const loop=createMeterLoop({raf:fn=>frames.push(fn)});
 let shown=false;
 const scope=mixDisplay(createFakeDocument(),0,loop,()=>shown);
 const lit=()=>scope.element.findAll(node=>node.getAttribute('opacity')==='1').length;
 scope.set({level:0.05,left:0.05,right:0.05});
 scope.set({level:1,left:1,right:1});
 assert.equal(frames.length,0);
 assert.equal(lit(),0);
 shown=true;
 loop.request(scope);
 frames.shift()();
 assert.equal(lit(),32,'both rows of 16 cells');
 scope.set({level:0,left:0,right:0});
 assert.equal(frames.length,1,'an open page repaints as before');
});

test('atMostEvery runs at once, then once per interval however often it is called, and never loses the last call',()=>{
 const timers=[];
 let runs=0;
 const update=atMostEvery(500,()=>{runs++},{setTimer:(fn,ms)=>{assert.equal(ms,500);timers.push(fn)}});
 update();
 assert.equal(runs,1);
 for(let i=0;i<100;i++)update();
 assert.equal(runs,1);
 timers.shift()();
 assert.equal(runs,2,'the calls in between are one run');
 timers.shift()();
 assert.equal(runs,2,'nothing asked: no run');
 assert.equal(timers.length,0,'and no timer left');
 update();
 assert.equal(runs,3);
});

test('chip levels reach every listener until it unsubscribes',()=>{
 const seen=[];
 const off=onChipLevels(levels=>seen.push(levels));
 publishChipLevels([1,0,0,0,0,0]);
 off();
 publishChipLevels([0,0,0,0,0,0]);
 assert.deepEqual(seen,[[1,0,0,0,0,0]]);
});
