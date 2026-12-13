import {defaultDrumKit,validateDrumKit} from './drum-step-sequencer.js?v=__BUILD_ID__';
import {DRUM_LFO_SIDS,validateDrumEngineSlice,validateDrumLfo,validateDrumLfos} from './preset-library.js?v=__BUILD_ID__';
import {createDefaultEngines,DRUM_ENGINE_INDEX} from './sid-engines.js?v=__BUILD_ID__';

/**
 * Drum kits: the four lanes plus each drum SID's model, bus filter, output boost
 * and drum LFO (agents/drum-kits-plan.md). Pan stays with the patch. A kit is
 * saved as today's fields (performance.drumKit, sound.engines[3..5],
 * sound.drumBuses, sound.drumLfos); there are no kit keys in presets.
 */

const KIT_ID=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DRUM_SID_COUNT=DRUM_LFO_SIDS.length;

function object(value,label){
 if(!value||typeof value!=='object'||Array.isArray(value))throw new TypeError(label+' must be an object');
 return value;
}

/** Model, boost and filter of one drum SID, checked by the preset engine validator. */
function validateKitSid(sid,index){
 const row=object(sid,'Drum kit SID '+DRUM_LFO_SIDS[index]);
 const engine=validateDrumEngineSlice({model:row.model,outputBoostDb:row.outputBoostDb,filter:object(row.filter,'Drum kit SID '+DRUM_LFO_SIDS[index]+' filter')});
 return {
  model:engine.model,
  outputBoostDb:engine.outputBoostDb,
  filter:{...engine.filter},
  lfo:validateDrumLfo(object(row.lfo,'Drum kit SID '+DRUM_LFO_SIDS[index]+' lfo'),DRUM_LFO_SIDS[index])
 };
}

/** Normalized kit, or TypeError/RangeError like the other validators. */
export function validateKitDefinition(kit){
 const value=object(kit,'Drum kit definition');
 if(typeof value.id!=='string'||!KIT_ID.test(value.id))throw new TypeError('Drum kit id must be kebab-case text');
 if(typeof value.name!=='string'||!value.name.trim())throw new TypeError('Drum kit name must be text');
 if(!Array.isArray(value.sids)||value.sids.length!==DRUM_SID_COUNT)throw new RangeError('Drum kit sids must list SID 4, 5 and 6');
 const lanes=validateDrumKit({name:value.name,lanes:object(value.lanes,'Drum kit lanes')}).lanes;
 return {id:value.id,name:value.name.trim(),lanes,sids:value.sids.map(validateKitSid)};
}

/** Factory 6581: today's default lanes, drum SID engines and drum LFOs. */
function factory6581(){
 const engines=createDefaultEngines(6581).slice(DRUM_ENGINE_INDEX,DRUM_ENGINE_INDEX+DRUM_SID_COUNT);
 const lfos=validateDrumLfos(null);
 const kit=defaultDrumKit();
 return {
  id:'factory-6581',name:kit.name,lanes:kit.lanes,
  sids:engines.map((engine,i)=>({model:engine.model,outputBoostDb:engine.outputBoostDb,filter:{...engine.filter},lfo:lfos[i]}))
 };
}

function deepFreeze(value){
 if(value&&typeof value==='object'){
  for(const child of Object.values(value))deepFreeze(child);
  Object.freeze(value);
 }
 return value;
}

const lane=(presetId,midiNote,level,pitchOffsetSemitones)=>({presetId,midiNote,level,pitchOffsetSemitones});
const filter=(cutoff,resonance,volume,mode)=>({cutoff,resonance,volume,mode});
/** SID 4–6 for a kit: all 8580 (Edward, 2026-11), drum LFOs off, per-SID boost and bus filter. */
function kitSids(boosts,filters){
 const lfos=validateDrumLfos(null);
 return filters.map((busFilter,i)=>({model:8580,outputBoostDb:boosts[i],filter:busFilter,lfo:lfos[i]}));
}

/**
 * K2 kits: drafts from agents/drum-reference-notes.md; Edward tunes them by ear (K5).
 * Lane notes: midiNote + pitchOffsetSemitones is the note the drum SID plays.
 */
function clean8580(){
 return {
  id:'clean-8580',name:'Clean 8580',
  lanes:{kick:lane('clean-kick',36,100,12),sn:lane('clean-snare',38,90,24),ch:lane('closed-noise-hat',42,30,36),oh:lane('open-noise-hat',46,28,36)},
  sids:kitSids([18,24,24],[filter(4000,20,100,'lowpass'),filter(6000,10,85,'lowpass'),filter(4000,10,100,'highpass')])
 };
}
function electro(){
 return {
  id:'electro',name:'Electro',
  lanes:{kick:lane('pulse-kick',36,100,12),sn:lane('noise-clap',39,70,36),ch:lane('metal-hat-closed',42,22,48),oh:lane('metal-hat-open',46,20,48)},
  sids:kitSids([12,24,24],[filter(1800,60,100,'lowpass'),filter(1500,60,80,'bandpass'),filter(6000,40,100,'highpass')])
 };
}
/** Toms, rimshot and clap in place of kick, snare and hats; lane names stay Kick/Snare/CH/OH this round. */
function percussion(){
 return {
  id:'percussion',name:'Percussion',
  lanes:{kick:lane('low-tom',36,100,12),sn:lane('rimshot',37,70,36),ch:lane('mid-tom',45,45,12),oh:lane('noise-clap',39,60,36)},
  sids:kitSids([18,24,24],[filter(3000,30,100,'lowpass'),filter(2500,30,80,'bandpass'),filter(3000,20,100,'lowpass')])
 };
}

export const FACTORY_DRUM_KITS=deepFreeze([factory6581(),clean8580(),electro(),percussion()].map(validateKitDefinition));

export function factoryDrumKit(id){
 return FACTORY_DRUM_KITS.find(kit=>kit.id===id)??null;
}
/** The kit with this id in `kits` (factory kits by default), or null. */
export function findKit(id,kits=FACTORY_DRUM_KITS){
 return kits.find(kit=>kit.id===id)??null;
}

/** What applying a kit writes: drumKit, SID 4–6 model/boost/filter, and the three drum LFOs. */
export function kitPatch(kit){
 const k=validateKitDefinition(kit);
 return {
  drumKit:validateDrumKit({name:k.name,lanes:k.lanes}),
  engines:k.sids.map(sid=>({model:sid.model,outputBoostDb:sid.outputBoostDb,filter:{...sid.filter}})),
  drumLfos:validateDrumLfos(k.sids.map(sid=>sid.lfo))
 };
}

const EPSILON=1e-9;
/** Deep compare; key order does not matter, numbers match within EPSILON. */
function sameValue(a,b){
 if(typeof a==='number'&&typeof b==='number')return Object.is(a,b)||Math.abs(a-b)<EPSILON;
 if(Array.isArray(a)||Array.isArray(b)){
  return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((item,i)=>sameValue(item,b[i]));
 }
 if(a&&b&&typeof a==='object'&&typeof b==='object'){
  const keys=new Set([...Object.keys(a),...Object.keys(b)]);
  for(const key of keys)if(!sameValue(a[key],b[key]))return false;
  return true;
 }
 return a===b;
}

/**
 * The factory kit named by `drumKit.name`, and whether the current lanes,
 * SID 4–6 model/boost/filter or drum LFOs differ from it. `engines` is the
 * three drum SID engines (or all six; the last three are used). Pan is ignored.
 * Returns null when no factory kit has that name.
 */
export function matchKit(drumKit,engines,drumLfos,kits=FACTORY_DRUM_KITS){
 const current=validateDrumKit(drumKit);
 const kit=kits.find(candidate=>candidate.name===current.name);
 if(!kit)return null;
 const expected=kitPatch(kit);
 const drumEngines=engines.length>DRUM_SID_COUNT?engines.slice(DRUM_ENGINE_INDEX,DRUM_ENGINE_INDEX+DRUM_SID_COUNT):engines;
 const actual={
  drumKit:current,
  engines:drumEngines.map(engine=>({model:engine.model,outputBoostDb:engine.outputBoostDb,filter:{...engine.filter}})),
  drumLfos:validateDrumLfos(drumLfos)
 };
 return {id:kit.id,edited:!sameValue(expected,actual)};
}
