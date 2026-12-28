/** True when automation may call __project6581Test (query ?testHooks=1). */
export function testHooksEnabled(search=typeof location!=='undefined'?location.search:''){
 return new URLSearchParams(search).get('testHooks')==='1';
}

export function countDrumSourcesInTrace(snapshot,{type='note-on',prefix='drum:'}={}){
 if(!snapshot?.entries)return [];
 return snapshot.entries.filter(
  entry=>entry.type===type&&String(entry.source??'').startsWith(prefix),
 );
}

const DRUM_LANE_INDEX={
 kick:0,sn:1,ch:2,oh:3,
};

export function setDrumGridCell(sequence,laneId,stepIndex,on){
 if(!sequence?.grid)throw new TypeError('Drum sequence must include grid');
 const rowIndex=DRUM_LANE_INDEX[laneId];
 if(rowIndex===undefined)throw new RangeError('Unknown drum lane: '+laneId);
 if(!Number.isInteger(stepIndex)||stepIndex<0)throw new RangeError('stepIndex must be a non-negative integer');
 const steps=sequence.grid[rowIndex]?.length??0;
 if(stepIndex>=steps)throw new RangeError('stepIndex out of range');
 const nextGrid=sequence.grid.map((row,ri)=>
  ri===rowIndex?row.map((cell,ci)=>(ci===stepIndex?Boolean(on):cell)):[...row],
 );
 return {...sequence,grid:nextGrid};
}

export function mountStudioTestHooks({
 studioTrace,
 getSidReady,
 validateDrumSequence,
 getDrumSequence,
 setDrumSequence,
 renderDrumPanel,
 triggerDrumLane,
 drumStart,
 drumStop,
 getDrumRunning,
 setMasterBpm,
 capturePcmWav,
 getMidiClock,
 getAudioTiming,
 getSidModel,
 getThreadedRender,
 getMasterTempo,
 panic,
 applyDrumKit,
 getDrumKitMatch,
 saveKitAs,
 saveKitOver,
 renameUserKit,
 deleteUserKit,
 importUserKits,
 getUserKits,
 getUserSequences,
 measureFx,
 getPlayback,
 getStartupFailures,
}){
 return {
  ready:()=>Boolean(getSidReady()),
  startupFailures:()=>getStartupFailures?.()??[],
  getDrumSequence:()=>{
   const seq=getDrumSequence?.();
   return seq?structuredClone(seq):null;
  },
  loadDrumSequence:raw=>{
   const seq=validateDrumSequence(raw);
   setDrumSequence(seq);
   renderDrumPanel();
  },
  setDrumCell:(laneId,stepIndex,on,{audition=false}={})=>{
   const base=getDrumSequence?.()??validateDrumSequence({});
   const seq=setDrumGridCell(base,laneId,stepIndex,on);
   setDrumSequence(validateDrumSequence(seq));
   renderDrumPanel();
   if(audition&&on)triggerDrumLane?.(laneId);
  },
  auditionDrumLane:laneId=>{triggerDrumLane?.(laneId)},
  drumPreview:on=>{
   if(on)drumStart();
   else drumStop();
  },
  drumRunning:()=>Boolean(getDrumRunning()),
  setMasterBpm:bpm=>setMasterBpm(bpm),
  capturePcmWav:async durationMs=>{
   if(typeof capturePcmWav!=='function')throw new Error('PCM capture is not available');
   return capturePcmWav(durationMs);
  },
  /** The MIDI clock follower's snapshot: source, bpm, transport, re-anchors, following. */
  midiClock:()=>getMidiClock?.()??null,
  /** Worklet sequencer reports as data (support, mirror, drum shadow, who plays the drums and the arps, who writes the notes). */
  audioTiming:()=>{
   const t=getAudioTiming?.()??{};
   return JSON.parse(JSON.stringify({sequencerModules:t.sequencerModules??null,sequencerMirror:t.sequencerMirror??null,
    drumShadow:t.drumShadow??null,workletDrumTiming:t.workletDrumTiming??null,
    workletGameArp:t.workletGameArp??null,noteController:t.noteController??null}));
  },
  /** The SID model the running engine was built for (6581 or 8580), or null. */
  sidModel:()=>getSidModel?.()??null,
  /** Threaded render: {info: workers, render-ahead, transport; stats: block counts}, each null when off. */
  threadedRender:()=>structuredClone(getThreadedRender?.()??null),
  /** The tempo LFOs and the delay use ({bpm, fxBpm}) and the master BPM slider's own value. */
  masterTempo:()=>getMasterTempo?.()??null,
  exportStudioTrace:()=>studioTrace.snapshot(),
  panic:()=>panic('test-hooks'),
  listDrumNoteOns:()=>countDrumSourcesInTrace(studioTrace.snapshot()),
  /** Applies a factory or user drum kit by id; the pattern keeps playing. */
  applyDrumKit:id=>applyDrumKit(id),
  /** {id, edited} for the current drum kit, or null when its name matches no factory or user kit. */
  drumKitMatch:()=>getDrumKitMatch?.()??null,
  /** User kits (drum kits plan K9): save the current drums as a new kit, or over one; returns the kit. */
  saveKitAs:name=>saveKitAs(name),
  saveKitOver:id=>saveKitOver(id),
  renameUserKit:(id,name)=>renameUserKit(id,name),
  deleteUserKit:id=>deleteUserKit(id),
  /** Adds the kits in a kit or bank file's text; returns {added,replaced,renamed}. */
  importUserKits:text=>importUserKits(text),
  userKits:()=>getUserKits?.()??[],
  userSequences:()=>getUserSequences?.()??[],
  measureFx:()=>measureFx?.()??null,
  /** Drums and synth phrase: running flags, steps and the Game Arp sequence (drafts plan D1). */
  playback:()=>getPlayback?.()??null,
 };
}