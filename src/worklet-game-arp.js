import {resolveGameRoot,selectRoot} from './arp-composition.js?v=__BUILD_ID__';
import {arpStep,gameStep} from './sequencer-steps.js?v=__BUILD_ID__';

// The Game Arp and the Root Arp as frame-clocked state for the AudioWorklet (steps G1
// and G5b). With the Game Arp on, the Root Arp only picks the root; alone, it plays.
//
// It makes the same decisions, in the same order, as the page's
// performance-play.js gameTick() / arpTick() / gameStop():
//   - Root step, Game Arp on: arpStep() picks the root silently; transport
//     arp.gameTrigger decides whether the phrase restarts on it (G4) or the Game
//     Arp takes it on a phrase boundary.
//   - Root step, Game Arp off: note-off for the last note, note-on for the next.
//   - Game step: resolveGameRoot() (Root Arp root, else the last held note, else
//     the preview root); no root stops the Game Arp. Otherwise gameStep(): note-off
//     for the last note, note-on (or a rest), and a gate-off after
//     `duration` percent of the step, counted in frames.
// When a Root step and a Game step fall on the same frame, the Root step goes
// first (the page's fake-clock order today, and the order Step G4 relies on).
//
// Output events are {type:'on'|'off', note, source:'arp'|'game', frame}: what the page
// passes to play()/stop(). worklet-generators.js routes them to chips.

export function createWorkletGameArp({sampleRate}){
 if(!(sampleRate>0))throw new RangeError('sample rate');
 let game={step:0,last:null};
 let root={step:0,root:null,last:null};
 let gate=null;// {note, at, step}

 const offAt=(note,frame,source='game')=>({type:'off',note,source,frame});
 function stopGame(frame){
  gate=null;
  if(game.last===null)return [];
  const events=[offAt(game.last,frame)];
  game={...game,last:null};
  return events;
 }
 function stopRoot(frame){
  if(root.last===null)return [];
  const events=[offAt(root.last,frame,'arp')];
  root={...root,last:null};
  return events;
 }

 return {
  /** Both clocks back to step 0 (the page's restartGenerators). */
  reset(){game={step:0,last:null};root={step:0,root:null,last:null};gate=null},
  get gameClock(){return {...game}},
  get rootClock(){return {...root}},
  /**
   * One Root Arp step at `frame`. With the Game Arp on it picks the root and sounds nothing.
   * notes: the Root Arp's sorted notes (scale-resolved); pattern: transport.arp.pattern.
   * Returns {note|null, events, highlight, status}.
   */
  rootStep({frame,notes,pattern,phraseLength,gameTrigger,resolve,gameOn=true}){
   const result=arpStep(root,{notes,pattern,gameOn,gameStep:game.step,phraseLength,gameTrigger,resolve});
   root=result.clock;
   // G4: the phrase restarts on this root (the Game step on this frame comes after).
   if(result.retrigger)game={...game,step:0};
   return {note:result.highlight.root??null,events:result.events.map(event=>({...event,frame})),highlight:result.highlight,status:result.status};
  },
  /**
   * The page's keyUp() while the Root Arp runs unlatched: releasing the key that
   * is the current root picks the root again from the notes still held, with no
   * off-grid note. Without the Game Arp, the sounding note stops: returns its note-off.
   */
  releaseRoot(note,{notes,pattern,gameOn=true,frame}){
   if(root.root!==note)return [];
   root={...root,root:notes.length?selectRoot(notes,pattern,root.step):null};
   return gameOn?[]:stopRoot(frame);
  },
  /**
   * One Game Arp step at `frame`. stepFrames: one Game step in frames (for the gate).
   * arpEnabled/seqPreview/previewRootMidi/heldNotes: as the page's gameRoot().
   * Returns {stop, events, stepIndex, highlight, status, gateAt}.
   */
  gameStep({frame,stepFrames,arpEnabled,heldNotes,seqPreview,previewRootMidi,sequence,resolve}){
   const rootNote=resolveGameRoot({arpEnabled,arpRoot:root.root,heldNotes,seqPreview,previewRootMidi});
   if(rootNote===null)return {stop:true,events:stopGame(frame),highlight:{game:null},status:{type:'idle'}};
   gate=null;
   const result=gameStep({step:game.step,last:game.last},{root:rootNote,sequence,resolve});
   game=result.clock;
   const events=result.events.map(event=>({...event,frame}));
   let gateAt=null;
   if(result.gate){
    gateAt=frame+Math.round(stepFrames*result.gate.fraction);
    gate={note:result.gate.note,at:gateAt,step:game.step};
   }
   return {stop:false,events,stepIndex:result.stepIndex,highlight:result.highlight,status:result.status,gateAt};
  },
  /** The gate-off due at or before `frame`, if any (the page's gate timer). */
  releaseDue(frame){
   if(!gate||gate.at>frame)return [];
   const {note,at,step}=gate;
   gate=null;
   // Same guard as the page: a later step or another note means this gate is stale.
   if(game.step!==step||game.last!==note)return [];
   game={...game,last:null};
   return [offAt(note,at)];
  },
  /**
   * Steps a clock skipped to stay on the grid (the page's `arp.step += skipped`,
   * `game.step += skipped`). Only the counters move; nothing sounds.
   */
  skip({root:rootSteps=0,game:gameSteps=0}={}){
   if(rootSteps>0)root={...root,step:root.step+rootSteps};
   if(gameSteps>0)game={...game,step:game.step+gameSteps};
  },
  /** The frame of the pending gate-off, or null. */
  nextGateAt(){return gate?.at??null},
  /** Note-offs for what either arp still sounds (the page's gameStop and arpStopVoice). */
  stop(frame){return [...stopGame(frame),...stopRoot(frame)]}
 };
}
