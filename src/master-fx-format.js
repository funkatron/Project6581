import {DISTORTION_GATE_OFF_DB} from './master-fx.js?v=__BUILD_ID__';
// Readout text for the master FX controls. Used by the v1 FX panel outputs
// (sid-studio.js formatMasterFxReadout) and by the UI v2 FX page faders, so
// both show the same text.
export function formatSignedDb(value){
 if(value<0)return value+' dB';
 return '+'+value+' dB';
}
export function formatToneHertz(hz){
 if(hz>=1000)return (hz/1000).toFixed(1)+' kHz';
 return hz+' Hz';
}
export function formatSweepRate(hz){
 if(hz<1)return hz.toFixed(2)+' Hz';
 return hz.toFixed(1)+' Hz';
}
/** An EQ band's frequency: "850 Hz", "1.25 kHz", "6 kHz". */
export function formatEqHertz(hz){
 if(hz>=1000)return Number((hz/1000).toFixed(2))+' kHz';
 return Math.round(hz)+' Hz';
}
const percent=value=>Math.round(Number(value))+'%';

/** Text for each FX range from its raw control value (mix and feedback ranges are 0–100). */
export const MASTER_FX_RANGE_FORMATS=Object.freeze({
 fxEqLowGain:value=>formatSignedDb(Number(value)),
 fxEqLowFreq:value=>formatEqHertz(Number(value)),
 fxEqMidGain:value=>formatSignedDb(Number(value)),
 fxEqMidFreq:value=>formatEqHertz(Number(value)),
 fxEqLowQ:value=>Number(value).toFixed(1),
 fxEqMidQ:value=>Number(value).toFixed(1),
 fxEqHighQ:value=>Number(value).toFixed(1),
 fxEqHighGain:value=>formatSignedDb(Number(value)),
 fxEqHighFreq:value=>formatEqHertz(Number(value)),
 fxDistortionDrive:value=>Number(value)+' dB',
 fxDistortionTone:value=>formatToneHertz(Number(value)),
 fxDistortionPresence:value=>formatSignedDb(Number(value)),
 fxDistortionMix:percent,
 fxDistortionLevel:value=>formatSignedDb(Number(value)),
 fxDistortionGate:value=>Number(value)<=DISTORTION_GATE_OFF_DB?'Off':Number(value)+' dB',
 fxCompressorThreshold:value=>Number(value)+' dB',
 fxCompressorRatio:value=>Number(value)+':1',
 fxCompressorMakeup:value=>'+'+Number(value)+' dB',
 fxDelayTime:value=>Number(value)+' ms',
 fxDelayFeedback:percent,
 fxDelayMix:percent,
 fxPhaserRate:value=>formatSweepRate(Number(value)),
 fxPhaserDepth:percent,
 fxPhaserFeedback:percent,
 fxPhaserMix:percent,
 fxLimiterInput:value=>'+'+Number(value)+' dB',
 fxLimiterCeiling:value=>Number(value).toFixed(1)+' dB',
 fxLimiterRelease:value=>Number(value)+' ms'
});
