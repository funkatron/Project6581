// UI v2 FX page (U8): section layout and the Input rules. No DOM.
import {fxToggleState} from './shell-logic.js?v=0.55.0+20261203T231514583Z';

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
 * Sections left to right. Faders adopt the #fxPanel ranges; `later` items are
 * drawn disabled until the engine has them (Limiter: E6; Reduction and post
 * meters: E7).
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
  top:[led('fxCompressorEnabled','On','Compressor on'),{kind:'later-readout',label:'Reduction',name:'Compressor gain reduction'}],
  faders:[{id:'fxCompressorThreshold',label:'Thresh'},{id:'fxCompressorRatio',label:'Ratio'},{id:'fxCompressorMakeup',label:'Makeup'}]},
 {key:'limiter',title:'Limiter',later:true,
  top:[{kind:'later-led',label:'On',name:'Limiter on'},{kind:'later-readout',label:'Reduction',name:'Limiter gain reduction'}],
  faders:[{later:true,label:'Input',name:'Limiter input',min:0,max:12,value:0,format:v=>'+'+v+'dB'},
   {later:true,label:'Ceil',name:'Limiter ceiling',min:-12,max:0,step:0.1,value:-0.3,format:v=>Number(v).toFixed(1)+'dB'},
   {later:true,label:'Rel',name:'Limiter release',min:10,max:1000,value:120,format:v=>v+' ms'}]}
]);
