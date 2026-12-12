// MIDI input device settings, saved in localStorage (never in patches):
// whether input is on, the chosen port, the channel filter, knob pickup, and per-profile
// settings such as pitch-bend range and MIDI map mode's mappings, so each
// controller keeps its own.
import {normalizePitchBendRange,normalizeDrumChannel} from './midi-controller-profiles.js?v=0.105.1+20261212T123642685Z';
import {normalizeVelocityCurve,DEFAULT_VELOCITY_CURVE} from './velocity-curve.js?v=0.105.1+20261212T123642685Z';
import {DEFAULT_AFTERTOUCH_THRESHOLD,MAX_AFTERTOUCH_THRESHOLD} from './aftertouch.js?v=0.105.1+20261212T123642685Z';

/** Aftertouch threshold 0..0.4 (Prefs offers 0, 5, 10, 20, 30, 40 %); anything else the default. */
export function normalizeAftertouchThreshold(value){
 const n=Number(value);
 return Number.isFinite(n)&&n>=0&&n<=MAX_AFTERTOUCH_THRESHOLD?n:DEFAULT_AFTERTOUCH_THRESHOLD;
}

export const MIDI_SETTINGS_KEY='project6581.midi';

function text(value,max=200){return typeof value==='string'?value.slice(0,max):''}

export const MAX_MIDI_MAPPINGS=256;
const MAPPING_KINDS=['slider','button'];
/** What a mapping listens to: a control change (`cc` is its number) or a note (`cc` is the note number). */
const MAPPING_MESSAGES=['cc','note'];

/** One map-mode mapping: a control change or note (channel 1–16, number 0–127) to a studio control `key`. */
export function normalizeMidiMapping(value){
 if(!value||typeof value!=='object')return null;
 const channel=Number(value.channel),cc=Number(value.cc);
 const key=text(value.key);
 if(!Number.isInteger(channel)||channel<1||channel>16||!Number.isInteger(cc)||cc<0||cc>127||!key)return null;
 return {channel,cc,key,kind:MAPPING_KINDS.includes(value.kind)?value.kind:'slider',label:text(value.label,120),
  msg:MAPPING_MESSAGES.includes(value.msg)?value.msg:'cc'};
}

/** Valid mappings, one per control change and one per studio control (the later entry wins). */
export function normalizeMidiMappings(list){
 if(!Array.isArray(list))return [];
 const out=[];
 for(const item of list.slice(-MAX_MIDI_MAPPINGS)){
  const mapping=normalizeMidiMapping(item);
  if(!mapping)continue;
  for(let i=out.length-1;i>=0;i--){
   if((out[i].channel===mapping.channel&&out[i].cc===mapping.cc&&out[i].msg===mapping.msg)||out[i].key===mapping.key)out.splice(i,1);
  }
  out.push(mapping);
 }
 return out;
}

export function normalizeMidiSettings(value){
 const source=value&&typeof value==='object'?value:{};
 const channel=Number(source.channel);
 const profiles={};
 if(source.profiles&&typeof source.profiles==='object'){
  for(const [id,entry] of Object.entries(source.profiles).slice(0,32)){
   if(!/^[a-z0-9-]{1,40}$/.test(id)||!entry||typeof entry!=='object')continue;
   const saved={};
   const range=normalizePitchBendRange(entry.pitchBendRange,null);
   if(range!==null)saved.pitchBendRange=range;
   const drumChannel=normalizeDrumChannel(entry.drumChannel,null);
   if(drumChannel!==null)saved.drumChannel=drumChannel;
   const mappings=normalizeMidiMappings(entry.mappings);
   if(mappings.length)saved.mappings=mappings;
   if(entry.dawMode===true)saved.dawMode=true;
   if(entry.lcd===true)saved.lcd=true;
   if(entry.aftertouch===false)saved.aftertouch=false;
   if(entry.aftertouchThreshold!==undefined&&normalizeAftertouchThreshold(entry.aftertouchThreshold)===Number(entry.aftertouchThreshold)
    &&Number(entry.aftertouchThreshold)!==DEFAULT_AFTERTOUCH_THRESHOLD)saved.aftertouchThreshold=Number(entry.aftertouchThreshold);
   const velocityCurve=normalizeVelocityCurve(entry.velocityCurve,null);
   if(velocityCurve&&velocityCurve!==DEFAULT_VELOCITY_CURVE)saved.velocityCurve=velocityCurve;
   if(Object.keys(saved).length)profiles[id]=saved;
  }
 }
 return {
  enabled:source.enabled===true,
  portId:text(source.portId),
  portName:text(source.portName),
  channel:Number.isInteger(channel)&&channel>=0&&channel<=16?channel:0,
  // Knobs and mapped faders wait to reach a slider before moving it (soft takeover). On unless turned off.
  knobPickup:source.knobPickup!==false,
  profiles
 };
}

export function readMidiSettings(storage=globalThis.localStorage){
 try{
  const raw=storage?.getItem(MIDI_SETTINGS_KEY);
  return normalizeMidiSettings(raw?JSON.parse(raw):null);
 }catch{return normalizeMidiSettings(null)}
}

export function createMidiSettings({storage=globalThis.localStorage}={}){
 let state=readMidiSettings(storage);
 const save=()=>{try{storage?.setItem(MIDI_SETTINGS_KEY,JSON.stringify(state))}catch{/* private mode: keep for this session */}};
 return {
  get state(){return {...state,profiles:{...state.profiles}}},
  set(patch){state=normalizeMidiSettings({...state,...patch,profiles:state.profiles});save()},
  /** Settings for a profile: saved values over the profile's defaults. */
  profileSettings(profile){
   const saved=state.profiles[profile.id]??{};
   return {
    pitchBendRange:normalizePitchBendRange(saved.pitchBendRange,profile.pitchBendRange),
    drumChannel:normalizeDrumChannel(saved.drumChannel,profile.drumChannel??0),
    mappings:normalizeMidiMappings(saved.mappings),
    dawMode:saved.dawMode===true,
    lcd:saved.lcd===true,
    velocityCurve:normalizeVelocityCurve(saved.velocityCurve),
    // Aftertouch (velocity plan V3): on unless turned off; pressure below the threshold is ignored.
    aftertouch:saved.aftertouch!==false,
    aftertouchThreshold:normalizeAftertouchThreshold(saved.aftertouchThreshold)
   };
  },
  setProfileSettings(profile,patch){
   const next={...this.profileSettings(profile),...patch};
   state=normalizeMidiSettings({...state,profiles:{...state.profiles,[profile.id]:next}});
   save();
   return this.profileSettings(profile);
  }
 };
}
