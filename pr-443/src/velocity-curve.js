// Velocity curves for MIDI keys and pads (Prefs → MIDI controller → Playing,
// saved per controller). 1–127 in, 1–127 out; a note never gets velocity 0.
// See claude/velocity-aftertouch-plan (step V1).
export const VELOCITY_CURVES=Object.freeze(['linear','soft','hard','fixed']);
export const DEFAULT_VELOCITY_CURVE='linear';
/** Full velocity: what the on-screen keyboard, arps and sequencers play at by default. */
export const FULL_VELOCITY=127;

/** A velocity clamped to 1–127 (anything not a number becomes 127). */
export function clampVelocity(value){
 const v=Math.round(Number(value));
 return Number.isFinite(v)?Math.max(1,Math.min(127,v)):FULL_VELOCITY;
}

/** soft = more output for light playing; hard = less; fixed = always 127. */
export function applyVelocityCurve(velocity,curve=DEFAULT_VELOCITY_CURVE){
 const v=clampVelocity(velocity);
 if(curve==='fixed')return FULL_VELOCITY;
 if(curve==='soft')return Math.max(1,Math.round(127*Math.pow(v/127,0.6)));
 if(curve==='hard')return Math.max(1,Math.round(127*Math.pow(v/127,1.6)));
 return v;
}

export function normalizeVelocityCurve(value,fallback=DEFAULT_VELOCITY_CURVE){
 return VELOCITY_CURVES.includes(value)?value:fallback;
}
