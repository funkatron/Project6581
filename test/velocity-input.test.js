import test from 'node:test';
import assert from 'node:assert/strict';
import {applyVelocityCurve,clampVelocity,normalizeVelocityCurve,VELOCITY_CURVES} from '../src/velocity-curve.js';
import {createMidiInputController} from '../src/midi-input.js';
import {createKeyGesture} from '../src/keyboard-input.js';
import {createTransportState} from '../src/transport-state.js';
import {createMidiSettings} from '../src/midi-settings.js';
import {profileForPort,GENERIC_PROFILE} from '../src/midi-controller-profiles.js';
import {UnisonSidController} from '../src/unison-sid-controller.js';
import {createDefaultEngines} from '../src/sid-engines.js';

test('velocity curves: 1–127 out for any input; fixed is 127; soft > linear > hard in the middle',()=>{
 for(const curve of VELOCITY_CURVES){
  for(const input of [0,1,64,127,200,NaN,'x']){
   const out=applyVelocityCurve(input,curve);
   assert.ok(Number.isInteger(out)&&out>=1&&out<=127,curve+' '+input+' → '+out);
  }
  let last=0;
  for(let v=1;v<=127;v++){const out=applyVelocityCurve(v,curve);assert.ok(out>=last,curve+' monotonic at '+v);last=out}
  assert.equal(applyVelocityCurve(127,curve),127,curve+' keeps full velocity');
 }
 assert.equal(applyVelocityCurve(1,'fixed'),127);
 assert.ok(applyVelocityCurve(64,'soft')>64&&applyVelocityCurve(64,'hard')<64);
 assert.equal(applyVelocityCurve(64,'linear'),64);
 assert.equal(clampVelocity('x'),127);
 assert.equal(normalizeVelocityCurve('loud'),'linear');
});

test('the velocity curve is saved per controller, linear by default; bad values are dropped',()=>{
 const map=new Map();
 const storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
 const settings=createMidiSettings({storage});
 const launchkey=profileForPort('Launchkey MK3 37 LKMK3 MIDI In');
 assert.equal(settings.profileSettings(launchkey).velocityCurve,'linear');
 settings.setProfileSettings(launchkey,{velocityCurve:'soft'});
 const reloaded=createMidiSettings({storage});
 assert.equal(reloaded.profileSettings(launchkey).velocityCurve,'soft');
 assert.equal(reloaded.profileSettings(GENERIC_PROFILE).velocityCurve,'linear','each controller keeps its own');
 map.set('project6581.midi',JSON.stringify({profiles:{generic:{velocityCurve:'loud'}}}));
 assert.equal(createMidiSettings({storage}).profileSettings(GENERIC_PROFILE).velocityCurve,'linear');
});

test('MIDI note-on velocity reaches keyDown after the controller\'s curve',()=>{
 let curve='linear';
 const downs=[];
 const ctrl=createMidiInputController({traceInput:(_n,_s,_a,fn)=>fn(),keyDown:(note,options)=>downs.push([note,options?.velocity]),keyUp(){},
  velocityCurve:()=>curve});
 ctrl.onMidiMessage({data:new Uint8Array([0x90,60,40])});
 curve='fixed';
 ctrl.onMidiMessage({data:new Uint8Array([0x90,62,40])});
 curve='soft';
 ctrl.onMidiMessage({data:new Uint8Array([0x90,64,40])});
 assert.deepEqual(downs,[[60,40],[62,127],[64,applyVelocityCurve(40,'soft')]]);
});

function gesture({state='running'}={}){
 const played=[];
 const context={state};
 const g=createKeyGesture({
  audioTiming:{},sidEventLog:{enabled:false,add(){}},getSidContext:()=>context,sidMusicalInputBlocked:()=>false,
  armSidResume(){},hasController:()=>true,countKeyPress(){},activeNotes:()=>[],arp:{},transport:createTransportState(),
  game:{timer:null},gameEnabled:()=>false,arpEnabled:()=>false,directOwned:new Set(),
  play:(note,_source,options)=>played.push([note,options?.velocity]),stop(){},restartGenerators(){},stopGenerators(){},
  gameRestart(){},arpStopVoice(){},arpNotes:()=>[],isSeqPreview:()=>false,performanceNote:note=>note,$:()=>({})
 });
 return {g,played,context};
}

test('a key plays at its velocity; no velocity means full velocity',()=>{
 const {g,played}=gesture();
 g.keyDown(60,{velocity:40});
 g.keyDown(62);
 assert.deepEqual(played,[[60,40],[62,127]]);
});

test('a key queued while audio starts keeps its velocity through the flush',()=>{
 const {g,played,context}=gesture({state:'suspended'});
 g.keyDown(60,{velocity:33});
 assert.deepEqual(played,[]);
 context.state='running';
 g.flushQueuedKeys();
 assert.deepEqual(played,[[60,33]]);
});

test('velocity changes no register write yet (V1), in every mode, and is kept with each held note',()=>{
 const engines=createDefaultEngines(6581);
 const settings=slot=>({...engines[Math.floor(slot/3)].voice});
 const run=(options,velocity,script)=>{
  const writes=[];
  const c=new UnisonSidController((r,v)=>writes.push([r,v]),options);
  script(c,velocity);
  return {writes,c};
 };
 const scripts={
  poly:[{voiceCount:9,unisonCount:1,mode:'poly'},(c,v)=>{c.noteOn(60,settings,{velocity:v});c.noteOn(64,settings,{velocity:v});c.noteOff(60)}],
  mono:[{voiceCount:3,unisonCount:3,mode:'mono',detune:12},(c,v)=>{c.noteOn(60,settings,{velocity:v});c.noteOn(67,settings,{velocity:v});c.noteOff(67)}],
  legato:[{voiceCount:1,unisonCount:1,mode:'legato'},(c,v)=>{c.noteOn(60,settings,{velocity:v});c.noteOn(62,settings,{velocity:v})}],
  layer:[{voiceCount:9,unisonCount:1,mode:'poly'},(c,v)=>{c.noteOn(60,settings,{chipMask:[1],layerChip:1,velocity:v});c.noteOff(60)}],
  drum:[{voiceCount:9,unisonCount:1,mode:'poly'},(c,v)=>{c.noteOn(36,settings,{chipMask:[3],layerChip:3,drumSlot:0,velocity:v})}]
 };
 for(const [mode,[options,script]] of Object.entries(scripts)){
  const full=run(options,127,script).writes;
  for(const velocity of [1,40,100])assert.deepEqual(run(options,velocity,script).writes,full,mode+' at velocity '+velocity);
 }
 const {c}=run(scripts.poly[0],40,(c)=>{c.noteOn(60,settings,{velocity:40});c.noteOn(64,settings)});
 assert.deepEqual([c.velocityOf(60),c.velocityOf(64),c.velocityOf(70)],[40,127,null]);
 const layered=run(scripts.layer[0],90,(c)=>c.noteOn(48,settings,{chipMask:[2],layerChip:2,velocity:90})).c;
 assert.equal(layered.velocityOf(48),90);
});

test('chord mode gets the key\'s velocity (the chord plays at it)',()=>{
 const chords=[];
 const played=[];
 const g=createKeyGesture({
  audioTiming:{},sidEventLog:{enabled:false,add(){}},getSidContext:()=>({state:'running'}),sidMusicalInputBlocked:()=>false,
  armSidResume(){},hasController:()=>true,countKeyPress(){},activeNotes:()=>[],arp:{},transport:createTransportState(),
  game:{timer:null},gameEnabled:()=>false,arpEnabled:()=>false,directOwned:new Set(),
  play:(note,_s,o)=>played.push([note,o?.velocity]),stop(){},restartGenerators(){},stopGenerators(){},
  gameRestart(){},arpStopVoice(){},arpNotes:()=>[],isSeqPreview:()=>false,performanceNote:note=>note,$:()=>({}),
  syncChord:(_release,options)=>{chords.push(options?.velocity);return true}
 });
 g.keyDown(60,{velocity:40});
 assert.deepEqual(chords,[40]);
 assert.deepEqual(played,[],'the chord plays the notes, not the key');
});
