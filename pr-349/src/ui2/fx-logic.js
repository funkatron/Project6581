// UI v2 FX page (U8): section layout and the Input rules. No DOM.
import {fxToggleState} from './shell-logic.js?v=0.105.1+20261212T123642685Z';

export const LATER='Coming soon';

/**
 * Bypass button: the same one state as the drawer FX toggle. Lit when Keys and
 * Drums are both off. Tapping it turns both off (remembering them); tapping it
 * while lit restores them, or both when nothing was remembered.
 */
export function fxBypassState(input,remembered=null){
 return fxToggleState(input,remembered);
}

const led=(id,label,name)=>({kind:'led',id,label,name});
const readout=(id,label,name)=>({kind:'readout',id,label,name});

/**
 * Sections left to right. Faders adopt the #fxPanel ranges. Every section has a
 * post-effect stereo meter and the compressor and limiter a Reduction readout
 * (E7, fx-levels.js). `later` items would be drawn disabled (none left).
 */
export const FX_SECTIONS=Object.freeze([
 {key:'distortion',title:'Distortion',enabledId:'fxDistortionEnabled',
  top:[led('fxDistortionEnabled','On','Distortion on'),readout('fxDistortionVoice','Voice','Distortion voice')],
  faders:[{id:'fxDistortionDrive',label:'Drive'},{id:'fxDistortionTone',label:'Tone',curve:'log'},{id:'fxDistortionPresence',label:'Pres'},
   {id:'fxDistortionMix',label:'Mix'},{id:'fxDistortionLevel',label:'Level'}]},
 {key:'phaser',title:'Phaser',enabledId:'fxPhaserEnabled',
  top:[led('fxPhaserEnabled','On','Phaser on'),readout('fxPhaserMode','Mode','Phaser mode'),led('fxPhaserStereo','Stereo','Phaser stereo')],
  faders:[{id:'fxPhaserRate',label:'Rate',curve:'log'},{id:'fxPhaserDepth',label:'Depth'},{id:'fxPhaserFeedback',label:'Fdbk'},{id:'fxPhaserMix',label:'Mix'}]},
 {key:'delay',title:'Delay',enabledId:'fxDelayEnabled',
  top:[led('fxDelayEnabled','On','Delay on'),led('fxDelaySync','Sync','Delay sync to master tempo'),readout('fxDelayDivision','Division','Delay note value')],
  faders:[{id:'fxDelayTime',label:'Time',curve:'log'},{id:'fxDelayFeedback',label:'Fdbk'},{id:'fxDelayMix',label:'Mix'}]},
 {key:'compressor',title:'Compressor',enabledId:'fxCompressorEnabled',
  top:[led('fxCompressorEnabled','On','Compressor on'),{kind:'reduction',label:'Reduction',name:'Compressor gain reduction'}],
  faders:[{id:'fxCompressorThreshold',label:'Thresh'},{id:'fxCompressorRatio',label:'Ratio'},{id:'fxCompressorMakeup',label:'Makeup'}]},
 {key:'limiter',title:'Limiter',enabledId:'fxLimiterEnabled',
  top:[led('fxLimiterEnabled','On','Limiter on'),{kind:'reduction',label:'Reduction',name:'Limiter gain reduction'}],
  faders:[{id:'fxLimiterInput',label:'Input'},{id:'fxLimiterCeiling',label:'Ceil'},{id:'fxLimiterRelease',label:'Rel',curve:'log'}]}
]);
