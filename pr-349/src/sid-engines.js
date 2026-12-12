import {DEFAULT_PITCH_ENVELOPE,validatePitchEnvelope} from './pitch-envelope.js?v=0.105.1+20261212T123642685Z';
import {DEFAULT_PITCH_VIBRATO} from './pitch-vibrato.js?v=0.105.1+20261212T123642685Z';
import {defaultDrumBusEngines} from './drum-bus-engines.js?v=0.105.1+20261212T123642685Z';

export const SID_CHIP_COUNT=6;
export const MELODIC_CHIP_COUNT=3;
/** First drum chip: SID 4 kick. SID 5 snare and SID 6 cymbals follow. */
export const DRUM_ENGINE_INDEX=3;
export const DRUM_CHIP_COUNT=3;
export const MAX_SID_OSCILLATORS=9;
export const SID_ENGINE_COUNT=SID_CHIP_COUNT;

export function isDrumChip(index){
 return Number.isInteger(index)&&index>=DRUM_ENGINE_INDEX&&index<SID_CHIP_COUNT;
}

/** Bus 0 kick → chip 3, bus 1 snare → chip 4, bus 2 cymbals → chip 5. */
export function drumChipForBus(busIndex){
 if(!Number.isInteger(busIndex)||busIndex<0||busIndex>=DRUM_CHIP_COUNT){
  throw new RangeError('Drum bus');
 }
 return DRUM_ENGINE_INDEX+busIndex;
}

/** Voice 0 on each dedicated drum chip (slots 9, 12, and 15). */
export function drumVoiceSlots(){
 return [0,1,2].map(bus=>drumChipForBus(bus)*3);
}

export function defaultEngineSettings(model=6581){
 return {
  model,
  pan:0,
  outputBoostDb:0,
  voice:{wave:'square',attack:0.002,decay:0.12,sustain:0.8,release:0.12,pulse:50,pwmDepth:0,pwmRate:1,enabled:true,
   pitchEnvelope:validatePitchEnvelope(DEFAULT_PITCH_ENVELOPE),...DEFAULT_PITCH_VIBRATO},
  filter:{cutoff:7000,resonance:10,volume:55,mode:'lowpass'}
 };
}

/** SID 4–6 (kick, snare, cymbals) default to the 8580, whatever the melodic chips use. */
export const DRUM_CHIP_MODEL=8580;

export function defaultDrumEngineSettings(model=DRUM_CHIP_MODEL){
 return {
  ...defaultEngineSettings(model),
  outputBoostDb:24,
  // Legacy single-filter field; playback uses sound.drumBuses[0–2]. Kept for LFO UI fallback.
  filter:{cutoff:2583,resonance:100,volume:100,mode:'lowpass'}
 };
}

export function createDefaultEngines(chipModel=6581){
 const melodic=[
  defaultEngineSettings(chipModel),
  defaultEngineSettings(chipModel),
  defaultEngineSettings(chipModel)
 ];
 const drums=defaultDrumBusEngines().map(bus=>({
  ...defaultDrumEngineSettings(),
  filter:{...bus.filter}
 }));
 return [...melodic,...drums];
}

/** Melodic oscillator budget across SID 1–3 (nine voices). SID 4–6 are drums. */
export function maxVoicesForEngines(){
 return MAX_SID_OSCILLATORS;
}

export function clampVoiceCount(voiceCount){
 return Math.max(1,Math.min(MAX_SID_OSCILLATORS,Math.round(Number(voiceCount)||1)));
}

/**
 * Layer (per SID): Unison is the oscillators per note across the whole layer, and Voices
 * the total budget (Edward, 2026-12-11). Each SID gets `perSid` oscillators per note and a
 * budget of `budget` voices; at least one of each, so a layer always sounds on every SID.
 * V9 U3 → one per SID, three notes.
 */
export const LAYER_SIDS=3;
export function layerShape({voices=1,unison=1,sids=LAYER_SIDS}={}){
 const n=Math.max(1,Math.round(Number(sids)||LAYER_SIDS));
 const budget=Math.max(1,Math.min(3,Math.floor(clampVoiceCount(voices)/n)));
 const perSid=Math.max(1,Math.min(budget,Math.floor((Math.round(Number(unison))||1)/n)));
 return {perSid,budget};
}

/** Notes that fit on a layer: Mono and Legato 1, Duo at most 2. */
export function layerCapacity({mode='mono',voices=1,unison=1,sids=LAYER_SIDS}={}){
 const {perSid,budget}=layerShape({voices,unison,sids});
 const available=Math.floor(budget/perSid);
 return mode==='mono'||mode==='legato'?1:mode==='duo'?Math.min(2,available):available;
}

export const ROUTE_OPTIONS=['sid1','sid2','sid3','all','layer'];
export const DEFAULT_ROUTING={keyboard:'sid1',arp:'sid1',game:'sid1'};

export function routeMask(route){
 if(route==='all'||route==='layer')return [0,1,2];
 if(route==='sid1')return [0];
 if(route==='sid2')return [1];
 if(route==='sid3')return [2];
 return [0,1,2];
}

/**
 * Whether a note from `source` plays one layer per chip (one owner per chip,
 * 'source@chip') rather than one note across the chip mask.
 */
export function dispatchUsesLayer(route,source,chips){
 if(route==='layer')return true;
 if(route!=='all'||chips.length<=1)return false;
 const root=typeof source==='string'&&source.includes('@')?source.slice(0,source.lastIndexOf('@')):source;
 if(root==='keyboard'||root.startsWith('key:'))return false;
 return root==='arp'||root==='game';
}

export function routingKeyForSource(source){
 if(source==='game')return 'game';
 if(source==='arp')return 'arp';
 if(typeof source==='string'&&source.startsWith('key:'))return 'keyboard';
 return 'keyboard';
}

export function readRoutingFromDom($,routing=DEFAULT_ROUTING){
 const pick=(value,fallback)=>ROUTE_OPTIONS.includes(value)?value:fallback;
 return {
  keyboard:pick($('keyboardRoute')?.value,routing.keyboard),
  arp:pick($('arpRoute')?.value,routing.arp),
  game:pick($('gameRoute')?.value,routing.game)
 };
}