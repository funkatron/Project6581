// FX meter levels (E7) from the audio engine to the UI: post-effect stereo peaks for each
// chain and the master stage, and the compressor and limiter gain reduction (dB).
export const FX_METER_TAPS=Object.freeze(['distortion','phaser','delay','compressor','limiter']);
export const MASTER_METER_TAPS=Object.freeze(['compressor','limiter']);
const listeners=new Set();

function reduction(source){
 const r=source?.reduction??{};
 return {compressor:Math.min(0,Number(r.compressor)||0),limiter:Math.min(0,Number(r.limiter)||0)};
}
function pairs(peaks,keys){
 const post={};
 keys.forEach((key,i)=>{post[key]=[Number(peaks?.[i*2])||0,Number(peaks?.[i*2+1])||0]});
 return post;
}
const chain=source=>({post:pairs(source?.peaks,FX_METER_TAPS),reduction:reduction(source)});
/**
 * Turns the worklet's flat peaks into {split, synth, drums, master}: for each chain
 * {post:{effect:[l,r]}, reduction:{compressor,limiter}}; the master stage has the compressor
 * and limiter only. `split` is true while the drums play on their own outputs, where the
 * master stage is skipped.
 */
export function fxLevelsFromEvent(event){
 return {split:event?.split===true,synth:chain(event?.synth),drums:chain(event?.drums),
  master:{post:pairs(event?.master?.peaks,MASTER_METER_TAPS),reduction:reduction(event?.master)}};
}

/** Reduction readout text: "0.0 dB" or "−3.2 dB". */
export function formatReduction(db){
 const value=Math.min(0,Number(db)||0);
 if(value>-0.05)return '0.0 dB';
 return '−'+Math.abs(value).toFixed(1)+' dB';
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

/**
 * The meter worklet's peaks as an `fx-levels` event: the Synth chain's taps, the Drums chain's
 * and the master stage's two, each with its gain reduction.
 */
export function fxLevelsEvent(peaks,taps,split,synthReduction,drumsReduction,masterReduction){
 const width=taps*2;
 return {type:'fx-levels',split:Boolean(split),
  synth:{peaks:peaks.subarray(0,width),reduction:synthReduction},
  drums:{peaks:peaks.subarray(width,width*2),reduction:drumsReduction},
  master:{peaks:peaks.subarray(width*2,width*2+4),reduction:masterReduction}};
}
