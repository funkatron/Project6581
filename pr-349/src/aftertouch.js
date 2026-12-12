// Aftertouch (velocity plan V3): pressure on a held key or pad modulates the
// melodic SIDs through up to two routes per patch. Default: vibrato depth
// (Edward, 2026-12-10). Routes use the LFO targets (minus Volume, which velocity
// owns and which clicks on the 6581) and the LFO scale: full pressure at amount 1
// moves a target by half its range, like an LFO at full depth.
import {LFO_TARGETS,LFO_TARGET_ORDER} from './lfo-modulation.js?v=0.105.1+20261212T123642685Z';

export const AFTERTOUCH_TARGETS=Object.freeze(LFO_TARGET_ORDER.filter(target=>target!=='volume'));
export const AFTERTOUCH_ROUTE_COUNT=2;
/** Written by the worklet on the audio clock (filter registers). */
export const AFTERTOUCH_WORKLET_TARGETS=Object.freeze(['cutoff','resonance']);
/** Added to the worklet's pitch modulation (vibrato and pitch offset). */
export const AFTERTOUCH_PITCH_TARGETS=Object.freeze(['pitchOffset','vibratoDepth','vibratoRate']);
export const DEFAULT_AFTERTOUCH=Object.freeze({routes:Object.freeze([
 Object.freeze({target:'vibratoDepth',amount:0.5}),
 Object.freeze({target:'cutoff',amount:0})
])});
/** Prefs: pressure below the threshold does nothing, so resting fingers don't wobble the sound. */
export const DEFAULT_AFTERTOUCH_THRESHOLD=0.1;
export const MAX_AFTERTOUCH_THRESHOLD=0.4;

/** Raw pressure 0..1 → 0..1 after the threshold (0 at or below it, 1 at full pressure). */
export function shapePressure(raw,threshold=DEFAULT_AFTERTOUCH_THRESHOLD){
 const p=Math.max(0,Math.min(1,Number(raw)||0));
 const t=Math.max(0,Math.min(MAX_AFTERTOUCH_THRESHOLD,Number(threshold)||0));
 return p<=t?0:(p-t)/(1-t);
}

/** Exactly two routes, each {target, amount −1..1}; a missing or bad value gets the default route. */
export function normalizeAftertouch(value){
 const routes=Array.isArray(value?.routes)?value.routes:[];
 return {routes:DEFAULT_AFTERTOUCH.routes.map((fallback,i)=>{
  const route=routes[i];
  if(!route||typeof route!=='object')return {...fallback};
  const target=AFTERTOUCH_TARGETS.includes(route.target)?route.target:fallback.target;
  const amount=Number(route.amount);
  return {target,amount:Number.isFinite(amount)?Math.max(-1,Math.min(1,amount)):fallback.amount};
 })};
}

/** A route's offset at a pressure, in its target's units. */
export function pressureOffset(target,amount,pressure){
 const range=LFO_TARGETS[target];
 if(!range||!AFTERTOUCH_TARGETS.includes(target))return 0;
 const [min,max]=range;
 return Math.max(0,Math.min(1,Number(pressure)||0))*(Number(amount)||0)*(max-min)/2;
}

/** Sums every route's offset per target at a pressure: {target: offset}. */
export function pressureOffsets(routes,pressure,{only=null}={}){
 const out={};
 if(!(pressure>0))return out;
 for(const route of routes??[]){
  if(!route||!route.amount||(only&&!only.includes(route.target)))continue;
  const offset=pressureOffset(route.target,route.amount,pressure);
  if(offset)out[route.target]=(out[route.target]??0)+offset;
 }
 return out;
}

/** True when a route moves pitch, so notes must start their worklet vibrato. */
export const routesMovePitch=routes=>(routes??[]).some(route=>route?.amount&&AFTERTOUCH_PITCH_TARGETS.includes(route.target));
