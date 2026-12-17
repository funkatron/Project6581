// MIDI controller buttons → studio actions (Launchkey Play, Stop, Record, Loop,
// pads ▲ ▼ ▶). Each press does what the matching on-screen control does, by
// clicking that control or calling the function its own handler calls, so the
// LEDs, labels, unsaved mark and audio follow the usual path.

/** Pages that pads ▶ cycles through, in tab-bar order. */
export const TAB_CYCLE=Object.freeze(['voice','play','drum','fx']);

/** The page after `current` (SYNTH → SEQ → DRUMS → FX → SYNTH); any other page goes to SYNTH. */
export function nextEditorTab(current){
 const index=TAB_CYCLE.indexOf(current);
 return TAB_CYCLE[(index+1)%TAB_CYCLE.length]??TAB_CYCLE[0];
}

/**
 * @param {object} options
 * @param {(id:string)=>HTMLElement|null} options.$
 * @param {{running:()=>boolean,toggle:()=>void}} options.drums drum transport (the DRUM pill)
 * @param {()=>boolean} options.seqPreview whether the SEQ pattern is playing (▶ Preview)
 * @param {()=>void} options.toggleLatch Arp Latch on/off, as the LATCH pill
 * @param {(name:string)=>void} options.activateTab
 * @returns {Record<string,()=>void>} press handlers by profile action
 */
export function createMidiButtonActions({$,drums,seqPreview,toggleLatch,activateTab}){
 const click=id=>{
  const control=$(id);
  // A disabled control (Rec before the SID engine starts) ignores the press, as a tap would.
  if(control&&!control.disabled)control.click();
 };
 return {
  // Play: the SEQ pattern (as ▶ Preview) and the drum sequencer, together.
  'transport-play'(){
   if(!seqPreview())click('seqRun');
   if(!drums.running())drums.toggle();
  },
  'transport-stop'(){
   if(seqPreview())click('seqStop');
   if(drums.running())drums.toggle();
  },
  record(){click('recordToggle')},
  latch(){toggleLatch()},
  'patch-prev'(){click('presetPrev')},
  'patch-next'(){click('presetNext')},
  'next-tab'(){activateTab(nextEditorTab($('workspace')?.dataset?.tab))}
 };
}
