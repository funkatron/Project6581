// Drum clicks (2026-12-11): drum SID volume as output level, filter registers written ahead
// of the first hit, the output guard, and (with dist/residfp.wasm) the rendered result.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import vm from 'node:vm';
import sequencerApi from '../src/sequencer-worklet-modules.js';
import {drumBusPrimeCommands} from '../src/drum-player.js';
import {volumeLevel,volumeRegisters} from '../src/sid-filter-ui.js';
import {createNoteWriter} from '../src/note-writes.js';
import {outputGuard,outputGuardCurve,OUTPUT_GUARD_KNEE,OUTPUT_GUARD_RANGE} from '../src/master-fx.js';
import {loadWorklet,pageMirrorMessages} from '../scripts/drum-sequence-node-render.mjs';

const source=readFileSync(new URL('../src/residfp-worklet.js',import.meta.url),'utf8');
function loadProcessor(extra={}){
 let Processor=null;
 const scope={sampleRate:48000,currentFrame:0,console,...extra,
  AudioWorkletProcessor:class{constructor(){this.port={postMessage:()=>{}}}},
  registerProcessor:(_name,cls)=>{Processor=cls},globalThis:extra.project6581Sequencer?{project6581Sequencer:extra.project6581Sequencer}:{}};
 vm.runInNewContext(source,scope);
 return {node:new Processor(),scope};
}
function fakeEngine({level=true}={}){
 const writes=[],levels=[];
 const engine={sid_write:(r,v)=>writes.push([r,v]),sid_init:()=>1,sid_reset:()=>{},memory:{}};
 if(level)engine.sid_set_chip_level=(chip,permille)=>levels.push([chip,permille]);
 return {writes,levels,engine};
}
const D418=chip=>chip*0x20+0x18;

test('drum SIDs: the $D418 volume nibble becomes output level; the chip always gets volume 15',()=>{
 const {node}=loadProcessor();const {writes,levels,engine}=fakeEngine();
 const e=node.drumVolume(engine);
 e.sid_write(D418(4),0x28);                       // snare: band-pass, volume 8
 assert.deepEqual(writes,[[D418(4),0x2f]],'mode bits kept, volume 15');
 assert.deepEqual(levels,[[4,533]],'8/15 as level');
 e.sid_set_chip_level(4,500);                     // a hit at half velocity
 assert.deepEqual(levels.at(-1),[4,267],'velocity × volume');
 e.sid_write(D418(4),0x2f);
 assert.deepEqual(levels.at(-1),[4,500],'volume 15: the velocity alone');
 const count=levels.length;
 e.sid_write(D418(4),0x4f);
 assert.equal(levels.length,count,'same nibble: no level call');
 e.sid_write(D418(5),0x40);
 assert.deepEqual([writes.at(-1),levels.at(-1)],[[D418(5),0x4f],[5,0]],'volume 0 is level 0');
});

test('drum SID fine volume: register $19 places the level between nibble steps, never reaching a chip',()=>{
 assert.deepEqual(volumeRegisters(50),{volume:8,volumeFine:Math.round(128-0.5*255)});
 assert.deepEqual(volumeRegisters(100),{volume:15,volumeFine:128});
 for(const pct of [0,2,30,45.6,50.1,72.3,99.9])assert.ok(Math.abs(volumeLevel(...Object.values(volumeRegisters(pct)))*100-pct)<0.03,pct+' %');
 const {node}=loadProcessor();const {writes,levels,engine}=fakeEngine();
 const e=node.drumVolume(engine);
 const {volume,volumeFine}=volumeRegisters(45.6);
 e.sid_write(4*0x20+0x19,volumeFine);e.sid_write(D418(4),0x10|volume);
 assert.deepEqual(writes,[[D418(4),0x1f]],'$19 is taken, not written');
 assert.equal(levels.at(-1)[1],456,'45.6 % as level');
 e.sid_write(4*0x20+0x19,128);
 assert.deepEqual(levels.at(-1),[4,Math.round(volume/15*1000)],'a fine change alone applies at once');
 e.sid_init(8580,48000);
 e.sid_write(D418(4),0x18);
 assert.deepEqual(levels.at(-1),[4,533],'an init forgets the fine byte');
 // The melodic SIDs drop $19 (scaleVolume), and the note writer puts it before $18.
 const melodic=fakeEngine();
 node.scaleVolume(melodic.engine).sid_write(0x19,77);
 assert.deepEqual(melodic.writes,[]);
 const regs=createNoteWriter().setFilter({cutoff:100,resonance:2,routing:1,mode:'lowpass',volume:7,volumeFine:40},4,{force:true});
 assert.deepEqual(regs.map(c=>c.register),[0x95,0x96,0x97,0x99,0x98]);
});

test('drum SID volume: melodic SIDs, other registers and an engine without output level pass through',()=>{
 const {node}=loadProcessor();const {writes,levels,engine}=fakeEngine();
 const e=node.drumVolume(engine);
 e.sid_write(D418(0),0x13);e.sid_write(4*0x20+0x17,0xe1);e.sid_set_chip_level(1,400);
 assert.deepEqual(writes,[[D418(0),0x13],[4*0x20+0x17,0xe1]]);
 assert.deepEqual(levels,[[1,400]]);
 const old=fakeEngine({level:false});
 const plain=node.drumVolume(old.engine);
 plain.sid_write(D418(4),0x28);
 assert.deepEqual(old.writes,[[D418(4),0x28]],'older WASM: the volume register as before');
});

test('drum SID volume starts over after an engine init',()=>{
 const {node}=loadProcessor();const {levels,engine}=fakeEngine();
 const e=node.drumVolume(engine);
 e.sid_write(D418(3),0x13);e.sid_set_chip_level(3,500);
 e.sid_init(8580,48000);
 e.sid_set_chip_level(3,1000);
 assert.deepEqual(levels.at(-1),[3,1000],'no stale volume factor');
});

test('the bus filter registers a hit would write, for priming',()=>{
 const commands=drumBusPrimeCommands({cutoff:1273,resonance:93,volume:73,mode:'bandpass'},4);
 assert.deepEqual(commands.map(c=>c.type),['write','write','write','write','write']);
 assert.deepEqual(commands.map(c=>c.register),[0x95,0x96,0x97,0x99,0x98],'the fine volume ($19) before $18');
 assert.equal(commands[2].value&15,1,'voice 1 through the filter');
 assert.ok(Math.abs(volumeLevel(commands[4].value,commands[3].value)-0.73)<1e-4,'73 %, not the nearest nibble');
 assert.equal(commands[4].value&0xf0,0x20,'band-pass');
 assert.throws(()=>drumBusPrimeCommands(null,4),TypeError);
});

function primed(){
 const {node,scope}=loadProcessor({project6581Sequencer:sequencerApi});
 const {writes,levels,engine}=fakeEngine();
 node.exports=engine;
 const {messages}=pageMirrorMessages({sequence:{},bpm:120});
 for(const message of messages)node.applySequencerMirror({type:'sequencer-mirror',...message});
 return {node,scope,writes,levels};
}

test('each drum SID is primed once: muted, filter written, unmuted after the DC step has settled',()=>{
 const {node,scope,writes,levels}=primed();
 assert.deepEqual(levels,[[3,0],[4,0],[5,0]],'muted first');
 assert.deepEqual(writes,[],'nothing written yet');
 scope.currentFrame=959;node.runDrumPrimes();assert.deepEqual(writes,[]);
 scope.currentFrame=960;node.runDrumPrimes();                           // 20 ms
 assert.deepEqual(writes.map(([r])=>r),[0x75,0x76,0x77,0x79,0x78,0x95,0x96,0x97,0x99,0x98,0xb5,0xb6,0xb7,0xb9,0xb8]);
 scope.currentFrame=31199;node.runDrumPrimes();assert.equal(levels.length,3,'still muted');
 scope.currentFrame=31200;node.runDrumPrimes();                         // 650 ms
 assert.deepEqual(levels.slice(3),[[3,1000],[4,1000],[5,1000]]);
 // Not again for a later bus edit.
 const count=writes.length;
 node.applySequencerMirror({type:'sequencer-mirror',part:'drum-bus',revision:99,value:{bus:1,filter:{cutoff:900,resonance:10,volume:60,mode:'lowpass'},enabled:true}});
 scope.currentFrame=96000;node.runDrumPrimes();
 assert.equal(writes.length,count);
 assert.equal(levels.length,6);
});

test('a hit during priming takes the level over: no unmute after it, and its own writes stand',()=>{
 const {node,scope,writes,levels}=primed();
 scope.currentFrame=480;                                                  // 10 ms: before the prime writes
 node.applyDrumCommands([{type:'chip-level',chip:4,level:0.5}]);
 assert.deepEqual(levels.at(-1),[4,500]);
 scope.currentFrame=48000;node.runDrumPrimes();
 assert.deepEqual(writes.map(([r])=>r>>5),[3,3,3,3,3,5,5,5,5,5],'SID 5 is left to the hit');
 assert.deepEqual(levels.slice(4),[[3,1000],[5,1000]],'SID 5 keeps the hit level');
 // The page path's hit (set-chip-level message) does the same.
 const again=primed();
 again.node.port.onmessage({data:{type:'set-chip-level',chip:3,level:1}});
 again.scope.currentFrame=48000;again.node.runDrumPrimes();
 assert.deepEqual(again.levels.filter(([chip])=>chip===3),[[3,0],[3,1000]]);
});

test('output guard: unchanged below −1 dBFS, a smooth knee above, never reaching full scale',()=>{
 assert.equal(outputGuard(0.5),0.5);
 assert.equal(outputGuard(-OUTPUT_GUARD_KNEE),-OUTPUT_GUARD_KNEE);
 let last=outputGuard(OUTPUT_GUARD_KNEE);
 for(let x=OUTPUT_GUARD_KNEE;x<=OUTPUT_GUARD_RANGE;x+=0.01){
  const y=outputGuard(x);
  assert.ok(y>=last&&y<1,'rising and below 1 at '+x);
  last=y;
 }
 assert.ok(Math.abs(outputGuard(1.5)-0.983)<0.002,'a kick at 1.5× full scale peaks at 0.98');
 assert.equal(outputGuard(-1.5),-outputGuard(1.5));
 // Slope 1 at the knee: no corner.
 const h=1e-4;
 assert.ok(Math.abs((outputGuard(OUTPUT_GUARD_KNEE+h)-OUTPUT_GUARD_KNEE)/h-1)<0.01);
});

test('output guard curve: the straight part is exact under linear interpolation',()=>{
 const curve=outputGuardCurve(),half=(curve.length-1)/2,step=OUTPUT_GUARD_RANGE/half;
 assert.equal(curve.length,8193);
 assert.equal(curve[half],0);
 // What a WaveShaper returns for input x/range: linear interpolation between table points.
 const shaped=x=>{const at=x/step+half,i=Math.floor(at),t=at-i;return curve[i]*(1-t)+curve[Math.min(curve.length-1,i+1)]*t};
 for(const x of [0.001,0.1234,0.5,0.8,-0.7,0.889])assert.ok(Math.abs(shaped(x)-x)<1e-6,'identity at '+x);
 assert.ok(Math.abs(shaped(1.5)-outputGuard(1.5))<0.002);
 assert.ok(curve.at(-1)<1&&curve[0]>-1);
 assert.equal(curve.at(-1),-curve[0]);
});

// ── Rendered: the real processor and engine (skipped without the WASM) ──
const wasmPath=new URL('../dist/residfp.wasm',import.meta.url);
async function render(rows,{settleMs=1500,tailMs=700,levels=null}={}){
 const SR=48000,B=128,bpm=120;
 const row=lane=>Array.from({length:16},(_,i)=>(rows[lane]??[]).includes(i+1));
 const sequence={enabled:true,rate:4,sync:true,localBpm:bpm,steps:16,grid:[row('kick'),row('sn'),row('ch'),row('oh')]};
 const {node,scope,sent,post}=loadWorklet({sampleRate:SR});
 post({type:'load',bytes:readFileSync(wasmPath),model:6581});
 for(let i=0;i<400&&!node.exports;i++)await new Promise(resolve=>setTimeout(resolve,5));
 assert.ok(node.exports,'engine loaded');
 post({type:'release-silence',enabled:true});
 const {messages,engines}=pageMirrorMessages({sequence,bpm});
 for(let chip=0;chip<engines.length;chip++){
  post({type:'set-chip-model',chip,model:engines[chip].model});
  post({type:'set-pan',chip,pan:0});
  post({type:'set-chip-gain',chip,gainDb:chip>=3?24:0});
 }
 for(const message of messages){
  const lane=message.part==='drum-lane'?message.value.lane:null;
  post({type:'sequencer-mirror',...(lane&&levels?.[lane]!==undefined?{...message,value:{...message.value,level:levels[lane]}}:message)});
 }
 const lead=Math.round(settleMs*SR/1000/B)*B,stepFrames=60/bpm/4*SR;
 const total=lead+Math.ceil(stepFrames*16+tailMs*SR/1000);
 const outputs=[0,1,2].map(()=>[new Float32Array(B),new Float32Array(B)]);
 const chunks=[];
 const collect=()=>{for(const m of sent.splice(0))if(m?.type==='record-chunk')chunks.push(new Int16Array(m.samples))};
 post({type:'record-start',maxSeconds:600});
 post({type:'sequencer-shadow',source:'drum',action:'run',play:true,run:1,step:0,firstAt:lead/SR});
 for(let frame=0;frame<total;frame+=B){scope.currentFrame=frame;node.process([],outputs);collect()}
 post({type:'record-stop'});collect();
 const pcm=new Int16Array(chunks.reduce((sum,chunk)=>sum+chunk.length,0));
 let offset=0;for(const chunk of chunks){pcm.set(chunk,offset);offset+=chunk.length}
 return {pcm,at:step=>Math.round(lead+(step-1)*stepFrames)};
}
// Peak-to-peak per 5 ms window from `from` (frames) for `ms`.
function windows(pcm,from,ms){
 const out=[];
 for(let i=from;i+240<=from+ms*48&&i+240<=pcm.length;i+=240){
  let low=Infinity,high=-Infinity;
  for(let j=i;j<i+240;j++){low=Math.min(low,pcm[j]);high=Math.max(high,pcm[j])}
  out.push(high-low);
 }
 return out;
}
const skip=!existsSync(wasmPath)&&'needs dist/residfp.wasm';

for(const [lane,name] of [['ch','closed hat'],['oh','open hat'],['sn','snare']]){
 test(`rendered: a ${name} fades out; it is not cut off`,{skip},async()=>{
  const {pcm,at}=await render({[lane]:[1]});
  const range=windows(pcm,at(1),900),peak=Math.max(...range);
  assert.ok(peak>300,'the hit sounds (peak-to-peak '+peak+')');
  // An abrupt cut: a 5 ms window with sound, the next one silent.
  let worst=0;
  for(let i=1;i<range.length;i++)if(range[i]<=peak*0.02)worst=Math.max(worst,range[i-1]);
  assert.ok(worst<peak*0.12,'largest drop into silence '+worst+' of peak '+peak);
 });
}

test('rendered: no DC step under the first hit of each drum SID after start',{skip},async()=>{
 for(const lane of ['kick','sn','ch']){
  const {pcm,at}=await render({[lane]:[5]});
  // Steady before the hit: the step that the first filter write makes has been and gone.
  const mean=(from,count)=>{let sum=0;for(let i=from;i<from+count;i++)sum+=pcm[i];return sum/count};
  const drift=Math.abs(mean(at(5)-336,96)-mean(at(5)-2400,96));// ends 5 ms early: a hit lands up to one block ahead
  assert.ok(drift<40,lane+': steady before the hit (moved '+drift.toFixed(0)+' in 50 ms)');
  if(lane==='kick')continue;
  // Was a step of 1,800 (snare) and 2,800 (hat) of 32,768, decaying over 400 ms.
  // Averaged over 10 ms, so the hit's own noise cancels out and a step would remain.
  const step=Math.abs(mean(at(5)+48,480)-mean(at(5)-576,480));
  assert.ok(step<300,lane+': no step at the hit ('+step.toFixed(0)+')');
 }
});

test('rendered: hats of different level on one SID alternate without a DC step',{skip},async()=>{
 const {pcm,at}=await render({ch:[1,9],oh:[5,13]},{levels:{ch:20,oh:80}});
 // 2 ms after the open hat's step, before its noise starts (the SID's envelope delay): the
 // level change alone. With the level in $D418 this moved the output by about 2,000.
 const mean=(from,count)=>{let sum=0;for(let i=from;i<from+count;i++)sum+=pcm[i];return sum/count};
 for(const step of [5,9,13]){
  const moved=Math.abs(mean(at(step)+96,96)-mean(at(step)-192,96));
  assert.ok(moved<150,'step '+step+': level moved by '+moved.toFixed(0));
 }
});

// Idle drum SIDs (2026-12-14): the 8580 filter's residue, boosted 24 dB, was a steady whine.
test('drum SIDs: output level 0 while no hit sounds, open from gate on until the release ends',()=>{
 const {node,scope}=loadProcessor();const {writes,levels,engine}=fakeEngine();
 const e=node.drumIdleGate(engine);
 assert.deepEqual(levels,[[3,0],[4,0],[5,0]],'closed from the start');
 levels.length=0;
 e.sid_set_chip_level(4,600);
 assert.deepEqual(levels,[],'a level while closed is kept, not applied');
 e.sid_write(4*0x20+6,0x02);                       // SR: release 48 ms
 e.sid_write(4*0x20+4,0x41);                       // gate on
 assert.deepEqual(levels,[[4,600]],'gate on opens at the kept level');
 assert.deepEqual(writes.at(-1),[4*0x20+4,0x41],'writes pass through');
 scope.currentFrame=48000;e.sid_write(4*0x20+4,0x40);// gate off
 node.runDrumIdleGate();
 assert.deepEqual(levels.length,1,'open during the release');
 scope.currentFrame=48000+Math.ceil((48*1.25+70)*48);
 node.runDrumIdleGate();
 assert.deepEqual(levels.at(-1),[4,0],'closed once the release has run out');
 e.sid_write(0*0x20+4,0x41);e.sid_set_chip_level(1,300);
 assert.deepEqual(levels.at(-1),[1,300],'melodic SIDs pass through');
});

test('drum idle gate: a held hit stays open; init closes again; no output level, no gate',()=>{
 const {node,scope}=loadProcessor();const {levels,engine}=fakeEngine();
 const e=node.drumIdleGate(engine);
 e.sid_write(5*0x20+4,0x81);
 scope.currentFrame=10*48000;node.runDrumIdleGate();
 assert.deepEqual(levels.at(-1),[5,1000],'gate held: open');
 e.sid_init(8580,48000);
 assert.deepEqual(levels.slice(-3),[[3,0],[4,0],[5,0]],'init closes every drum SID');
 const old=fakeEngine({level:false});
 assert.equal(node.drumIdleGate(old.engine),old.engine,'older WASM: unchanged');
 assert.equal(node.runDrumIdleGate,null);
});
