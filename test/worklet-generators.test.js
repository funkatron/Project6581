import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {mountPerformance} from '../src/performance-play.js';
import {createWorkletGenerators,GENERATORS_MESSAGE} from '../src/worklet-generators.js';
import {createTransportState} from '../src/transport-state.js';
import {defaultSequence,sequenceForStyle} from '../src/game-step-sequencer.js';
import {keyboardChord} from '../src/keyboard-chords.js';
import {selectRoot} from '../src/arp-composition.js';
import {routeMask,routingKeyForSource,dispatchUsesLayer,DEFAULT_ROUTING} from '../src/sid-engines.js';
import {canDispatchNote,shouldBlockMusicalInput,needsAudioResume} from '../src/sid-note-gate.js';
import {fakeDom,installFakeDocument,fakeClock} from './fixtures/fake-dom.mjs';
import {createKeyGesture} from '../src/keyboard-input.js';
import {formatWorkletGameArp} from '../src/audio-timing-panel.js';
import {createNoteControllerProxy} from '../src/worklet-note-controller.js';
import {createSidWriteBatcher} from '../src/sid-write-batcher.js';
import {createDrumShadow} from '../src/sequencer-shadow.js';
import {createMirrorSender} from '../src/sequencer-mirror.js';

// Steps G3 and G5b: the worklet's Game Arp and Root Arp must ask the note
// controller for exactly what the page asks today: the page's performance-play.js
// clocks, through sid-studio.js play()/stop() (routing, layers, owners,
// voice-enabled gate), on a fake clock, against createWorkletGenerators on
// 128-frame blocks. Worklet calls land at their block's start: up to 2.7 ms early.

const RATE=48000,BLOCK=128;
const NAMES=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const studio=readFileSync(new URL('../src/sid-studio.js',import.meta.url),'utf8');
const notesSource=studio.slice(studio.indexOf('const activeOwners=new Map();'),studio.indexOf('function updateUnison(){'));

/** Records controller calls as [kind, note, chipMask, layerChip, ms]; offs name the on they release. */
function recorder(now){
 const calls=[],byToken=new Map();
 return {calls,
  on(note,{chipMask,layerChip},token){byToken.set(token,calls.length);calls.push(['on',note,JSON.stringify(chipMask),layerChip??null,now()])},
  off(note,token){calls.push(['off',note,byToken.get(token)??null,null,now()])}};
}

function runPage({transport,sequence=defaultSequence(),route='all',arpRoute='all',game=true,chord=null,enabled=[true,true,true],root=false,preview=false,octave=3,ms,changes=[],arpStep=0,arp={step:arpStep,root:null,timer:null,last:null},gameStep=0}){
 const restoreDocument=installFakeDocument();
 const clock=fakeClock();
 const saved={setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout};
 globalThis.setTimeout=(fn,delay)=>clock.setTimer(fn,delay);
 globalThis.clearTimeout=id=>clock.clearTimer(id);
 const rec=recorder(clock.now);
 let tokens=0;
 try{
  const scope=vm.createContext({FULL_VELOCITY:127,sidEventLog:{enabled:false},sidInputEvent:null,sidContext:{state:'running'},activeSeqStep:-1,
   sidController:{noteOn:(note,_getter,options)=>{const token=++tokens;rec.on(note,options,token);return token},noteOff:(note,token)=>rec.off(note,token)},
   sidAudio:null,canDispatchNote,shouldBlockMusicalInput,needsAudioResume,restoreSidOutput(){},
   pendingSidStartup:null,pendingSidClose:null,presetLoading:false,sidCleanupBlocked:false,sidStarting:false,
   engines:enabled.map(on=>({voice:{enabled:on}})),currentSidSettings:{},
   routingKeyForSource,routeMask,dispatchUsesLayer,DEFAULT_ROUTING,
   performanceRouting:{getState:()=>({keyboard:'all',arp:arpRoute,game:route})},
   sidMusicalInputBlocked:()=>false,transport,traceStudio(){},diagnosticsUi:{afterNoteEvent(){}}});
  vm.runInContext(notesSource,scope);
  const {$}=fakeDom({gameArpStyle:{value:'custom',selectedOptions:[{text:'Custom'}]}});
  let activeSeqStep=-1;
  const api=mountPerformance({
   $,names:NAMES,keyboardState:{octave},
   arp,game:{step:gameStep,timer:null,last:null,gateTimer:null},
   directOwned:new Map(),performanceNote:note=>transport.resolveNote(note),
   play:(note,source,options)=>scope.play(note,source,options),stop:(note,source,options)=>scope.stop(note,source,options),
   chordNotes:()=>chord&&!game?keyboardChord(transport.activeNotes().at(-1),chord,transport.scale).notes:null,
   silenceSidOutput:()=>{},refreshPresetDirty:()=>{},
   getArpKeyVisual:()=>({show:()=>{},clear:()=>{}}),
   gameEnabled:()=>game,arpEnabled:()=>root,
   activeNotes:()=>transport.activeNotes(),arpNotes:()=>transport.arpNotes(),
   latchOn:()=>false,isSeqPreview:()=>preview,setSeqPreview:()=>{},
   getActiveSeqStep:()=>activeSeqStep,setActiveSeqStep:value=>{activeSeqStep=value},
   performanceArp:{set:()=>{}},transport,...clock
  });
  transport.setSequence(sequence);api.renderSequenceSteps();
  api.restartGenerators({keepStep:gameStep>0||arpStep>0});
  let at=0;
  for(const [time,change] of changes){clock.advance(time-at);at=time;change()}
  clock.advance(ms-at);
 }finally{
  Object.assign(globalThis,saved);restoreDocument();
 }
 return rec.calls;
}

function runWorklet({transport,sequence=defaultSequence(),route='all',arpRoute='all',game=true,chord=null,enabled=[true,true,true],root=false,preview=false,octave=3,ms,changes=[],gameStep,arpStep}){
 transport.setSequence(sequence);
 let frame=0,tokens=0;
 const rec=recorder(()=>frame*1000/RATE);
 const notes={ready:true,
  play:(note,options)=>{const token=++tokens;rec.on(note,options,token);return {token,writes:0}},
  release:(note,token)=>{rec.off(note,token);return 0}};
 const generators=createWorkletGenerators({sampleRate:RATE,notes});
 generators.control({type:GENERATORS_MESSAGE,action:'run',run:1,firstAt:0,rootOn:root,gameOn:game,seqPreview:preview,
  previewRootMidi:(octave+1)*12,route,arpRoute,chord:chord??{enabled:false},voiceEnabled:enabled,gameStep,rootStep:arpStep},transport.getState(),0);
 const pending=[...changes];
 const end=Math.round(ms*RATE/1000);
 for(;frame<end;frame+=BLOCK){
  generators.block(frame+BLOCK,transport.getState());
  // A change lands after the steps of the block it falls in.
  while(pending.length&&Math.round(pending[0][0]*RATE/1000)<frame+BLOCK)pending.shift()[1](generators,frame+BLOCK);
 }
 return {calls:rec.calls,report:generators.takeReport(),generators};
}

function assertParity(options){
 const page=runPage({...options,transport:options.transport()});
 const {calls:worklet,report}=runWorklet({...options,transport:options.transport()});
 assert.ok(page.length>=4,'the page played something: '+page.length);
 assert.deepEqual(worklet.map(call=>call.slice(0,4)),page.map(call=>call.slice(0,4)));
 page.forEach((call,i)=>{
  const early=call[4]-worklet[i][4];
  assert.ok(early>=-0.03&&early<=BLOCK*1000/RATE+0.03,'call '+i+': page '+call[4]+' ms, worklet '+worklet[i][4]+' ms');
 });
 return {page,report};
}

const transportWith=(patch,held=[60])=>()=>{
 const transport=createTransportState();
 transport.set({...patch,notes:{held}});
 return transport;
};

test('Action phrase routed to SID 2: same notes, chips and releases as the page',()=>{
 assertParity({transport:transportWith({masterBpm:120,game:{rate:4}}),sequence:sequenceForStyle('action'),route:'sid2',ms:2990});
});

test('route all plays one layer per chip, each with its own owner; a disabled chip is skipped',()=>{
 const {page,report}=assertParity({transport:transportWith({masterBpm:132,game:{rate:4}},[57]),sequence:sequenceForStyle('action'),
  route:'all',enabled:[true,false,true],ms:2490});
 assert.ok(page.some(call=>call[2]==='[2]'&&call[3]===2),'a layer on SID 3');
 assert.ok(!page.some(call=>call[2]==='[1]'),'SID 2 is off');
 assert.ok(report.counts.skipped['voice-disabled']>0);
});

test('Root Arp on: silent root picking transposes the phrase on its boundary, scale lock on',()=>{
 const sequence=defaultSequence();
 sequence.length=8;
 sequence.steps=sequence.steps.map((step,index)=>({...step,offset:[0,7,12,3,-5,0,2,10][index%8]??0,
  gate:index%5!==3,duration:[25,50,75,100][index%4]}));
 assertParity({transport:transportWith({masterBpm:117,arp:{rate:1,pattern:'up',gameTrigger:'phrase-start'},game:{rate:4},
  scale:{tonic:2,id:'dorian',lock:true}},[60,64,67]),sequence,route:'layer',root:true,ms:4990});
});

test('held notes change mid-run and the last key is released: the Game Arp stops as the page does',()=>{
 const make=transportWith({masterBpm:120,game:{rate:4}},[60]);
 const changes=t=>[[1031,()=>t.set({notes:{held:[60,65]}})],[2063,()=>t.set({notes:{held:[65]}})],[3094,()=>t.set({notes:{held:[]}})]];
 let pageTransport,workletTransport;
 const page=runPage({transport:pageTransport=make(),sequence:sequenceForStyle('action'),route:'sid1',ms:4000,
  changes:changes(pageTransport)});
 const {calls:worklet,report,generators}=runWorklet({transport:workletTransport=make(),sequence:sequenceForStyle('action'),route:'sid1',ms:4000,
  changes:changes(workletTransport)});
 assert.deepEqual(worklet.map(call=>call.slice(0,4)),page.map(call=>call.slice(0,4)));
 assert.ok(page.some(call=>call[1]===65),'the new root played');
 assert.ok(report.steps.some(step=>step.stop),'the worklet reported the stop');
 assert.equal(generators.owners.size,0,'nothing left sounding');
});

test('a restart that keeps the step carries on mid-phrase, on the page and in the worklet alike (drafts plan D1)',()=>{
 const sequence=sequenceForStyle('action');
 const fromStart=runPage({transport:transportWith({masterBpm:120,game:{rate:4}})(),sequence,route:'sid1',ms:2990});
 const {page,report}=assertParity({transport:transportWith({masterBpm:120,game:{rate:4}}),sequence,route:'sid1',ms:2990,gameStep:5});
 assert.notDeepEqual(page.map(call=>call[1]),fromStart.map(call=>call[1]),'not the phrase from its first step');
 const game=report.steps.filter(step=>step.clock==='game');
 assert.equal(game[0].stepIndex,5,'the first step played is step 6 of the phrase');
 assert.equal(game[0].position,6,'each report gives the next step, so a later restart can carry on');
});

test('a run starts at step 0 when its start step is missing or not a whole number',()=>{
 const transport=transportWith({masterBpm:120,game:{rate:4}})();
 for(const gameStep of [undefined,-3,2.5,'4']){
  const generators=createWorkletGenerators({sampleRate:RATE,notes:{ready:true,play:()=>({token:1}),release:()=>{}}});
  generators.control({action:'run',run:1,firstAt:0,gameOn:true,route:'sid1',gameStep},transport.getState(),0);
  generators.block(BLOCK,transport.getState());
  assert.equal(generators.takeReport().steps[0].stepIndex,0,String(gameStep));
 }
});

test('preview with no held key plays from the keyboard octave',()=>{
 assertParity({transport:transportWith({masterBpm:126,game:{rate:2}},[]),sequence:sequenceForStyle('action'),route:'sid1',preview:true,octave:4,ms:2990});
});

test('stop, page-clock sync and reports',()=>{
 const transport=transportWith({masterBpm:120,game:{rate:4}})();
 let tokens=0;const released=[];
 const notes={ready:true,play:()=>({token:++tokens}),release:(note,token)=>released.push([note,token])};
 const generators=createWorkletGenerators({sampleRate:RATE,notes});
 const state=transport.getState();
 generators.control({action:'run',run:7,firstAt:0.05,gameOn:true,route:'sid1'},state,0);
 assert.equal(generators.takeReport().lead,2400,'50 ms ahead');
 generators.block(2400,state);
 assert.equal(generators.takeReport().events.length,0,'nothing before firstAt');
 generators.block(2528,state);
 const first=generators.takeReport();
 assert.deepEqual(first.steps.map(step=>[step.run,step.clock,step.n,step.frame,step.stepIndex]),[[7,'game',0,2400,0]]);
 assert.deepEqual(first.events,[['on',60,'game',2400]]);
 // The page clock says step 1 is 10 ms later than the worklet thinks, four times in a row.
 for(let i=0;i<4;i++)generators.control({action:'sync',run:7,clock:'game',n:1,at:0.05+0.125+0.01},state,2600);
 generators.block(2400+6000+128,state);
 assert.equal(generators.takeReport().steps.filter(step=>step.clock==='game').length,0,'step 1 moved 10 ms later');
 generators.block(2400+6000+480+128,state);
 assert.equal(generators.takeReport().sync.game.syncs,0,'sync stats were taken with the earlier report');
 // Another run's syncs and bad clocks are ignored.
 generators.control({action:'sync',run:6,clock:'game',n:1,at:9},state,9000);
 generators.control({action:'sync',run:7,clock:'drum',n:1,at:9},state,9000);
 generators.control({action:'stop'},state,9000);
 assert.equal(generators.running,false);
 assert.deepEqual(released.at(-1)[0],60,'stop releases the sounding note');
 assert.equal(generators.owners.size,0);
 assert.throws(()=>generators.control({action:'bogus'},state,0),/generators action/);
 const noNotes=createWorkletGenerators({sampleRate:RATE,notes:{ready:false}});
 noNotes.control({action:'run',run:1,firstAt:0,gameOn:true},state,0);
 assert.equal(noNotes.running,false);assert.equal(noNotes.takeReport().error,'note controller not ready');
});

test('releasing the Root Arp root key re-picks the root as keyboard-input keyUp() does',()=>{
 const make=transportWith({masterBpm:120,arp:{rate:1,pattern:'down'},game:{rate:4}},[60,64,67]);
 const sequence=sequenceForStyle('action');
 const pageArp={step:0,root:null,timer:null,last:null};
 const pageT=make(),workletT=make();
 // At 1,060 ms the player lets go of whichever key is the root (the page's keyUp branch).
 const release=(t,root)=>{t.set({notes:{held:t.getState().notes.held.filter(note=>note!==root)}});return root};
 let released=null;
 const page=runPage({transport:pageT,sequence,route:'sid1',root:true,ms:2990,arp:pageArp,changes:[[1060,()=>{
  released=release(pageT,pageArp.root);
  const notes=pageT.arpNotes();
  pageArp.root=notes.length?selectRoot(notes,pageT.arp.pattern,pageArp.step):null;
 }]]});
 const {calls:worklet}=runWorklet({transport:workletT,sequence,route:'sid1',root:true,ms:2990,changes:[[1060,(generators,frame)=>{
  release(workletT,released);
  generators.control({action:'release-root',note:released},workletT.getState(),frame);
 }]]});
 assert.ok(released!==null);
 assert.deepEqual(worklet.map(call=>call.slice(0,4)),page.map(call=>call.slice(0,4)));
});

// ---- G5b: Root Arp alone ----

const CHORD_FIRST_INVERSION={enabled:true,shape:'major',inversion:1};
const C_MAJOR_LOCKED={tonic:0,id:'major',lock:true};

test('Root Arp alone: same notes, chips and releases as the page, for each order and route',()=>{
 for(const pattern of ['up','down','updown'])for(const rate of [1,4]){
  assertParity({transport:transportWith({masterBpm:117,arp:{pattern,rate}},[60,64,67,71]),game:false,root:true,arpRoute:'sid2',ms:4990});
 }
 const {page,report}=assertParity({transport:transportWith({masterBpm:120,arp:{rate:4}},[60,64]),game:false,root:true,
  arpRoute:'all',enabled:[true,false,true],ms:1990});
 assert.ok(page.some(call=>call[2]==='[2]'&&call[3]===2),'a layer on SID 3');
 assert.ok(report.counts.skipped['voice-disabled']>0,'SID 2 is off');
 assertParity({transport:transportWith({masterBpm:120,arp:{rate:4}},[60,64]),game:false,root:true,arpRoute:'layer',ms:1990});
});

test('Root Arp alone follows its own route, not the Game Arp\'s',()=>{
 const {report}=assertParity({transport:transportWith({masterBpm:120,arp:{rate:4}},[60]),game:false,root:true,route:'sid1',arpRoute:'sid3',ms:990});
 assert.ok(report.events.every(event=>event[2]==='arp'));
});

test('Root Arp alone: scale lock, keys added and released mid-run, and a start mid-pattern match the page',()=>{
 for(const chord of [null,CHORD_FIRST_INVERSION]){
  const make=transportWith({masterBpm:120,arp:{rate:4},scale:C_MAJOR_LOCKED},[61,66]);
  const changes=t=>[[531,()=>t.set({notes:{held:[61,66,70]}})],[1063,()=>t.set({notes:{held:[70]}})],[1531,()=>t.set({notes:{held:[70,62]}})]];
  const pageT=make(),workletT=make();
  const options={game:false,root:true,arpRoute:'sid1',chord,ms:2490,arpStep:5};
  const page=runPage({...options,transport:pageT,changes:changes(pageT)});
  const {calls}=runWorklet({...options,transport:workletT,changes:changes(workletT)});
  assert.ok(page.length>=20);
  assert.deepEqual(calls.map(call=>call.slice(0,4)),page.map(call=>call.slice(0,4)),chord?'with Chord':'without Chord');
 }
});

test('Root Arp with Chord plays the chord\'s own tones, also outside a locked scale',()=>{
 const {page}=assertParity({transport:transportWith({masterBpm:120,arp:{rate:4},scale:C_MAJOR_LOCKED},[62]),
  game:false,root:true,arpRoute:'sid1',chord:CHORD_FIRST_INVERSION,ms:490});
 assert.deepEqual(page.filter(call=>call[0]==='on').map(call=>call[1]),[66,69,74,66],'F sharp, A, D');
});

/** A player with one run started at frame 0, and the notes it still sounds. */
function startRun(patch,held,message){
 const transport=transportWith(patch,held)();
 const sounding=new Map();let tokens=0;
 const generators=createWorkletGenerators({sampleRate:RATE,notes:{ready:true,
  play:note=>{sounding.set(++tokens,note);return {token:tokens}},release:(note,token)=>sounding.delete(token)}});
 generators.control({action:'run',run:1,firstAt:0,...message},transport.getState(),0);
 let frame=0;
 const runTo=end=>{for(;frame<end;frame+=BLOCK)generators.block(frame+BLOCK,transport.getState())};
 return {transport,generators,runTo,sounding:()=>[...sounding.values()],at:()=>frame};
}
const ROOT_ONLY={rootOn:true,gameOn:false,arpRoute:'sid1'};

test('Root Arp alone: releasing the sounding root key stops its note at once; the next step plays a key still held',()=>{
 const player=startRun({masterBpm:120,arp:{rate:4}},[60,64],ROOT_ONLY);
 player.runTo(1000);
 assert.deepEqual(player.sounding(),[60]);
 player.generators.takeReport();
 player.transport.set({notes:{held:[64]}});
 player.generators.control({action:'release-root',note:60},player.transport.getState(),player.at());
 assert.deepEqual(player.sounding(),[]);
 player.runTo(5000);
 const report=player.generators.takeReport();
 assert.deepEqual(report.steps.map(step=>step.clock),['root-off'],'no note off the grid');
 player.runTo(6500);
 assert.deepEqual(player.sounding(),[64]);
});

test('Root Arp with Chord: releasing a key stops nothing between steps',()=>{
 const player=startRun({masterBpm:120,arp:{rate:4}},[64,60],{...ROOT_ONLY,chord:{enabled:true,shape:'major',inversion:0}});
 player.runTo(1000);
 player.transport.set({notes:{held:[64]}});
 player.generators.control({action:'release-root',note:60},player.transport.getState(),player.at());
 assert.deepEqual(player.sounding(),[60]);
 player.runTo(6500);
 assert.deepEqual(player.sounding(),[68],'the chord of the key still held, second tone');
});

test('stopping a Root Arp run releases its note',()=>{
 const player=startRun({masterBpm:120,arp:{rate:4}},[60],{...ROOT_ONLY,arpRoute:'all'});
 player.runTo(1000);
 assert.equal(player.sounding().length,3);
 player.generators.control({action:'stop'},player.transport.getState(),player.at());
 assert.deepEqual(player.sounding(),[]);assert.equal(player.generators.owners.size,0);
});

test('a scale change while a note sounds does not hold it past its gate-off',()=>{
 const player=startRun({masterBpm:120,game:{rate:4}},[61],{gameOn:true,route:'sid1'});
 player.runTo(1000);
 assert.deepEqual(player.sounding(),[61]);
 player.transport.set({scale:C_MAJOR_LOCKED});
 player.runTo(5700);// The default phrase gates off at 75 % of 6,000 frames.
 assert.deepEqual(player.sounding(),[]);
});

test('a route change while a note sounds leaves no old note behind',()=>{
 for(const message of [{gameOn:true,route:'sid1'},ROOT_ONLY]){
  const player=startRun({masterBpm:120,arp:{rate:4},game:{rate:4}},[60],message);
  player.runTo(1000);
  player.generators.control({action:'config',route:'all',arpRoute:'all'},player.transport.getState(),player.at());
  player.runTo(6500);
  const source=message.gameOn?'game':'arp';
  assert.deepEqual([...player.generators.owners.keys()],[0,1,2].map(chip=>source+'@'+chip));
  assert.equal(player.sounding().length,3);
 }
});

test('a run that arrives late plays one step at once and moves past the others',()=>{
 const transport=transportWith({masterBpm:120,arp:{rate:8}},[60,62,64,65])();
 const played=[];
 const generators=createWorkletGenerators({sampleRate:RATE,notes:{ready:true,play:note=>{played.push(note);return {token:played.length}},release(){}}});
 // Due 200 ms ago; 62.5 ms steps: steps 0 to 2 are more than one step behind.
 generators.control({action:'run',run:1,firstAt:0.8,...ROOT_ONLY},transport.getState(),RATE);
 generators.block(RATE+BLOCK,transport.getState());
 const [step]=generators.takeReport().steps;
 assert.deepEqual(played,[65],'one note, and the pattern has moved on with the clock');
 assert.equal(step.n,3);
});

test('Root Arp alone takes its step length from an outside tempo',()=>{
 const player=startRun({masterBpm:120,arp:{rate:4}},[60],{...ROOT_ONLY,rootStepMs:100});
 player.runTo(RATE);
 assert.deepEqual(player.generators.takeReport().steps.slice(0,3).map(step=>step.frame),[0,4800,9600]);
});

// ---- Page side: performance-play.js in worklet mode, Prefs, panel line, key release ----

function mountWorkletMode({root=false,gameOn=true,active=true,drumGrid=()=>null}={}){
 const restoreDocument=installFakeDocument();
 const clock=fakeClock();
 const transport=createTransportState();
 transport.set({masterBpm:120,game:{rate:4},arp:{rate:1},notes:{held:[60]}});
 const posted=[],played=[],keys=[],enabled={root,game:gameOn};
 const {$}=fakeDom({gameArpStyle:{value:'action',selectedOptions:[{text:'Action'}]}});
 let activeSeqStep=-1,run=0;
 const game={step:0,timer:null,last:null,gateTimer:null};
 const workletGenerators={leadMs:50,active:()=>active,
  run:options=>{posted.push({action:'run',...options,at:clock.now()});return ++run},
  sync:message=>posted.push({action:'sync',...message,at:clock.now()}),
  pageTimeOf:frame=>frame*1000/RATE,
  stop:()=>posted.push({action:'stop',at:clock.now()})};
 const api=mountPerformance({
  $,names:NAMES,keyboardState:{octave:3},
  arp:{step:0,root:null,timer:null,last:null},game,directOwned:new Map(),performanceNote:note=>note,
  play:(note,source)=>played.push(['on',note,source]),stop:(note,source)=>played.push(['off',note,source]),
  silenceSidOutput:()=>{},refreshPresetDirty:()=>{},
  getArpKeyVisual:()=>({show:(note,kind)=>keys.push(['show',note,kind]),clear:kind=>keys.push(['clear',kind])}),
  gameEnabled:()=>enabled.game,arpEnabled:()=>enabled.root,drumGrid,
  activeNotes:()=>transport.activeNotes(),arpNotes:()=>transport.arpNotes(),
  latchOn:()=>false,isSeqPreview:()=>false,setSeqPreview:()=>{},
  getActiveSeqStep:()=>activeSeqStep,setActiveSeqStep:value=>{activeSeqStep=value},
  performanceArp:{set:()=>{}},transport,workletGenerators,...clock
 });
 /** The worklet's report of step n, which it played at `at` ms. */
 const report=(kind,n,at=clock.now())=>api.applyWorkletReport({steps:[{run,clock:kind,n,frame:at*RATE/1000,stepIndex:0,highlight:{},
  status:{type:kind,index:0,note:60,root:60,count:1}}]});
 return {api,$,clock,posted,played,keys,enabled,report,syncs:()=>posted.filter(message=>message.action==='sync'),
  restoreDocument,getStep:()=>activeSeqStep};
}

test('worklet mode: the page sends one run that starts at once, then nothing; the worklet leads',()=>{
 const page=mountWorkletMode({root:true});
 try{
  page.api.restartGenerators();
  assert.deepEqual(page.posted.at(-1),{action:'run',rootOn:true,gameOn:true,seqPreview:false,delayMs:0,at:0});
  assert.equal(page.api.workletRunning(),true);
  assert.equal(page.api.generatorsRunning(),true,'a key press does not restart a running worklet arp');
  const count=page.posted.length;
  for(let n=0;n<6;n++){page.report('game',n);page.clock.advance(125)}
  assert.deepEqual([page.posted.length,page.played,page.clock.pending],[count,[],0],'no messages, no notes and no timers from the page');
  page.api.gameStop();page.api.stopArpClock();
  assert.equal(page.posted.at(-1).action,'stop');
  assert.deepEqual([page.api.workletRunning(),page.api.generatorsRunning()],[false,false]);
 }finally{page.restoreDocument()}
});

test('worklet mode: the page\'s grid follows the worklet after an audio dropout, for drums started later',()=>{
 const page=mountWorkletMode();
 try{
  page.api.restartGenerators();
  page.clock.advance(600);
  // Step 2 was due at 250 ms and sounded at 540 ms.
  page.report('game',2,540);
  assert.equal(page.api.generatorGrid().delayToGrid(),65,'step 3 is due at 665 ms');
  assert.equal(page.api.generatorGrid().delayToGrid(100),190);
 }finally{page.restoreDocument()}
});

test('worklet mode with drums in step: the drums lead; their steps sync each arp that is on, its reports do not',()=>{
 let drums={delayToGrid:()=>0};
 const page=mountWorkletMode({root:true,drumGrid:()=>drums});
 try{
  page.api.restartGenerators();
  page.clock.advance(130);
  page.report('game',1,500);
  assert.deepEqual(page.syncs(),[]);
  page.api.syncToDrums();
  assert.deepEqual(page.syncs(),[{action:'sync',clock:'root',n:1,delayMs:370,at:130},{action:'sync',clock:'game',n:2,delayMs:120,at:130}],
   'the grid stayed where it started');
  drums=null;
  page.api.syncToDrums();
  assert.equal(page.syncs().length,2,'without drums nothing is sent');
  drums={delayToGrid:()=>0};
  page.api.stopGenerators();page.api.syncToDrums();
  assert.equal(page.syncs().length,2,'nor after the arps stop');
 }finally{page.restoreDocument()}
});

test('worklet mode, Root Arp alone: one run without the Game Arp, nothing played by the page',()=>{
 const page=mountWorkletMode({root:true,gameOn:false,drumGrid:()=>({delayToGrid:()=>0})});
 try{
  page.api.restartGenerators();
  assert.deepEqual(page.posted.at(-1),{action:'run',rootOn:true,gameOn:false,seqPreview:false,delayMs:0,at:0});
  page.api.syncToDrums();
  assert.deepEqual(page.syncs().map(message=>message.clock),['root']);
  assert.deepEqual(page.played,[]);
  page.api.applyWorkletReport({steps:[{run:1,clock:'root',highlight:{root:60},status:{type:'root',note:60,count:1},position:4},{run:1,clock:'root-off'}]});
  assert.deepEqual(page.keys.slice(-2),[['show',60,'root'],['clear','root']]);
 }finally{page.restoreDocument()}
});

test('after a dropout, syncs from drum steps move the drums and the arps in the same block, by the same amount',()=>{
 const transport=createTransportState();
 transport.set({masterBpm:120,game:{rate:4},drum:{rate:4},notes:{held:[60]}});
 const state=transport.getState();
 const shadow=createDrumShadow(RATE),generators=createWorkletGenerators({sampleRate:RATE,notes:{ready:true,play:()=>({token:1}),release(){}}});
 shadow.control({action:'run',run:1,step:0,firstAt:0},state,0);
 generators.control({action:'run',run:1,firstAt:0,gameOn:true,route:'sid1'},state,0);
 // The audio lost 300 ms at the start: page time runs that far ahead. One sync per drum step.
 const lost=0.3,stepSec=0.125;
 const drumFrames=[],arpFrames=[];
 let n=0;
 for(let frame=0;frame<2*RATE;frame+=BLOCK){
  if(frame/RATE+lost>=n*stepSec){
   n++;
   const sync={action:'sync',run:1,n,at:n*stepSec-lost};
   shadow.control(sync,state,frame);
   generators.control({...sync,clock:'game'},state,frame);
  }
  shadow.advance(frame+BLOCK,state);generators.block(frame+BLOCK,state);
  drumFrames.push(...shadow.takeReport().steps.map(step=>step[2]));
  arpFrames.push(...generators.takeReport().steps.filter(step=>step.clock==='game').map(step=>step.frame));
 }
 assert.ok(drumFrames.some((frame,i)=>i>0&&frame-drumFrames[i-1]!==6000),'the dropout was corrected');
 assert.deepEqual(arpFrames,drumFrames);
});

test('worklet mode, Root Arp alone: each way of stopping ends the run once',()=>{
 for(const end of ['gameStop','stopArpClock','stopGenerators']){
  const page=mountWorkletMode({root:true,gameOn:false});
  try{
   page.api.restartGenerators();
   const before=page.posted.length;
   page.api[end]();
   if(end!=='stopArpClock')page.api.stopArpClock();
   assert.deepEqual(page.posted.slice(before).map(message=>message.action),['stop'],end);
   assert.equal(page.api.workletRunning(),false);
  }finally{page.restoreDocument()}
 }
});

test('worklet mode: turning the Game Arp on and off mid-run starts a new run each time',()=>{
 const page=mountWorkletMode({root:true,gameOn:false});
 try{
  page.api.restartGenerators();
  for(const on of [true,false]){
   page.enabled.game=on;
   const before=page.posted.length;
   page.api.restartGenerators();
   assert.deepEqual(page.posted.slice(before).map(message=>[message.action,message.gameOn]),[['stop',undefined],['run',on]]);
  }
  page.api.applyWorkletReport({steps:[{run:page.posted.filter(message=>message.action==='run').length,clock:'root',highlight:{},status:{type:'idle'}}]});
  assert.equal(page.api.generatorGrid().ms,500,'only the Root Arp\'s grid is left');
 }finally{page.restoreDocument()}
});

test('worklet reports drive the step highlight, key highlight and status; stale runs are ignored',()=>{
 const page=mountWorkletMode({root:true});
 try{
  page.api.restartGenerators();
  page.api.applyWorkletReport({steps:[
   {run:1,clock:'root',highlight:{root:64},status:{type:'root',note:64,count:3}},
   {run:1,clock:'game',stepIndex:2,highlight:{game:67},status:{index:2,type:'note',root:64}}]});
  assert.equal(page.getStep(),2);
  assert.deepEqual(page.keys.slice(-2),[['show',64,'root'],['show',67,'game']]);
  assert.match(page.$('arpStatus').textContent,/step 3 · E4/);
  page.api.applyWorkletReport({steps:[{run:1,clock:'gate'}]});
  assert.deepEqual(page.keys.at(-1),['clear','game']);
  page.api.applyWorkletReport({steps:[{run:99,clock:'game',stepIndex:5,highlight:{},status:{index:5,type:'rest'}}]});
  assert.equal(page.getStep(),2,'another run');
  page.api.applyWorkletReport({steps:[{run:1,clock:'game',stop:true}]});
  assert.equal(page.getStep(),-1);assert.equal(page.$('arpStatus').textContent,'No notes held');
  assert.equal(page.api.generatorGrid().ms,500,'the Root Arp plays on');
 }finally{page.restoreDocument()}
});

test('audio clock unavailable: the page timers play each arp',()=>{
 for(const [options,source] of [[{},'game'],[{root:true,gameOn:false},'arp']]){
  const page=mountWorkletMode({...options,active:false});
  try{
   page.api.restartGenerators();
   assert.equal(page.posted.length,0);
   assert.deepEqual(page.played[0],['on',60,source]);
  }finally{page.restoreDocument()}
 }
});

test('releasing the root key in worklet mode asks the worklet to re-pick the root',()=>{
 const released=[];
 const transport=createTransportState();
 transport.set({notes:{held:[60,64]}});
 const arp={root:60,step:1};
 const gesture=createKeyGesture({audioTiming:{},sidEventLog:{enabled:false,add(){}},getSidContext:()=>({state:'running'}),
  sidMusicalInputBlocked:()=>false,armSidResume(){},hasController:()=>true,countKeyPress(){},
  activeNotes:()=>transport.activeNotes(),arp,generatorsRunning:()=>true,workletRunning:()=>true,gameEnabled:()=>true,arpEnabled:()=>true,
  latchOn:()=>false,directOwned:new Map(),play(){},stop(){},restartGenerators(){},stopGenerators(){},
  gameRestart(){},arpStopVoice(){},arpNotes:()=>transport.arpNotes(),isSeqPreview:()=>false,performanceNote:note=>note,
  $:()=>({textContent:''}),transport,releaseWorkletRoot:note=>released.push(note)});
 gesture.keyUp(64);
 assert.deepEqual(released,[64]);
 assert.equal(arp.root,60,'the page root is not touched');
});

test('Audio timing line for the arps: who plays them, with the run\'s figures',()=>{
 assert.match(formatWorkletGameArp(null),/page timer/);
 assert.match(formatWorkletGameArp({active:false,reason:'not-loaded'}),/page timer \(.+\)/);
 const line=formatWorkletGameArp({active:true,playing:true,steps:12,notes:9,leadMs:-4.5,skipped:{'voice-disabled':2},
  syncs:3,shiftMaxMs:12.25,syncSkipped:1,error:null});
 assert.match(line,/audio clock/);
 for(const figure of ['12 steps','9 notes','-4.5 ms','voice-disabled 2','3×','12.3 ms'])assert.ok(line.includes(figure),figure);
});

test('the worklet processor plays the Game Arp from a queued run, in order with note ops, and reports steps',async()=>{
 const source=readFileSync(new URL('../src/residfp-worklet.js',import.meta.url),'utf8');
 const {default:sequencer}=await import('../src/sequencer-worklet-modules.js');
 assert.equal(sequencer.version,11);
 const messages=[];let Processor;
 const scope=vm.createContext({AudioWorkletProcessor:class{port={postMessage:m=>messages.push(m)}},sampleRate:RATE,currentFrame:0,
  registerProcessor(_name,type){Processor=type}});
 scope.project6581Sequencer=sequencer;
 vm.runInContext(source,scope);
 const processor=new Processor();
 const writes=[];
 processor.exports={memory:new WebAssembly.Memory({initial:1}),sid_write:(register,value)=>writes.push([register,value]),sid_render:frames=>frames,sid_pcm_ptr:()=>0};
 const deliver=message=>processor.port.onmessage({data:structuredClone(message)});
 // Mirror: transport with a held note.
 const transport=createTransportState();transport.set({masterBpm:120,game:{rate:4},notes:{held:[60]}});
 const mirror=createMirrorSender(deliver);mirror.reset();mirror.syncTransport(transport.getState());
 // Page: G2 proxy (init + live settings) through a batcher, then the run (flushes the batcher first).
 const batcher=createSidWriteBatcher(deliver,()=>{});
 const voices=[0,1,2].map(()=>({wave:'square',attack:0,decay:0.1,sustain:0.6,release:0.1,pulse:50,enabled:true}));
 const live=slot=>voices[Math.floor(slot/3)];
 const proxy=createNoteControllerProxy(op=>batcher.op(op),{liveGetter:live});
 proxy.syncLive();batcher.flush();
 deliver({type:GENERATORS_MESSAGE,action:'run',run:1,firstAt:0.01,gameOn:true,route:'sid1',voiceEnabled:[true,true,true]});
 const block=[new Float32Array(BLOCK)];
 let frame=0;
 const runBlocks=count=>{for(let i=0;i<count;i++){scope.currentFrame=frame;processor.process([],[block]);frame+=BLOCK}};
 runBlocks(3);
 assert.equal(writes.some(([register])=>register===4),false,'nothing before firstAt (480 frames)');
 runBlocks(1);
 assert.ok(writes.some(([register,value])=>register===4&&value===0x41),'SID 1 voice 1 gated on');
 const status=messages.filter(m=>m.type==='sequencer-generators-status');
 assert.deepEqual(status.flatMap(m=>m.steps).map(step=>[step.clock,step.stepIndex,step.frame]),[['game',0,480]]);
 assert.deepEqual(status.flatMap(m=>m.events),[['on',60,'game',480]]);
 // Stop (after a queued page op): the note is released.
 proxy.setLiveDetune(10);
 batcher.flush();deliver({type:GENERATORS_MESSAGE,action:'stop'});
 writes.length=0;runBlocks(1);
 assert.ok(writes.some(([register,value])=>register===4&&value===0x40),'gate off');
});

test('fast steps with long gates: a gate-off due just before the next step in the same block goes first',()=>{
 const sequence=defaultSequence();
 sequence.length=4;
 sequence.steps=sequence.steps.map((step,index)=>({...step,offset:[0,5,7,12][index%4],duration:[95,90,95,100][index%4]}));
 assertParity({transport:transportWith({masterBpm:240,game:{rate:16}},[60]),sequence,route:'sid1',ms:1004});
});

test('a sync that finds the worklet behind skips steps and moves the phrase on, like the page',()=>{
 const transport=transportWith({masterBpm:120,game:{rate:4}})();
 const state=transport.getState();
 let tokens=0;
 const generators=createWorkletGenerators({sampleRate:RATE,notes:{ready:true,play:()=>({token:++tokens}),release:()=>{}}});
 generators.control({action:'run',run:1,firstAt:0,gameOn:true,route:'sid1'},state,0);
 generators.block(128,state);generators.takeReport();
 // The page says step 1 is due 0.5 s earlier than the worklet's grid: four steps behind.
 for(let i=0;i<4;i++)generators.control({action:'sync',run:1,clock:'game',n:9,at:1.125-0.5},state,48000);
 generators.block(48000+128,state);
 const report=generators.takeReport();
 assert.equal(report.sync.game.syncs,1);
 assert.ok(report.sync.game.skipped>=3);
 const step=report.steps.find(entry=>entry.clock==='game');
 assert.equal(step.stepIndex,(1+report.sync.game.skipped)%16,'the phrase moved past the skipped steps');
});

// G4: Root→Game trigger modes. Owner's example: Root 1/2, Game 1/16 → 8 Game steps per Root step.
const G4_OFFSETS=[0,7,12,3,-5,2,10,5,0,12,7,19,3,-2,14,9];
function g4Sequence(){
 const sequence=defaultSequence();
 sequence.length=16;
 sequence.steps=sequence.steps.map((step,index)=>({...step,offset:G4_OFFSETS[index],gate:true,duration:100}));
 return sequence;
}
const ons=calls=>calls.filter(call=>call[0]==='on').map(call=>call[1]);

test('G4 Every root step: each Root step restarts the phrase on its root (page = worklet)',()=>{
 const {page}=assertParity({transport:transportWith({masterBpm:120,arp:{rate:0.5,pattern:'up',gameTrigger:'every-step'},game:{rate:4}},[60,64,67]),
  sequence:g4Sequence(),route:'sid1',root:true,ms:3990});
 const first8=G4_OFFSETS.slice(0,8);
 assert.deepEqual(ons(page),[...first8.map(o=>60+o),...first8.map(o=>64+o),...first8.map(o=>67+o),...first8.map(o=>60+o)]);
});

test('G4 New root only: the phrase restarts when the root changes, runs on when it repeats',()=>{
 // One held note: the root never changes, so the 16-step phrase runs through.
 const {page:same}=assertParity({transport:transportWith({masterBpm:120,arp:{rate:0.5,gameTrigger:'new-root'},game:{rate:4}},[60]),
  sequence:g4Sequence(),route:'sid1',root:true,ms:3990});
 assert.deepEqual(ons(same),[...G4_OFFSETS,...G4_OFFSETS].map(o=>60+o));
 const {page:moving}=assertParity({transport:transportWith({masterBpm:120,arp:{rate:0.5,pattern:'up',gameTrigger:'new-root'},game:{rate:4}},[60,64]),
  sequence:g4Sequence(),route:'sid1',root:true,ms:1990});
 const first8=G4_OFFSETS.slice(0,8);
 assert.deepEqual(ons(moving),[...first8.map(o=>60+o),...first8.map(o=>64+o)]);
});

test('G4 Phrase start: no restart; the new root is taken when the phrase comes round',()=>{
 const {page}=assertParity({transport:transportWith({masterBpm:120,arp:{rate:0.5,pattern:'up',gameTrigger:'phrase-start'},game:{rate:4}},[60,64]),
  sequence:g4Sequence(),route:'sid1',root:true,ms:3990});
 // Root steps at 0, 1, 2, 3 s pick 60, 64, 60, 64; the phrase boundaries (0 s, 2 s) take 60 both times.
 assert.deepEqual(ons(page),[...G4_OFFSETS,...G4_OFFSETS].map(o=>60+o));
});

test('G4 page timers: a Game step that fires before the Root step of the same instant still restarts the phrase',()=>{
 const restoreDocument=installFakeDocument();
 const clock=fakeClock();
 const saved={setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout};
 globalThis.setTimeout=(fn,delay)=>clock.setTimer(fn,delay);
 globalThis.clearTimeout=id=>clock.clearTimer(id);
 const played=[];
 try{
  const transport=transportWith({masterBpm:120,arp:{rate:0.5,pattern:'up',gameTrigger:'every-step'},game:{rate:4}},[60,64])();
  const {$}=fakeDom({gameArpStyle:{value:'custom',selectedOptions:[{text:'Custom'}]}});
  let activeSeqStep=-1;
  const api=mountPerformance({
   $,names:NAMES,keyboardState:{octave:3},
   arp:{step:0,root:null,timer:null,last:null},game:{step:0,timer:null,last:null,gateTimer:null},
   directOwned:new Map(),performanceNote:note=>note,
   play:note=>played.push(note),stop:()=>{},silenceSidOutput(){},refreshPresetDirty(){},
   getArpKeyVisual:()=>({show(){},clear(){}}),
   gameEnabled:()=>true,arpEnabled:()=>true,
   activeNotes:()=>transport.activeNotes(),arpNotes:()=>transport.arpNotes(),
   latchOn:()=>false,isSeqPreview:()=>false,setSeqPreview(){},
   getActiveSeqStep:()=>activeSeqStep,setActiveSeqStep:value=>{activeSeqStep=value},
   performanceArp:{set(){}},transport,...clock
  });
  transport.setSequence(g4Sequence());api.renderSequenceSteps();
  api.restartGenerators();
  clock.advance(999);
  // Both clocks are due at 1000 ms; the browser runs the Game timer's callback first.
  clock.stall(1);
  const [rootFn,gameFn]=clock.timerFns();
  assert.notEqual(rootFn,gameFn);
  clock.run(gameFn);
  assert.equal(played.at(-1),64+G4_OFFSETS[0],'the Root step ran first: phrase step 1 on the new root');
  assert.equal(clock.timerFns().length,2,'both clocks are rescheduled once');
  clock.advance(125);
  assert.equal(played.at(-1),64+G4_OFFSETS[1]);
 }finally{
  Object.assign(globalThis,saved);restoreDocument();
 }
});
