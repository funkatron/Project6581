import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {RECORD_LIMIT_SECONDS,createRecordButtonFace,recordTimeLeft} from '../src/recording-limit.js';

test('time left counts down from the limit and never goes under zero',()=>{
 assert.equal(recordTimeLeft(0),'10:00');
 assert.equal(recordTimeLeft(1000),'9:59');
 assert.equal(recordTimeLeft(541_000),'0:59');
 assert.equal(recordTimeLeft(RECORD_LIMIT_SECONDS*1000),'0:00');
 assert.equal(recordTimeLeft(RECORD_LIMIT_SECONDS*1000+5000),'0:00');
});

const sampleRate=8000;
/** The WAV tap in a scope of its own: `sent` is what it posts, `recorded()` the samples so far. */
function wavTap(){
 const sent=[];let Tap=null;
 vm.runInNewContext(readFileSync(new URL('../src/fx-tap-worklet.js',import.meta.url),'utf8'),{
  sampleRate,AudioWorkletProcessor:class{port={postMessage:m=>sent.push(m)}},registerProcessor:(_n,c)=>{Tap=c}});
 return {tap:new Tap(),sent,recorded:()=>sent.filter(m=>m.type==='record-chunk').flatMap(m=>Array.from(m.samples))};
}
for(const [name,channels] of [['mono',undefined],['stereo',2]])test('the '+name+' WAV tap records exactly the seconds it is asked for, then says it hit the limit',()=>{
 const seconds=2,{tap,sent,recorded}=wavTap(),block=[[new Float32Array(128),new Float32Array(128)]];
 tap.port.onmessage({data:{type:'record-start',maxSeconds:seconds,channels}});
 for(let i=0;i<sampleRate*seconds/128+10;i++)tap.process(block);
 assert.equal(recorded().length,sampleRate*seconds*(channels??1));
 assert.equal(sent.filter(m=>m.type==='record-limit').length,1);
});

test('the stereo WAV tap writes left then right, also when a block straddles two chunks',()=>{
 const {tap,sent,recorded}=wavTap(),frames=100,blocks=50;
 tap.port.onmessage({data:{type:'record-start',maxSeconds:600,channels:2}});
 for(let i=0;i<blocks;i++)tap.process([[new Float32Array(frames).fill(0.5),new Float32Array(frames).fill(-0.25)]]);
 tap.port.onmessage({data:{type:'record-stop'}});
 const samples=recorded();
 assert.equal(samples.length,frames*blocks*2);
 assert.ok(sent.filter(m=>m.type==='record-chunk').length>1,'more than one chunk');
 assert.ok(samples.every((sample,i)=>sample===(i%2?-8192:16384)),'left 16384, right -8192');
});

test('the stereo WAV tap writes a mono input to both sides',()=>{
 const {tap,recorded}=wavTap();
 tap.port.onmessage({data:{type:'record-start',maxSeconds:600,channels:2}});
 tap.process([[new Float32Array(3).fill(0.5)]]);
 tap.port.onmessage({data:{type:'record-stop'}});
 assert.deepEqual(recorded(),Array(6).fill(16384));
});

test('the Rec button gets its own dot and label back after every recording',()=>{
 const button={childNodes:['dot','label'],replaceChildren(...nodes){this.childNodes=nodes}};
 const face=createRecordButtonFace(button);
 for(let recording=0;recording<2;recording++){
  face.show('■ 10:00');face.show('■ 9:59');
  assert.deepEqual(button.childNodes,['■ 9:59']);
  face.rest();
  assert.deepEqual(button.childNodes,['dot','label']);
 }
 face.rest();
 assert.deepEqual(button.childNodes,['dot','label'],'also when nothing was shown');
});
