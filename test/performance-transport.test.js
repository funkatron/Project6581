import test from 'node:test';
import assert from 'node:assert/strict';
import {mountPerformance} from '../src/performance-play.js';
import {mountDrumPerformance} from '../src/drum-performance.js';
import {createKeyGesture} from '../src/keyboard-input.js';
import {createTransportState} from '../src/transport-state.js';
import {defaultSequence,sequenceForStyle} from '../src/game-step-sequencer.js';
import {fakeDom,installFakeDocument,recordTimers,fakeClock} from './fixtures/fake-dom.mjs';

// Playback reads tempo, rates, Root Arp order, the Game Arp phrase, latch and held
// notes from transport-state, not the DOM.
// Each harness seeds the DOM with values that disagree with the transport, so a
// stray DOM read fails the test.
const MISLEADING_DOM={
 masterBpm:{value:'40'},arpBpm:{value:'40'},arpSync:{checked:false},
 arpRate:{value:'0.25'},gameRate:{value:'0.25'},arpPattern:{value:'random'},arpLatch:{checked:false},
 gameArpStyle:{value:'custom',selectedOptions:[{text:'Custom'}]}
};

function mountPlay({transportPatch={},held=[60,64,67],game=false,root=false,seq=defaultSequence(),latch=false,directOwned=new Map(),restart=true,dom={},keepMountedPhrase=false,performanceNote=note=>note}={}){
 const restoreDocument=installFakeDocument();
 const timers=recordTimers();
 const clock=fakeClock();
 const {$}=fakeDom({...MISLEADING_DOM,...dom});
 const transport=createTransportState();
 transport.set({...transportPatch,arp:{...transportPatch.arp,latch},notes:{held}});
 const arpState={step:0,root:null,timer:null,last:null};
 const gameState={step:0,timer:null,last:null,gateTimer:null};
 const plays=[],stops=[],visual=[],arpSets=[];
 let seqPreview=false,activeSeqStep=-1,latchOn=latch;
 let api;
 try{
  api=mountPerformance({
   $,names:['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'],keyboardState:{octave:3},
   arp:arpState,game:gameState,directOwned,performanceNote,
   play:(note,source)=>plays.push([note,source]),stop:(note,source)=>stops.push([note,source]),
   silenceSidOutput:()=>{},refreshPresetDirty:()=>{},
   getArpKeyVisual:()=>({show:(note,kind)=>visual.push(['show',note,kind]),clear:kind=>visual.push(['clear',kind])}),
   gameEnabled:()=>game,arpEnabled:()=>root,
   activeNotes:()=>transport.activeNotes(),arpNotes:()=>transport.activeNotes().sort((a,b)=>a-b),
   latchOn:()=>latchOn,
   isSeqPreview:()=>seqPreview,setSeqPreview:value=>{seqPreview=value},
   getActiveSeqStep:()=>activeSeqStep,setActiveSeqStep:value=>{activeSeqStep=value},
   performanceArp:{set:patch=>arpSets.push(patch)},transport,
   ...clock
  });
  // mountPerformance loads the selected built-in phrase; tests start from `seq`.
  if(!keepMountedPhrase){transport.setSequence(seq);api.renderSequenceSteps()}
  timers.intervals.length=0;timers.timeouts.length=0;clock.delays.length=0;
  if(restart)api.restartGenerators();
 }finally{
  timers.restore();restoreDocument();
 }
 return {api,timers,clock,plays,stops,visual,arpSets,arpState,gameState,transport,$,
  setLatch:value=>{latchOn=value},isSeqPreview:()=>seqPreview};
}

test('Root Arp and Game Arp timers use independent transport rates',()=>{
 const {clock}=mountPlay({root:true,game:true,transportPatch:{masterBpm:120,arp:{rate:2,sync:true},game:{rate:4}}});
 assert.deepEqual(clock.delays,[250,125]);
});

test('arp clocks follow the local Arp BPM when Sync is off',()=>{
 const {clock}=mountPlay({root:true,transportPatch:{masterBpm:200,arp:{rate:1,sync:false,localBpm:60}}});
 assert.deepEqual(clock.delays,[1000]);
});

test('Root Arp order comes from the transport',()=>{
 const {plays}=mountPlay({root:true,held:[60,64,67],transportPatch:{arp:{pattern:'down'}}});
 assert.deepEqual(plays,[[67,'arp']]);
});

test('high-rate Game Arp gates have no artificial 20 ms minimum',()=>{
 const seq=defaultSequence();
 seq.steps[0]={...seq.steps[0],gate:true,duration:25};
 const {timers,plays}=mountPlay({game:true,seq,transportPatch:{masterBpm:240,arp:{sync:true},game:{rate:32}}});
 assert.equal(plays.length,1);
 assert.equal(timers.timeouts.length,1);
 assert.ok(Math.abs(timers.timeouts[0].ms-60000/240/32*0.25)<1e-9,'~1.95 ms quarter gate');
});

test('releasing the Root Arp root reselects with the transport order and adds no tick',()=>{
 const arp={step:0,root:67,timer:null,last:null};
 const transport=createTransportState();
 transport.set({arp:{pattern:'down'},notes:{held:[60,64,67]}});
 let restarts=0;
 const gesture=createKeyGesture({
  audioTiming:{},sidEventLog:{enabled:false,add:()=>{}},
  getSidContext:()=>({state:'running'}),sidMusicalInputBlocked:()=>false,
  armSidResume:()=>{},hasController:()=>true,countKeyPress:()=>{},
  activeNotes:()=>transport.activeNotes(),arp,game:{step:0,timer:null,last:null,gateTimer:null},
  gameEnabled:()=>false,arpEnabled:()=>true,latchOn:()=>false,directOwned:new Map(),
  play:()=>{},stop:()=>{},restartGenerators:()=>{restarts++},stopGenerators:()=>{},
  gameRestart:()=>{},arpStopVoice:()=>{},arpNotes:()=>transport.held,
  isSeqPreview:()=>false,performanceNote:note=>note,
  $:fakeDom(MISLEADING_DOM).$,transport
 });
 gesture.keyUp(67);
 assert.equal(arp.root,64);
 assert.equal(restarts,0);
});

test('drum clock uses transport rate and master BPM',()=>{
 const {$}=fakeDom({drumRate:{value:'0.25'},drumSync:{checked:false},drumBpm:{value:'40'}});
 const transport=createTransportState();
 transport.set({masterBpm:150,drum:{rate:4,sync:true}});
 const drum={step:0,timer:null,running:false};
 const clock=fakeClock();
 const api=mountDrumPerformance({
  $,drum,transport,
  triggerDrumStep:()=>{},stopDrumVoices:()=>{},
  ...clock
 });
 api.drumStart();
 transport.set({drum:{sync:false,localBpm:60,rate:2}});
 $('drumRate').dispatch('change');
 assert.deepEqual(clock.delays,[100,500]);
 assert.match($('drumStatus').textContent,/60 BPM · 1\/8/);
});

test('mountDrumPerformance requires a transport',()=>{
 assert.throws(()=>mountDrumPerformance({$:fakeDom().$,drum:{}}),/requires transport/);
});

test('Game trigger Phrase start: the Root Arp root changes only on a phrase boundary',()=>{
 const seq=defaultSequence();
 seq.length=4;
 seq.steps[0]={offset:12,gate:true,duration:100};
 const {plays,arpState,gameState,clock,transport}=mountPlay({root:true,game:true,held:[60,64],seq,transportPatch:{arp:{pattern:'up',gameTrigger:'phrase-start'}}});
 // First arp tick sets the root; the Game Arp voices root+12 on step 1.
 assert.equal(arpState.root,60);
 assert.deepEqual(plays,[[72,'game']]);
 const [arpStep]=clock.timerFns(); // the Root Arp clock starts first
 const saved=recordTimers();
 try{
  clock.run(arpStep); // game.step 1: mid-phrase, root holds
  assert.equal(arpState.root,60);
  gameState.step=4;clock.run(arpStep); // phrase boundary: root follows the arp
  assert.equal(arpState.root,60,'up order wraps back to 60 on the third tick');
  gameState.step=8;clock.run(arpStep);
  assert.equal(arpState.root,64);
 }finally{saved.restore()}
 assert.equal(transport.sequence.length,4);
});

test('step editor writes pitch, gate and length edits to the transport phrase',()=>{
 const {$,transport}=mountPlay({restart:false});
 const cell=$('seqGrid').children[2];
 const [,pitchWrap,gate,lengthWrap]=cell.children;
 const pitch=pitchWrap.children[0],length=lengthWrap.children[0];
 pitch.value='7';pitch.dispatch('input');
 gate.dispatch('click');
 length.value='40';length.dispatch('input');
 assert.deepEqual(transport.sequence.steps[2],{offset:7,gate:false,duration:40});
 assert.equal($('gameArpStyle').value,'custom');
 assert.equal(gate.getAttribute('aria-pressed'),'false');
 $('seqLength').value='8';
 const timers=recordTimers(),restoreDocument=installFakeDocument();
 try{$('seqLength').dispatch('change')}finally{timers.restore();restoreDocument()}
 assert.equal(transport.sequence.length,8);
});

test('Latch on keeps held keys; Latch off clears the latched set',()=>{
 const {$,transport,setLatch}=mountPlay({root:true,held:[60,64],restart:false});
 setLatch(true);
 const timers=recordTimers();
 try{
  $('arpLatch').dispatch('change');
  assert.equal(transport.arp.latch,true);
  assert.deepEqual(transport.latched,[60,64]);
  setLatch(false);
  $('arpLatch').dispatch('change');
 }finally{timers.restore()}
 assert.equal(transport.arp.latch,false);
 assert.deepEqual(transport.latched,[]);
 assert.deepEqual(transport.held,[60,64]);
});

// With an arp running, the restart after Clear releases direct notes by design;
// this covers the arps-off case where Clear must touch only the latched set.
test('clear latch preserves physical keys and direct notes',()=>{
 const directOwned=new Map([[48,48]]);
 const {$,transport}=mountPlay({held:[60],latch:true,directOwned,restart:false});
 transport.set({notes:{latched:[60,67]}});
 const timers=recordTimers();
 try{$('arpClear').dispatch('click')}finally{timers.restore()}
 assert.deepEqual(transport.latched,[]);
 assert.deepEqual(transport.held,[60]);
 assert.deepEqual([...directOwned.keys()],[48]);
 assert.equal($('arpStatus').textContent,'Latch cleared');
});

test('turning both arps off returns held keys to direct sound and drops the latch',()=>{
 const directOwned=new Map();
 const {api,plays,transport}=mountPlay({held:[60,64],latch:true,directOwned,restart:false});
 transport.set({notes:{latched:[72]}});
 const timers=recordTimers();
 try{api.restartGenerators()}finally{timers.restore()}
 assert.deepEqual(plays,[[60,undefined],[64,undefined]]);
 assert.deepEqual([...directOwned.keys()],[60,64]);
 assert.deepEqual(transport.latched,[]);
});

test('Stop on the step sequencer clears held and latched notes',()=>{
 const {$,transport}=mountPlay({game:true,held:[60],restart:false});
 transport.set({notes:{latched:[60]}});
 const timers=recordTimers();
 try{$('seqStop').dispatch('click')}finally{timers.restore()}
 assert.deepEqual(transport.getState().notes,{held:[],latched:[]});
});

test('latching key presses: first key of a new chord replaces the latched set',()=>{
 const arp={step:0,root:null,timer:null,last:null};
 const transport=createTransportState();
 transport.set({arp:{latch:true}});
 const gesture=createKeyGesture({
  audioTiming:{},sidEventLog:{enabled:false,add:()=>{}},
  getSidContext:()=>({state:'running'}),sidMusicalInputBlocked:()=>false,
  armSidResume:()=>{},hasController:()=>false,countKeyPress:()=>{},
  activeNotes:()=>transport.activeNotes(),arp,game:{step:0,timer:{},last:null,gateTimer:null},
  gameEnabled:()=>false,arpEnabled:()=>true,latchOn:()=>transport.arp.latch,directOwned:new Map(),
  play:()=>{},stop:()=>{},restartGenerators:()=>{},stopGenerators:()=>{},
  gameRestart:()=>{},arpStopVoice:()=>{},arpNotes:()=>transport.activeNotes(),
  isSeqPreview:()=>false,performanceNote:note=>note,$:fakeDom().$,transport
 });
 gesture.keyDown(60);gesture.keyDown(64);
 gesture.keyUp(60);gesture.keyUp(64);
 assert.deepEqual(transport.held,[]);
 assert.deepEqual(transport.latched,[60,64]);
 assert.deepEqual(transport.activeNotes(),[60,64]);
 gesture.keyDown(67);
 assert.deepEqual(transport.latched,[67]);
});

// --- Converted from source-text assertions in arp-key-integration / step-sequencer-ui ---

function withTimers(fn){
 const timers=recordTimers(),restoreDocument=installFakeDocument();
 try{fn(timers)}finally{timers.restore();restoreDocument()}
 return timers;
}

test('mount loads the selected built-in Game Arp phrase into the transport',()=>{
 const {transport,$}=mountPlay({restart:false,keepMountedPhrase:true,dom:{gameArpStyle:{value:'action',selectedOptions:[{text:'Action'}]}}});
 assert.deepEqual(transport.sequence,sequenceForStyle('action'));
 assert.match($('seqStatus').textContent,/^Action · \d+-step phrase/);
});

test('Game Arp voices root + step offset; with Game on, Root Arp only picks the root',()=>{
 const seq=defaultSequence();
 seq.steps[0]={offset:7,gate:true,duration:100};
 const {plays,visual,arpState}=mountPlay({root:true,game:true,held:[60],seq});
 assert.equal(arpState.root,60);
 assert.equal(arpState.last,null,'Root Arp does not sound while Game Arp is on');
 assert.deepEqual(plays,[[67,'game']]);
 assert.deepEqual(visual.filter(v=>v[0]==='show'),[['show',60,'root'],['show',67,'game']]);
});

test('arpeggiator release paths remove the key highlight',()=>{
 const {api,visual}=mountPlay({root:true,game:true,held:[60]});
 visual.length=0;
 withTimers(()=>{api.gameStop();api.arpStopVoice()});
 assert.deepEqual(visual,[['clear','game'],['clear','root']]);
});

test('direct polyphonic notes are released before an arpeggiator takes ownership',()=>{
 const directOwned=new Map([[60,60],[64,64]]);
 const {stops,plays}=mountPlay({root:true,held:[60,64],directOwned});
 assert.deepEqual(stops.filter(([,source])=>source===undefined),[[60,undefined],[64,undefined]]);
 assert.equal(directOwned.size,0);
 assert.deepEqual(plays,[[60,'arp']]);
});

test('with no notes and no preview, arps report it and start no clocks',()=>{
 const {timers,$,plays}=mountPlay({root:true,game:true,held:[]});
 assert.equal($('arpStatus').textContent,'No notes held');
 assert.equal(timers.intervals.length,0);
 assert.deepEqual(plays,[]);
});

test('step editor renders one pitch slider, one gate button and one length slider per step',()=>{
 const seq=defaultSequence();
 seq.length=8;seq.steps[1]={offset:-3,gate:false,duration:50};
 const {$}=mountPlay({seq,restart:false});
 const cells=$('seqGrid').children;
 assert.equal(cells.length,16);
 for(const cell of cells){
  const [number,pitchWrap,gate,lengthWrap]=cell.children;
  assert.equal(cell.children.length,4);
  assert.equal(number.className,'seq-number');
  assert.equal(pitchWrap.children[0].type,'range');assert.equal(pitchWrap.children[0].className,'seq-note');
  assert.equal(gate.type,'button');assert.equal(gate.className,'seq-gate');
  assert.equal(lengthWrap.children[0].type,'range');assert.equal(lengthWrap.children[0].className,'seq-duration');
 }
 assert.deepEqual(cells.map(cell=>cell.hidden),[...Array(8).fill(false),...Array(8).fill(true)]);
 const gate=cells[1].children[2];
 assert.equal(gate.textContent,'REST');
 assert.equal(gate.getAttribute('aria-pressed'),'false');
 assert.equal(cells[0].children[2].textContent,'ON');
 assert.equal(cells[1].children[1].children[1].textContent,'-3');
 assert.equal(cells[1].children[3].children[1].textContent,'50%');
 assert.equal($('seqLength').value,'8');
});

test('a rest step sounds nothing and reports the rest',()=>{
 const seq=defaultSequence();
 seq.steps[0]={offset:0,gate:false,duration:75};
 const {plays,$}=mountPlay({game:true,held:[60],seq,dom:{gameArpStyle:{value:'custom',selectedOptions:[{text:'Custom'}]}}});
 assert.deepEqual(plays,[]);
 assert.equal($('arpStatus').textContent,'Custom step 1 · rest');
});

test('a stale note gate does not cut the next step; the next tick cancels it',()=>{
 const seq=defaultSequence();
 seq.steps[0]={offset:0,gate:true,duration:50};
 seq.steps[1]={offset:2,gate:true,duration:100};
 const {timers,clock,stops,gameState}=mountPlay({game:true,held:[60],seq});
 const [gate]=timers.timeouts,[gameMs]=clock.delays;
 withTimers(()=>clock.run(gameMs));
 assert.equal(gameState.last,62);
 assert.equal(gameState.gateTimer,null,'a full-length step sets no gate timer');
 stops.length=0;
 gate.fn();
 assert.deepEqual(stops,[],'the old gate is ignored once the clock has moved');
 assert.equal(gameState.last,62);
});

test('Preview runs the phrase without held keys; Stop ends preview and turns Game off',()=>{
 const seq=defaultSequence();
 seq.steps[0]={offset:5,gate:true,duration:100};
 const {$,plays,arpSets,isSeqPreview,transport}=mountPlay({game:true,held:[],seq,restart:false});
 withTimers(()=>$('seqRun').dispatch('click'));
 assert.equal(isSeqPreview(),true);
 assert.equal($('gameArpStyle').value,'custom');
 assert.deepEqual(plays,[[48+5,'game']],'preview root is C of the keyboard octave');
 assert.equal($('seqRun').getAttribute('aria-pressed'),'true');
 transport.set({notes:{held:[60],latched:[60]}});
 withTimers(()=>$('seqStop').dispatch('click'));
 assert.equal(isSeqPreview(),false);
 assert.deepEqual(arpSets,[{gameOn:true},{gameOn:false}]);
 assert.equal($('seqRun').getAttribute('aria-pressed'),'false');
 assert.deepEqual(transport.getState().notes,{held:[],latched:[]});
});

test('drum clock triggers the hits in the transport grid',()=>{
 const transport=createTransportState();
 const grid=Array.from({length:4},()=>Array(16).fill(false));
 grid[0][0]=true;grid[2][0]=true;grid[1][1]=true;
 transport.setDrumGrid(grid);
 const hits=[];
 const drum={step:0,timer:null,running:false};
 const clock=fakeClock();
 const api=mountDrumPerformance({$:fakeDom().$,drum,transport,triggerDrumStep:step=>hits.push(step.map(h=>h.lane)),stopDrumVoices:()=>{},...clock});
 api.drumStart();
 clock.advance(125);
 assert.deepEqual(hits,[['kick','ch'],['sn']]);
});

test('with scale lock remapping a short Game Arp step, the gate still releases it',()=>{
 const seq=defaultSequence();
 seq.steps[0]={offset:1,gate:true,duration:50}; // C# snaps to C
 const {timers,stops,gameState,visual}=mountPlay({game:true,held:[60],seq,performanceNote:note=>note===61?60:note});
 assert.equal(gameState.last,60);
 const [gate]=timers.timeouts;
 stops.length=0;visual.length=0;
 gate.fn();
 assert.deepEqual(stops,[[60,'game']]);
 assert.equal(gameState.last,null);
 assert.deepEqual(visual,[['clear','game']]);
});

test('Game Arp stays in phase after a stall: the passed step is skipped, never played late in a burst',()=>{
 const seq=defaultSequence();
 seq.length=8;
 for(let i=0;i<8;i++)seq.steps[i]={offset:i,gate:true,duration:100};
 const {plays,clock,gameState}=mountPlay({game:true,held:[60],seq,transportPatch:{masterBpm:120,game:{rate:4}}});
 assert.deepEqual(clock.delays,[125]);
 withTimers(()=>{
  clock.advance(130);              // phrase step 1 at 125
  clock.stall(300);clock.advance(0); // busy until 430: step 2 (250) passed, step 3 (375) is due
  clock.advance(200);              // steps 4 (500) and 5 (625) on the grid
 });
 assert.deepEqual(plays.filter(([,s])=>s==='game').map(([n])=>n-60),[0,1,3,4,5]);
 assert.equal(gameState.step,6);
});

test('Root Arp keeps its pattern position through a stall',()=>{
 const {plays,clock,arpState}=mountPlay({root:true,held:[60,62,64,65,67],transportPatch:{masterBpm:120,arp:{pattern:'up',rate:4,sync:true}}});
 assert.deepEqual(clock.delays,[125]);
 withTimers(()=>{
  clock.advance(130);                // up: 60, 62
  clock.stall(300);clock.advance(0);   // 64 (250) skipped; 65 (375) plays at 430
  clock.advance(200);                // 67 (500), then 60 again (625)
 });
 assert.deepEqual(plays.filter(([,s])=>s==='arp').map(([n])=>n),[60,62,65,67,60]);
 assert.equal(arpState.step,6);
});

test('stopping the generators cancels both step clocks',()=>{
 const {api,clock,arpState,gameState}=mountPlay({root:true,game:true});
 assert.equal(clock.pending,2);
 assert.ok(arpState.timer&&gameState.timer,'running clocks read as truthy, as keyboard-input expects');
 withTimers(()=>api.stopGenerators());
 assert.equal(clock.pending,0);
 assert.equal(arpState.timer,null);
 assert.equal(gameState.timer,null);
});
