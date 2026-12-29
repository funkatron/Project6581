import {setControlChecked,setControlValue} from './ui-control.js?v=__BUILD_ID__';
import {validateFxOrder} from './fx-chains.js?v=__BUILD_ID__';

/**
 * The FX controls as the store of the chains (plan X4b). The native inputs in #fxNatives hold
 * the Synth chain (ids `fx…`), the Drums chain (`fxDrums…`) and the master stage (`fxMaster…`).
 * `$` is an id lookup.
 */
export const FX_DOM_PREFIX=Object.freeze({synth:'fx',drums:'fxDrums',master:'fxMaster'});
export const FX_LEVEL_ID=Object.freeze({synth:'fxSynthLevel',drums:'fxDrumsLevel',master:'fxMasterLevel'});
/** Text inputs that hold a chain's effect order: the five names, comma separated. */
/** Input trim (the Master stage has none). */
export const FX_TRIM_ID=Object.freeze({synth:'fxSynthTrim',drums:'fxDrumsTrim'});
export const FX_ORDER_ID=Object.freeze({synth:'fxSynthOrder',drums:'fxDrumsOrder'});
export const FX_MUTE_IDS=Object.freeze(['fxSynthMute','fxSynthSolo','fxDrumsMute','fxDrumsSolo','fxMasterMute']);
export const FX_BYPASS_ID='fxBypass';
const MASTER_EFFECTS=Object.freeze(['compressor','limiter']);

// [effect, field, id after the prefix, kind]. percent: the control is 0–100, the setting 0–1.
const FIELDS=Object.freeze([
 ['distortion','enabled','DistortionEnabled','check'],['distortion','voice','DistortionVoice','text'],
 ['distortion','drive','DistortionDrive','number'],['distortion','tone','DistortionTone','number'],
 ['distortion','presence','DistortionPresence','number'],['distortion','mix','DistortionMix','percent'],
 ['distortion','level','DistortionLevel','number'],['distortion','gate','DistortionGate','number'],
 ['phaser','enabled','PhaserEnabled','check'],['phaser','mode','PhaserMode','text'],['phaser','stereo','PhaserStereo','check'],
 ['phaser','rate','PhaserRate','number'],['phaser','depth','PhaserDepth','percent'],
 ['phaser','feedback','PhaserFeedback','percent'],['phaser','mix','PhaserMix','percent'],
 ['delay','enabled','DelayEnabled','check'],['delay','sync','DelaySync','check'],['delay','division','DelayDivision','choice'],
 ['delay','timeMs','DelayTime','number'],['delay','feedback','DelayFeedback','percent'],['delay','mix','DelayMix','percent'],
 ['compressor','enabled','CompressorEnabled','check'],['compressor','threshold','CompressorThreshold','number'],
 ['compressor','ratio','CompressorRatio','number'],['compressor','makeup','CompressorMakeup','number'],
 ['limiter','enabled','LimiterEnabled','check'],['limiter','input','LimiterInput','number'],
 ['limiter','ceiling','LimiterCeiling','number'],['limiter','release','LimiterRelease','number'],
 ['eq','enabled','EqEnabled','check'],['eq','lowGain','EqLowGain','number'],['eq','lowFreq','EqLowFreq','number'],['eq','lowQ','EqLowQ','number'],
 ['eq','midGain','EqMidGain','number'],['eq','midFreq','EqMidFreq','number'],['eq','midQ','EqMidQ','number'],
 ['eq','highGain','EqHighGain','number'],['eq','highFreq','EqHighFreq','number'],['eq','highQ','EqHighQ','number']
]);
const fieldsOf=part=>FIELDS.filter(([effect])=>part!=='master'||MASTER_EFFECTS.includes(effect));

function readPart($,part){
 const out={};
 for(const [effect,field,id,kind] of fieldsOf(part)){
  const node=$(FX_DOM_PREFIX[part]+id);
  const value=kind==='check'?node.checked:kind==='text'?node.value:kind==='percent'?Number(node.value)/100:Number(node.value);
  (out[effect]??={})[field]=value;
 }
 out.level=Number($(FX_LEVEL_ID[part]).value);
 if(FX_TRIM_ID[part])out.trim=Number($(FX_TRIM_ID[part]).value);
 if(FX_ORDER_ID[part])out.order=readFxOrderDom($,part);
 return out;
}
/** A chain's effect order from its control. */
export function readFxOrderDom($,part){
 return validateFxOrder($(FX_ORDER_ID[part]).value.split(','));
}
/** Writes one validated part ('synth', 'drums' or 'master') to its controls, without events. */
export function writeFxPartDom($,part,settings){
 for(const [effect,field,id,kind] of fieldsOf(part)){
  const node=$(FX_DOM_PREFIX[part]+id),value=settings[effect][field];
  if(kind==='check')setControlChecked(node,value,{emitChange:false});
  else setControlValue(node,kind==='percent'?Math.round(value*100):value,{emitChange:false});
 }
 setControlValue($(FX_LEVEL_ID[part]),settings.level,{emitChange:false});
 if(FX_TRIM_ID[part])setControlValue($(FX_TRIM_ID[part]),settings.trim,{emitChange:false});
 if(FX_ORDER_ID[part])setControlValue($(FX_ORDER_ID[part]),settings.order.join(','),{emitChange:false});
}

/** {synth, drums, master} from the controls. */
export function readFxChainsDom($){
 return {synth:readPart($,'synth'),drums:readPart($,'drums'),master:readPart($,'master')};
}
export function readFxMutesDom($){
 const on=id=>$(id).checked===true;
 return {synth:{mute:on('fxSynthMute'),solo:on('fxSynthSolo')},drums:{mute:on('fxDrumsMute'),solo:on('fxDrumsSolo')},
  master:{mute:on('fxMasterMute')}};
}
/** Ids to listen on: `change` for switches and lists, `input` for sliders. */
export function fxControlIds(){
 const change=[FX_BYPASS_ID,...FX_MUTE_IDS,...Object.values(FX_ORDER_ID)],input=[...Object.values(FX_LEVEL_ID),...Object.values(FX_TRIM_ID)];
 for(const part of Object.keys(FX_DOM_PREFIX))for(const [,,id,kind] of fieldsOf(part))
  (kind==='number'||kind==='percent'?input:change).push(FX_DOM_PREFIX[part]+id);
 return {change,input};
}
/** The distortion voice lists and the presence slider each one resets. */
export function fxVoiceIds(){
 return ['synth','drums'].map(part=>({voice:FX_DOM_PREFIX[part]+'DistortionVoice',presence:FX_DOM_PREFIX[part]+'DistortionPresence'}));
}
