import test from 'node:test';
import assert from 'node:assert/strict';
import {mountPerformance} from '../src/performance-play.js';
import {mountDrumPerformance} from '../src/drum-performance.js';
import {createKeyGesture} from '../src/keyboard-input.js';
import {createTransportState} from '../src/transport-state.js';
import {defaultSequence,sequenceForStyle} from '../src/game-step-sequencer.js';
import {fakeArpWorklet} from './fixtures/fake-arp-worklet.mjs';
import {fakeDom,installFakeDocument,recordTimers,fakeClock} from './fixtures/fake-dom.mjs';

// The arps' tempo and rates, the Game Arp phrase, latch and held notes come from
// transport-state, not the DOM. What the arps play is tested in worklet-generators.test.js.
// Each harness seeds the DOM with values that disagree with the transport, so a
// stray DOM read fails the test.
const MISLEADING_DOM={
 masterBpm:{value:'40'},arpBpm:{value:'40'},arpSync:{checked:false},
 arpRate:{value:'0.25'},gameRate:{value:'0.25'},arpPattern:{value:'random'},arpLatch:{checked:false},
 gameArpStyle:{value:'custom',selectedOptions:[{text:'Custom'}]}
};

function mountPlay({transportPatch={},held=[60,64,67],game=false,root=false,seq=defaultSequence(),latch=false,directOwned=new Map(),restart=true,preview=false,reason=()=>null,dom={},keepMountedPhrase=false,performanceNote=note=>note}={}){
 const restoreDocument=installFakeDocument();
 const timers=recordTimers();
 const clock=fakeClock();
 const {$}=fakeDom({...MISLEADING_DOM,...dom});
 const transport=createTransportState();
 transport.set({...transportPatch,arp:{...transportPatch.arp,latch},notes:{held}});
 const arps=fakeArpWorklet(clock,{reason}),unavailable=[];
 const plays=[],stops=[],visual=[],arpSets=[];
 let seqPreview=preview,activeSeqStep=-1,latchOn=latch;
 let api;
 try{
  api=mountPerformance({
   $,names:['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'],keyboardState:{octave:3},
   arp:{step:0},game:{step:0},directOwned,performanceNote,
   play:(note,source)=>plays.push([note,source]),stop:(note,source)=>stops.push([note,source]),
   silenceSidOutput:()=>{},refreshPresetDirty:()=>{},
   getArpKeyVisual:()=>({show:(note,kind)=>visual.push(['show',note,kind]),clear:kind=>visual.push(['clear',kind])}),
   gameEnabled:()=>game,arpEnabled:()=>root,
   activeNotes:()=>transport.activeNotes(),workletGenerators:arps.workletGenerators,onUnavailable:reason=>unavailable.push(reason),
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
 return {api,clock,plays,stops,visual,arpSets,arps,unavailable,transport,$,
  setLatch:value=>{latchOn=value},isSeqPreview:()=>seqPreview};
}

test('Root Arp and Game Arp keep independent transport rates',()=>{
 const {api}=mountPlay({root:true,game:true,transportPatch:{masterBpm:120,arp:{rate:2,sync:true},game:{rate:4}}});
 assert.equal(api.generatorGrid().ms,125,'the Game Arp');
 api.applyWorkletReport({steps:[{run:1,clock:'game',stop:true}]});
 assert.equal(api.generatorGrid().ms,250,'the Root Arp plays on');
});

test('arp clocks follow the local Arp BPM when Sync is off',()=>{
 const {api}=mountPlay({root:true,transportPatch:{masterBpm:200,arp:{rate:1,sync:false,localBpm:60}}});
 assert.equal(api.generatorGrid().ms,1000);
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
 const transport=createTransportState();
 transport.set({arp:{latch:true}});
 const gesture=createKeyGesture({
  audioTiming:{},sidEventLog:{enabled:false,add:()=>{}},
  getSidContext:()=>({state:'running'}),sidMusicalInputBlocked:()=>false,
  armSidResume:()=>{},hasController:()=>false,countKeyPress:()=>{},
  activeNotes:()=>transport.activeNotes(),generatorsRunning:()=>true,
  gameEnabled:()=>false,arpEnabled:()=>true,latchOn:()=>transport.arp.latch,directOwned:new Map(),
  play:()=>{},stop:()=>{},restartGenerators:()=>{},stopGenerators:()=>{},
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

test('arpeggiator release paths remove the key highlight',()=>{
 const {api,visual}=mountPlay({root:true,game:true,held:[60]});
 visual.length=0;
 withTimers(()=>{api.gameStop();api.clearRootHighlight()});
 assert.deepEqual(visual,[['clear','game'],['clear','root']]);
});

test('direct polyphonic notes are released before an arpeggiator takes ownership',()=>{
 const directOwned=new Map([[60,60],[64,64]]);
 const {stops,plays,arps}=mountPlay({root:true,held:[60,64],directOwned});
 assert.deepEqual(stops.filter(([,source])=>source===undefined),[[60,undefined],[64,undefined]]);
 assert.equal(directOwned.size,0);
 assert.deepEqual([plays,arps.runs().length],[[],1],'the audio thread plays');
});

test('with no notes and no preview, arps report it and start nothing',()=>{
 const {api,$,arps}=mountPlay({root:true,game:true,held:[]});
 assert.equal($('arpStatus').textContent,'No notes held');
 assert.deepEqual([arps.posted,api.generatorsRunning()],[[],false]);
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

test('a reported rest shows as one',()=>{
 const {api,$}=mountPlay({game:true,held:[60]});
 api.applyWorkletReport({steps:[{run:1,clock:'game',n:0,frame:0,stepIndex:3,highlight:{game:null},status:{index:3,type:'rest',root:60}}]});
 assert.match($('arpStatus').textContent,/4 · rest/);
});

test('Preview runs the phrase without held keys; Stop ends preview and turns Game off',()=>{
 const {$,arps,arpSets,isSeqPreview,transport}=mountPlay({game:true,held:[],restart:false});
 withTimers(()=>$('seqRun').dispatch('click'));
 assert.equal(isSeqPreview(),true);
 assert.equal($('gameArpStyle').value,'custom');
 assert.deepEqual(arps.runs().map(run=>[run.seqPreview,run.gameOn]),[[true,true]]);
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

// ---- The audio thread cannot play the arps ----

test('modules not loaded: an arp plays nothing and says why; with both arps off the keys play',()=>{
 for(const arps of [{root:true},{game:true}]){
  const page=mountPlay({...arps,held:[60],reason:()=>'not-loaded'});
  assert.deepEqual([page.arps.posted,page.plays,page.api.generatorsRunning()],[[],[],false]);
  assert.equal(page.$('arpStatus').dataset.unavailable,'not-loaded');
  assert.deepEqual(page.unavailable,['not-loaded']);
 }
 const direct=mountPlay({held:[60],reason:()=>'not-loaded'});
 assert.deepEqual([direct.plays,direct.unavailable],[[[60,undefined]],[]]);
 assert.equal(direct.$('arpStatus').dataset.unavailable,undefined);
});

test('nothing held and no preview: nothing is said to be unavailable',()=>{
 assert.deepEqual(mountPlay({root:true,held:[],reason:()=>'not-loaded'}).unavailable,[]);
});

test('once the audio thread can play, a restart from the kept step starts one run and clears the reason',()=>{
 let reason='starting';
 const {api,$,arps}=mountPlay({game:true,held:[60],reason:()=>reason});
 assert.equal($('arpStatus').dataset.unavailable,'starting');
 reason=null;
 api.restartGenerators({keepStep:true});
 assert.equal(arps.runs().length,1);
 assert.equal($('arpStatus').dataset.unavailable,undefined);
});
