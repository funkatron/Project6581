import test from 'node:test';
import assert from 'node:assert/strict';
import {arpsPageClockReason,drumsPageClockReason} from '../src/worklet-clock.js';
import sequencer from '../src/sequencer-worklet-modules.js';

const report=(version,ok=true)=>({available:true,version,selfTest:{ok}});

test('the shipped sequencer modules run the drums and the arps on the audio clock',()=>{
 const support=report(sequencer.version,sequencer.selfTest().ok);
 assert.equal(drumsPageClockReason(support),null);
 assert.equal(arpsPageClockReason(support),null);
});

test('the page plays, with a reason, when the modules cannot',()=>{
 for(const reasonFor of [drumsPageClockReason,arpsPageClockReason]){
  assert.equal(reasonFor(null),'starting');
  assert.equal(reasonFor({available:false,selfTest:null,loadError:'blocked'}),'not-loaded');
  assert.equal(reasonFor(report(sequencer.version,false)),'self-test');
  assert.equal(reasonFor(report(5)),'old-version');
 }
 // Modules from before Root Arp alone could play the drums, but not every arp.
 assert.equal(drumsPageClockReason(report(10)),null);
 assert.equal(arpsPageClockReason(report(10)),'old-version');
});
