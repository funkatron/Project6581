// Drum hits on time (2026-12-11): each drum SID rotates its three voices (drumVoices in
// src/residfp-worklet.js), and with dist/residfp.wasm, the rendered hit timing.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import vm from 'node:vm';
import {measureHitTiming,renderDrumPattern,hitOnsetMs,hitOnTime,TIMING_CASES,EARLIEST_MS,LATEST_MS} from '../scripts/drum-hit-timing.mjs';

const source=readFileSync(new URL('../src/residfp-worklet.js',import.meta.url),'utf8');
function setup(){
 let Processor=null;
 const scope={sampleRate:48000,currentFrame:0,console,globalThis:{},
  AudioWorkletProcessor:class{constructor(){this.port={postMessage:()=>{}}}},
  registerProcessor:(_name,cls)=>{Processor=cls}};
 vm.runInNewContext(source,scope);
 const node=new Processor(),writes=[];
 const engine={sid_write:(register,value)=>writes.push([register,value]),sid_init:()=>1,sid_reset:()=>{},memory:{}};
 return {node,scope,writes,e:node.drumVoices(engine)};
}
// Registers of drum SID `chip` (3–5): voice v's register r is chip·$20 + v·7 + r.
const reg=(chip,voice,offset)=>chip*0x20+voice*7+offset;
/** One hit as the note writer sends it, all on voice 1: frequency, pulse width, AD, SR, control twice. */
function hit(e,chip,{freq=0x459c,ad=0x08,sr=0x02,wave=0x80}={}){
 e.sid_write(reg(chip,0,0),freq&255);e.sid_write(reg(chip,0,1),freq>>8);
 e.sid_write(reg(chip,0,2),0);e.sid_write(reg(chip,0,3),8);
 e.sid_write(reg(chip,0,5),ad);e.sid_write(reg(chip,0,6),sr);
 e.sid_write(reg(chip,0,4),wave);e.sid_write(reg(chip,0,4),wave|1);
}
const noteOff=(e,chip,wave=0x80)=>e.sid_write(reg(chip,0,4),wave);
const gateOns=writes=>writes.filter(([register,value])=>(register&0x1f)%7===4&&(register&0x1f)<21&&value&1).map(([register])=>register);

test('each hit on a drum SID gates the next of its three voices',()=>{
 const {writes,e}=setup();
 for(let i=0;i<4;i++){hit(e,3);noteOff(e,3)}
 assert.deepEqual(gateOns(writes),[reg(3,0,4),reg(3,1,4),reg(3,2,4),reg(3,0,4)]);
 // Each drum SID counts for itself.
 hit(e,5);
 assert.equal(gateOns(writes).at(-1),reg(5,0,4));
});

test('a hit writes the voice\'s frequency and pulse width, then AD, SR and control, to the new voice',()=>{
 const {writes,e}=setup();
 hit(e,4,{freq:0x4e23,ad:0x08,sr:0x02,wave:0x80});
 assert.deepEqual(writes.slice(2),[// after the previous voice's restart
  [reg(4,0,0),0x23],[reg(4,0,1),0x4e],[reg(4,0,2),0],[reg(4,0,3),8],
  [reg(4,0,5),0x00],[reg(4,0,6),0xf2],[reg(4,0,4),0x80],[reg(4,0,4),0x81]]);
});

test('at the gate decay equals attack and sustain is 15; the real AD and SR arrive in the next block',()=>{
 const {node,scope,writes,e}=setup();
 scope.currentFrame=1280;
 hit(e,4,{ad:0x28,sr:0x02});
 const at=offset=>writes.filter(([register])=>register===reg(4,0,offset)).map(([,value])=>value);
 assert.deepEqual([at(5),at(6)],[[0x22],[0xf2]]);
 node.runDrumVoiceDeferred();
 assert.deepEqual([at(5),at(6)],[[0x22],[0xf2]],'not in the block of the hit');
 scope.currentFrame=1408;
 node.runDrumVoiceDeferred();node.runDrumVoiceDeferred();
 assert.deepEqual([at(5),at(6)],[[0x22,0x28],[0xf2,0x02]],'once, one block later');
});

test('nothing is deferred when decay already equals attack and sustain is 15',()=>{
 const {node,scope,writes,e}=setup();
 hit(e,3,{ad:0x00,sr:0xf2,wave:0x90});
 const count=writes.length;
 scope.currentFrame=128;node.runDrumVoiceDeferred();
 assert.equal(writes.length,count);
});

test('AD and SR written between the hit and the next block are the ones sent then',()=>{
 const {node,scope,writes,e}=setup();
 hit(e,4,{ad:0x08,sr:0x02});
 e.sid_write(reg(4,0,5),0x09);e.sid_write(reg(4,0,6),0x03);// an edit while the hit sounds
 assert.equal(writes.filter(([register,value])=>register===reg(4,0,5)&&value===0x09).length,0,'held back: decay must equal attack until the next block');
 scope.currentFrame=128;node.runDrumVoiceDeferred();
 assert.deepEqual(writes.slice(-2),[[reg(4,0,5),0x09],[reg(4,0,6),0x03]]);
});

test('the previous voice is restarted (SR and AD $00) at the next hit, before the new voice is written',()=>{
 const {writes,e}=setup();
 hit(e,5,{ad:0x09,sr:0x08});noteOff(e,5);
 const from=writes.length;
 hit(e,5,{ad:0x04,sr:0x01});
 assert.deepEqual(writes.slice(from,from+2),[[reg(5,0,6),0],[reg(5,0,5),0]]);
 assert.equal(writes[from+2][0],reg(5,1,0),'then the new voice');
});

test('a note-off in the block of its hit sends the real AD and SR first',()=>{
 const {writes,e}=setup();
 hit(e,4,{ad:0x08,sr:0x02});
 const from=writes.length;
 noteOff(e,4);
 assert.deepEqual(writes.slice(from),[[reg(4,0,5),0x08],[reg(4,0,6),0x02],[reg(4,0,4),0x80]]);
});

test('note-off and writes while a hit is held follow the sounding voice; later writes wait for the next hit',()=>{
 const {writes,e}=setup();
 hit(e,3,{wave:0x90});noteOff(e,3,0x90);
 hit(e,3,{wave:0x90});                                     // voice 2 sounds
 let from=writes.length;
 e.sid_write(reg(3,0,0),0x11);e.sid_write(reg(3,0,1),0x22); // a pitch envelope's frequency write
 assert.deepEqual(writes.slice(from),[[reg(3,1,0),0x11],[reg(3,1,1),0x22]]);
 noteOff(e,3,0x90);
 assert.deepEqual(writes.at(-1),[reg(3,1,4),0x90]);
 from=writes.length;
 e.sid_write(reg(3,0,0),0x33);e.sid_write(reg(3,0,4),0x90);  // after the note-off: nothing reaches the tail
 assert.equal(writes.length,from);
 hit(e,3,{freq:0x4433,wave:0x90});
 assert.ok(writes.slice(from).some(([register,value])=>register===reg(3,2,0)&&value===0x33),'the next hit\'s voice gets its frequency');
});

test('filter routing of voice 1 applies to all three voices; other filter registers pass unchanged',()=>{
 const {writes,e}=setup();
 e.sid_write(3*0x20+0x17,0xf1);e.sid_write(3*0x20+0x17,0xf0);e.sid_write(3*0x20+0x17,0x39);
 e.sid_write(3*0x20+0x15,0x07);e.sid_write(3*0x20+0x16,0x97);e.sid_write(3*0x20+0x18,0x4f);
 assert.deepEqual(writes,[[0x77,0xf7],[0x77,0xf0],[0x77,0x3f],[0x75,0x07],[0x76,0x97],[0x78,0x4f]]);
});

test('control without a waveform reaches all three voices; voice 2 and 3 registers from above are dropped',()=>{
 const {writes,e}=setup();
 hit(e,4);noteOff(e,4);
 let from=writes.length;
 e.sid_write(reg(4,0,4),0x00);
 assert.deepEqual(writes.slice(from),[[reg(4,0,4),0],[reg(4,1,4),0],[reg(4,2,4),0]]);
 from=writes.length;
 e.sid_write(reg(4,1,4),0x00);e.sid_write(reg(4,2,0),0x55);e.sid_write(reg(4,2,6),0xf0);
 assert.equal(writes.length,from);
});

test('melodic SIDs pass through unchanged, every register',()=>{
 const {writes,e}=setup();
 const sent=[];
 for(let chip=0;chip<3;chip++)for(let offset=0;offset<=0x18;offset++){e.sid_write(chip*0x20+offset,0x81);sent.push([chip*0x20+offset,0x81])}
 assert.deepEqual(writes,sent);
});

test('an engine init or reset starts over at voice 1 and drops deferred writes',()=>{
 for(const restart of ['sid_init','sid_reset']){
  const {node,scope,writes,e}=setup();
  hit(e,4);
  e[restart](8580,48000);
  const from=writes.length;
  scope.currentFrame=128;node.runDrumVoiceDeferred();
  assert.equal(writes.length,from,restart+': no deferred write after it');
  hit(e,4);
  assert.equal(gateOns(writes).at(-1),reg(4,0,4),restart);
 }
});

test('hits faster than a voice can rest: every hit still gates one voice and releases it',()=>{
 const {node,scope,writes,e}=setup();
 for(let i=0;i<30;i++){scope.currentFrame=i*128;node.runDrumVoiceDeferred();hit(e,3,{wave:0x90});noteOff(e,3,0x90)}
 const control=[0,0,0];
 for(const [register,value] of writes)if(register>>5===3&&(register&0x1f)%7===4&&(register&0x1f)<21)control[((register&0x1f)-4)/7]=value;
 assert.deepEqual(control.map(value=>value&1),[0,0,0],'no gate left open');
 assert.equal(gateOns(writes).length,30);
});

// ── Rendered: the real processor and engine (skipped without the WASM) ──
const wasmPath=new URL('../dist/residfp.wasm',import.meta.url);
const skip=!existsSync(wasmPath)&&'needs dist/residfp.wasm';

for(const {id,rows} of TIMING_CASES){
 test('rendered: hits start on their step: '+id,{skip},async()=>{
  const onsets=await measureHitTiming({wasmBytes:readFileSync(wasmPath),rows});
  // Before the rotation 90 of these 112 hits started 31–35 ms after their step.
  for(const [i,onset] of onsets.entries())
   assert.ok(hitOnTime(onset),id+' hit '+(i+1)+': '+(onset===null?'no onset':onset.toFixed(1)+' ms')+' (allowed '+EARLIEST_MS+'…'+LATEST_MS+')');
 });
}

/**
 * The least a hit may span, peak to peak, on the recording's 16-bit scale: 300 before the level
 * retune, less its 18.5 dB (agents/level-retune-plan.md, L2). The closed hat is the quietest, near 133.
 */
const HIT_SOUNDS_SPAN=36;
test('rendered: a hit sounds the same whichever voice plays it',{skip},async()=>{
 // Three hits, 2 s apart (one per voice of the SID). Peak-to-peak of the first 100 ms.
 for(const lane of ['kick','sn','ch','oh']){
  const {pcm,frameOfStep,sampleRate}=await renderDrumPattern({wasmBytes:readFileSync(wasmPath),rows:{[lane]:[1,9]},bpm:60,bars:2,tailMs:1500});
  const peaks=[0,8,16].map(step=>{
   const from=frameOfStep(step)+Math.round((hitOnsetMs(pcm,frameOfStep(step),sampleRate)??0)*sampleRate/1000);
   let low=Infinity,high=-Infinity;
   for(let i=from;i<from+sampleRate/10;i++){low=Math.min(low,pcm[i]);high=Math.max(high,pcm[i])}
   return high-low;
  });
  const most=Math.max(...peaks),least=Math.min(...peaks);
  assert.ok(least>HIT_SOUNDS_SPAN,lane+' sounds ('+peaks.join(', ')+')');
  // Noise hits differ a little from hit to hit (the noise itself); a late or held hit differed by 25–70 %.
  assert.ok((most-least)/most<0.15,lane+': the three hits are alike ('+peaks.join(', ')+')');
 }
});
