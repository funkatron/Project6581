import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {RECORD_LIMIT_SECONDS,recordTimeLeft} from '../src/recording-limit.js';

test('time left counts down from the limit and never goes under zero',()=>{
 assert.equal(recordTimeLeft(0),'10:00');
 assert.equal(recordTimeLeft(1000),'9:59');
 assert.equal(recordTimeLeft(541_000),'0:59');
 assert.equal(recordTimeLeft(RECORD_LIMIT_SECONDS*1000),'0:00');
 assert.equal(recordTimeLeft(RECORD_LIMIT_SECONDS*1000+5000),'0:00');
});

test('the WAV tap records exactly the seconds it is asked for, then says it hit the limit',()=>{
 const sent=[];let Tap=null;
 const sampleRate=8000,seconds=2;
 vm.runInNewContext(readFileSync(new URL('../src/fx-tap-worklet.js',import.meta.url),'utf8'),{
  sampleRate,AudioWorkletProcessor:class{port={postMessage:m=>sent.push(m)}},registerProcessor:(_n,c)=>{Tap=c}});
 const tap=new Tap(),block=[[new Float32Array(128),new Float32Array(128)]];
 tap.port.onmessage({data:{type:'record-start',maxSeconds:seconds}});
 for(let i=0;i<sampleRate*seconds/128+10;i++)tap.process(block);
 assert.equal(sent.filter(m=>m.type==='record-chunk').reduce((n,m)=>n+m.samples.length,0),sampleRate*seconds);
 assert.equal(sent.filter(m=>m.type==='record-limit').length,1);
});
