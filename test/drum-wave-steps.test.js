import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {defaultWaveSteps,normalizeWaveSteps,waveStepsCommand,waveStepsMilliseconds} from '../src/drum-wave-steps.js';
import {drumReleaseMilliseconds} from '../src/drum-lane-trigger.js';
import {createDrumPlayer} from '../src/drum-player.js';
import {defaultDrumKit,validateDrumKit} from '../src/drum-step-sequencer.js';
import {UnisonSidController} from '../src/unison-sid-controller.js';

const on=(extra={})=>({...defaultWaveSteps(),enabled:true,...extra});

test('wave steps load from anything without throwing: missing or out-of-range values take their defaults',()=>{
 for(const junk of [undefined,null,7,'x',[],{steps:'no'}])assert.deepEqual(normalizeWaveSteps(junk),{...defaultWaveSteps(),enabled:false});
 const odd=normalizeWaveSteps({enabled:true,count:40,stepMs:13,then:'loop',steps:[{wave:'organ',semitones:99,pulse:-5,gate:'yes'}]});
 assert.equal(odd.enabled,true);
 assert.equal(odd.count,8);
 assert.equal(odd.stepMs,defaultWaveSteps().stepMs);
 assert.equal(odd.then,'lane');
 assert.deepEqual(odd.steps[0],{wave:defaultWaveSteps().steps[0].wave,semitones:48,pulse:0,gate:true});
 assert.equal(odd.steps.length,8);
});

test('the worklet command carries register values for the counted steps only, and nothing when off',()=>{
 assert.equal(waveStepsCommand(defaultWaveSteps(),{wave:'triangle'}),null);
 const steps=on({count:2,steps:[{wave:'noise',semitones:12,pulse:50,gate:true},{wave:'square',semitones:-3,pulse:25,gate:false}]});
 const command=waveStepsCommand(steps,{wave:'triangle',pulse:40});
 assert.equal(command.steps.length,2);
 assert.deepEqual(command.steps[0],{control:0x81,pulse:2048,semitones:12});
 assert.deepEqual(command.steps[1],{control:0x40,pulse:1024,semitones:-3});
 assert.equal(command.laneControl,0x11,'the lane wave with the gate on');
 assert.equal(command.lanePulse,1638);
 assert.equal(command.stepMs,20);
});

test('a hit lasts at least as long as its steps',()=>{
 const voice={attack:0,decay:0,release:0,waveSteps:on({count:8,stepMs:60})};
 assert.equal(waveStepsMilliseconds(voice.waveSteps),480);
 assert.ok(drumReleaseMilliseconds(voice)>=480);
 assert.equal(waveStepsMilliseconds({...voice.waveSteps,enabled:false}),0);
});

test('a drum kit keeps a lane\'s wave steps',()=>{
 const kit=defaultDrumKit();
 kit.lanes.kick={...kit.lanes.kick,voice:{...(kit.lanes.kick.voice??{}),waveSteps:on({count:3})}};
 const saved=validateDrumKit(JSON.parse(JSON.stringify(kit)));
 assert.equal(saved.lanes.kick.voice.waveSteps.count,3);
 assert.equal(saved.lanes.kick.voice.waveSteps.enabled,true);
});

test('a drum hit with steps sends them with its pitch start',()=>{
 const player=createDrumPlayer({sampleRate:48000});
 const voice={wave:'triangle',attack:0,decay:.1,sustain:0,release:.05,waveSteps:on({count:2})};
 const {commands}=player.hit('kick',{note:36,level:100,voice},{busFilter:{cutoff:1000,resonance:0,volume:80,mode:'lowpass'}});
 const start=commands.find(c=>c.type==='pitch-envelope-start');
 assert.ok(start,'a pitch start even without a pitch envelope');
 assert.equal(start.steps.steps.length,2);
 assert.equal(start.register,0x60,'SID 4 voice 1');
});

function worklet(){
 let Processor;const writes=[];
 const scope=vm.createContext({AudioWorkletProcessor:class{port={postMessage(){}}},
  sampleRate:48000,currentFrame:0,registerProcessor(_name,constructor){Processor=constructor}});
 vm.runInContext(readFileSync(new URL('../src/residfp-worklet.js',import.meta.url),'utf8'),scope);
 const processor=new Processor();
 processor.exports={sid_write:(reg,value)=>writes.push([reg,value]),sid_render:n=>n,
  sid_pcm_ptr:()=>0,sid_reset(){},memory:{buffer:new ArrayBuffer(4096)}};
 return {writes,send:data=>processor.port.onmessage({data}),render:frame=>{
  scope.currentFrame=frame;
  processor.process([],[[new Float32Array(128)]]);
 }};
}

test('the worklet plays each step for its length, then gives the lane its wave back',()=>{
 const h=worklet();
 const steps=waveStepsCommand(on({count:2,stepMs:20,steps:[{wave:'noise',semitones:12,pulse:50,gate:true},{wave:'square',semitones:0,pulse:25,gate:true}]}),{wave:'triangle',pulse:50});
 h.send({type:'pitch-envelope-start',register:0x60,baseFrequency:1000,points:[{ms:0,semitones:0}],interpolation:'linear',end:'hold',steps});
 const controls=()=>h.writes.filter(([reg])=>reg===0x64).map(([,value])=>value);
 const frequency=()=>{const lo=h.writes.filter(([r])=>r===0x60).at(-1)[1],hi=h.writes.filter(([r])=>r===0x61).at(-1)[1];return lo|hi<<8};
 h.render(0);
 assert.deepEqual(controls(),[0x81]);
 assert.equal(frequency(),2000,'step 1 is an octave up');
 h.render(480);// 10 ms: still step 1, nothing written again
 assert.deepEqual(controls(),[0x81]);
 h.render(960);// 20 ms: step 2
 assert.deepEqual(controls(),[0x81,0x41]);
 assert.equal(frequency(),1000);
 h.render(1920);// 40 ms: done, the lane's triangle comes back
 assert.deepEqual(controls(),[0x81,0x41,0x11]);
 h.render(2400);
 assert.equal(controls().length,3,'written once');
});

test('a SID 1–3 note plays its steps, and letting go of the key stops them',()=>{
 const h=worklet();
 const steps=waveStepsCommand(on({count:2,stepMs:20,steps:[{wave:'noise',semitones:0,pulse:50,gate:true},{wave:'square',semitones:0,pulse:50,gate:true}]}),{wave:'sawtooth',pulse:50});
 h.send({type:'pitch-envelope-start',register:0,baseFrequency:1000,points:[{ms:0,semitones:0}],interpolation:'linear',end:'hold',steps});
 const controls=()=>h.writes.filter(([reg])=>reg===4).map(([,value])=>value);
 h.render(0);
 assert.deepEqual(controls(),[0x81]);
 h.send({type:'pitch-envelope-stop',register:0});
 h.render(960);
 h.render(1920);
 assert.deepEqual(controls(),[0x81],'no step after the key is let go');
});

test('malformed steps are ignored',()=>{
 const h=worklet();
 const steps=waveStepsCommand(on({count:1}),{wave:'triangle'});
 h.send({type:'pitch-envelope-start',register:0x80,baseFrequency:1000,points:[{ms:0,semitones:0}],interpolation:'linear',end:'hold',steps:{...steps,stepMs:'x'}});
 h.render(0);
 assert.equal(h.writes.filter(([reg])=>reg===0x84).length,0);
});

test('a SID 1–3 note sends its steps with its pitch start; no steps, no pitch start',()=>{
 const starts=[];
 const sid=new UnisonSidController(()=>{},{voiceCount:3,unisonCount:1,mode:'poly',onPitchStart:(slot,note,envelope)=>starts.push(envelope)});
 const sound={wave:'sawtooth',attack:.01,decay:.1,sustain:.8,release:.2,pulse:50};
 sid.noteOn(60,sound,{chipMask:[0]});
 assert.equal(starts.length,0);
 sid.noteOn(64,{...sound,waveSteps:on({count:3})},{chipMask:[0]});
 assert.equal(starts.length,1);
 assert.equal(starts[0].steps.steps.length,3);
 assert.equal(starts[0].steps.laneControl,0x21,'Then: back to the sawtooth, gate on');
});
