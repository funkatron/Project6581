import {clampVoiceCount} from './sid-engines.js?v=0.105.1+20261212T123642685Z';
import {setControlValue} from './ui-control.js?v=0.105.1+20261212T123642685Z';

const ASSIGNMENTS=['mono','legato','duo','poly'];
const FIELDS=['voiceCount','unisonCount','mode','detune','velocity'];
const FIELD_TO_ID={voiceCount:'voiceCount',unisonCount:'unisonCount',mode:'voiceAssign',detune:'detune',velocity:'velocityAmount'};
/** Velocity amount 0–100 %: how much playing strength sets the SID volume (velocity plan V2). */
export const VELOCITY_AMOUNT_DEFAULT=100;
/** The control offers Off, 25, 50, 75 and 100 %: values snap to the nearest step. */
const clampVelocityAmount=value=>{const n=Number(value);return Number.isFinite(n)?Math.max(0,Math.min(100,Math.round(n/25)*25)):VELOCITY_AMOUNT_DEFAULT};

function pickMode(value,fallback){
  return ASSIGNMENTS.includes(value)?value:fallback;
}

export function createPerformanceInstrumentState($,{onChange,formatDetune}={}){
  const listeners=new Set();
  let syncing=false;
  const state={voiceCount:1,unisonCount:1,mode:'mono',detune:12,velocity:VELOCITY_AMOUNT_DEFAULT};

  function readDom(){
    state.voiceCount=clampVoiceCount($('voiceCount')?.value??state.voiceCount);
    state.unisonCount=Math.max(1,Math.min(state.voiceCount,Math.round(Number($('unisonCount')?.value)||1)));
    state.mode=pickMode($('voiceAssign')?.value,state.mode);
    state.detune=Number($('detune')?.value??state.detune);
    state.velocity=clampVelocityAmount($('velocityAmount')?.value??state.velocity);
  }

  function notify(){
    const snapshot={...state};
    for(const fn of listeners)fn(snapshot);
    onChange?.(snapshot);
  }

  function syncDetuneDisplay(){
    const out=$('detuneValue');
    if(out&&formatDetune)out.textContent=formatDetune(state.detune);
  }

  function syncDom({emitChange=true}={}){
    syncing=true;
    try{
      setControlValue($('voiceCount'),state.voiceCount,{emitChange});
      setControlValue($('unisonCount'),state.unisonCount,{emitChange});
      setControlValue($('voiceAssign'),state.mode,{emitChange});
      setControlValue($('detune'),state.detune,{emitChange});
      setControlValue($('velocityAmount'),state.velocity,{emitChange});
      syncDetuneDisplay();
    }finally{syncing=false}
  }

  function set(patch,{emitChange=true}={}){
    let changed=false;
    if(patch.voiceCount!==undefined){
      const next=clampVoiceCount(patch.voiceCount);
      if(state.voiceCount!==next){state.voiceCount=next;changed=true}
    }
    if(patch.unisonCount!==undefined){
      const max=state.voiceCount;
      const next=Math.max(1,Math.min(max,Math.round(Number(patch.unisonCount)||1)));
      if(state.unisonCount!==next){state.unisonCount=next;changed=true}
    }
    if(patch.mode!==undefined){
      const next=pickMode(String(patch.mode),state.mode);
      if(state.mode!==next){state.mode=next;changed=true}
    }
    if(patch.detune!==undefined){
      const next=Number(patch.detune);
      if(Number.isFinite(next)&&state.detune!==next){state.detune=next;changed=true}
    }
    if(patch.velocity!==undefined){
      const next=clampVelocityAmount(patch.velocity);
      if(state.velocity!==next){state.velocity=next;changed=true}
    }
    if(state.unisonCount>state.voiceCount)state.unisonCount=state.voiceCount;
    if(!changed)return false;
    syncDom({emitChange});
    notify();
    return true;
  }

  function bindDom(){
    for(const field of FIELDS){
      const id=FIELD_TO_ID[field];
      const el=$(id);
      if(!el)continue;
      const event=field==='detune'?'input':'change';
      el.addEventListener(event,()=>{
        if(syncing)return;
        readDom();
        // Write clamped values back (Unison ≤ Voices) with change events, so every view of
        // a control (the VOICES readouts, the chord checklist) shows what the engine plays.
        syncDom({emitChange:true});
        notify();
      });
    }
  }

  function subscribe(fn){
    listeners.add(fn);
    fn({...state});
    return ()=>listeners.delete(fn);
  }

  function applyFromPreset(instrument){
    if(!instrument)return false;
    return set({
      voiceCount:instrument.voiceCount,
      unisonCount:instrument.unisonCount,
      mode:instrument.mode,
      detune:instrument.detune,
      // Patches saved before velocity existed follow velocity fully.
      velocity:instrument.velocity??VELOCITY_AMOUNT_DEFAULT
    },{emitChange:true});
  }

  readDom();
  syncDom({emitChange:false});
  bindDom();

  return {
    get voiceCount(){return state.voiceCount},
    get unisonCount(){return state.unisonCount},
    get mode(){return state.mode},
    get detune(){return state.detune},
    get velocity(){return state.velocity},
    getState:()=>({voiceCount:state.voiceCount,unisonCount:state.unisonCount,mode:state.mode,detune:state.detune,velocity:state.velocity}),
    set,
    subscribe,
    applyFromPreset,
    syncDetuneDisplay
  };
}