import {OUTPUT_TRIM_DB} from './master-fx.js?v=__BUILD_ID__';
// FX meter levels (E7) from the audio engine to the UI: the stereo peaks at the two places a meter
// shows, and the compressor and limiter gain reduction (dB) of each chain and the master stage.
/** Where the meter worklet listens, in its input order. */
export const FX_METER_TAPS=Object.freeze(['output','drumsInput']);
const listeners=new Set();

/** What can report a gain reduction: a chain can hold two of each, the master stage one. */
const REDUCING=Object.freeze(['compressor','limiter','compressor2','limiter2']);
const eachReduction=value=>Object.fromEntries(REDUCING.map(name=>[name,value(name)]));

function reduction(source){
 return eachReduction(name=>Math.min(0,Number(source?.[name])||0));
}
const pair=value=>[Number(value?.[0])||0,Number(value?.[1])||0];
/**
 * An `fx-levels` event as {split, output:[l,r], drumsInput:[l,r], synth, drums, master}: `output` is
 * after the master limiter, `drumsInput` the Drums chain's input after its trim (PRE-FX), and each
 * stage is {reduction:{compressor,limiter,compressor2,limiter2}}, 0 for one it does not have. `split` is true while the drums play on their own
 * outputs, where the master stage is skipped.
 */
export function fxLevelsFromEvent(event){
 const stage=key=>({reduction:reduction(event?.reduction?.[key])});
 return {split:event?.split===true,output:pair(event?.output),drumsInput:pair(event?.drumsInput),
  synth:stage('synth'),drums:stage('drums'),master:stage('master')};
}

/** PRE-FX meter: 16 cells of 3 dB, from −48 dBFS to 0 dBFS (full scale at the output). */
export const PRE_FX_CELLS=16,PRE_FX_CELL_DB=3;
/**
 * A chain input's linear peak in dBFS as it reaches the output guard (−Infinity for silence):
 * the peak is taken after the bus gain and the trim, and only the output trim follows it
 * (agents/level-retune-plan.md, L2.5).
 */
export function preFxDb(peak){
 const value=Math.abs(Number(peak)||0);
 return value>0?20*Math.log10(value)+OUTPUT_TRIM_DB:-Infinity;
}
/** Lit cells for a PRE-FX level in dB. */
export function preFxCells(db,cells=PRE_FX_CELLS){
 if(!(db>-Infinity))return 0;
 return Math.max(0,Math.min(cells,Math.ceil((db+cells*PRE_FX_CELL_DB)/PRE_FX_CELL_DB)));
}
/** PRE-FX peak readout: "−8.4 dB", "+1.2 dB", "−∞ dB". */
export function formatPreFxDb(db){
 if(!(db>-Infinity))return '−∞ dB';
 const value=Math.round(db*10)/10;
 if(value===0)return '0.0 dB';
 return (value<0?'−':'+')+Math.abs(value).toFixed(1)+' dB';
}

/** Reduction readout text: "0.0 dB" or "−3.2 dB". */
export function formatReduction(db){
 const value=Math.min(0,Number(db)||0);
 if(value>-0.05)return '0.0 dB';
 return '−'+Math.abs(value).toFixed(1)+' dB';
}

/** Time between two updates of the Reduction values, in ms. */
export const REDUCTION_HOLD_MS=250;
/**
 * The Reduction values change with every level event, about 30 times a second, and new text makes the
 * browser lay the page out again: that took more of the main thread than anything else on the FX page.
 * `push(levels, now)` returns the deepest reductions since the last ones it returned, as
 * {synth, drums, master} of reductions, at most once every REDUCTION_HOLD_MS; else null.
 */
export function createReductionHold(){
 let held=null,shownAt=-Infinity;
 return {push(levels,now=performance.now()){
  const deepest={};
  for(const stage of ['synth','drums','master']){
   const next=levels[stage].reduction,before=held?.[stage];
   deepest[stage]=eachReduction(name=>Math.min(next[name],before?.[name]??0));
  }
  held=deepest;
  if(now-shownAt<REDUCTION_HOLD_MS)return null;
  shownAt=now;held=null;
  return deepest;
 }};
}

export function onFxLevels(listener){
 listeners.add(listener);
 return ()=>listeners.delete(listener);
}
export function publishFxLevels(event){
 if(!listeners.size)return;
 const levels=fxLevelsFromEvent(event);
 for(const listener of listeners)listener(levels);
}

/** The meter worklet's peaks (FX_METER_TAPS, stereo pairs) as an `fx-levels` event, with the gain reductions. */
export function fxLevelsEvent(peaks,split,reduction){
 const at=name=>{const i=FX_METER_TAPS.indexOf(name)*2;return peaks.subarray(i,i+2)};
 return {type:'fx-levels',split:Boolean(split),output:at('output'),drumsInput:at('drumsInput'),reduction};
}
