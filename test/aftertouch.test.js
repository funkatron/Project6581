import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {shapePressure,normalizeAftertouch,pressureOffset,pressureOffsets,routesMovePitch,AFTERTOUCH_TARGETS,DEFAULT_AFTERTOUCH} from '../src/aftertouch.js';
import {createPressureTracker} from '../src/midi-input.js';
import {validatePresetSettings,FACTORY_PRESETS} from '../src/preset-library.js';

test('pressure shaping, routes and offsets',()=>{
 assert.equal(shapePressure(0.05,0.1),0,'below the threshold');
 assert.equal(shapePressure(1,0.1),1);
 assert.ok(Math.abs(shapePressure(0.55,0.1)-0.5)<1e-9);
 let last=-1;for(let p=0;p<=1;p+=0.05){const v=shapePressure(p,0.2);assert.ok(v>=last);last=v}
 assert.ok(!AFTERTOUCH_TARGETS.includes('volume'),'volume belongs to velocity');
 assert.deepEqual(normalizeAftertouch(undefined),{routes:DEFAULT_AFTERTOUCH.routes.map(r=>({...r}))});
 assert.equal(normalizeAftertouch(undefined).routes[0].target,'vibratoDepth','vibrato by default');
 assert.deepEqual(normalizeAftertouch({routes:[{target:'volume',amount:2},{target:'resonance',amount:-0.3},{target:'cutoff',amount:1}]}).routes,
  [{target:'vibratoDepth',amount:1},{target:'resonance',amount:-0.3}],'volume rejected, amount clamped, two routes kept');
 assert.equal(pressureOffset('cutoff',1,0),0);
 assert.equal(pressureOffset('cutoff',1,1),(10000-50)/2,'full pressure, full amount: half the range (LFO scale)');
 assert.ok(pressureOffset('resonance',-0.5,1)<0,'negative amounts lower the target');
 assert.deepEqual(pressureOffsets([{target:'pulse',amount:0.5},{target:'cutoff',amount:0.5}],1,{only:['pulse']}),{pulse:0.5*(95-5)/2});
 assert.equal(routesMovePitch(DEFAULT_AFTERTOUCH.routes),true);
 assert.equal(routesMovePitch([{target:'cutoff',amount:1},{target:'vibratoDepth',amount:0}]),false);
});

test('pressure tracker: channel and poly pressure, the highest wins; a note-off ends its pressure',()=>{
 const seen=[];
 const t=createPressureTracker({onPressure:p=>seen.push(Math.round(p*127))});
 assert.equal(t.onMessage({kind:'channel-aftertouch',channel:1,value:40}),true);
 t.onMessage({kind:'poly-aftertouch',channel:10,note:40,value:90});
 t.onMessage({kind:'poly-aftertouch',channel:10,note:41,value:60});
 assert.equal(t.onMessage({kind:'note-off',channel:10,note:40,velocity:0}),false);
 t.onMessage({kind:'poly-aftertouch',channel:10,note:41,value:0});
 t.reset();
 assert.deepEqual(seen,[40,90,60,40,0]);
});

test('patches keep two aftertouch routes; older patches get the vibrato default',()=>{
 const base=JSON.parse(JSON.stringify(FACTORY_PRESETS[0].settings));
 delete base.sound.aftertouch;
 assert.equal(validatePresetSettings(base).sound.aftertouch.routes[0].target,'vibratoDepth');
 base.sound.aftertouch={routes:[{target:'cutoff',amount:0.4},{target:'resonance',amount:0.2}]};
 assert.deepEqual(validatePresetSettings(base).sound.aftertouch.routes,[{target:'cutoff',amount:0.4},{target:'resonance',amount:0.2}]);
});

function workletHarness(){
 let Processor;const writes=[];
 const scope=vm.createContext({AudioWorkletProcessor:class{port={postMessage(){}}},
  sampleRate:48000,currentFrame:0,registerProcessor(_name,constructor){Processor=constructor}});
 vm.runInContext(readFileSync(new URL('../src/residfp-worklet.js',import.meta.url),'utf8'),scope);
 const processor=new Processor();
 processor.exports={sid_write:(reg,value)=>writes.push([reg,value]),sid_render:n=>n,
  sid_pcm_ptr:()=>0,sid_reset(){},memory:{buffer:new ArrayBuffer(4096)}};
 const engine={filter:{cutoff:1000,resonance:0,volume:100,mode:'lowpass'},voice:{wave:'square'}};
 const config=routes=>({bpm:120,engines:[engine,engine,engine,engine,engine,engine],lfos:[],aftertouch:{routes}});
 return {processor,writes,send:data=>processor.port.onmessage({data}),render:()=>processor.process([],[[new Float32Array(128)]]),config};
}
const lastWrite=(writes,reg)=>writes.filter(([r])=>r===reg).at(-1)?.[1];

test('worklet: pressure is smoothed over about 15 ms and settles on its target',()=>{
 const h=workletHarness();
 h.send({type:'modulation-config',...h.config([{target:'vibratoDepth',amount:0.5}])});
 h.send({type:'aftertouch',pressure:1,chips:[0,1,2]});
 const blocks15ms=Math.round(0.015*48000/128);
 for(let i=0;i<blocks15ms;i++)h.render();
 assert.ok(h.processor.pressure>0.55&&h.processor.pressure<0.7,'about 63 % after one time constant: '+h.processor.pressure);
 for(let i=0;i<200;i++)h.render();
 assert.equal(h.processor.pressure,1);
 assert.ok(Math.abs(h.processor.pitchLfoOffsets(0).vibratoDepth-25)<1e-9,'amount 0.5 at full pressure = a quarter of the vibrato range');
 assert.equal(h.processor.pitchLfoOffsets(3).vibratoDepth,0,'drum SIDs never');
});

test('worklet: cutoff and resonance routes raise the filter registers with pressure; only the keyboard\'s SIDs',()=>{
 const h=workletHarness();
 h.send({type:'modulation-config',...h.config([{target:'cutoff',amount:0.5},{target:'resonance',amount:1}])});
 h.render();
 const cutoffAt=chip=>(lastWrite(h.writes,chip*0x20+0x16)<<3)|lastWrite(h.writes,chip*0x20+0x15);
 const before=[cutoffAt(0),lastWrite(h.writes,0x17)>>4];
 h.send({type:'aftertouch',pressure:1,chips:[0]});
 for(let i=0;i<300;i++)h.render();
 assert.ok(cutoffAt(0)>before[0],'cutoff opens');
 assert.ok((lastWrite(h.writes,0x17)>>4)>before[1],'resonance rises');
 assert.equal(cutoffAt(1),before[0],'SID 2 is not in the keyboard route');
 h.send({type:'aftertouch',pressure:0,chips:[0]});
 for(let i=0;i<300;i++)h.render();
 assert.equal(cutoffAt(0),before[0],'returns when pressure ends');
});
