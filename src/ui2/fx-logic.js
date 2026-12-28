// UI v2 FX page (plan X4b, option D): the chains, and the sections of an effect chain. No DOM.
import {FX_EFFECT_LATENCY_MS} from '../fx-chains.js?v=__BUILD_ID__';
import {DISTORTION_GATE_OFF_DB} from '../master-fx.js?v=__BUILD_ID__';

const led=(id,label,name)=>({kind:'led',id,label,name});
const readout=(id,label,name)=>({kind:'readout',id,label,name});

/**
 * The two chains and the master stage, top to bottom. `prefix` starts the ids of a chain's
 * controls in #fxNatives; `tint` is the lane colour (the drum lane colours); the master stage
 * has a compressor and a limiter only and no solo.
 */
export const FX_CHAINS=Object.freeze([
 {key:'synth',title:'Synth',sub:'SID 1–3',prefix:'fx',tint:'kick',solo:true,effects:['distortion','phaser','delay','eq','compressor','limiter']},
 {key:'drums',title:'Drums',sub:'SID 4–6',prefix:'fxDrums',tint:'snare',solo:true,effects:['distortion','phaser','delay','eq','compressor','limiter']},
 {key:'master',title:'Master',sub:'Synth + Drums',prefix:'fxMaster',tint:'hat',solo:false,effects:['compressor','limiter']}
]);

/**
 * The EQ's section (agents/fx-eq-plan.md). `spoken` is how its name is said in an accessible name
 * (the others say their title in lower case). `advanced`:
 * the faders that live in its ADVANCED pop-up (E6), not in the section.
 */
export const FX_EQ_SECTION=Object.freeze({key:'eq',title:'EQ',short:'EQ',spoken:'EQ',enabledId:'EqEnabled',top:[],
 faders:[{id:'EqLowGain',label:'Low',band:'low',defaultValue:0},{id:'EqMidGain',label:'Mid',band:'mid',defaultValue:0},{id:'EqHighGain',label:'High',band:'high',defaultValue:0}],
 advanced:[{id:'EqLowFreq',label:'Low Hz',band:'low',curve:'log'},{id:'EqLowQ',label:'Low Q',band:'low',curve:'log'},{id:'EqMidFreq',label:'Mid Hz',band:'mid',curve:'log'},
  {id:'EqMidQ',label:'Mid Q',band:'mid',curve:'log'},{id:'EqHighFreq',label:'High Hz',band:'high',curve:'log'},
  {id:'EqHighQ',label:'High Q',band:'high',curve:'log'}]});

/**
 * One section per effect. Control ids are what follows the chain's prefix; `format` names the
 * text function in master-fx-format.js. The compressor and the limiter have a Reduction value
 * (fx-levels.js). The faders are the same width in every section of a band.
 */
export const FX_SECTIONS=Object.freeze([
 {key:'distortion',title:'Distortion',short:'Dist',enabledId:'DistortionEnabled',
  top:[readout('DistortionVoice','Mode','distortion mode')],
  faders:[{id:'DistortionGate',label:'Gate',defaultValue:DISTORTION_GATE_OFF_DB},{id:'DistortionDrive',label:'Drive'},{id:'DistortionTone',label:'Tone',curve:'log'},{id:'DistortionPresence',label:'Pres'},
   {id:'DistortionMix',label:'Mix'},{id:'DistortionLevel',label:'Level'}]},
 {key:'phaser',title:'Phaser',short:'Phaser',enabledId:'PhaserEnabled',
  top:[readout('PhaserMode','Mode','phaser mode'),led('PhaserStereo','Stereo','phaser stereo')],
  faders:[{id:'PhaserRate',label:'Rate',curve:'log'},{id:'PhaserDepth',label:'Depth'},{id:'PhaserFeedback',label:'Fdbk'},{id:'PhaserMix',label:'Mix'}]},
 {key:'delay',title:'Delay',short:'Delay',enabledId:'DelayEnabled',
  top:[readout('DelayDivision','Rate','delay rate, a note value'),led('DelaySync','Sync','delay sync to master tempo')],
  faders:[{id:'DelayTime',label:'Time',curve:'log'},{id:'DelayFeedback',label:'Fdbk'},{id:'DelayMix',label:'Mix'}]},
 FX_EQ_SECTION,
 {key:'compressor',title:'Compressor',short:'Comp',heading:'Comp',enabledId:'CompressorEnabled',
  top:[{kind:'reduction',label:'Reduction',name:'compressor gain reduction'}],
  faders:[{id:'CompressorThreshold',label:'Thresh'},{id:'CompressorRatio',label:'Ratio'},{id:'CompressorMakeup',label:'Makeup'}]},
 {key:'limiter',title:'Limiter',short:'Limiter',enabledId:'LimiterEnabled',
  top:[{kind:'reduction',label:'Reduction',name:'limiter gain reduction'}],
  faders:[{id:'LimiterInput',label:'Input'},{id:'LimiterCeiling',label:'Ceil'},{id:'LimiterRelease',label:'Rel',curve:'log'}]}
]);

/** The page's one level meter: after the master limiter (Edward, 2026-12-26: the others cost too much to draw). */
export const fxHasMeter=(chain,section)=>chain.key==='master'&&section.key==='limiter';

/** The sections of one chain, in the order given (the chain's effect order). */
export function fxChainSections(chain,order=chain.effects){
 return order.filter(key=>chain.effects.includes(key)).map(key=>FX_SECTIONS.find(section=>section.key===key));
}

/** The delay the switched-on effects add, as text: "0 ms", "8.8 ms". `enabled` maps effect → on. */
export function fxDelayText(chain,enabled){
 const ms=chain.effects.reduce((total,key)=>total+(enabled[key]?FX_EFFECT_LATENCY_MS[key]:0),0);
 return (Math.round(ms*10)/10)+' ms';
}

/**
 * A fader's value text as the SYNTH page writes values: no dB unit, "14.0 kHz" → "14k",
 * "0.40 Hz" kept with its space, "120 ms" → "120ms".
 */
export function compactValue(text){
 return String(text).replace(' dB','').replace(/(\.0)? kHz/,'k').replace(' ms','ms');
}

/** A section's name inside an accessible name: "distortion", "EQ". */
export function fxSpokenTitle(section){
 return section.spoken??section.title.toLowerCase();
}
