// FX meter levels (E7) from the audio engine to the UI: post-effect stereo
// peaks in chain order and the compressor and limiter gain reduction (dB).
export const FX_METER_TAPS=Object.freeze(['distortion','phaser','delay','compressor','limiter']);
const listeners=new Set();

function side(source){
 const peaks=source?.peaks??[];
 const post={};
 FX_METER_TAPS.forEach((key,i)=>{post[key]=[Number(peaks[i*2])||0,Number(peaks[i*2+1])||0]});
 const r=source?.reduction??{};
 return {post,reduction:{compressor:Math.min(0,Number(r.compressor)||0),limiter:Math.min(0,Number(r.limiter)||0)}};
}
/**
 * Turns the worklet's flat peaks into {post:{key:[l,r]}, reduction, drums}.
 * `drums` is null in stereo. With split outputs it is the drums chain's {post, reduction},
 * and post and reduction are the synth chain's.
 */
export function fxLevelsFromEvent(event){
 return {...side(event),drums:event?.drums?side(event.drums):null};
}

/** Reduction readout text: "0.0 dB" or "−3.2 dB". */
export function formatReduction(db){
 const value=Math.min(0,Number(db)||0);
 if(value>-0.05)return '0.0 dB';
 return '−'+Math.abs(value).toFixed(1)+' dB';
}

/** Split outputs: both chains in one readout, "S −3.2 D 0.0" (dB). */
export function formatSplitReduction(synthDb,drumsDb){
 const short=db=>formatReduction(db).replace(' dB','');
 return 'S '+short(synthDb)+' D '+short(drumsDb);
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
