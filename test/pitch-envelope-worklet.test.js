import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

function harness(){
 let Processor;const writes=[];
 const scope=vm.createContext({AudioWorkletProcessor:class{port={postMessage(){}}},
  sampleRate:48000,currentFrame:0,registerProcessor(_name,constructor){Processor=constructor}});
 vm.runInContext(readFileSync(new URL('../src/residfp-worklet.js',import.meta.url),'utf8'),scope);
 const processor=new Processor();
 processor.exports={sid_write:(reg,value)=>writes.push([reg,value]),sid_render:n=>n,
  sid_pcm_ptr:()=>0,sid_reset(){},memory:{buffer:new ArrayBuffer(4096)}};
 return {processor,writes,send:data=>processor.port.onmessage({data}),render:frame=>{
  scope.currentFrame=frame;
  processor.process([],[ [new Float32Array(128)] ]);
 }};
}
const sweep={type:'pitch-envelope-start',register:0,baseFrequency:1000,
 points:[{ms:0,semitones:12},{ms:100,semitones:0}],interpolation:'linear',end:'hold'};

test('worklet pitch envelope uses audio frame time and avoids duplicate register writes',()=>{
 const h=harness();h.send(sweep);
 h.render(0);assert.deepEqual(h.writes,[[0,208],[1,7]]); // 2000 = 0x07d0
 h.render(0);assert.equal(h.writes.length,2);
 h.render(2400);assert.equal(h.writes.length,4);
 assert.deepEqual(h.writes.slice(-2),[[0,134],[1,5]]); // round(1000*sqrt(2)) = 1414
 h.render(4800);assert.deepEqual(h.writes.slice(-2),[[0,232],[1,3]]);
});

test('disabled protocol leaves existing writes alone and reset cancels sweep',()=>{
 const h=harness();h.send({type:'pitch-envelope-start',...sweep,points:[{ms:1,semitones:12}]});
 h.send({type:'writes',writes:[[0,123],[1,4]]});h.render(0);
 assert.deepEqual(h.writes,[[0,123],[1,4]]);
 h.send(sweep);h.render(128);const before=h.writes.length;
 h.send({type:'reset'});h.render(256);assert.equal(h.writes.length,before);
});

test('stopping a voice cancels future pitch updates',()=>{
 const h=harness();h.send(sweep);h.render(0);
 h.send({type:'pitch-envelope-stop',register:0});h.render(2400);
 assert.equal(h.writes.length,2);
});

test('retuning changes base pitch without restarting the audio-frame envelope',()=>{
 const h=harness();h.send(sweep);h.render(0);
 h.send({type:'pitch-envelope-retune',register:0,baseFrequency:2000});
 h.render(2400);
 assert.deepEqual(h.writes.slice(-2),[[0,12],[1,11]]); // 2828 at 50 ms, not 4000 at a restarted 0 ms
 h.render(4800);assert.deepEqual(h.writes.slice(-2),[[0,208],[1,7]]);
});

test('malformed worklet envelope points cannot replace active modulation',()=>{
 const h=harness();h.send(sweep);h.render(0);
 h.send({...sweep,points:[[0,12]]});
 h.render(2400);
 assert.deepEqual(h.writes.slice(-2),[[0,134],[1,5]]);
});

test('audio-clock filter stomp skips drum chip filter registers',()=>{
 const h=harness();
 h.send({
  type:'modulation-config',
  bpm:120,
  engines:Array.from({length:4},(_chip,i)=>({
   filter:{volume:80,cutoff:8000,resonance:20,mode:i===3?'highpass':'lowpass'},
   voice:{wave:'square'},
  })),
  lfos:[],
 });
 h.render(0);
 const drumFilterRegs=new Set([0x75,0x76,0x77,0x78]);
 const drumWrites=h.writes.filter(([reg])=>drumFilterRegs.has(reg));
 assert.equal(drumWrites.length,0);
 const melodic=h.writes.filter(([reg])=>reg>=0x15&&reg<=0x18);
 assert.ok(melodic.length>0);
});

const flat={type:'pitch-envelope-start',register:0,baseFrequency:10000,
 points:[{ms:0,semitones:0}],interpolation:'linear',end:'hold'};
const freqOf=writes=>writes.at(-2)[1]|(writes.at(-1)[1]<<8);

test('worklet vibrato waits for its delay, then rises as a triangle',()=>{
 const h=harness();
 h.send({...flat,vibrato:{depth:100,rate:12,sync:false,division:16,delay:10}});
 h.render(0);assert.equal(freqOf(h.writes),10000);
 h.render(240);assert.equal(freqOf(h.writes),10000); // 5 ms: still inside the delay
 let peak=0;
 for(let frame=640;frame<=640+4000;frame+=128){h.render(frame);peak=Math.max(peak,freqOf(h.writes))}
 // ±100 cents peaks near one semitone up (10595).
 assert.ok(peak>10500&&peak<=10595,String(peak));
});

test('a pitch-offset LFO moves a melodic voice; drum chips ignore it',()=>{
 const h=harness();
 h.send({type:'modulation-config',bpm:120,engines:[],lfos:[{enabled:true,depth:0.5,wave:'square',rate:0.001,target:'pitchOffset',engines:'all'}]});
 h.send({...flat,vibrato:{depth:0,rate:6,sync:false,division:16,delay:0}});
 h.render(0);
 // Square at phase 0 is +1: +12 semitones at half depth of ±24.
 assert.equal(freqOf(h.writes),20000);
 const d=harness();
 d.send({type:'modulation-config',bpm:120,engines:[],lfos:[{enabled:true,depth:0.5,wave:'square',rate:0.001,target:'pitchOffset',engines:'all'}]});
 d.send({...flat,register:3*0x20});
 d.render(0);
 assert.equal(d.writes.at(-2)[1]|(d.writes.at(-1)[1]<<8),10000);
});

test('worklet glide falls from the start offset to the target, and a legato retune continues from the current pitch',()=>{
 const h=harness();
 h.send({...flat,glide:{semitones:12,ms:100}});
 h.render(0);assert.equal(freqOf(h.writes),20000);
 h.render(2400);assert.equal(freqOf(h.writes),14142); // 50 ms: 6 semitones above
 h.render(4800);assert.equal(freqOf(h.writes),10000);
 const r=harness();
 r.send({...flat,glide:{semitones:12,ms:100}});
 r.render(0);r.render(2400); // halfway: 14142
 r.send({type:'pitch-envelope-retune',register:0,baseFrequency:5000,glide:{ms:100}});
 r.render(2400+128);
 const f=freqOf(r.writes);
 assert.ok(f>13500&&f<14200,String(f)); // no jump to 5000
});

test('Step Hz vibrato holds each value for a 50 Hz frame and swings a fixed register step',()=>{
 const run=baseFrequency=>{
  const h=harness();
  h.send({...flat,baseFrequency,vibrato:{depth:100,rate:6.25,sync:false,division:16,delay:0,stepHz:true}});
  const seen=new Set();let max=0;
  for(let frame=0;frame<48000*0.16;frame+=128){h.render(frame);const f=freqOf(h.writes);seen.add(f);max=Math.max(max,f)}
  return {steps:seen.size,swing:max-baseFrequency};
 };
 const low=run(2000),high=run(8000);
 assert.ok(low.steps<=10,String(low.steps)); // about 8 frame values in 160 ms, not one per block
 assert.ok(Math.abs(low.swing-high.swing)<=2,JSON.stringify([low,high])); // same register step
});

test('the MIDI mod wheel adds vibrato depth on its chips only, even to a note started at depth 0',()=>{
 const peakOf=(h,register)=>{
  let peak=0;
  for(let frame=0;frame<=8000;frame+=128){
   h.render(frame);
   const own=h.writes.filter(([reg])=>reg===register||reg===register+1);
   if(own.length>=2)peak=Math.max(peak,own.at(-2)[1]|(own.at(-1)[1]<<8));
  }
  return peak;
 };
 const noVibrato={depth:0,rate:12,sync:false,division:16,delay:0};
 const wheel=harness();
 wheel.send({type:'mod-wheel',depth:100,chips:[0]});
 wheel.send({...flat,vibrato:noVibrato});
 const peak=peakOf(wheel,0);
 assert.ok(peak>10500&&peak<=10595,'±100 cents on SID 1: '+peak);
 const other=harness();
 other.send({type:'mod-wheel',depth:100,chips:[1]});
 other.send({...flat,vibrato:noVibrato});
 assert.equal(peakOf(other,0),10000,'SID 1 is not on the wheel');
 const drum=harness();
 drum.send({type:'mod-wheel',depth:100,chips:[0,1,2,3]});
 assert.deepEqual(drum.processor.modWheel.chips,[0,1,2],'drum chips never take the wheel');
 const off=harness();
 off.send({type:'mod-wheel',depth:100,chips:[0]});off.send({type:'mod-wheel',depth:0,chips:[0]});
 off.send({...flat,vibrato:noVibrato});
 assert.equal(peakOf(off,0),10000,'wheel back at zero');
});
