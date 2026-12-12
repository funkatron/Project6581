// Velocity → voice level (velocity plan V2). The SID has one 4-bit volume per
// chip ($D418), shared by its three voices, and no per-voice volume, so velocity
// sets the chip volume. In Poly the loudest gated voice on a chip wins (Edward,
// 2026-12-10). Envelopes are never changed. The level changes only at note-on.
import {FULL_VELOCITY} from './velocity-curve.js?v=0.105.1+20261212T123642685Z';

/** 0..1 level for a velocity: amount 1 follows velocity fully, 0 ignores it. Velocity 127 is always 1. */
export function velocityGain(velocity=FULL_VELOCITY,amount=1){
 const v=Math.max(1,Math.min(127,Number(velocity)||FULL_VELOCITY));
 const a=Math.max(0,Math.min(1,Number.isFinite(Number(amount))?Number(amount):1));
 return 1-a*(1-v/127);
}

/**
 * The volume nibble a chip plays at: the patch volume (0..15) scaled by the level.
 * Never mutes a chip that has volume (minimum 1). The worklet's volume scaler
 * (residfp-worklet.js scaleVolume) uses the same formula.
 */
export function scaledVolumeNibble(base,level){
 const b=Math.max(0,Math.min(15,Math.round(Number(base)||0)));
 if(b===0)return 0;
 const l=Math.max(0,Math.min(1,Number(level)));
 return Math.max(1,Math.min(15,Math.round(b*(Number.isFinite(l)?l:1))));
}

/** Gains of gated voice slots (slot = chip*3 + voice); a chip's level is its loudest gated slot. */
export function createSlotLevels(){
 const gains=new Map();
 return {
  gate(slot,gain){gains.set(slot,gain)},
  release(slot){gains.delete(slot)},
  /** The loudest gated slot on a chip, or null when none is gated. */
  level(chip){
   let max=null;
   for(const [slot,gain] of gains)if(Math.floor(slot/3)===chip&&(max===null||gain>max))max=gain;
   return max;
  },
  clear(){gains.clear()}
 };
}
