import {defaultMasterFx,validateMasterFx} from './master-fx.js?v=__BUILD_ID__';

/**
 * Effect chains (agents/fx-chains-plan.md, X1): the data for a Synth chain, a Drums chain and a
 * master stage. No audio and no DOM here.
 *
 * A chain is {order, distortion, phaser, delay, compressor, limiter}: the five effects' settings
 * as master-fx.js validates them, and the order they run in. The master stage is
 * {compressor, limiter}, on the sum of both chains.
 *
 * Saved in the preset: {synth: chain, master: stage}. The Drums chain is saved in the kit.
 */

export const FX_EFFECTS=Object.freeze(['distortion','phaser','delay','compressor','limiter']);
/** The order every chain starts with, and the fixed order of the one chain before chains. */
export const DEFAULT_FX_ORDER=FX_EFFECTS;
/** What an effect adds to a chain's delay while it is on, in ms (Diagnostics → Effects cost). */
export const FX_EFFECT_LATENCY_MS=Object.freeze({distortion:2.8,phaser:0,delay:0,compressor:6,limiter:6});

function object(value,name){
 if(!value||typeof value!=='object'||Array.isArray(value))throw new TypeError(name+' must be an object');
 return value;
}

/** The five effect names, each once, in the order they run. Missing: the default order. */
export function validateFxOrder(order){
 if(order===undefined||order===null)return [...DEFAULT_FX_ORDER];
 if(!Array.isArray(order)||order.length!==FX_EFFECTS.length)throw new RangeError('FX order must list the five effects');
 for(const name of FX_EFFECTS)if(!order.includes(name))throw new RangeError('FX order must list each effect once');
 return [...order];
}

function effects(value){
 const {distortion,phaser,delay,compressor,limiter}=validateMasterFx(value);
 return {distortion,phaser,delay,compressor,limiter};
}

/** A chain with every effect off, in the default order. */
export function defaultFxChain(){
 return {order:[...DEFAULT_FX_ORDER],...effects(defaultMasterFx())};
}

/** A checked chain; a missing chain, effect or order gets its default. */
export function validateFxChain(value){
 if(value===undefined||value===null)return defaultFxChain();
 const chain=object(value,'FX chain');
 return {order:validateFxOrder(chain.order),...effects(chain)};
}

export function defaultMasterStage(){
 const {compressor,limiter}=defaultMasterFx();
 return {compressor,limiter};
}

/** The master stage: a compressor then a limiter on the sum of the chains. Off by default. */
export function validateMasterStage(value){
 if(value===undefined||value===null)return defaultMasterStage();
 const {compressor,limiter}=validateMasterFx(object(value,'Master stage'));
 return {compressor,limiter};
}

/** What a preset holds: the Synth chain and the master stage. */
export function validatePresetFxChains(value){
 if(value===undefined||value===null)return {synth:defaultFxChain(),master:defaultMasterStage()};
 const root=object(value,'Preset effects');
 return {synth:validateFxChain(root.synth),master:validateMasterStage(root.master)};
}

/** True when any effect in the chain is switched on. */
export function fxChainActive(chain){
 return FX_EFFECTS.some(name=>chain[name].enabled);
}

/** The delay a chain adds with its current effects on, in ms. */
export function fxChainLatencyMs(chain){
 return FX_EFFECTS.reduce((total,name)=>total+(chain[name].enabled?FX_EFFECT_LATENCY_MS[name]:0),0);
}

/** Moves one effect earlier (-1) or later (+1) in a chain's order; at an end it stays. */
export function moveFxEffect(order,name,step){
 const next=validateFxOrder(order),from=next.indexOf(name),to=from+Math.sign(step);
 if(from<0)throw new RangeError('Unknown effect '+name);
 if(to<0||to>=next.length||!step)return next;
 [next[from],next[to]]=[next[to],next[from]];
 return next;
}

function switchedOff(row){
 return {...row,enabled:false};
}

/**
 * The one chain of a v6 preset (`sound.fx`, with its Input switch) as chains:
 * {synth, drums, master}. `drums` is null when the drums did not go through the effects, so
 * the caller leaves the Drums chain alone.
 *
 * - One group through the effects: that group's chain gets all five effects. The old
 *   compressor and limiter only ever saw that group, so this sounds the same.
 * - Both groups: each chain gets the distortion, phaser and delay; the compressor and the
 *   limiter go to the master stage, which sees the sum as the old chain did. Phaser and delay
 *   sound the same. Distortion now clips each group on its own instead of the mix, so a
 *   distorted preset with both groups playing sounds cleaner than before.
 * - Neither group (Bypass): every effect off; the settings are kept on the Synth chain.
 */
export function migrateMasterFx(value){
 const fx=validateMasterFx(value),chain={order:[...DEFAULT_FX_ORDER],...effects(fx)};
 const {keys,drums}=fx.input;
 const copy=()=>structuredClone(chain);
 const allOff=()=>{const off=copy();for(const name of FX_EFFECTS)off[name]=switchedOff(off[name]);return off};
 if(keys&&drums){
  const group=()=>({...copy(),compressor:switchedOff(chain.compressor),limiter:switchedOff(chain.limiter)});
  return {synth:group(),drums:group(),master:{compressor:{...chain.compressor},limiter:{...chain.limiter}}};
 }
 const master=defaultMasterStage();
 if(keys)return {synth:copy(),drums:null,master};
 if(drums)return {synth:allOff(),drums:copy(),master};
 return {synth:allOff(),drums:null,master};
}
