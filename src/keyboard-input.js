import {needsAudioResume} from './sid-note-gate.js?v=__BUILD_ID__';
import {selectRoot} from './arp-composition.js?v=__BUILD_ID__';
import {clampVelocity,FULL_VELOCITY} from './velocity-curve.js?v=__BUILD_ID__';

// Physical keys and the on-screen keyboard. The studio still owns play(), stop(),
// and the arp clock; this module asks those to run.
//
// directOwned: the keys that sound by themselves, each with the pitch it started (physical key →
// pitch). Keys that a locked scale moves to one pitch share one note, which ends with the last of
// them. The pitch is kept because the scale can change while a key is down.
export function createKeyGesture({
  audioTiming,sidEventLog,getSidContext,sidMusicalInputBlocked,armSidResume,hasController,countKeyPress,
  activeNotes,arp,gameEnabled,arpEnabled,latchOn,directOwned,play,stop,restartGenerators,stopGenerators,
  gameRestart,arpStopVoice,arpNotes,isSeqPreview,performanceNote,$,transport,
  // While the audio clock plays the arps, the worklet holds the Root Arp root and re-picks it there.
  // generatorsRunning: an arp clock runs, so a new key joins it instead of restarting it.
  generatorsRunning=()=>false,workletRunning=()=>false,releaseWorkletRoot=null,syncChord=()=>false,chordNotes=()=>null
}){
 if(!transport)throw new TypeError('createKeyGesture requires transport');
 if(!latchOn)latchOn=()=>transport.arp.latch;
 let queuedKeyNotes=[];
 // Velocity of each queued key, so it plays as struck once audio starts.
 const queuedVelocity=new Map();
 function flushQueuedKeys(){
  const sidContext=getSidContext();
  if(sidContext?.state!=='running')return;
  const notes=queuedKeyNotes;queuedKeyNotes=[];
  const velocities=new Map(queuedVelocity);queuedVelocity.clear();
  for(const note of notes)beginKey(note,true,{velocity:velocities.get(note)});
 }
 function beginKey(note,fromQueue=false,{velocity=FULL_VELOCITY}={}){
  velocity=clampVelocity(velocity);
  if(!fromQueue){
   audioTiming.keyAt=performance.now();
   audioTiming.keyEnergyMs=null;
   audioTiming.keyBufferRemainderMs=null;
   audioTiming.keyToOutputEstimateMs=null;
   audioTiming.keyEnergyMissed=false;
  }
  if(sidMusicalInputBlocked()){
   audioTiming.keyAt=null;
   if(sidEventLog.enabled)sidEventLog.add('note-skipped',{note,reason:'engine busy',action:'key-down'});
   return;
  }
  const sidContext=getSidContext();
  if(sidContext&&needsAudioResume(sidContext.state)){
   armSidResume();
   if(!queuedKeyNotes.includes(note))queuedKeyNotes.push(note);
   queuedVelocity.set(note,velocity);
   if(sidContext.state==='running')flushQueuedKeys();
   return;
  }
  if(hasController())countKeyPress();
  const hadNotes=activeNotes().length;
  transport.pressNote(note,{capture:(gameEnabled()||arpEnabled())&&latchOn()});
  if(!gameEnabled()&&!arpEnabled()){
   if(syncChord(undefined,{velocity}))return;
   const resolved=performanceNote(note);
   const shared=[...directOwned.values()].includes(resolved);
   directOwned.set(note,resolved);
   if(!shared)play(resolved,undefined,{velocity,resolved:true});
   return;
  }
  const restart=!hadNotes||!generatorsRunning();
  if(restart)restartGenerators();
 }
 /** Ends a direct key's note, unless another key still holds the same pitch. */
 function releaseDirect(note){
  if(!directOwned.has(note))return;
  const pitch=directOwned.get(note);
  directOwned.delete(note);
  if(![...directOwned.values()].includes(pitch))stop(pitch,undefined,{resolved:true});
 }
 /** A key goes down. velocity 1–127 (MIDI after its curve; on-screen keys use Prefs); default 127. */
 function keyDown(note,{velocity}={}){beginKey(note,false,{velocity})}
 function keyUp(note){
  queuedKeyNotes=queuedKeyNotes.filter(queued=>queued!==note);
  queuedVelocity.delete(note);
  transport.releaseNote(note);
  if(!gameEnabled()&&!arpEnabled()){
   if(syncChord())return;
   releaseDirect(note);
   return;
  }
  releaseDirect(note);
  if(!transport.held.length&&(!latchOn()||!transport.latched.length)&&!isSeqPreview()){
   stopGenerators();$('arpStatus').textContent='No notes held';return;
  }
  // Game Arp keeps its clock while the held set changes; gameTick() picks up the new root.
  if(arpEnabled()&&!latchOn()&&workletRunning()&&releaseWorkletRoot){releaseWorkletRoot(note);return}
  if(arpEnabled()&&!latchOn()&&chordNotes()===null&&arp.root===note){
   // Keep the root valid, without firing an extra off-grid arpeggio note.
   const notes=arpNotes();
   arp.root=notes.length?selectRoot(notes,transport.arp.pattern,arp.step):null;
   if(!gameEnabled())arpStopVoice();
  }
 }
 return {flushQueuedKeys,clearQueuedKeys:()=>{queuedKeyNotes=[];queuedVelocity.clear()},beginKey,keyDown,keyUp};
}

export function mountKeyboard(deps){
 const {$,keys,names,keyboardState,traceInput,panic,restartGenerators,gameEnabled,latchOn,isSeqPreview,
  pitchInScale=()=>true,getArpKeyVisual,transport,
  // Prefs → On-screen keyboard velocity (pointer and computer keys).
  keyboardVelocity=()=>FULL_VELOCITY,
  // After the keys are named for another octave: the studio moves what it marks on them.
  octaveChanged=()=>{},
  doc=globalThis.document,win=globalThis.window}=deps;
 const {keyDown,keyUp,flushQueuedKeys,clearQueuedKeys}=createKeyGesture(deps);
 const MIN_OCTAVE=0,MAX_OCTAVE=7;
 const compactKeyboard=()=>win.matchMedia('(max-width:900px), (max-height:620px)').matches;
 /** Keys under a finger, and computer keys held down, each with the note it started: a release ends that note, whatever the key is named by then. */
 const underFinger=new Map(),typed=new Map();
 const scaleClass=note=>pitchInScale(note)?'scale-in':'scale-out';
 const keyClass=note=>'key'+(names[note%12].includes('♯')?' black':'')+' '+scaleClass(note);
 function nameKey(key,note){
  key.dataset.note=String(note);
  key.textContent=names[note%12]+(Math.floor(note/12)-1);
  key.setAttribute('aria-label','Play '+key.textContent);
  keys.set(note,key);
 }
 function showOctave(){
  $('octaveLabel').textContent='C'+keyboardState.octave+'–C'+(keyboardState.octave+(compactKeyboard()?1:2));
  $('octaveDown').disabled=keyboardState.octave===MIN_OCTAVE;
  $('octaveUp').disabled=keyboardState.octave===MAX_OCTAVE;
 }
 /** restartPreview:false when the caller restarts a running Seq preview itself (a preset load carries on from its step). */
 function renderKeyboard({restartPreview=true}={}){
  const resumePreview=restartPreview&&isSeqPreview()&&gameEnabled();
  clearQueuedKeys();panic();
  transport.clearHeld(); // Pointer capture cannot survive keyboard reconstruction.
  if(!latchOn())transport.clearLatched();
  keys.clear();underFinger.clear();typed.clear();
  $('keyboard').replaceChildren();
  const start=(keyboardState.octave+1)*12;
  const count=compactKeyboard()?13:25;
  for(let i=0;i<count;i++){
   const note=start+i;
   const key=doc.createElement('button');
   key.type='button';
   key.className=keyClass(note);
   nameKey(key,note);
   let activePointer=null;
   key.addEventListener('pointerdown',e=>{
    if(activePointer!==null)return;
    e.preventDefault();activePointer=e.pointerId;key.setPointerCapture(e.pointerId);key.classList.add('down');
    // The key's note now: an octave change names the keys again.
    const pressed=Number(key.dataset.note);
    underFinger.set(key,pressed);
    traceInput(pressed,'pointer','down',()=>keyDown(pressed,{velocity:keyboardVelocity()}));
   });
   const end=e=>{
    if(activePointer!==e.pointerId)return;
    activePointer=null;key.classList.remove('down');
    const pressed=underFinger.get(key);
    underFinger.delete(key);
    if(pressed!==undefined)traceInput(pressed,'pointer',e.type,()=>keyUp(pressed));
   };
   key.addEventListener('pointerup',end);
   key.addEventListener('pointercancel',end);
   key.addEventListener('lostpointercapture',end);
   $('keyboard').append(key);
  }
  showOctave();
  getArpKeyVisual?.().refresh();
  if(resumePreview)restartGenerators();
 }
 /**
  * Another octave (Edward, 2026-12-26): the keys are named again in place and nothing stops. Held and
  * latched notes, the arps, the sequence and the drums play on, and a held key still ends the note it
  * started. The keys are not made again, so a finger keeps its key.
  */
 function shiftOctave(delta){
  const octave=Math.max(MIN_OCTAVE,Math.min(MAX_OCTAVE,keyboardState.octave+delta));
  if(octave===keyboardState.octave)return;
  keyboardState.octave=octave;
  const start=(octave+1)*12,held=new Set(typed.values());
  keys.clear();
  [...$('keyboard').children].forEach((key,i)=>{
   const note=start+i;
   key.className=keyClass(note);
   nameKey(key,note);
   // Down: a finger is on this key, or its note is held from the computer's keys.
   if(underFinger.has(key)||held.has(note))key.classList.add('down');
  });
  showOctave();
  getArpKeyVisual?.().refresh();
  octaveChanged();
 }
 /**
  * Another scale: only the keys' marks change, and nothing stops. The arps take the new scale at
  * their next step; a held key's note rings on at its pitch until the key is let go.
  */
 function showScale(){
  for(const [note,key] of keys){key.classList.remove('scale-in','scale-out');key.classList.add(scaleClass(note))}
 }
 $('octaveDown').addEventListener('click',()=>shiftOctave(-1));
 $('octaveUp').addEventListener('click',()=>shiftOctave(1));
 let wasCompact=compactKeyboard();
 win.addEventListener('resize',()=>{const compact=compactKeyboard();if(compact!==wasCompact){wasCompact=compact;renderKeyboard()}});
 renderKeyboard();
 function setKeyboardVisible(visible){
  if(!visible){
   // Release held physical keys but leave a latched or previewed sequence playing.
   for(const note of transport.held)keyUp(note);
   for(const key of keys.values())key.classList.remove('down');
  }
  $('keyboard').hidden=!visible;
  $('keyboardPanel').classList.toggle('is-collapsed',!visible);
  $('keyboardToggle').setAttribute('aria-expanded',String(visible));
  $('keyboardToggle').textContent=visible?'Hide keyboard ▲':'Show keyboard ▼';
  try{win.localStorage.setItem('project6581.keyboard-visible',visible?'yes':'no')}catch{}
 }
 $('keyboardToggle').addEventListener('click',()=>{
  const visible=!$('keyboard').hidden;
  setKeyboardVisible(!visible);
 });
 try{if(win.localStorage.getItem('project6581.keyboard-visible')==='no')setKeyboardVisible(false)}catch{}
 const layout='awsedftgyhujkolp;';
 win.addEventListener('keydown',e=>{
  if(e.repeat||e.target.matches('input,select,button,textarea,[contenteditable="true"]'))return;
  const idx=layout.indexOf(e.key.toLowerCase());
  if(idx<0||typed.has(idx))return;
  const note=(keyboardState.octave+1)*12+idx,key=keys.get(note);
  if(!key)return;
  e.preventDefault();
  typed.set(idx,note);
  key.classList.add('down');
  traceInput(note,'keyboard','down',()=>keyDown(note,{velocity:keyboardVelocity()}));
 });
 win.addEventListener('keyup',e=>{
  const idx=layout.indexOf(e.key.toLowerCase());
  if(idx<0)return;
  // The note this key started, not the one it has after an octave change.
  const note=typed.get(idx)??(keyboardState.octave+1)*12+idx;
  typed.delete(idx);
  keys.get(note)?.classList.remove('down');
  if(transport.isHeld(note))traceInput(note,'keyboard','up',()=>keyUp(note));else keyUp(note);
 });
 return {flushQueuedKeys,clearQueuedKeys,keyDown,keyUp,renderKeyboard,showScale};
}
