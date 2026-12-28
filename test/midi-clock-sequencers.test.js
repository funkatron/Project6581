// MIDI clock as the tempo source: the sequencers' optional tempoClock, and the optional
// step length on the worklet's run and sync messages (audio output plan, step A3b).
import test from 'node:test';
import assert from 'node:assert/strict';
import {mountPerformance} from '../src/performance-play.js';
import {mountDrumPerformance} from '../src/drum-performance.js';
import {createDrumShadow,createShadowComparator} from '../src/sequencer-shadow.js';
import {createWorkletGenerators} from '../src/worklet-generators.js';
import {createMidiClockFollower} from '../src/midi-clock-follow.js';
import {createTransportState} from '../src/transport-state.js';
import {fakeDom,installFakeDocument,fakeClock} from './fixtures/fake-dom.mjs';

const RATE=48000;
const STEP_127_5=60000/127.5/4;// 117.647 ms: a 1/16 at 127.5 BPM

/** A tempoClock that records what the sequencers ask of it. */
function fakeTempoClock(stepMs=()=>null){
 const calls=[];
 return {calls,stepMs:rate=>stepMs(rate),
  follow:(key,timer,rate)=>calls.push(['follow',key,rate,timer.running]),
  release:key=>calls.push(['release',key]),
  poll:now=>calls.push(['poll',now])};
}
function mountDrums({transportPatch={},tempoClock,shadow,workletDrums=false}={}){
 const transport=createTransportState();
 transport.set(transportPatch);
 const drum={step:0,timer:null,running:false,worklet:false};
 const clock=fakeClock();
 const indexes=[];
 const dom=fakeDom();
 const api=mountDrumPerformance({$:dom.$,drum,transport,triggerDrumStep:()=>{},stopDrumVoices:()=>{},
  onStep:index=>{if(index>=0)indexes.push([index,clock.now()])},tempoClock,shadow,workletDrums:()=>workletDrums,...clock});
 return {api,drum,clock,transport,indexes,status:dom.$('drumStatus')};
}

test('drums: the clock tempo is used with Sync on and ignored with Sync off',()=>{
 const tempoClock=fakeTempoClock(rate=>500/rate*4/4);// 125 ms at 1/16, 250 at 1/8
 const synced=mountDrums({transportPatch:{masterBpm:90,drum:{rate:4,sync:true}},tempoClock});
 synced.api.drumStart();
 synced.clock.advance(260);
 assert.deepEqual(synced.indexes.map(([,at])=>at),[0,125,250]);
 assert.deepEqual(tempoClock.calls.filter(call=>call[0]==='follow'),[['follow','drum',4,true]]);
 assert.ok(tempoClock.calls.some(call=>call[0]==='poll'),'poll runs from the step callback');
 synced.api.drumStop();
 assert.deepEqual(tempoClock.calls.at(-1),['release','drum']);

 const local=fakeTempoClock(()=>125);
 const own=mountDrums({transportPatch:{masterBpm:90,drum:{rate:4,sync:false,localBpm:60}},tempoClock:local});
 own.api.drumStart();
 own.clock.advance(260);
 assert.deepEqual(own.indexes.map(([,at])=>at),[0,250],'60 BPM local tempo');
 assert.equal(local.calls.some(call=>call[0]==='follow'),false);
});

test('drums: no clock tempo yet means the master BPM, and the grid is still handed over to follow',()=>{
 const tempoClock=fakeTempoClock(()=>null);
 const {api,clock,indexes}=mountDrums({transportPatch:{masterBpm:150},tempoClock});
 api.drumStart();
 clock.advance(210);
 assert.deepEqual(indexes.map(([,at])=>at),[0,100,200]);
 assert.deepEqual(tempoClock.calls.filter(call=>call[0]==='follow'),[['follow','drum',4,true]]);
});

test('drums: drumStart({step, delayMs}) starts there, that far away, ignoring the arp phase lock',()=>{
 const tempoClock=fakeTempoClock(()=>125);
 const transport=createTransportState();
 const drum={step:0,timer:null,running:false,worklet:false};
 const clock=fakeClock();
 const indexes=[];
 const arpGrid={delayToGrid:()=>77};
 const api=mountDrumPerformance({$:fakeDom().$,drum,transport,triggerDrumStep:()=>{},stopDrumVoices:()=>{},
  onStep:index=>{if(index>=0)indexes.push([index,clock.now()])},tempoClock,arpGrid:()=>arpGrid,...clock});
 api.drumStart({step:8,delayMs:30});
 clock.advance(160);
 assert.deepEqual(indexes,[[8,30],[9,155]]);
 api.drumStart({step:19,delayMs:0});
 clock.advance(0);
 assert.equal(indexes.at(-1)[0],3,'step wraps at 16');
 api.drumStart();
 clock.advance(80);
 assert.deepEqual(indexes.at(-1),[0,clock.now()-3],'a plain start still waits for the arp grid (77 ms)');
});

test('drums: worklet messages carry stepMs only while the clock gives a tempo',()=>{
 const posted=[];
 let audio=0;
 const withClock=mountDrums({tempoClock:fakeTempoClock(()=>STEP_127_5),workletDrums:true,
  shadow:createShadowComparator({now:()=>audio,post:message=>posted.push(message)})});
 withClock.api.drumStart();
 withClock.clock.advance(50+STEP_127_5+1);
 const [run,...syncs]=posted;
 assert.equal(run.action,'run');
 assert.equal(run.stepMs,STEP_127_5);
 assert.equal(run.play,true);
 assert.ok(syncs.length>=2&&syncs.every(message=>message.action==='sync'&&message.stepMs===STEP_127_5));

 posted.length=0;
 const internal=mountDrums({tempoClock:fakeTempoClock(()=>null),workletDrums:true,
  shadow:createShadowComparator({now:()=>audio,post:message=>posted.push(message)})});
 internal.api.drumStart();
 internal.clock.advance(200);
 assert.ok(posted.length>=2);
 assert.ok(posted.every(message=>!('stepMs' in message)),'internal tempo: the messages are as before');
 assert.deepEqual(Object.keys(posted[0]),['type','source','action','run','step','firstAt','play']);
 assert.deepEqual(Object.keys(posted[1]),['type','source','action','run','n','at']);
});

test('drums end to end: a 127.5 BPM clock retimes the drum grid through the follower',()=>{
 const state={on:true};
 const follower=createMidiClockFollower({enabled:()=>state.on});
 const {api,clock,indexes}=mountDrums({transportPatch:{masterBpm:120},tempoClock:follower});
 const gap=60000/127.5/24;
 let next=0,count=-1;
 const run=ticks=>{for(let i=0;i<ticks;i++){if(next>clock.now())clock.advance(next-clock.now());follower.message([0xf8],next);count++;next+=gap}};
 run(24);
 api.drumStart({delayMs:0});
 follower.pin('drum',count);
 const startedAt=clock.now();
 run(24*8);
 const times=indexes.map(([,at])=>at-startedAt);
 assert.ok(times.length>=30,'steps: '+times.length);
 times.forEach((at,n)=>assert.ok(Math.abs(at-n*STEP_127_5)<0.05,'step '+n+' at '+at+', wanted '+n*STEP_127_5));
});

function mountArps({transportPatch={},tempoClock,workletGenerators=null,gameOn=true}={}){
 const restoreDocument=installFakeDocument();
 const clock=fakeClock();
 const {$}=fakeDom({gameArpStyle:{value:'custom',selectedOptions:[{text:'Custom'}]}});
 const transport=createTransportState();
 transport.set({...transportPatch,notes:{held:[60,64,67]}});
 const plays=[];
 let api;
 try{
  api=mountPerformance({
   $,names:['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'],keyboardState:{octave:3},
   arp:{step:0,root:null,timer:null,last:null},game:{step:0,timer:null,last:null,gateTimer:null},directOwned:new Map(),
   play:(note,source)=>plays.push([source,clock.now()]),stop:()=>{},silenceSidOutput:()=>{},refreshPresetDirty:()=>{},
   getArpKeyVisual:()=>({show(){},clear(){}}),gameEnabled:()=>gameOn,arpEnabled:()=>true,
   activeNotes:()=>transport.activeNotes(),arpNotes:()=>transport.activeNotes().sort((a,b)=>a-b),latchOn:()=>false,
   isSeqPreview:()=>false,setSeqPreview(){},getActiveSeqStep:()=>-1,setActiveSeqStep(){},
   performanceArp:{set(){}},transport,tempoClock,workletGenerators,...clock
  });
 }finally{restoreDocument()}
 return {api,clock,plays,transport};
}

test('arps: both clocks take the clock tempo with Sync on, are followed, and are released on stop',()=>{
 const tempoClock=fakeTempoClock(rate=>STEP_127_5*4/rate);
 const {api,clock}=mountArps({transportPatch:{masterBpm:90,arp:{rate:2,sync:true},game:{rate:4}},tempoClock});
 clock.delays.length=0;
 api.restartGenerators();
 assert.deepEqual(clock.delays.slice(0,2).map(ms=>Math.round(ms*1000)/1000),[235.294,117.647]);
 assert.deepEqual(tempoClock.calls.filter(call=>call[0]==='follow'),[['follow','arp',2,true],['follow','game',4,true]]);
 api.stopGenerators();
 const released=tempoClock.calls.filter(call=>call[0]==='release').map(call=>call[1]);
 assert.ok(released.includes('arp')&&released.includes('game'));

 const own=fakeTempoClock(()=>100);
 const local=mountArps({transportPatch:{masterBpm:90,arp:{rate:2,sync:false,localBpm:60},game:{rate:4}},tempoClock:own});
 local.clock.delays.length=0;
 local.api.restartGenerators();
 assert.deepEqual(local.clock.delays.slice(0,2),[500,250],'local 60 BPM');
 assert.equal(own.calls.some(call=>call[0]==='follow'),false);
});

test('arps: restartGenerators({delayMs}) puts the first steps that far away',()=>{
 const {api,clock,plays}=mountArps({tempoClock:fakeTempoClock(()=>null)});
 api.restartGenerators({delayMs:40});
 assert.equal(plays.length,0);
 clock.advance(40);
 assert.ok(plays.length>=1&&plays.every(([,at])=>at===40));
});

/** mountArps() in worklet mode; report(clock, n) is the worklet's report of a step it just played. */
function mountWorkletArps(options){
 const sent=[];
 const workletGenerators={leadMs:50,active:()=>true,run:message=>{sent.push(['run',message]);return 1},
  sync:message=>sent.push(['sync',message]),stop(){},pageTimeOf:frame=>frame};
 const arps=mountArps({...options,workletGenerators});
 sent.length=0;
 arps.api.restartGenerators();
 const report=(clock,n)=>arps.api.applyWorkletReport({steps:[{run:1,clock,n,frame:arps.clock.now(),highlight:{},
  status:{type:clock,index:0,note:60,root:60,count:1},stepIndex:0}]});
 return {...arps,report,run:sent[0][1],syncs:()=>sent.filter(([kind])=>kind==='sync').map(([,message])=>message)};
}

test('arps in worklet mode: at the clock tempo each reported step sends one sync with the step length',()=>{
 const {clock,report,run,syncs}=mountWorkletArps({transportPatch:{arp:{rate:2,sync:true},game:{rate:4}},tempoClock:fakeTempoClock(rate=>500/rate)});
 assert.deepEqual([run.rootStepMs,run.gameStepMs],[250,125]);
 clock.advance(5);report('root',0);report('game',0);
 clock.advance(125);report('game',1);
 assert.deepEqual(syncs(),[{clock:'root',n:1,delayMs:245,stepMs:250},{clock:'game',n:1,delayMs:120,stepMs:125},{clock:'game',n:2,delayMs:120,stepMs:125}]);
});

test('arps in worklet mode: at the internal tempo the worklet leads, and nothing is sent',()=>{
 const {clock,report,run,syncs}=mountWorkletArps({transportPatch:{arp:{rate:2,sync:true},game:{rate:4}},tempoClock:fakeTempoClock()});
 assert.deepEqual(Object.keys(run),['rootOn','gameOn','seqPreview','delayMs']);
 for(let n=0;n<8;n++){report('game',n);clock.advance(140)}
 assert.deepEqual(syncs(),[]);
});

test('arps in worklet mode: a retimed MIDI clock reaches the worklet with the next reported step',()=>{
 const tempoClock=fakeTempoClock(rate=>500/rate);
 let grid=null;
 tempoClock.follow=(key,followed)=>{if(key==='game')grid=followed};
 const {clock,report,syncs}=mountWorkletArps({transportPatch:{arp:{rate:2,sync:true},game:{rate:4}},tempoClock});
 clock.advance(125);
 grid.retime({ms:100,firstAt:40});
 report('game',1);
 assert.deepEqual(syncs(),[{clock:'game',n:1,delayMs:15,stepMs:100}]);
});

test('Root Arp alone in worklet mode takes the clock tempo',()=>{
 const {report,run,syncs}=mountWorkletArps({gameOn:false,transportPatch:{arp:{rate:2,sync:true}},tempoClock:fakeTempoClock(rate=>500/rate)});
 assert.equal(run.rootStepMs,250);
 report('root',0);
 assert.deepEqual(syncs().map(message=>[message.clock,message.stepMs]),[['root',250]]);
});

test('worklet drum shadow: stepMs sets the step length; a new one keeps the next step and changes the spacing',()=>{
 const state=createTransportState().getState();// 120 BPM, 1/16: 6000 frames without stepMs
 const frames=shadow=>shadow.takeReport().steps.map(step=>step[2]);
 const plain=createDrumShadow(RATE);
 plain.control({action:'run',run:1,step:0,firstAt:0},state,0);
 plain.advance(18001,state);
 assert.deepEqual(frames(plain),[0,6000,12000,18000]);

 const shadow=createDrumShadow(RATE);
 shadow.control({action:'run',run:1,step:0,firstAt:0,stepMs:STEP_127_5},state,0);
 shadow.advance(12000,state);
 assert.deepEqual(frames(shadow),[0,5647,11294]);
 // Step 3 is due at 16941. A slower tempo arrives (125 ms = 6000 frames), in phase.
 shadow.control({action:'sync',run:1,n:3,at:16941/RATE,stepMs:125},state,12000);
 shadow.advance(16941+12001,state);
 const report=shadow.takeReport();
 assert.deepEqual(report.steps.map(step=>step[2]),[16941,22941,28941]);
 assert.equal(report.syncs,0,'no re-anchor: only the spacing changed');
 // A sync without stepMs leaves the step length alone.
 shadow.control({action:'sync',run:1,n:6,at:34941/RATE},state,30000);
 shadow.advance(34942,state);
 assert.deepEqual(frames(shadow),[34941]);
});

test('worklet drum shadow: 200 steps at 127.5 BPM with a sync per step never re-anchor',()=>{
 const state=createTransportState().getState();
 const shadow=createDrumShadow(RATE);
 const stepFrames=STEP_127_5*RATE/1000;
 shadow.control({action:'run',run:1,step:0,firstAt:0,stepMs:STEP_127_5},state,0);
 let syncs=0,last=null;
 for(let n=0;n<200;n++){
  const frame=Math.round(n*stepFrames);
  shadow.advance(frame+1,state);
  const report=shadow.takeReport();
  syncs+=report.syncs;
  last=report.steps.at(-1);
  assert.equal(last[2],frame,'step '+n);
  // The page's sync for the next step: where the clock says it is, read on a coarse audio clock.
  shadow.control({action:'sync',run:1,n:n+1,at:(n+1)*STEP_127_5/1000+(n%3-1)*0.002,stepMs:STEP_127_5},state,frame);
 }
 assert.equal(syncs,0);
});

test('worklet generators: rootStepMs/gameStepMs set the clocks; sync stepMs changes the spacing; gates follow',()=>{
 const transport=createTransportState();
 transport.set({masterBpm:120,game:{rate:4},notes:{held:[60]}});
 const state=transport.getState();
 const events=[];
 let tokens=0;
 const notes={ready:true,play:note=>{events.push(['on',note]);return {token:++tokens}},release:note=>events.push(['off',note])};
 const generators=createWorkletGenerators({sampleRate:RATE,notes});
 generators.control({action:'run',run:1,firstAt:0,gameOn:true,route:'sid1',rootStepMs:STEP_127_5*2,gameStepMs:STEP_127_5},state,0);
 generators.block(11295,state);
 assert.deepEqual(generators.takeReport().steps.filter(step=>step.clock==='game').map(step=>step.frame),[0,5647,11294]);
 generators.control({action:'sync',run:1,clock:'game',n:3,at:16941/RATE,stepMs:125},state,11295);
 generators.block(22942,state);
 const report=generators.takeReport();
 assert.deepEqual(report.steps.filter(step=>step.clock==='game').map(step=>step.frame),[16941,22941]);
 assert.equal(report.sync.game.syncs,0);

 // Without the fields the mirrored transport decides, as before.
 const plain=createWorkletGenerators({sampleRate:RATE,notes});
 plain.control({action:'run',run:1,firstAt:0,gameOn:true,route:'sid1'},state,0);
 plain.block(12001,state);
 assert.deepEqual(plain.takeReport().steps.filter(step=>step.clock==='game').map(step=>step.frame),[0,6000,12000]);
});

test('drum status line: the clock BPM with Sync on, the local or master BPM otherwise (A3c1)',()=>{
 const synced=mountDrums({transportPatch:{masterBpm:90,drum:{rate:4,sync:true}},tempoClock:fakeTempoClock(()=>STEP_127_5)});
 synced.api.drumStart();
 assert.equal(synced.status.dataset.bpm,'127.5');
 assert.equal(synced.status.dataset.tempoSource,'midi-clock');
 const own=mountDrums({transportPatch:{masterBpm:90,drum:{rate:4,sync:false,localBpm:60}},tempoClock:fakeTempoClock(()=>STEP_127_5)});
 own.api.drumStart();
 assert.equal(own.status.dataset.bpm,'60');
 assert.equal(own.status.dataset.tempoSource,'internal');
 const plain=mountDrums({transportPatch:{masterBpm:90}});
 plain.api.drumStart();
 assert.equal(plain.status.dataset.bpm,'90');
 assert.equal(plain.status.dataset.tempoSource,'internal');
});
