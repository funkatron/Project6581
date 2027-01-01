import {createWorkletGameArp} from './worklet-game-arp.js?v=__BUILD_ID__';
import {arpNotes,activeNotes,resolveNote,arpStepMs,gameStepMs} from './transport-state.js?v=__BUILD_ID__';
import {routeMask,dispatchUsesLayer} from './sid-engines.js?v=__BUILD_ID__';
import {resolveGameRoot} from './arp-composition.js?v=__BUILD_ID__';
import {keyboardChord} from './keyboard-chords.js?v=__BUILD_ID__';
import {SYNC_THRESHOLD_MS,SYNC_CONFIRM} from './sequencer-shadow.js?v=__BUILD_ID__';

// Steps G3 and G5b: the Game Arp and the Root Arp on the audio clock.
//
// The worklet runs both arps on one frame clock (createWorkletGameArp, G1) and plays
// their notes through its note controller (G2), the way the page's play(note, source) /
// stop(note, source) do: that arp's routing (one note across the chip mask, or one layer
// per chip), voice-enabled check, one owner per source. While the Game Arp is on, the
// Root Arp sounds nothing: it picks the root. Alone, it plays the held notes, or the
// chord's while Chord is on.
//
// The page still decides when the generators run: restartGenerators() sends
//   {type:'sequencer-generators', action:'run', run, firstAt, rootOn, gameOn,
//    seqPreview, previewRootMidi, route, arpRoute, chord, voiceEnabled:[3 booleans]}
// (route is the Game Arp's; chord is the keyboard's {enabled, shape, inversion}). A run whose
// first step is already due plays it at once and carries on on the grid. Optional rootStep and gameStep start
// the clocks mid-phrase; each step report carries `position`, the clock's next step. 'config' updates the same
// fields (no restart), 'stop' ends the run and releases its notes,
// 'release-root' {note} re-picks the Root Arp root when its key is let go; without the
// Game Arp it also stops the sounding note, reported as clock 'root-off'.
// Rates, phrase, pattern, held/latched notes and the scale come from the
// mirrored transport.
//
// Alone at the internal tempo the arps keep the audio clock's time. The page corrects them, as it
// does the drums, while the drums run in step with them or the MIDI clock sets the tempo
// (performance-play.js): {action:'sync', run, clock:'root'|'game', n, at};
// the same rule as the drum shadow re-anchors a clock after SYNC_CONFIRM syncs
// in a row SYNC_THRESHOLD_MS or more off, and skips steps more than one step
// behind (the step counters move past them).
//
// On one frame, the Root step goes before the Game step; a gate-off due before
// a Game step goes before it. Everything due inside a block is applied at the
// block's start.
//
// The SID starts a note up to 33 ms late on a voice that has just played. So PREPARE_MS before
// each step that will sound, its voices get ready (notes.prepare; synthVoices in
// residfp-worklet.js says how). A step that comes sooner gets ready one block after the last.
//
// The worklet reports each step (index, highlight, status) so the page can
// draw the step highlight, key highlight and status line, and each note-on/off
// for the studio trace.

export const GENERATORS_MESSAGE='sequencer-generators';
/** A run's first step: a whole number of steps from 0, else 0. */
const startStep=value=>Number.isInteger(value)&&value>0?value:0;
export const GENERATORS_STATUS='sequencer-generators-status';
const MAX_STEPS_PER_BLOCK=8;
const MAX_REPORTED=128;
const CLOCKS=['root','game'];
/** 33.3 ms for the SID's rate counter, and up to one block (2.9 ms at 44.1 kHz). */
const PREPARE_MS=37;

function createStepClock(sampleRate){
 let clock=null,pending=[];
 const threshold=SYNC_THRESHOLD_MS*sampleRate/1000;
 const stats={syncs:0,shiftMax:0,skipped:0};
 const frameOf=n=>clock.anchor+Math.round(n*clock.stepFrames);
 /** Moves past steps more than one step behind; returns how many. */
 function skipPassed(currentFrame){
  let skipped=0;
  while(frameOf(clock.n)<currentFrame-clock.stepFrames){clock.n++;skipped++}
  return skipped;
 }
 return {
  get running(){return clock!==null},
  /** The step not yet due, as {n, frame}; null when stopped. */
  get next(){return clock?{n:clock.n,frame:frameOf(clock.n)}:null},
  start(anchor,stepFrames){clock={anchor,stepFrames,n:0};pending=[]},
  /** One step in frames; null when stopped. */
  get stepFrames(){return clock?clock.stepFrames:null},
  stop(){clock=null;pending=[]},
  /** Re-anchors to the page clock; returns how many steps it skipped. */
  sync(n,at,currentFrame,stepMs=null){
   if(!clock||!Number.isInteger(n)||!Number.isFinite(at))return 0;
   // MIDI clock as the tempo source: a new step length from the next step on (it keeps its frame).
   if(stepMs>0){
    const stepFrames=stepMs*sampleRate/1000;
    if(stepFrames!==clock.stepFrames){
     clock.anchor+=Math.round(clock.n*(clock.stepFrames-stepFrames));
     clock.stepFrames=stepFrames;
    }
   }
   const shift=Math.round(at*sampleRate-n*clock.stepFrames)-clock.anchor;
   if(Math.abs(shift)<threshold){pending=[];return 0}
   if(pending.length&&Math.sign(pending[0])!==Math.sign(shift))pending=[];
   pending.push(shift);
   if(pending.length<SYNC_CONFIRM)return 0;
   const move=pending.reduce((a,b)=>Math.abs(b)<Math.abs(a)?b:a);
   pending=[];
   clock.anchor+=move;
   stats.syncs++;stats.shiftMax=Math.max(stats.shiftMax,Math.abs(move));
   const skipped=skipPassed(currentFrame);
   stats.skipped+=skipped;
   return skipped;
  },
  skipPassed,
  /** Steps due before untilFrame, as [{n, frame}]. */
  due(untilFrame){
   const out=[];
   if(!clock)return out;
   for(let i=0;i<MAX_STEPS_PER_BLOCK;i++){
    const frame=frameOf(clock.n);
    if(frame>=untilFrame)break;
    out.push({n:clock.n,frame});
    clock.n++;
   }
   return out;
  },
  takeStats(){const out={...stats};stats.syncs=0;stats.shiftMax=0;stats.skipped=0;return out}
 };
}

/**
 * notes: the worklet note controller ({ready, play(note,{chipMask,layerChip,layerGroup}) → {token}, release(note, token)},
 * and optionally prepare({chipMask,layerChip,layerGroup}, token) and unprepare()).
 * layerGroup goes with route Layer only (Unison counts across the layer); All's per-SID arp layers keep full Unison.
 */
export function createWorkletGenerators({sampleRate,notes}){
 if(!(sampleRate>0))throw new RangeError('sample rate');
 const arp=createWorkletGameArp({sampleRate});
 const clocks={root:createStepClock(sampleRate),game:createStepClock(sampleRate)};
 const owners=new Map();
 let run=null,transport=null;
 /** The step whose voices are ready, as 'clock:n', or null. */
 let prepared=null;
 let steps=[],events=[],dropped=0,lead=null,error=null;
 const counts={steps:0,notes:0,skipped:{}};
 const skip=reason=>{counts.skipped[reason]=(counts.skipped[reason]??0)+1};
 const report=(list,entry)=>{list.push(entry);if(list.length>MAX_REPORTED){list.shift();dropped++}};

 const routeOf=source=>source==='arp'?run.arpRoute:run.route;
 /** What one note of an arp goes to: one owner for the route's SIDs, or one for each SID. */
 function targets(source){
  const route=routeOf(source),chips=routeMask(route);
  return dispatchUsesLayer(route,source,chips)?chips.map(chip=>({key:source+'@'+chip,source,route,chipMask:[chip],layer:true})):
   [{key:source,source,route,chipMask:chips,layer:false}];
 }
 function noteOptions({route,chipMask,layer}){
  const layerChip=layer&&chipMask.length===1?chipMask[0]:null;
  return {chipMask,layerChip,layerGroup:layerChip!==null&&route==='layer'?routeMask('layer'):null};
 }
 const enabled=({chipMask})=>chipMask.some(chip=>run.voiceEnabled[chip]);
 // The page's playOne()/play()/stop(), on the worklet's controller. Notes arrive resolved to the scale.
 function playOne(note,{key,source,route,chipMask,layer,frame}){
  if(!enabled({chipMask})){skip('voice-disabled');return}
  const prior=owners.get(key);
  if(prior){notes.release(prior.note,prior.token);report(events,['off',prior.note,key,frame])}
  const {token}=notes.play(note,noteOptions({route,chipMask,layer}));
  owners.set(key,{note,token,source});
  counts.notes++;
  report(events,['on',note,key,frame]);
 }
 function play(source,note,frame){
  for(const target of targets(source))playOne(note,{...target,frame});
 }
 // By owner, not by the route now: the route may have changed since the note-on.
 function stop(source,note,frame){
  for(const [key,owner] of owners){
   if(owner.source!==source||owner.note!==note)continue;
   owners.delete(key);
   notes.release(note,owner.token);
   report(events,['off',note,key,frame]);
  }
 }
 function apply(list){
  for(const event of list){
   if(event.type==='off')stop(event.source,event.note,event.frame);
   else play(event.source,event.note,event.frame);
  }
 }
 const resolver=()=>note=>resolveNote(transport,note);
 /** The chord's tones while Chord feeds the Root Arp, else null. */
 function chordNotes(){
  if(run.gameOn||!run.chord?.enabled)return null;
  const root=activeNotes(transport).at(-1);
  return root===undefined?[]:keyboardChord(root,run.chord,transport.scale).notes;
 }
 /** Whether the next step of the clock that sounds will play a note, as far as is known now. */
 function nextStepSounds(clock,frame){
  if(clock==='root')return (chordNotes()??arpNotes(transport)).length>0;
  const root=resolveGameRoot({arpEnabled:run.rootOn,arpRoot:arp.rootClock.root,heldNotes:activeNotes(transport),
   seqPreview:run.seqPreview,previewRootMidi:run.previewRootMidi});
  const rootStep=clocks.root.next;
  return root!==null&&arp.nextGameGate(transport.game.sequence,{gameTrigger:transport.arp.gameTrigger,
   rootStepFirst:rootStep!==null&&rootStep.frame<=frame&&arpNotes(transport).length>0});
 }
 function unprepare(){
  if(prepared===null)return;
  prepared=null;
  notes.unprepare?.();
 }
 /** Once for each step that will sound: its voices get ready. Taken back when it will not sound after all. */
 function prepareNext(blockEnd){
  const clock=run.gameOn?'game':'root',next=clocks[clock].next;
  const soon=next!==null&&next.frame-PREPARE_MS*sampleRate/1000<blockEnd&&nextStepSounds(clock,next.frame);
  const step=soon?clock+':'+next.n:null;
  if(step===prepared)return;
  unprepare();
  if(step===null)return;
  prepared=step;
  const source=clock==='game'?'game':'arp';
  for(const target of targets(source))if(enabled(target))notes.prepare?.(noteOptions(target),owners.get(target.key)?.token??null);
 }
 function stopAll(frame){
  unprepare();
  for(const clock of CLOCKS)clocks[clock].stop();
  if(run)apply(arp.stop(frame));
  // Anything still owned (a step that played one note over another) is released too.
  for(const [key,owner] of owners){notes.release(owner.note,owner.token);report(events,['off',owner.note,key,frame])}
  owners.clear();
  arp.reset();
 }
 function gateOffs(frame){
  const offs=arp.releaseDue(frame);
  if(!offs.length)return;
  apply(offs);
  report(steps,{run:run.id,clock:'gate',frame:offs[0].frame});
 }
 const configure=message=>{
  for(const key of ['rootOn','gameOn','seqPreview'])if(typeof message[key]==='boolean')run[key]=message[key];
  if(Number.isInteger(message.previewRootMidi))run.previewRootMidi=message.previewRootMidi;
  if(typeof message.route==='string')run.route=message.route;
  if(typeof message.arpRoute==='string')run.arpRoute=message.arpRoute;
  if(message.chord&&typeof message.chord==='object')run.chord=message.chord;
  if(Array.isArray(message.voiceEnabled))run.voiceEnabled=[0,1,2].map(chip=>message.voiceEnabled[chip]===true);
 };

 return {
  get running(){return run!==null},
  get owners(){return new Map(owners)},
  /** A control message, applied in order with the page's note ops. */
  control(message,mirroredTransport,frame){
   transport=mirroredTransport??transport;
   const action=message?.action;
   if(action==='stop'){if(run)stopAll(frame);run=null;return}
   // The next block gets the voices of a changed route ready.
   if(action==='config'){if(run){unprepare();configure(message)}return}
   if(action==='release-root'){
    if(!run?.rootOn||!transport||chordNotes()!==null)return;
    // The last key: no step follows, so its note ends with its own release.
    if(!arpNotes(transport).length)unprepare();
    const offs=arp.releaseRoot(message.note,{notes:arpNotes(transport),pattern:transport.arp.pattern,gameOn:run.gameOn,frame});
    if(!offs.length)return;
    apply(offs);
    report(steps,{run:run.id,clock:'root-off',frame});
    return;
   }
   if(action==='sync'){
    if(!run||message.run!==run.id||!CLOCKS.includes(message.clock))return;
    const skipped=clocks[message.clock].sync(message.n,message.at,frame,message.stepMs);
    if(skipped)arp.skip({[message.clock]:skipped});
    return;
   }
   if(action!=='run')throw new RangeError('generators action '+action);
   if(run)stopAll(frame);
   run=null;
   if(!transport){error='no transport mirrored';return}
   if(!notes?.ready){error='note controller not ready';return}
   run={id:message.run,rootOn:false,gameOn:false,seqPreview:false,previewRootMidi:48,route:'all',arpRoute:'all',chord:null,voiceEnabled:[true,true,true]};
   configure(message);
   // A load while the phrase plays carries on from the page's steps (drafts plan D1); else step 0.
   arp.skip({root:startStep(message.rootStep),game:startStep(message.gameStep)});
   const anchor=Math.round(message.firstAt*sampleRate);
   lead=anchor-frame;error=null;
   // rootStepMs/gameStepMs: step lengths at an outside tempo (MIDI clock); else the mirrored transport's.
   run.clockTempo=message.gameStepMs>0;
   const stepMs={root:message.rootStepMs>0?message.rootStepMs:arpStepMs(transport),
    game:run.clockTempo?message.gameStepMs:gameStepMs(transport)};
   for(const clock of CLOCKS){
    if(!run[clock+'On'])continue;
    clocks[clock].start(anchor,stepMs[clock]*sampleRate/1000);
    arp.skip({[clock]:clocks[clock].skipPassed(frame)});
   }
  },
  /** Plays everything due before blockEnd. */
  block(blockEnd,mirroredTransport){
   if(!run)return;
   transport=mirroredTransport??transport;
   if(!transport)return;
   const due=[];
   for(const clock of CLOCKS)for(const step of clocks[clock].due(blockEnd))due.push({...step,clock});
   // Root before Game on the same frame (G1); otherwise in frame order.
   due.sort((a,b)=>a.frame-b.frame||(a.clock==='root'?-1:1));
   const resolve=resolver();
   for(const step of due){
    if(!run)break;
    if(step.clock==='root'){
     if(!clocks.root.running)continue;
     // The chord's tones are played as they are, also outside a locked scale.
     const chord=chordNotes();
     const result=arp.rootStep({frame:step.frame,notes:chord??arpNotes(transport),pattern:transport.arp.pattern,gameOn:run.gameOn,
      phraseLength:transport.game.sequence.length,gameTrigger:transport.arp.gameTrigger,resolve:chord?note=>note:resolve});
     counts.steps++;
     apply(result.events);
     report(steps,{run:run.id,clock:'root',n:step.n,frame:step.frame,position:arp.rootClock.step,highlight:result.highlight,status:result.status});
     continue;
    }
    if(!clocks.game.running)continue;
    gateOffs(step.frame-1);
    const result=arp.gameStep({frame:step.frame,stepFrames:run.clockTempo?clocks.game.stepFrames:gameStepMs(transport)*sampleRate/1000,
     arpEnabled:run.rootOn,heldNotes:activeNotes(transport),seqPreview:run.seqPreview,previewRootMidi:run.previewRootMidi,
     sequence:transport.game.sequence,resolve});
    counts.steps++;
    if(result.stop){
     // No root: the Game clock stops.
     apply(result.events);clocks.game.stop();
     report(steps,{run:run.id,clock:'game',n:step.n,frame:step.frame,stop:true});
     continue;
    }
    apply(result.events);
    report(steps,{run:run.id,clock:'game',n:step.n,frame:step.frame,stepIndex:result.stepIndex,
     position:arp.gameClock.step,highlight:result.highlight,status:result.status});
   }
   if(run&&clocks.game.running)gateOffs(blockEnd-1);
   // A step's own envelope is sent one block after it: no voice gets ready in the block of a step.
   if(!due.length)prepareNext(blockEnd);
   else if(due.some(step=>step.clock===(run.gameOn?'game':'root')))unprepare();
  },
  hasReport:()=>steps.length>0||events.length>0||lead!==null||error!==null,
  takeReport(){
   const sync=Object.fromEntries(CLOCKS.map(clock=>[clock,clocks[clock].takeStats()]));
   const out={sampleRate,steps,events,dropped,lead,error,counts:{...counts,skipped:{...counts.skipped}},sync};
   steps=[];events=[];dropped=0;lead=null;error=null;
   counts.steps=0;counts.notes=0;counts.skipped={};
   return out;
  }
 };
}
