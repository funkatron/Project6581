import {OUTPUT_TRIM_DB,defaultMasterFx,validateMasterFx} from './master-fx.js?v=__BUILD_ID__';
import {defaultFxEq,validateFxEq} from './fx-eq.js?v=__BUILD_ID__';

/**
 * Effect chains (agents/fx-chains-plan.md, X1): the data for a Synth chain, a Drums chain and a
 * master stage. No audio and no DOM here.
 *
 * A chain is {order, distortion, phaser, delay, eq, compressor, limiter}: five effects' settings
 * as master-fx.js validates them, the chain's EQ (fx-eq.js), and the order the six run in
 * (agents/fx-eq-plan.md). It can hold two of an effect (agents/fx-slot-picker-plan.md): the second
 * copy has a name of its own ('delay2'), for its settings and its place in the order. The master stage is {compressor, limiter}, on the sum of both chains.
 *
 * Saved in the preset: {synth: chain, master: stage}, plus {drums: chain} when the preset has
 * drums. Kits will hold the Drums chain too (plan X1b).
 */

export const FX_EFFECTS=Object.freeze(['distortion','phaser','delay','eq','compressor','limiter']);
export const FX_COPIES=Object.freeze(FX_EFFECTS.map(name=>name+'2'));
/** Every name an order may use: the six effects, then their second copies. */
export const FX_SLOT_NAMES=Object.freeze([...FX_EFFECTS,...FX_COPIES]);
/** The effect a name stands for: 'delay2' → 'delay'. */
export function fxEffectOf(name){
 const copy=FX_COPIES.indexOf(name);
 return copy<0?name:FX_EFFECTS[copy];
}
/** The order every chain starts with, and the fixed order of the one chain before chains. */
export const DEFAULT_FX_ORDER=FX_EFFECTS;
/** What an effect adds to a chain's delay while it is on, in ms (Diagnostics → Effects cost). */
export const FX_EFFECT_LATENCY_MS=Object.freeze({distortion:2.8,phaser:0,delay:0,eq:0,compressor:6,limiter:6});

/** Chain and master level, in dB. */
export const FX_LEVEL_MIN_DB=-24,FX_LEVEL_MAX_DB=6;

/** Input trim of the Synth and Drums chains, in dB: the gain of the stem going into the chain. */
export const FX_TRIM_MIN_DB=-24,FX_TRIM_MAX_DB=36;
/**
 * The level retune (agents/level-retune-plan.md, L2): every Drums trim came down by this much, so
 * the loudest factory kit peaks at -6 dBFS at the output guard. Drums trims saved before it are
 * lowered by the same amount when read (lowerOldDrumsTrim, src/drums-trim-shift.js).
 */
export const DRUMS_TRIM_SHIFT_DB=18.5;
/**
 * The Drums trim of a chain that has none: the level the old per-SID drum Boost gave by default
 * (+24 dB, agents/drum-boost-removal-plan.md), less DRUMS_TRIM_SHIFT_DB. The drum SIDs run at
 * unity; the trim lifts them.
 */
export const DEFAULT_DRUMS_TRIM_DB=5.5;
/** The Drums trim of a fresh patch: the Factory 6581 kit's (src/drum-kits.js). Saved data without a trim gets the one above. */
export const FACTORY_DRUMS_TRIM_DB=11.7;
/**
 * The SID engine's stems reach the chains multiplied by this (BUS_OUTPUT_GAIN in
 * src/residfp-worklet.js, which must match).
 */
export const BUS_OUTPUT_GAIN_DB=18;
/**
 * What follows a chain's input before the output guard, in dB: the bus gain and the output trim.
 * A level on the engine's scale plus this is dBFS at the output guard, which is what the PRE-FX
 * meter reads (src/fx-levels.js) and what the factory headroom test checks.
 */
export const PRE_FX_OFFSET_DB=BUS_OUTPUT_GAIN_DB+OUTPUT_TRIM_DB;

/**
 * A Drums trim saved before the level retune, on today's scale: DRUMS_TRIM_SHIFT_DB lower, to
 * one decimal, not under the trim range. Anything that is not a finite number is returned as it
 * is (a missing trim stays missing and gets its default; a bad one is left for the validator).
 */
export function lowerOldDrumsTrim(value){
 if(typeof value!=='number'||!Number.isFinite(value))return value;
 return Math.max(FX_TRIM_MIN_DB,Math.round((value-DRUMS_TRIM_SHIFT_DB)*10)/10);
}

/** A patch load that moves the Synth trim by more than this mutes the synth while it changes over. */
export const PATCH_TRIM_HOLD_DB=3;

/** A trim in dB (FX_TRIM_MIN_DB…FX_TRIM_MAX_DB); missing: `fallback`. RangeError otherwise. */
export function validateFxTrim(value,fallback=0){return trim(value,fallback)}
function trim(value,fallback=0){
 if(value===undefined||value===null)return fallback;
 if(typeof value!=='number'||!Number.isFinite(value)||value<FX_TRIM_MIN_DB||value>FX_TRIM_MAX_DB)
  throw new RangeError('FX trim must be between '+FX_TRIM_MIN_DB+' and '+FX_TRIM_MAX_DB+' dB');
 return value;
}

function level(value){
 if(value===undefined||value===null)return 0;
 if(typeof value!=='number'||!Number.isFinite(value)||value<FX_LEVEL_MIN_DB||value>FX_LEVEL_MAX_DB)
  throw new RangeError('FX level must be between '+FX_LEVEL_MIN_DB+' and '+FX_LEVEL_MAX_DB+' dB');
 return value;
}

function object(value,name){
 if(!value||typeof value!=='object'||Array.isArray(value))throw new TypeError(name+' must be an object');
 return value;
}

/** Six different names from FX_SLOT_NAMES, in the order they run. Missing: the default order. */
export function validateFxOrder(order){
 if(order===undefined||order===null)return [...DEFAULT_FX_ORDER];
 if(!Array.isArray(order))throw new RangeError('FX order must list six effects');
 const next=[...order];
 // Saved before the EQ existed (five names): the EQ goes right before the compressor, its default place.
 if(next.length===FX_EFFECTS.length-1&&!next.includes('eq')&&next.includes('compressor'))next.splice(next.indexOf('compressor'),0,'eq');
 if(next.length!==FX_EFFECTS.length)throw new RangeError('FX order must list six effects');
 for(const name of next)if(!FX_SLOT_NAMES.includes(name))throw new RangeError('FX order has an unknown effect');
 if(new Set(next).size!==next.length)throw new RangeError('FX order must list each name once');
 return next;
}

function effects(value){
 const {distortion,phaser,delay,compressor,limiter}=validateMasterFx(value);
 return {distortion,phaser,delay,compressor,limiter};
}

/** One effect's checked settings, `effect` being one of FX_EFFECTS; missing: its defaults, off. */
export function validateFxEffect(effect,row){
 return effect==='eq'?validateFxEq(row):validateMasterFx({[effect]:row})[effect];
}

const DEFAULT_EFFECT_JSON=Object.fromEntries(FX_EFFECTS.map(effect=>[effect,JSON.stringify(validateFxEffect(effect))]));
/** The second copies a chain holds: those in its order, and those whose settings are not the defaults. */
function copies(chain,order){
 const kept={};
 for(const name of FX_COPIES){
  const placed=order.includes(name);
  if(!placed&&(chain[name]===undefined||chain[name]===null))continue;
  const effect=fxEffectOf(name),row=validateFxEffect(effect,chain[name]);
  if(placed||JSON.stringify(row)!==DEFAULT_EFFECT_JSON[effect])kept[name]=row;
 }
 return kept;
}

/** A chain with every effect off, in the default order. */
export function defaultFxChain(){
 return {order:[...DEFAULT_FX_ORDER],level:0,trim:0,...effects(defaultMasterFx()),eq:defaultFxEq()};
}

/** The Drums chain of a fresh patch: every effect off, trim at FACTORY_DRUMS_TRIM_DB. */
export function defaultDrumsFxChain(){
 return {...defaultFxChain(),trim:FACTORY_DRUMS_TRIM_DB};
}

/**
 * A checked chain; a missing chain, effect or order gets its default. A missing trim is 0, or
 * `defaultTrim` (the Drums chain passes DEFAULT_DRUMS_TRIM_DB: validateDrumsFxChain). The six effects
 * are always there, also one that a copy has replaced in the order; an unused copy is left out.
 */
export function validateFxChain(value,defaultTrim=0){
 if(value===undefined||value===null)return {...defaultFxChain(),trim:defaultTrim};
 const chain=object(value,'FX chain');
 const order=validateFxOrder(chain.order);
 return {order,level:level(chain.level),trim:trim(chain.trim,defaultTrim),...effects(chain),eq:validateFxEq(chain.eq),...copies(chain,order)};
}

/** A checked Drums chain: a missing trim is DEFAULT_DRUMS_TRIM_DB. */
export function validateDrumsFxChain(value){
 return validateFxChain(value,DEFAULT_DRUMS_TRIM_DB);
}

export function defaultMasterStage(){
 const {compressor,limiter}=defaultMasterFx();
 return {level:0,compressor,limiter};
}

/** The master stage: a compressor then a limiter on the sum of the chains, and a level. Off by default. */
export function validateMasterStage(value){
 if(value===undefined||value===null)return defaultMasterStage();
 const stage=object(value,'Master stage');
 const {compressor,limiter}=validateMasterFx({compressor:stage.compressor,limiter:stage.limiter});
 return {level:level(stage.level),compressor,limiter};
}

/** Mute and solo of the chains and the master's mute. Not saved: every session starts with none. */
export function defaultFxMutes(){
 return {synth:{mute:false,solo:false},drums:{mute:false,solo:false},master:{mute:false}};
}

export function validateFxMutes(value){
 const root=value??{},flag=item=>item===true;
 return {synth:{mute:flag(root.synth?.mute),solo:flag(root.synth?.solo)},
  drums:{mute:flag(root.drums?.mute),solo:flag(root.drums?.solo)},master:{mute:flag(root.master?.mute)}};
}

/**
 * Linear gain for each chain's output and the master's: its level, or 0 when it is muted or
 * the other chain is soloed. Both soloed: both play.
 */
export function fxOutputGains(chains,mutes){
 const state=validateFxMutes(mutes),anySolo=state.synth.solo||state.drums.solo;
 const gain=db=>10**(level(db)/20);
 const chain=name=>state[name].mute||anySolo&&!state[name].solo?0:gain(chains?.[name]?.level);
 return {synth:chain('synth'),drums:chain('drums'),master:state.master.mute?0:gain(chains?.master?.level)};
}

/** Linear gain of each chain's input: its trim. Mute and solo act on the output, not here. */
export function fxInputGains(chains){
 return {synth:10**(trim(chains?.synth?.trim)/20),drums:10**(trim(chains?.drums?.trim,DEFAULT_DRUMS_TRIM_DB)/20)};
}

/**
 * What a preset holds: the Synth chain and the master stage, and the Drums chain when the
 * preset was saved with drums (`drums` is left out otherwise, and loading leaves that chain alone).
 */
export function validatePresetFxChains(value){
 if(value===undefined||value===null)return {synth:defaultFxChain(),master:defaultMasterStage()};
 const root=object(value,'Preset effects');
 const chains={synth:validateFxChain(root.synth),master:validateMasterStage(root.master)};
 if(root.drums!==undefined&&root.drums!==null)chains.drums=validateDrumsFxChain(root.drums);
 return chains;
}

/** Everything the engine runs: both chains and the master stage. */
export function defaultFxChains(){
 return {synth:defaultFxChain(),drums:defaultDrumsFxChain(),master:defaultMasterStage()};
}

export function validateFxChains(value){
 if(value===undefined||value===null)return defaultFxChains();
 const root=object(value,'FX chains');
 return {synth:validateFxChain(root.synth),drums:validateDrumsFxChain(root.drums),master:validateMasterStage(root.master)};
}

/** Bypass: the same chains with every effect switched off. Levels and settings stay. */
export function bypassFxChains(value){
 const chains=validateFxChains(value);
 for(const part of [chains.synth,chains.drums,chains.master])
  for(const name of FX_SLOT_NAMES)if(part[name])part[name]={...part[name],enabled:false};
 return chains;
}

/** True when any effect in the chain is switched on. One that is not in the order does not count. */
export function fxChainActive(chain){
 return chain.order.some(name=>chain[name].enabled);
}

/**
 * Align chains: the extra delay, in ms, that makes each chain arrive with the slower one.
 * Off: none. On: the chain with less effect delay waits the difference.
 */
export function fxAlignDelaysMs(synth,drums,enabled){
 if(!enabled)return {synth:0,drums:0};
 const s=fxChainLatencyMs(synth),d=fxChainLatencyMs(drums),most=Math.max(s,d);
 return {synth:most-s,drums:most-d};
}

/** The delay a chain adds with its current effects on, in ms. */
export function fxChainLatencyMs(chain){
 return chain.order.reduce((total,name)=>total+(chain[name].enabled?FX_EFFECT_LATENCY_MS[fxEffectOf(name)]:0),0);
}

/** The effects that can add offset. */
const OFFSET_EFFECTS=Object.freeze(['distortion','phaser','delay']);
/**
 * The stages a chain's sound passes, in order: the six effects, with the DC blocker ('dc') right
 * after the last distortion, phaser or delay, of either copy. With none of them it comes first.
 */
export function fxSignalPath(order){
 const path=validateFxOrder(order);
 const last=path.findLastIndex(name=>OFFSET_EFFECTS.includes(fxEffectOf(name)));
 path.splice(last+1,0,'dc');
 return path;
}

/** Moves one effect to position `to` (0–5) in a chain's order; the others keep their order. */
export function placeFxEffect(order,name,to){
 const next=validateFxOrder(order),from=next.indexOf(name);
 if(from<0)throw new RangeError('Unknown effect '+name);
 const target=Math.min(next.length-1,Math.max(0,Math.trunc(Number(to))||0));
 next.splice(from,1);
 next.splice(target,0,name);
 return next;
}

/** Moves one effect earlier (-1) or later (+1) in a chain's order; at an end it stays. */
export function moveFxEffect(order,name,step){
 const next=validateFxOrder(order),from=next.indexOf(name),to=from+Math.sign(step);
 if(from<0)throw new RangeError('Unknown effect '+name);
 if(to<0||to>=next.length||!step)return next;
 [next[from],next[to]]=[next[to],next[from]];
 return next;
}

/**
 * What the list of the slot at `index` offers, in FX_EFFECTS order: [{name, current, disabled}].
 * The slot's own effect is `current`. Another effect is offered by the first of its names that is
 * not in the chain, and is `disabled` when both are. When both are out, the second has a row of its
 * own too if it holds settings, so that they can be brought back.
 */
export function fxSlotChoices(chain,index){
 const here=chain.order[index],free=name=>!chain.order.includes(name),rows=[];
 for(const effect of FX_EFFECTS){
  const copy=FX_COPIES[FX_EFFECTS.indexOf(effect)];
  if(fxEffectOf(here)===effect){rows.push({name:here,current:true,disabled:false});continue}
  const name=!free(effect)&&free(copy)?copy:effect;
  rows.push({name,current:false,disabled:!free(name)});
  if(free(effect)&&free(copy)&&copies(chain,chain.order)[copy])rows.push({name:copy,current:false,disabled:false});
 }
 return rows;
}

/** The order with `name` in the slot at `index`. RangeError for a name that is in another slot. */
export function pickFxEffect(order,index,name){
 const next=validateFxOrder(order);
 if(!Number.isInteger(index)||index<0||index>=next.length)throw new RangeError('FX slot must be 0 to '+(next.length-1));
 next[index]=name;
 return validateFxOrder(next);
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
 const fx=validateMasterFx(value),chain={order:[...DEFAULT_FX_ORDER],level:0,trim:0,...effects(fx),eq:defaultFxEq()};
 const {keys,drums}=fx.input;
 const copy=()=>structuredClone(chain);
 const allOff=()=>{const off=copy();for(const name of FX_EFFECTS)off[name]=switchedOff(off[name]);return off};
 if(keys&&drums){
  const group=()=>({...copy(),compressor:switchedOff(chain.compressor),limiter:switchedOff(chain.limiter)});
  return {synth:group(),drums:{...group(),trim:DEFAULT_DRUMS_TRIM_DB},master:{level:0,compressor:{...chain.compressor},limiter:{...chain.limiter}}};
 }
 const master=defaultMasterStage();
 if(keys)return {synth:copy(),drums:null,master};
 if(drums)return {synth:allOff(),drums:{...copy(),trim:DEFAULT_DRUMS_TRIM_DB},master};
 return {synth:allOff(),drums:null,master};
}
