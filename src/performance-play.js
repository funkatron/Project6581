import {arpStepMs,gameStepMs} from './transport-state.js?v=__BUILD_ID__';
import {defaultSequence,sequenceForStyle,validateSequence} from './game-step-sequencer.js?v=__BUILD_ID__';
import {createStepGrid} from './step-grid.js?v=__BUILD_ID__';

// The step editor, and when the Root Arp and the Game Arp run. The audio thread plays them
// (worklet-generators.js); this module starts and stops its runs and shows what it reports.
// The studio still owns play(), stop(), and the preset snapshot; this module asks those to run.
export function mountPerformance({
 $,names,keyboardState,arp,game,directOwned,play,stop,silenceSidOutput,refreshPresetDirty,getArpKeyVisual,
 performanceNote=note=>note,syncChord=()=>false,clearChord=()=>{},
 gameEnabled,arpEnabled,activeNotes,latchOn,
 isSeqPreview,setSeqPreview,getActiveSeqStep,setActiveSeqStep,performanceArp,
 alignDrumTransport,transport,
 // The arps on the audio clock (G3, G5b): {unavailable() → null or a reason (worklet-clock.js), leadMs,
 // run({rootOn,gameOn,seqPreview,delayMs,rootStepMs?,gameStepMs?}) → run id,
 // sync({clock,n,delayMs,stepMs?}), stop(), pageTimeOf(frame) → the now() time of an audio frame}.
 // unavailable() is read at each restart; with a reason the arps do not play.
 workletGenerators,
 // The arps were asked to play and cannot. 'starting': the engine is not ready yet, and the
 // studio restarts them when it is.
 onUnavailable=()=>{},
 // The running drum grid timer when the arps should share its phase (drums running, both on
 // the master BPM), else null. Arp starts/restarts then wait for the next drum step.
 drumGrid=()=>null,
 // MIDI clock as the tempo source (midi-clock-follow.js): {stepMs(rate), follow, release, poll}.
 // stepMs() is null at the internal tempo, and then nothing below changes. The arps follow
 // it only with Sync on (their own local BPM stays their own).
 tempoClock=null,
 // Injectable for tests; milliseconds.
 now=()=>performance.now()
}){
 // Where the running arps are (their steps on the now() clock).
 const grids={root:createStepGrid({now}),game:createStepGrid({now})};
 // The worklet run now playing, else null.
 let workletRun=null;
 function endWorkletRun(){
  if(workletRun===null)return;
  workletRun=null;workletGenerators.stop();
 }
 /** One step at the MIDI clock's tempo, or null: use the master or local BPM. */
 const clockStepMs=rate=>transport.arp.sync?tempoClock?.stepMs?.(rate)??null:null;
 function followClock(key,timer,rate){
  if(!tempoClock)return;
  if(transport.arp.sync)tempoClock.follow?.(key,timer,rate);
  else tempoClock.release?.(key);
 }
 function clearStepHighlight(){
  const activeSeqStep=getActiveSeqStep();
  if(activeSeqStep<0)return;
  const previous=$('seqGrid').children[activeSeqStep];
  previous?.classList.remove('is-playing');previous?.removeAttribute('aria-current');
  setActiveSeqStep(-1);
 }
 function highlightStep(index){
  if(getActiveSeqStep()===index)return;
  clearStepHighlight();
  const element=$('seqGrid').children[index];
  if(!element)return;
  element.classList.add('is-playing');element.setAttribute('aria-current','step');
  setActiveSeqStep(index);
 }
 function setSeqTransportLabel(){
  const seqPreview=isSeqPreview();
  $('seqRun').textContent=seqPreview?'▶ Previewing':'▶ Preview';
  $('seqRun').setAttribute('aria-pressed',String(seqPreview));
 }
 function renderSequenceSteps(){
  const seqState=transport.sequence;
  const fragment=document.createDocumentFragment();
  seqState.steps.forEach((step,index)=>{
   const cell=document.createElement('div');cell.className='seq-step';cell.dataset.step=String(index);
   cell.hidden=index>=seqState.length;
   const number=document.createElement('span');number.className='seq-number';number.textContent=String(index+1);
   const pitchWrap=document.createElement('div');pitchWrap.className='seq-pitch-wrap';
   const pitch=document.createElement('input');pitch.type='range';pitch.className='seq-note';
   pitch.min='-12';pitch.max='24';pitch.step='1';pitch.value=String(step.offset);
   pitch.setAttribute('aria-label','Step '+(index+1)+' pitch offset in semitones');
   const value=document.createElement('output');value.className='seq-note-value';
   value.textContent=(step.offset>0?'+':'')+step.offset;
   pitch.addEventListener('input',()=>{
    transport.updateStep(index,{offset:Number(pitch.value)});
    value.textContent=(Number(pitch.value)>0?'+':'')+pitch.value;
    modifiedStepPhrase();
   });
   pitchWrap.append(pitch,value);
   const gate=document.createElement('button');gate.type='button';gate.className='seq-gate';
   function displayGate(){
    const enabled=transport.sequence.steps[index].gate;
    gate.textContent=enabled?'ON':'REST';
    gate.setAttribute('aria-pressed',String(enabled));
    gate.setAttribute('aria-label','Step '+(index+1)+' gate '+(enabled?'on':'rest'));
   }
   displayGate();
   gate.addEventListener('click',()=>{
    transport.updateStep(index,{gate:!transport.sequence.steps[index].gate});
    displayGate();modifiedStepPhrase();
   });
   const lengthWrap=document.createElement('div');lengthWrap.className='seq-length-group';
   const length=document.createElement('input');length.type='range';length.className='seq-duration';
   length.min='25';length.max='100';length.step='5';length.value=String(step.duration);
   length.setAttribute('aria-label','Step '+(index+1)+' note length percent');
   const lengthValue=document.createElement('output');lengthValue.className='seq-duration-value';
   lengthValue.textContent=step.duration+'%';
   length.addEventListener('input',()=>{
    transport.updateStep(index,{duration:Number(length.value)});
    lengthValue.textContent=length.value+'%';
    modifiedStepPhrase();
   });
   lengthWrap.append(length,lengthValue);
   cell.append(number,pitchWrap,gate,lengthWrap);
   fragment.append(cell);
  });
  $('seqGrid').replaceChildren(fragment);
  $('seqLength').value=String(seqState.length);
  setActiveSeqStep(-1);
  // UI v2 (src/ui2/page-seq.js) re-skins the new step controls on this event.
  $('seqGrid').dispatchEvent?.(new Event('seq-steps-rendered'));
 }
 function modifiedStepPhrase(){
  $('gameArpStyle').value='custom';
  $('seqStatus').textContent='Custom '+transport.sequence.length+'-step phrase · changes take effect on the next step.';
  refreshPresetDirty();
 }
 function gameStop(){
  endWorkletRun();
  grids.game.stop();
  tempoClock?.release?.('game');
  clearStepHighlight();
  getArpKeyVisual().clear('game');
 }
 function clearRootHighlight(){getArpKeyVisual().clear('root')}
 function phraseLabel(){
  if($('gameArpStyle').value==='custom')return 'Custom';
  const selected=$('gameArpStyle').selectedOptions[0];
  if(selected&&selected.text)return selected.text;
  return 'Action';
 }
 // Built-in styles replace the visible phrase. Custom keeps the steps already shown.
 function loadBuiltInPhrase(style){
  const phrase=sequenceForStyle(style);
  if(!phrase)return false;
  transport.setSequence(phrase);
  renderSequenceSteps();
  $('seqStatus').textContent=phraseLabel()+' · '+phrase.length+'-step phrase. Edit a step to make it Custom.';
  return true;
 }
 const noteName=note=>names[note%12]+(Math.floor(note/12)-1);
 function showHighlight(highlight={}){
  for(const [kind,note] of Object.entries(highlight)){
   if(note===null)getArpKeyVisual().clear(kind);
   else getArpKeyVisual().show(note,kind);
  }
 }
 function stopArpClock(){endWorkletRun();grids.root.stop();tempoClock?.release?.('arp')}
 function stopGenerators(){
  gameStop();
  stopArpClock();
  clearRootHighlight();
  delete $('arpStatus').dataset.unavailable;
 }
 function releaseDirectNotes(){
  for(const pitch of new Set(directOwned.values()))stop(pitch,undefined,{resolved:true});
  directOwned.clear();
 }
 /**
  * delayMs (MIDI start): the first step is that far from now, with no worklet lead
  * and no drum phase lock (the MIDI clock decides where the step goes).
  * keepStep: carry on from arp.step and game.step instead of the first step (a load
  * while the phrase plays, drafts plan D1). Steps wrap on the phrase length.
  */
 function restartGenerators({delayMs:forcedDelayMs=null,keepStep=false}={}){
  const seqPreview=isSeqPreview();
  stopGenerators();
  if(!keepStep){arp.step=0;game.step=0}
  if(!gameEnabled()&&!arpEnabled()){
   // Return physically held keys to direct sound; never retain stale latches.
   transport.clearLatched();
   if(syncChord(releaseDirectNotes)){
    $('arpStatus').textContent='Arps off';return;
   }
   clearChord();
   const heard=new Set();
   for(const note of transport.held){
    const resolved=performanceNote(note);
    directOwned.set(note,resolved);
    if(heard.has(resolved))continue;
    heard.add(resolved);
    play(resolved,undefined,{resolved:true});
   }
   $('arpStatus').textContent='Arps off';return;
  }
  // Transitioning from direct polyphony must release EVERY physical owner first.
  releaseDirectNotes();clearChord();
  if(!activeNotes().length&&!seqPreview){$('arpStatus').textContent='No notes held';return}
  const reason=workletGenerators.unavailable();
  if(reason!==null){$('arpStatus').dataset.unavailable=reason;onUnavailable(reason);return}
  startRun(transport.getState(),seqPreview,forcedDelayMs);
 }
 /** The running arp clock the drums should start in phase with (Game Arp first), else null. */
 function generatorGrid(){
  return [grids.game,grids.root].find(grid=>grid.running)??null;
 }
 const generatorsRunning=()=>generatorGrid()!==null;
 // The worklet plays the arps; the page only keeps a grid of where their steps fall.
 function startRun(timing,seqPreview,forcedDelayMs=null){
  const leadMs=workletGenerators.leadMs??50;
  // Phase lock: the first step on the first drum step at least the lead away, so they sound
  // together. Without drums the first note sounds at once (Edward, 2026-12-27).
  const delayMs=forcedDelayMs??drumGrid()?.delayToGrid(leadMs)??0;
  const rootOn=arpEnabled(),gameOn=gameEnabled();
  const rootClockMs=clockStepMs(timing.arp.rate),gameClockMs=clockStepMs(timing.game.rate);
  const run=workletGenerators.run({rootOn,gameOn,seqPreview,delayMs,
   ...(rootClockMs===null?{}:{rootStepMs:rootClockMs}),...(gameClockMs===null?{}:{gameStepMs:gameClockMs})});
  if(run===null||run===undefined)return;
  workletRun=run;
  if(rootOn){
   grids.root.start({ms:rootClockMs??arpStepMs(timing),delayMs});
   followClock('arp',grids.root,timing.arp.rate);
  }
  if(gameOn){
   grids.game.start({ms:gameClockMs??gameStepMs(timing),delayMs});
   followClock('game',grids.game,timing.game.rate);
  }
 }
 /** The MIDI clock sets this arp's tempo. */
 const outsideTempo=clock=>clockStepMs(transport[clock==='root'?'arp':'game'].rate)!==null;
 /** Tells the worklet where the page's grid has this arp's next step. */
 function syncClock(clock){
  const next=grids[clock].peek();
  if(!next||workletRun===null)return;
  const message={clock,n:next.n,delayMs:next.at-now()};
  // While the MIDI clock sets the tempo, the worklet also gets the step length.
  if(outsideTempo(clock))message.stepMs=grids[clock].ms;
  workletGenerators.sync(message);
 }
 /**
  * A drum step just corrected the worklet's drums: correct the arps in the same task. Corrected
  * at separate moments, the two drift apart after an audio dropout
  * (agents/arp-page-timers-removal-plan.md, "Measured").
  */
 function syncToDrums(){
  if(drumGrid())for(const clock of ['root','game'])syncClock(clock);
 }
 /**
  * A step the worklet played. The drums lead while they run in step with the arps, else the
  * MIDI clock does; without either the audio clock leads, and the page's grid follows it.
  */
 function followReport({clock,n,frame}){
  const grid=grids[clock];
  tempoClock?.poll?.(now());
  if(!grid.running||!Number.isInteger(n)||drumGrid())return;
  if(outsideTempo(clock)){syncClock(clock);return}
  const at=workletGenerators.pageTimeOf(frame);
  if(Number.isFinite(at))grid.retime({ms:grid.ms,firstAt:at-n*grid.ms});
 }
 /** Step highlight, key highlight and status line from the worklet's step reports. */
 function applyWorkletReport(report){
  for(const step of report?.steps??[]){
   if(workletRun===null||step.run!==workletRun)continue;
   if((step.clock==='root'||step.clock==='game')&&!step.stop)followReport(step);
   if(step.clock==='gate'){getArpKeyVisual().clear('game');continue}
   if(step.clock==='root-off'){getArpKeyVisual().clear('root');continue}
   if(step.clock==='root'){
    // The worklet's next step, so a restart with keepStep carries on from it.
    if(Number.isInteger(step.position))arp.step=step.position;
    showHighlight(step.highlight);
    $('arpStatus').textContent=step.status?.type==='idle'?'No notes held':
     'Root Arp · '+noteName(step.status.note)+' · '+step.status.count+' notes';
    continue;
   }
   if(step.stop){
    // The worklet found no root: its Game clock has stopped.
    grids.game.stop();
    clearStepHighlight();getArpKeyVisual().clear('game');
    $('arpStatus').textContent='No notes held';
    continue;
   }
   if(Number.isInteger(step.position))game.step=step.position;
   highlightStep(step.stepIndex);
   showHighlight(step.highlight);
   const status=step.status;
   $('arpStatus').textContent=phraseLabel()+' step '+(status.index+1)+' · '+
    (status.type==='rest'?'rest':noteName(status.root));
  }
 }
 function gameRestart(){restartGenerators()}
 function arpRestart(){restartGenerators()}
 /**
  * Sequence library: puts a saved phrase and its rate on the page, as editing every step by
  * hand would. Playback carries on; only a new rate restarts the generators.
  */
 function loadSequence({length,steps,rate}){
  transport.setSequence(validateSequence({length,steps}));
  const rateChanged=Number($('gameRate').value)!==rate;
  renderSequenceSteps();modifiedStepPhrase();
  // The change event restarts the generators and repaints the Rate readout.
  if(rateChanged){$('gameRate').value=String(rate);$('gameRate').dispatchEvent(new Event('change',{bubbles:true}))}
 }
 renderSequenceSteps();
 loadBuiltInPhrase($('gameArpStyle').value);
 $('seqLength').addEventListener('change',()=>{
  transport.setSequenceLength(Number($('seqLength').value));
  renderSequenceSteps();modifiedStepPhrase();gameRestart();
 });
 $('seqReset').addEventListener('click',()=>{
  if(!window.confirm('Reset all 16 custom steps?'))return;
  transport.setSequence(defaultSequence());renderSequenceSteps();modifiedStepPhrase();gameRestart();
 });
 $('seqRun').addEventListener('click',()=>{
  setSeqPreview(true);$('gameArpStyle').value='custom';
  performanceArp.set({gameOn:true});
  setSeqTransportLabel();restartGenerators();alignDrumTransport?.();refreshPresetDirty();
 });
 $('seqStop').addEventListener('click',()=>{
  setSeqPreview(false);
  performanceArp.set({gameOn:false});
  setSeqTransportLabel();
  stopGenerators();transport.clearNotes();
  silenceSidOutput();
  refreshPresetDirty();
 });
 setSeqTransportLabel();
 $('gameArpOn').addEventListener('change',()=>{
  if(!$('gameArpOn').checked){setSeqPreview(false);setSeqTransportLabel()}
  restartGenerators();refreshPresetDirty();
 });
 $('gameArpStyle').addEventListener('change',()=>{
  loadBuiltInPhrase($('gameArpStyle').value);
  refreshPresetDirty();
  gameRestart();
 });
 $('gameRate').addEventListener('change',gameRestart);
 $('arpOn').addEventListener('change',()=>{restartGenerators();refreshPresetDirty()});
 $('arpLatch').addEventListener('change',()=>{
  // The arp-state slice updates before this change event; mirror it first.
  transport.set({arp:{latch:latchOn()}});
  if(transport.arp.latch)transport.latchHeld();
  else transport.clearLatched();
  restartGenerators();refreshPresetDirty();
 });
 ['arpPattern','arpRate'].forEach(id=>$(id).addEventListener('change',arpRestart));
 // Takes effect on the next Root step; no restart.
 $('arpGameTrigger').addEventListener('change',()=>refreshPresetDirty());
 $('arpBpm').addEventListener('input',()=>{
  $('bpmValue').textContent=$('arpBpm').value;restartGenerators();
 });
 $('arpClear').addEventListener('click',()=>{
  // Clear stored notes only. Physical held keys and direct voice owners remain.
  transport.clearLatched();arp.root=null;arp.step=0;game.step=0;
  if(gameEnabled()||arpEnabled())restartGenerators();
  $('arpStatus').textContent='Latch cleared';
 });
 return {gameStop,clearRootHighlight,stopArpClock,restartGenerators,stopGenerators,gameRestart,setSeqTransportLabel,renderSequenceSteps,loadBuiltInPhrase,loadSequence,applyWorkletReport,generatorGrid,
  generatorsRunning,syncToDrums,
  workletRunning:()=>workletRun!==null};
}
