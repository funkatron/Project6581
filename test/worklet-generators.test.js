import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {mountPerformance} from '../src/performance-play.js';
import {createWorkletGenerators,GENERATORS_MESSAGE} from '../src/worklet-generators.js';
import {createTransportState} from '../src/transport-state.js';
import {defaultSequence,sequenceForStyle} from '../src/game-step-sequencer.js';
import {fakeArpWorklet} from './fixtures/fake-arp-worklet.mjs';
import {fakeDom,installFakeDocument,fakeClock} from './fixtures/fake-dom.mjs';
import {createKeyGesture} from '../src/keyboard-input.js';
import {formatWorkletGameArp} from '../src/audio-timing-panel.js';
import {createNoteControllerProxy} from '../src/worklet-note-controller.js';
import {createSidWriteBatcher} from '../src/sid-write-batcher.js';
import {createDrumShadow} from '../src/sequencer-shadow.js';
import {createMirrorSender} from '../src/sequencer-mirror.js';

// Steps G3 and G5b: what the worklet's Game Arp and Root Arp ask of the note controller, on
// 128-frame blocks (a call lands at its block's start: up to 2.7 ms early). The written-out
// lists were recorded from the page's own arp player, which this replaced (G5c).

const RATE=48000,BLOCK=128;
const NAMES=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];

/** Records controller calls as [kind, note, chipMask, layerChip, ms]; offs name the on they release. */
function recorder(now){
 const calls=[],byToken=new Map();
 return {calls,
  on(note,{chipMask,layerChip},token){byToken.set(token,calls.length);calls.push(['on',note,JSON.stringify(chipMask),layerChip??null,now()])},
  off(note,token){calls.push(['off',note,byToken.get(token)??null,null,now()])}};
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

/**
 * Written-out calls, one per word: +60/2@125 is a note-on for note 60 on SID 2 at 125 ms (/13L: SID 1 and 3 as
 * layers, one call each); -60:4@250 is the note-off that releases call 4.
 */
const written=calls=>calls.map(([kind,note,chips,layerChip,ms])=>{
 const at='@'+Number(ms.toFixed(2));
 return kind==='on'?'+'+note+'/'+JSON.parse(chips).map(chip=>chip+1).join('')+(layerChip===null?'':'L')+at:'-'+note+':'+chips+at;
});
const timeOf=word=>Number(word.split('@')[1]),callOf=word=>word.split('@')[0];

/** The worklet plays `expected` (written-out calls): each at its time, or up to one block early. */
function assertPlays(options,expected){
 const {make=options.transport,changes=()=>[],...rest}=options;
 const transport=make();
 const {calls,report,generators}=runWorklet({...rest,transport,changes:changes(transport)});

 const words=expected.split(' '),played=written(calls);
 assert.deepEqual(played.map(callOf),words.map(callOf));
 words.forEach((word,i)=>{
  const early=timeOf(word)-timeOf(played[i]);
  assert.ok(early>=-0.03&&early<=BLOCK*1000/RATE+0.03,'call '+i+': '+word+', played '+played[i]);
 });
 return {calls,report,generators};
}

const ons=calls=>calls.filter(call=>call[0]==='on').map(call=>call[1]);

const transportWith=(patch,held=[60])=>()=>{
 const transport=createTransportState();
 transport.set({...patch,notes:{held}});
 return transport;
};

test('Action phrase routed to SID 2',()=>{
 assertPlays({transport:transportWith({masterBpm:120,game:{rate:4}}),sequence:sequenceForStyle('action'),route:'sid2',ms:990},
  '+60/2@0 -60:0@125 +72/2@125 -72:2@250 +67/2@250 -67:4@375 +72/2@375 -72:6@500 +60/2@500 -60:8@625 +67/2@625 -67:10@750 +72/2@750 -72:12@875 +79/2@875');
});

test('route all plays one layer per chip, each with its own owner; a disabled chip is skipped',()=>{
 const {report}=assertPlays({transport:transportWith({masterBpm:132,game:{rate:4}},[57]),sequence:sequenceForStyle('action'),
  route:'all',enabled:[true,false,true],ms:450},
  '+57/1L@0 +57/3L@0 -57:0@113.64 -57:1@113.64 +69/1L@113.64 +69/3L@113.64 -69:4@227.27 -69:5@227.27 +64/1L@227.27 +64/3L@227.27 -64:8@340.91 -64:9@340.91 +69/1L@340.91 +69/3L@340.91');
 assert.ok(report.counts.skipped['voice-disabled']>0);
});

test('Root Arp on: silent root picking transposes the phrase on its boundary, scale lock on',()=>{
 const sequence=defaultSequence();
 sequence.length=4;
 [[0,25],[7,50],[3,100],[0,100,false]].forEach(([offset,duration,gate=true],index)=>{sequence.steps[index]={offset,duration,gate}});
 assertPlays({transport:transportWith({masterBpm:120,arp:{rate:1,pattern:'up',gameTrigger:'phrase-start'},game:{rate:4},
  scale:{tonic:2,id:'dorian',lock:true}},[60,64,67]),sequence,route:'layer',root:true,ms:740},
  '+60/1L@0 +60/2L@0 +60/3L@0 -60:0@31.25 -60:1@31.25 -60:2@31.25 +67/1L@125 +67/2L@125 +67/3L@125 -67:6@187.5 -67:7@187.5 -67:8@187.5 +62/1L@250 +62/2L@250 +62/3L@250 -62:12@375 -62:13@375 -62:14@375 +64/1L@500 +64/2L@500 +64/3L@500 -64:18@531.25 -64:19@531.25 -64:20@531.25 +71/1L@625 +71/2L@625 +71/3L@625 -71:24@687.5 -71:25@687.5 -71:26@687.5');
});

test('held notes change mid-run and the last key is released: the Game Arp stops',()=>{
 const {report,generators}=assertPlays({transport:transportWith({masterBpm:120,game:{rate:4}},[60]),sequence:sequenceForStyle('action'),route:'sid1',ms:1250,
  changes:t=>[[281,()=>t.set({notes:{held:[60,65]}})],[531,()=>t.set({notes:{held:[65]}})],[781,()=>t.set({notes:{held:[]}})]]},
  '+60/1@0 -60:0@125 +72/1@125 -72:2@250 +67/1@250 -67:4@375 +77/1@375 -77:6@500 +65/1@500 -65:8@625 +72/1@625 -72:10@750 +77/1@750 -77:12@875');
 assert.ok(report.steps.some(step=>step.stop),'the worklet reported the stop');
 assert.equal(generators.owners.size,0,'nothing left sounding');
});

test('a restart that keeps the step carries on mid-phrase (drafts plan D1)',()=>{
 const {report}=assertPlays({transport:transportWith({masterBpm:120,game:{rate:4}}),sequence:sequenceForStyle('action'),route:'sid1',ms:490,gameStep:5},
  '+67/1@0 -67:0@125 +72/1@125 -72:2@250 +79/1@250 -79:4@375 +60/1@375');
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
 assertPlays({transport:transportWith({masterBpm:126,game:{rate:2}},[]),sequence:sequenceForStyle('action'),route:'sid1',preview:true,octave:4,ms:1400},
  '+60/1@0 -60:0@238.1 +72/1@238.1 -72:2@476.19 +67/1@476.19 -67:4@714.29 +72/1@714.29 -72:6@952.38 +60/1@952.38 -60:8@1190.48 +67/1@1190.48');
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

test('Root Arp on: releasing the root key re-picks the root from the keys still held, for the next Game step',()=>{
 const transport=transportWith({masterBpm:120,arp:{rate:1,pattern:'down'},game:{rate:4}},[60,64,67])();
 const sequence=defaultSequence();
 sequence.steps=sequence.steps.map(step=>({...step,offset:0,gate:true,duration:100}));
 const {calls}=runWorklet({transport,sequence,route:'sid1',root:true,ms:490,changes:[[200,(generators,frame)=>{
  transport.set({notes:{held:[60,64]}});
  generators.control({action:'release-root',note:67},transport.getState(),frame);
 }]]});
 assert.deepEqual(ons(calls),[67,67,60,60],'the second step of the pattern: down from 64 is 60');
});

// ---- G5b: Root Arp alone ----

const CHORD_FIRST_INVERSION={enabled:true,shape:'major',inversion:1};
const C_MAJOR_LOCKED={tonic:0,id:'major',lock:true};

test('Root Arp alone: each order, one note at a time on the beat',()=>{
 for(const [pattern,order] of [['up',[60,64,67,71,60,64,67,71]],['down',[71,67,64,60,71,67,64,60]],['updown',[60,64,67,71,67,64,60,64]]])for(const rate of [1,4]){
  const stepMs=60000/120/rate;
  const expected=order.flatMap((note,i)=>[...(i?['-'+order[i-1]+':'+2*(i-1)+'@'+i*stepMs]:[]),'+'+note+'/2@'+i*stepMs]);
  assertPlays({transport:transportWith({masterBpm:120,arp:{pattern,rate}},[60,64,67,71]),game:false,root:true,arpRoute:'sid2',ms:7.9*stepMs},expected.join(' '));
 }
});

test('Root Arp alone: one layer per chip; a disabled chip is skipped',()=>{
 const {report}=assertPlays({transport:transportWith({masterBpm:120,arp:{rate:4}},[60,64]),game:false,root:true,
  arpRoute:'all',enabled:[true,false,true],ms:490},
  '+60/1L@0 +60/3L@0 -60:0@125 -60:1@125 +64/1L@125 +64/3L@125 -64:4@250 -64:5@250 +60/1L@250 +60/3L@250 -60:8@375 -60:9@375 +64/1L@375 +64/3L@375');
 assert.ok(report.counts.skipped['voice-disabled']>0,'SID 2 is off');
 assertPlays({transport:transportWith({masterBpm:120,arp:{rate:4}},[60,64]),game:false,root:true,arpRoute:'layer',ms:370},
  '+60/1L@0 +60/2L@0 +60/3L@0 -60:0@125 -60:1@125 -60:2@125 +64/1L@125 +64/2L@125 +64/3L@125 -64:6@250 -64:7@250 -64:8@250 +60/1L@250 +60/2L@250 +60/3L@250');
});

test('Root Arp alone follows its own route, not the Game Arp\'s',()=>{
 const {report}=assertPlays({transport:transportWith({masterBpm:120,arp:{rate:4}},[60]),game:false,root:true,route:'sid1',arpRoute:'sid3',ms:370},
  '+60/3@0 -60:0@125 +60/3@125 -60:2@250 +60/3@250');
 assert.ok(report.events.every(event=>event[2]==='arp'));
});

test('Root Arp alone: scale lock, keys added and released mid-run, and a start mid-pattern',()=>{
 for(const [chord,expected] of [[null,
  '+65/1@0 -65:0@125 +60/1@125 -60:2@250 +65/1@250 -65:4@375 +69/1@375 -69:6@500 +60/1@500 -60:8@625 +69/1@625 -69:10@750 +69/1@750 -69:12@875 +62/1@875'],[CHORD_FIRST_INVERSION,
  '+77/1@0 -77:0@125 +69/1@125 -69:2@250 +76/1@250 -76:4@375 +81/1@375 -81:6@500 +73/1@500 -73:8@625 +76/1@625 -76:10@750 +81/1@750 -81:12@875 +66/1@875']]){
  assertPlays({transport:transportWith({masterBpm:120,arp:{rate:4},scale:C_MAJOR_LOCKED},[61,66]),game:false,root:true,arpRoute:'sid1',chord,ms:990,arpStep:5,
   changes:t=>[[156,()=>t.set({notes:{held:[61,66,70]}})],[531,()=>t.set({notes:{held:[70]}})],[781,()=>t.set({notes:{held:[70,62]}})]]},expected);
 }
});

test('Root Arp with Chord plays the chord\'s own tones, also outside a locked scale',()=>{
 const {calls}=runWorklet({transport:transportWith({masterBpm:120,arp:{rate:4},scale:C_MAJOR_LOCKED},[62])(),
  game:false,root:true,arpRoute:'sid1',chord:CHORD_FIRST_INVERSION,ms:490});
 assert.deepEqual(ons(calls),[66,69,74,66],'F sharp, A, D');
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

// ---- Voices got ready ahead of a step (agents/synth-notes-on-time-plan.md, S3) ----

/** A run that logs [what, chips, ms] for prepare, unprepare and play. */
function startPrepared(patch,held,message,{firstAt=0.1}={}){
 const transport=transportWith(patch,held)(),log=[];let frame=0,tokens=0;
 const at=()=>frame*1000/RATE;
 const notes={ready:true,play(note,options){log.push(['play',options.chipMask.join(),at()]);return {token:++tokens}},release(){log.push(['release','',at()])},
  prepare(options,token){log.push(['prepare',options.chipMask.join(),at(),token])},unprepare(){log.push(['unprepare','',at()])}};
 const generators=createWorkletGenerators({sampleRate:RATE,notes});
 generators.control({action:'run',run:1,firstAt,...message},transport.getState(),0);
 return {transport,generators,log,only:what=>log.filter(entry=>entry[0]===what),
  runTo(ms){for(;at()<ms;frame+=BLOCK)generators.block(frame+BLOCK,transport.getState())},
  control:message=>generators.control(message,transport.getState(),frame)};
}
const GAME_ONLY={gameOn:true,route:'sid1'};
const phraseOf=(gates,duration=75)=>{const sequence=defaultSequence();sequence.length=4;
 gates.forEach((gate,i)=>{sequence.steps[i]={offset:0,gate,duration}});return sequence};
const BLOCK_MS=BLOCK*1000/RATE;
/** Ready at least the SID's 33.3 ms ahead, and no more than 37 ms and a block. */
const assertAhead=(prepared,stepMs)=>assert.ok(stepMs-prepared>=34&&stepMs-prepared<=37+2*BLOCK_MS,prepared+' ms for the step at '+stepMs);

test('the voices of each step that sounds get ready once, about 37 ms ahead; none before a rest',()=>{
 for(const message of [GAME_ONLY,ROOT_ONLY]){
  const player=startPrepared({masterBpm:120,arp:{rate:4},game:{rate:4,sequence:phraseOf([true,true,false,true])}},[60],message);
  player.runTo(590);// steps at 100, 225, 350 and 475 ms
  const steps=message.gameOn?[100,225,475]:[100,225,350,475];
  const ready=player.only('prepare').map(([,,ms])=>ms).filter(ms=>ms<540);
  assert.equal(ready.length,steps.length);
  steps.forEach((step,i)=>assertAhead(ready[i],step));
 }
});

test('a step shorter than that gets ready one block after the last',()=>{
 const player=startPrepared({masterBpm:240,game:{rate:8,sequence:phraseOf([true,true,true,true],100)}},[60],GAME_ONLY);
 player.runTo(200);// 31.25 ms steps
 const plays=player.only('play').map(([,,ms])=>ms),ready=player.only('prepare').map(([,,ms])=>ms);
 assert.ok(plays.length>=3);
 plays.slice(0,-1).forEach((ms,i)=>assert.ok(Math.abs(ready[i+1]-ms-BLOCK_MS)<0.01,'step '+i));
});

test('each SID of the route gets ready, without the disabled ones, for the note that will be released',()=>{
 const player=startPrepared({masterBpm:120,game:{rate:4,sequence:phraseOf([true,true,true,true],100)}},[60],{gameOn:true,route:'all',voiceEnabled:[true,false,true]});
 player.runTo(200);
 assert.deepEqual(player.only('prepare').map(([,chips,,token])=>[chips,token]),[['0',null],['2',null],['0',1],['2',2]]);
});

test('a changed route gets the new SIDs ready',()=>{
 const player=startPrepared({masterBpm:120,game:{rate:4}},[60],GAME_ONLY);
 player.runTo(70);
 player.control({action:'config',route:'sid3'});
 player.runTo(80);
 assert.deepEqual(player.only('prepare').map(([,chips])=>chips),['0','2']);
 assert.equal(player.only('unprepare').length,1);
});

test('when the last key goes or the run stops, voices got ready are given back before the note is released',()=>{
 const letGo=player=>player.transport.set({notes:{held:[]}});
 for(const [message,end] of [
  [GAME_ONLY,player=>letGo(player)],
  [GAME_ONLY,player=>player.control({action:'stop'})],
  [ROOT_ONLY,player=>{letGo(player);player.control({action:'release-root',note:60})}]]){
  const player=startPrepared({masterBpm:120,arp:{rate:4},game:{rate:4,sequence:phraseOf([true,true,true,true],100)}},[60],message);
  player.runTo(200);
  assert.equal(player.log.at(-1)[0],'prepare');
  const from=player.log.length;
  end(player);player.runTo(300);
  const after=player.log.slice(from).map(([what])=>what);
  assert.deepEqual(after,['unprepare','release']);
 }
});

test('a phrase the Root Arp restarts gets ready for its first step, not for the rest it replaces',()=>{
 // 1/16 steps, a root every two: the phrase never reaches its third step, a rest.
 const player=startPrepared({masterBpm:120,arp:{rate:2,gameTrigger:'every-step'},game:{rate:4,sequence:phraseOf([true,true,false,false])}},[60],{...GAME_ONLY,rootOn:true});
 player.runTo(590);
 const ready=player.only('prepare').map(([,,ms])=>ms).filter(ms=>ms<540);
 assert.equal(ready.length,4);
 [100,225,350,475].forEach((step,i)=>assertAhead(ready[i],step));
});

// ---- Page side: performance-play.js in worklet mode, Prefs, panel line, key release ----

function mountArps({root=false,gameOn=true,drumGrid=()=>null}={}){
 const restoreDocument=installFakeDocument();
 const clock=fakeClock();
 const transport=createTransportState();
 transport.set({masterBpm:120,game:{rate:4},arp:{rate:1},notes:{held:[60]}});
 const arps=fakeArpWorklet(clock),played=[],keys=[],enabled={root,game:gameOn};
 const {$}=fakeDom({gameArpStyle:{value:'action',selectedOptions:[{text:'Action'}]}});
 let activeSeqStep=-1;
 const api=mountPerformance({
  $,names:NAMES,keyboardState:{octave:3},
  arp:{step:0},game:{step:0},directOwned:new Map(),performanceNote:note=>note,
  play:(note,source)=>played.push(['on',note,source]),stop:(note,source)=>played.push(['off',note,source]),
  silenceSidOutput:()=>{},refreshPresetDirty:()=>{},
  getArpKeyVisual:()=>({show:(note,kind)=>keys.push(['show',note,kind]),clear:kind=>keys.push(['clear',kind])}),
  gameEnabled:()=>enabled.game,arpEnabled:()=>enabled.root,drumGrid,
  activeNotes:()=>transport.activeNotes(),
  latchOn:()=>false,isSeqPreview:()=>false,setSeqPreview:()=>{},
  getActiveSeqStep:()=>activeSeqStep,setActiveSeqStep:value=>{activeSeqStep=value},
  performanceArp:{set:()=>{}},transport,workletGenerators:arps.workletGenerators,...clock
 });
 /** The worklet's report of step n, which it played at `at` ms. */
 const report=(kind,n,at=clock.now())=>api.applyWorkletReport({steps:[{run:arps.currentRun(),clock:kind,n,frame:at,stepIndex:0,highlight:{},
  status:{type:kind,index:0,note:60,root:60,count:1}}]});
 return {api,$,clock,posted:arps.posted,played,keys,enabled,report,syncs:arps.syncs,
  restoreDocument,getStep:()=>activeSeqStep};
}

test('arps on the page: the page sends one run that starts at once, then nothing; the worklet leads',()=>{
 const page=mountArps({root:true});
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

test('arps on the page: the page\'s grid follows the worklet after an audio dropout, for drums started later',()=>{
 const page=mountArps();
 try{
  page.api.restartGenerators();
  page.clock.advance(600);
  // Step 2 was due at 250 ms and sounded at 540 ms.
  page.report('game',2,540);
  assert.equal(page.api.generatorGrid().delayToGrid(),65,'step 3 is due at 665 ms');
  assert.equal(page.api.generatorGrid().delayToGrid(100),190);
 }finally{page.restoreDocument()}
});

test('arps on the page with drums in step: the drums lead; their steps sync each arp that is on, its reports do not',()=>{
 let drums={delayToGrid:()=>0};
 const page=mountArps({root:true,drumGrid:()=>drums});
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

test('Root Arp alone on the page: one run without the Game Arp, nothing played by the page',()=>{
 const page=mountArps({root:true,gameOn:false,drumGrid:()=>({delayToGrid:()=>0})});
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

test('Root Arp alone on the page: each way of stopping ends the run once',()=>{
 for(const end of ['gameStop','stopArpClock','stopGenerators']){
  const page=mountArps({root:true,gameOn:false});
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

test('arps on the page: turning the Game Arp on and off mid-run starts a new run each time',()=>{
 const page=mountArps({root:true,gameOn:false});
 try{
  page.api.restartGenerators();
  for(const on of [true,false]){
   page.enabled.game=on;
   const before=page.posted.length;
   page.api.restartGenerators();
   assert.deepEqual(page.posted.slice(before).map(message=>[message.action,message.gameOn]),[['stop',undefined],['run',on]]);
  }
  page.api.applyWorkletReport({steps:[{run:3,clock:'root',highlight:{},status:{type:'idle'}}]});
  assert.equal(page.api.generatorGrid().ms,500,'only the Root Arp\'s grid is left');
 }finally{page.restoreDocument()}
});

test('worklet reports drive the step highlight, key highlight and status; stale runs are ignored',()=>{
 const page=mountArps({root:true});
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

test('letting go of a key asks the worklet to re-pick the root, while a Root Arp run is on and Latch is off',()=>{
 const release=({running=true,rootOn=true,latch=false})=>{
  const released=[],transport=createTransportState();
  transport.set({notes:{held:[60,64]}});
  createKeyGesture({audioTiming:{},sidEventLog:{enabled:false,add(){}},getSidContext:()=>({state:'running'}),
   sidMusicalInputBlocked:()=>false,armSidResume(){},hasController:()=>true,countKeyPress(){},
   activeNotes:()=>transport.activeNotes(),generatorsRunning:()=>running,workletRunning:()=>running,gameEnabled:()=>true,arpEnabled:()=>rootOn,
   latchOn:()=>latch,directOwned:new Map(),play(){},stop(){},restartGenerators(){},stopGenerators(){},
   isSeqPreview:()=>false,performanceNote:note=>note,
   $:()=>({textContent:''}),transport,releaseWorkletRoot:note=>released.push(note)}).keyUp(64);
  return released;
 };
 assert.deepEqual(release({}),[64]);
 assert.deepEqual([release({running:false}),release({rootOn:false}),release({latch:true})],[[],[],[]]);
});

test('Audio timing line for the arps: who plays them, with the run\'s figures',()=>{
 assert.doesNotMatch(formatWorkletGameArp({active:false,reason:'not-loaded'}),/audio clock|steps/);
 assert.notEqual(formatWorkletGameArp({active:false,reason:'not-loaded'}),formatWorkletGameArp(null),'the reason shows');
 const line=formatWorkletGameArp({active:true,playing:true,steps:12,notes:9,leadMs:-4.5,skipped:{'voice-disabled':2},
  syncs:3,shiftMaxMs:12.25,syncSkipped:1,error:null});
 assert.match(line,/audio clock/);
 for(const figure of ['12 steps','9 notes','-4.5 ms','voice-disabled 2','3×','12.3 ms'])assert.ok(line.includes(figure),figure);
});

test('the worklet processor plays the Game Arp from a queued run, in order with note ops, and reports steps',async()=>{
 const source=readFileSync(new URL('../src/residfp-worklet.js',import.meta.url),'utf8');
 const {default:sequencer}=await import('../src/sequencer-worklet-modules.js');
 assert.equal(sequencer.version,12);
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
 assertPlays({transport:transportWith({masterBpm:240,game:{rate:16}},[60]),sequence,route:'sid1',ms:120},
  '+60/1@0 -60:0@14.84 +65/1@15.63 -65:2@29.69 +67/1@31.25 -67:4@46.09 +72/1@46.88 -72:6@62.5 +60/1@62.5 -60:8@77.34 +65/1@78.13 -65:10@92.19 +67/1@93.75 -67:12@108.59 +72/1@109.38');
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

test('G4 Every root step: each Root step restarts the phrase on its root',()=>{
 const {calls}=runWorklet({transport:transportWith({masterBpm:120,arp:{rate:0.5,pattern:'up',gameTrigger:'every-step'},game:{rate:4}},[60,64,67])(),
  sequence:g4Sequence(),route:'sid1',root:true,ms:3990});
 const first8=G4_OFFSETS.slice(0,8);
 assert.deepEqual(ons(calls),[...first8.map(o=>60+o),...first8.map(o=>64+o),...first8.map(o=>67+o),...first8.map(o=>60+o)]);
});

test('G4 New root only: the phrase restarts when the root changes, runs on when it repeats',()=>{
 // One held note: the root never changes, so the 16-step phrase runs through.
 const {calls:same}=runWorklet({transport:transportWith({masterBpm:120,arp:{rate:0.5,gameTrigger:'new-root'},game:{rate:4}},[60])(),
  sequence:g4Sequence(),route:'sid1',root:true,ms:3990});
 assert.deepEqual(ons(same),[...G4_OFFSETS,...G4_OFFSETS].map(o=>60+o));
 const {calls:moving}=runWorklet({transport:transportWith({masterBpm:120,arp:{rate:0.5,pattern:'up',gameTrigger:'new-root'},game:{rate:4}},[60,64])(),
  sequence:g4Sequence(),route:'sid1',root:true,ms:1990});
 const first8=G4_OFFSETS.slice(0,8);
 assert.deepEqual(ons(moving),[...first8.map(o=>60+o),...first8.map(o=>64+o)]);
});

test('G4 Phrase start: no restart; the new root is taken when the phrase comes round',()=>{
 const {calls}=runWorklet({transport:transportWith({masterBpm:120,arp:{rate:0.5,pattern:'up',gameTrigger:'phrase-start'},game:{rate:4}},[60,64])(),
  sequence:g4Sequence(),route:'sid1',root:true,ms:3990});
 // Root steps at 0, 1, 2, 3 s pick 60, 64, 60, 64; the phrase boundaries (0 s, 2 s) take 60 both times.
 assert.deepEqual(ons(calls),[...G4_OFFSETS,...G4_OFFSETS].map(o=>60+o));
});
