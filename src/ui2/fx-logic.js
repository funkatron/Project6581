// UI v2 FX page (plan X4b, option D): the chains, and the sections of an effect chain. No DOM.
import {FX_EFFECT_LATENCY_MS} from '../fx-chains.js?v=__BUILD_ID__';

const led=(id,label,name)=>({kind:'led',id,label,name});
const readout=(id,label,name)=>({kind:'readout',id,label,name});

/**
 * The two chains and the master stage, top to bottom. `prefix` starts the ids of a chain's
 * controls in #fxNatives; `tint` is the lane colour (the drum lane colours); the master stage
 * has a compressor and a limiter only and no solo.
 */
export const FX_CHAINS=Object.freeze([
 {key:'synth',title:'Synth',sub:'SID 1–3',prefix:'fx',tint:'kick',solo:true,effects:['distortion','phaser','delay','compressor','limiter']},
 {key:'drums',title:'Drums',sub:'SID 4–6',prefix:'fxDrums',tint:'snare',solo:true,effects:['distortion','phaser','delay','compressor','limiter']},
 {key:'master',title:'Master',sub:'Synth + Drums',prefix:'fxMaster',tint:'hat',solo:false,effects:['compressor','limiter']}
]);

/**
 * One section per effect. Control ids are what follows the chain's prefix; `format` names the
 * text function in master-fx-format.js. Every section has a stereo meter after the effect, and
 * the compressor and limiter a Reduction readout (fx-levels.js).
 */
export const FX_SECTIONS=Object.freeze([
 {key:'distortion',title:'Distortion',short:'Dist',enabledId:'DistortionEnabled',
  top:[readout('DistortionVoice','Voice','distortion voice')],
  faders:[{id:'DistortionDrive',label:'Drive'},{id:'DistortionTone',label:'Tone',curve:'log'},{id:'DistortionPresence',label:'Pres'},
   {id:'DistortionMix',label:'Mix'},{id:'DistortionLevel',label:'Level'}]},
 {key:'phaser',title:'Phaser',short:'Phaser',enabledId:'PhaserEnabled',
  top:[readout('PhaserMode','Mode','phaser mode'),led('PhaserStereo','Stereo','phaser stereo')],
  faders:[{id:'PhaserRate',label:'Rate',curve:'log'},{id:'PhaserDepth',label:'Depth'},{id:'PhaserFeedback',label:'Fdbk'},{id:'PhaserMix',label:'Mix'}]},
 {key:'delay',title:'Delay',short:'Delay',enabledId:'DelayEnabled',
  top:[led('DelaySync','Sync','delay sync to master tempo'),readout('DelayDivision','Division','delay note value')],
  faders:[{id:'DelayTime',label:'Time',curve:'log'},{id:'DelayFeedback',label:'Fdbk'},{id:'DelayMix',label:'Mix'}]},
 {key:'compressor',title:'Compressor',short:'Comp',heading:'Comp',enabledId:'CompressorEnabled',
  top:[{kind:'reduction',label:'Reduction',name:'compressor gain reduction'}],
  faders:[{id:'CompressorThreshold',label:'Thresh'},{id:'CompressorRatio',label:'Ratio'},{id:'CompressorMakeup',label:'Makeup'}]},
 {key:'limiter',title:'Limiter',short:'Limiter',enabledId:'LimiterEnabled',
  top:[{kind:'reduction',label:'Reduction',name:'limiter gain reduction'}],
  faders:[{id:'LimiterInput',label:'Input'},{id:'LimiterCeiling',label:'Ceil'},{id:'LimiterRelease',label:'Rel',curve:'log'}]}
]);

/** The sections of one chain, in the order given (the chain's effect order). */
export function fxChainSections(chain,order=chain.effects){
 return order.filter(key=>chain.effects.includes(key)).map(key=>FX_SECTIONS.find(section=>section.key===key));
}

/** The delay the switched-on effects add, as text: "0 ms", "8.8 ms". `enabled` maps effect → on. */
export function fxDelayText(chain,enabled){
 const ms=chain.effects.reduce((total,key)=>total+(enabled[key]?FX_EFFECT_LATENCY_MS[key]:0),0);
 return (Math.round(ms*10)/10)+' ms';
}

/** A fader's value text without the spaces and long units, for a narrow fader: "12 dB" → "12", "14.0 kHz" → "14k". */
export function compactValue(text){
 return String(text).replace(' dB','').replace(/(\.0)? kHz/,'k').replace(' Hz','Hz').replace(' ms','ms');
}
