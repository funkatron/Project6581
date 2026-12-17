import {needsAudioResume} from './sid-note-gate.js?v=0.157.2+20261217T185708713Z';
import {selectRoot} from './arp-composition.js?v=0.157.2+20261217T185708713Z';
import {countHeldResolvingTo} from './western-scales.js?v=0.157.2+20261217T185708713Z';
import {clampVelocity,FULL_VELOCITY} from './velocity-curve.js?v=0.157.2+20261217T185708713Z';

// Physical keys and the on-screen keyboard. The studio still owns play(), stop(),
// and the arp clock; this module asks those to run.
export function createKeyGesture({
  audioTiming,sidEventLog,getSidContext,sidMusicalInputBlocked,armSidResume,hasController,countKeyPress,
  activeNotes,arp,game,gameEnabled,arpEnabled,latchOn,directOwned,play,stop,restartGenerators,stopGenerators,
  gameRestart,arpStopVoice,arpNotes,isSeqPreview,performanceNote,$,transport,
  // Worklet Game Arp timing (G3): the worklet holds the Root Arp root; it re-picks it there.
  releaseWorkletRoot=null,syncChord=()=>false,chordNotes=()=>null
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
   const playNow=countHeldResolvingTo(transport.held,performanceNote,resolved)===1;
   if(playNow)play(note,undefined,{velocity});
   directOwned.add(note);
   return;
  }
  const restart=!hadNotes||(!game.timer&&!arp.timer);
  if(restart)restartGenerators();
 }
 /** A key goes down. velocity 1–127 (MIDI after its curve; on-screen keys use Prefs); default 127. */
 function keyDown(note,{velocity}={}){beginKey(note,false,{velocity})}
 function keyUp(note){
  queuedKeyNotes=queuedKeyNotes.filter(queued=>queued!==note);
  queuedVelocity.delete(note);
  transport.releaseNote(note);
  if(!gameEnabled()&&!arpEnabled()){
   if(syncChord())return;
   const resolved=performanceNote(note);
   directOwned.delete(note);
   if(countHeldResolvingTo(transport.held,performanceNote,resolved)===0)stop(note);
   return;
  }
  if(directOwned.delete(note))stop(note);
  if(!transport.held.length&&(!latchOn()||!transport.latched.length)&&!isSeqPreview()){
   stopGenerators();$('arpStatus').textContent='No notes held';return;
  }
  // Game Arp keeps its clock while the held set changes; gameTick() picks up the new root.
  if(arpEnabled()&&!latchOn()&&game.worklet&&releaseWorkletRoot){releaseWorkletRoot(note);return}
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
  keyboardVelocity=()=>FULL_VELOCITY}=deps;
 const {keyDown,keyUp,flushQueuedKeys,clearQueuedKeys}=createKeyGesture(deps);
 const MIN_OCTAVE=0,MAX_OCTAVE=7;
 const compactKeyboard=()=>matchMedia('(max-width:900px), (max-height:620px)').matches;
 /** restartPreview:false when the caller restarts a running Seq preview itself (a preset load carries on from its step). */
 function renderKeyboard({restartPreview=true}={}){
  const resumePreview=restartPreview&&isSeqPreview()&&gameEnabled();
  clearQueuedKeys();panic();
  transport.clearHeld(); // Pointer capture cannot survive keyboard reconstruction.
  if(!latchOn())transport.clearLatched();
  keys.clear();
  $('keyboard').replaceChildren();
  const start=(keyboardState.octave+1)*12;
  const count=compactKeyboard()?13:25;
  for(let i=0;i<count;i++){
   const note=start+i;
   const key=document.createElement('button');
   key.type='button';
   const inScale=pitchInScale(note);
   key.className='key'+(names[note%12].includes('♯')?' black':'')+(inScale?' scale-in':' scale-out');
   key.dataset.note=String(note);
   key.textContent=names[note%12]+(Math.floor(note/12)-1);
   key.setAttribute('aria-label','Play '+key.textContent);
   let activePointer=null;
   key.addEventListener('pointerdown',e=>{if(activePointer!==null)return;e.preventDefault();activePointer=e.pointerId;key.setPointerCapture(e.pointerId);key.classList.add('down');traceInput(note,'pointer','down',()=>keyDown(note,{velocity:keyboardVelocity()}))});
   const end=e=>{if(activePointer!==e.pointerId)return;activePointer=null;key.classList.remove('down');traceInput(note,'pointer',e.type,()=>keyUp(note))};
   key.addEventListener('pointerup',end);
   key.addEventListener('pointercancel',end);
   key.addEventListener('lostpointercapture',end);
   $('keyboard').append(key);
   keys.set(note,key);
  }
  $('octaveLabel').textContent='C'+keyboardState.octave+'–C'+(keyboardState.octave+(compactKeyboard()?1:2));
  $('octaveDown').disabled=keyboardState.octave===MIN_OCTAVE;
  $('octaveUp').disabled=keyboardState.octave===MAX_OCTAVE;
  getArpKeyVisual?.().refresh();
  if(resumePreview)restartGenerators();
 }
 $('octaveDown').addEventListener('click',()=>{keyboardState.octave=Math.max(MIN_OCTAVE,keyboardState.octave-1);renderKeyboard()});
 $('octaveUp').addEventListener('click',()=>{keyboardState.octave=Math.min(MAX_OCTAVE,keyboardState.octave+1);renderKeyboard()});
 let wasCompact=compactKeyboard();
 window.addEventListener('resize',()=>{const compact=compactKeyboard();if(compact!==wasCompact){wasCompact=compact;renderKeyboard()}});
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
  try{window.localStorage.setItem('project6581.keyboard-visible',visible?'yes':'no')}catch{}
 }
 $('keyboardToggle').addEventListener('click',()=>{
  const visible=!$('keyboard').hidden;
  setKeyboardVisible(!visible);
 });
 try{if(window.localStorage.getItem('project6581.keyboard-visible')==='no')setKeyboardVisible(false)}catch{}
 const layout='awsedftgyhujkolp;';
 window.addEventListener('keydown',e=>{if(e.repeat||e.target.matches('input,select,button,textarea,[contenteditable="true"]'))return;const idx=layout.indexOf(e.key.toLowerCase());if(idx>=0){const note=(keyboardState.octave+1)*12+idx;const key=keys.get(note);if(key){e.preventDefault();key.classList.add('down');traceInput(note,'keyboard','down',()=>keyDown(note,{velocity:keyboardVelocity()}))}}});
 window.addEventListener('keyup',e=>{const idx=layout.indexOf(e.key.toLowerCase());if(idx>=0){const note=(keyboardState.octave+1)*12+idx;keys.get(note)?.classList.remove('down');if(transport.isHeld(note))traceInput(note,'keyboard','up',()=>keyUp(note));else keyUp(note)}});
 return {flushQueuedKeys,clearQueuedKeys,keyDown,keyUp,renderKeyboard};
}
