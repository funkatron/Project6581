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
const percent=value=>Math.round(Number(value))+'%';

/** Text for each FX range from its raw control value (mix and feedback ranges are 0–100). */
export const MASTER_FX_RANGE_FORMATS=Object.freeze({
 fxDistortionDrive:value=>Number(value)+' dB',
 fxDistortionTone:value=>formatToneHertz(Number(value)),
 fxDistortionPresence:value=>formatSignedDb(Number(value)),
 fxDistortionMix:percent,
 fxDistortionLevel:value=>formatSignedDb(Number(value)),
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
