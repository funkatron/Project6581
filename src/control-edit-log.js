// Control edits (Diagnostics): which controls were moving, so a dropout can say whether one was being
// dragged at the time. A drag sends hundreds of edits, which would push everything else out of the
// studio trace. So the trace gets one `control-edit` line when a control starts to move, and the edits
// themselves are counted here in short slices of time. Only a control's name is kept, never its value:
// some controls hold text a person typed.

const DEFAULTS=Object.freeze({sliceMs:250,keep:240,idleMs:1000});

/** A control's id, or what else tells it apart: many of the drum and SID controls have no id. */
const controlName=control=>control?.id||control?.getAttribute?.('aria-label')||control?.dataset?.prop||control?.dataset?.filter||control?.tagName?.toLowerCase()||'unknown';

/**
 * @param {object} o now() wall ms (performance.now timebase); trace(type, details)
 * @returns {{note(control), watch(doc), between(fromMs, toMs)}}
 */
export function createControlEditLog({now=()=>performance.now(),trace=()=>{},...options}={}){
 const {sliceMs,keep,idleMs}={...DEFAULTS,...options};
 /** {fromMs, counts: Map of control id → edits}, oldest first. */
 const slices=[];
 const lastEdit=new Map();
 const api={
  /** One edit of the control with this name. */
  note(control){
   const at=now(),before=lastEdit.get(control);
   lastEdit.set(control,at);
   let slice=slices.at(-1);
   if(!slice||at-slice.fromMs>=sliceMs){
    slice={fromMs:at,counts:new Map()};
    slices.push(slice);
    if(slices.length>keep)slices.shift();
   }
   slice.counts.set(control,(slice.counts.get(control)??0)+1);
   if(before===undefined||at-before>idleMs)trace('control-edit',{control});
  },
  /** Notes every `input` and `change` event in the document, by hand, from MIDI or from the studio itself. */
  watch(doc){for(const type of ['input','change'])doc.addEventListener(type,event=>api.note(controlName(event.target)),true)},
  /** Edits in fromMs..toMs, to within a slice: how many, and how many of each control. */
  between(fromMs,toMs){
   const controls={};
   let count=0;
   for(const slice of slices){
    if(slice.fromMs>toMs||slice.fromMs+sliceMs<=fromMs)continue;
    for(const [control,edits] of slice.counts){controls[control]=(controls[control]??0)+edits;count+=edits}
   }
   return {count,controls};
  }
 };
 return api;
}
