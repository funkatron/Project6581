import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkletGameArp} from '../src/worklet-game-arp.js';
import {createTransportState,arpStepMs,gameStepMs} from '../src/transport-state.js';
import {defaultSequence,sequenceForStyle} from '../src/game-step-sequencer.js';

const RATE=48000;

/**
 * The worklet player on audio frames: Root steps and Game steps on one frame
 * grid (Root first when they coincide), gate-offs at their frames.
 */
function runWorklet({transport,game=true,root=false,preview=false,octave=3,ms,changes=[]}){
 const player=createWorkletGameArp({sampleRate:RATE});
 const resolve=note=>transport.resolveNote(note);
 const state=()=>transport.getState();
 const calls=[];
 const record=events=>{for(const e of events)calls.push([e.type,e.note,e.source,e.frame*1000/RATE])};
 const frameOf=time=>Math.round(time*RATE/1000);
 let gameN=0,rootN=0,gameStopped=!game;
 const pendingChanges=[...changes];
 const end=frameOf(ms);
 for(;;){
  const gameMs=gameStepMs(state()),rootMs=arpStepMs(state());
  const nextGame=gameStopped?Infinity:frameOf(gameN*gameMs);
  const nextRoot=root&&game?frameOf(rootN*rootMs):Infinity;
  const nextChange=pendingChanges.length?frameOf(pendingChanges[0][0]):Infinity;
  const next=Math.min(nextGame,nextRoot,nextChange);
  // Gates due before the next event (or the end) fire first.
  const gateAt=player.nextGateAt();
  if(gateAt!==null&&gateAt<=Math.min(next,end)){record(player.releaseDue(gateAt));continue}
  if(next>end)break;
  // A change at the same time as a step lands after it.
  if(nextChange<Math.min(nextGame,nextRoot)){pendingChanges.shift()[1]();continue}
  if(next===nextRoot){
   player.rootStep({notes:transport.arpNotes(),pattern:state().arp.pattern,phraseLength:transport.sequence.length,
    gameTrigger:state().arp.gameTrigger,resolve});
   rootN++;continue;
  }
  const result=player.gameStep({frame:next,stepFrames:gameMs*RATE/1000,arpEnabled:root,
   heldNotes:transport.activeNotes(),seqPreview:preview,previewRootMidi:(octave+1)*12,
   sequence:transport.sequence,resolve});
  record(result.events);
  if(result.stop)gameStopped=true;
  gameN++;
 }
 return calls;
}

/** Written-out calls, one per word: +60@125 is a note-on for note 60 at 125 ms, -60@250 its note-off. */
const written=calls=>calls.map(([type,note,,ms])=>(type==='on'?'+':'-')+note+'@'+Number(ms.toFixed(2)));

/** The player gives `expected` (written-out calls), each within a frame of its time. */
function assertPlays({transport:make,changes=()=>[],...options},expected){
 const transport=make();
 transport.setSequence(options.sequence);
 const calls=runWorklet({...options,transport,changes:changes(transport)});

 const words=expected.split(' '),played=written(calls);
 const split=word=>word.split('@');
 assert.deepEqual(played.map(word=>split(word)[0]),words.map(word=>split(word)[0]));
 words.forEach((word,i)=>assert.ok(Math.abs(split(word)[1]-split(played[i])[1])<=0.03,'call '+i+': '+word+', played '+played[i]));
 assert.ok(calls.every(([,,source])=>source==='game'),'the Root Arp itself makes no sound');
}

const transportWith=(patch,held=[60])=>()=>{
 const transport=createTransportState();
 transport.set({...patch,notes:{held}});
 return transport;
};

test('built-in Action phrase on a held note',()=>{
 assertPlays({transport:transportWith({masterBpm:120,game:{rate:4}}),sequence:sequenceForStyle('action'),ms:990},
  '+60@0 -60@125 +72@125 -72@250 +67@250 -67@375 +72@375 -72@500 +60@500 -60@625 +67@625 -67@750 +72@750 -72@875 +79@875');
});

test('custom phrase: rests, 25–100 % lengths, 8 steps, scale lock, an uneven tempo',()=>{
 const sequence=defaultSequence();
 sequence.length=8;
 const offsets=[0,3,7,-5,12,0,5,24],durations=[25,50,75,100,40,90,60,35];
 sequence.steps=sequence.steps.map((step,i)=>i<8?{offset:offsets[i],gate:i!==3&&i!==6,duration:durations[i]}:step);
 assertPlays({transport:transportWith({masterBpm:133,game:{rate:4},scale:{id:'minor',tonic:2,lock:true}},[62]),sequence,ms:1000},
  '+62@0 -62@28.2 +65@112.78 -65@169.17 +69@225.56 -69@310.15 +74@451.13 -74@496.24 +62@563.91 -62@665.41 +86@789.47 -86@828.95 +62@902.26 -62@930.45');
});

test('Root Arp on: it picks the root silently, and the phrase follows it',()=>{
 assertPlays({transport:transportWith({masterBpm:120,arp:{rate:2,pattern:'up'},game:{rate:4}},[48,55,60]),
  sequence:sequenceForStyle('adventure'),root:true,ms:990},
  '+48@0 -48@125 +51@125 -51@250 +55@250 -55@375 +58@375 -58@500 +60@500 -60@625 +63@625 -63@750 +48@750 -48@875 +51@875');
});

test('Root at 1/4 and a 4-step phrase at 1/16: a new root every phrase',()=>{
 const sequence=defaultSequence();
 sequence.length=4;
 assertPlays({transport:transportWith({masterBpm:110,arp:{rate:1,pattern:'updown'},game:{rate:4}},[45,52,57,60]),sequence,root:true,ms:1080},
  '+45@0 -45@102.27 +45@136.36 -45@238.64 +45@272.73 -45@375 +45@409.09 -45@511.36 +52@545.45 -52@647.73 +52@681.82 -52@784.09 +52@818.18 -52@920.45 +52@954.55 -52@1056.82');
});

test('preview with no keys plays from the keyboard octave',()=>{
 assertPlays({transport:transportWith({masterBpm:126,game:{rate:2}},[]),sequence:sequenceForStyle('arcade'),preview:true,octave:4,ms:1400},
  '+60@0 -60@238.1 +72@238.1 -72@476.19 +60@476.19 -60@714.29 +67@714.29 -67@952.38 +72@952.38 -72@1190.48 +67@1190.48');
});

test('held notes change mid-run; releasing everything stops the Game Arp',()=>{
 assertPlays({transport:transportWith({masterBpm:120,game:{rate:4}}),sequence:sequenceForStyle('action'),ms:1500,
  changes:t=>[[260,()=>t.set({notes:{held:[64]}})],[583,()=>t.set({notes:{held:[67,72]}})],[830,()=>t.set({notes:{held:[]}})]]},
  '+60@0 -60@125 +72@125 -72@250 +67@250 -67@375 +76@375 -76@500 +64@500 -64@625 +79@625 -79@750 +84@750 -84@875');
});

/** One Game Arp step of a phrase on a held C4, at `frame`. */
function gameStepAt(player,sequence,frame,{stepFrames=6000,resolve=note=>note}={}){
 return player.gameStep({frame,stepFrames,arpEnabled:false,heldNotes:[60],seqPreview:false,previewRootMidi:48,sequence,resolve});
}

test('a very short gate at a high rate is not lengthened',()=>{
 const sequence=defaultSequence();
 sequence.steps[0]={offset:0,gate:true,duration:25};
 assert.equal(gameStepAt(createWorkletGameArp({sampleRate:RATE}),sequence,0,{stepFrames:375}).gateAt,94,'a quarter of 7.8 ms');
});

test('a gate left over from the step before does not cut the next note',()=>{
 const sequence=defaultSequence();
 sequence.steps[0]={offset:0,gate:true,duration:50};
 sequence.steps[1]={offset:2,gate:true,duration:100};
 const player=createWorkletGameArp({sampleRate:RATE});
 assert.equal(gameStepAt(player,sequence,0).gateAt,3000);
 gameStepAt(player,sequence,2000);
 assert.deepEqual(player.releaseDue(5000),[]);
 assert.equal(player.gameClock.last,62);
});

test('with scale lock moving a short step, the gate releases the note that sounds',()=>{
 const sequence=defaultSequence();
 sequence.steps[0]={offset:1,gate:true,duration:50};
 const player=createWorkletGameArp({sampleRate:RATE});
 gameStepAt(player,sequence,0,{resolve:note=>note===61?60:note});
 assert.deepEqual(player.releaseDue(3000).map(event=>[event.type,event.note]),[['off',60]]);
});

test('stop() releases the sounding note; reset() starts both clocks over',()=>{
 const player=createWorkletGameArp({sampleRate:RATE});
 const sequence=defaultSequence();
 const step=frame=>player.gameStep({frame,stepFrames:6000,arpEnabled:false,heldNotes:[60],seqPreview:false,previewRootMidi:48,sequence,resolve:n=>n});
 step(0);
 assert.equal(player.nextGateAt(),4500,'75 % of a 6,000-frame step');
 assert.deepEqual(player.stop(100),[{type:'off',note:60,source:'game',frame:100}]);
 assert.equal(player.nextGateAt(),null);
 assert.deepEqual(player.stop(200),[]);
 step(6000);
 assert.equal(player.gameClock.step,2);
 player.reset();
 assert.deepEqual(player.gameClock,{step:0,last:null});
 assert.deepEqual(player.rootClock,{step:0,root:null,last:null});
 assert.throws(()=>createWorkletGameArp({sampleRate:0}),RangeError);
});
