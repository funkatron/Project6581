// Per-oscillator pitch offset and vibrato (board `VibDesigner`). Pure helpers shared by
// the page, presets and tests; the worklet keeps its own copy of the vibrato maths.
import {SYNCED_LFO_DIVISIONS,syncDivisionLabel,syncedLfoHz} from './lfo-modulation.js?v=0.105.1+20261212T123642685Z';

export const PITCH_OFFSET_RANGE=Object.freeze([-24,24]);
/** Vibrato depth in cents (0 = off). */
export const VIBRATO_DEPTH_RANGE=Object.freeze([0,100]);
export const VIBRATO_RATE_RANGE=Object.freeze([0.5,12]);
/** Delay after note-on before the vibrato starts, in milliseconds. */
export const VIBRATO_DELAY_RANGE=Object.freeze([0,1000]);
export const VIBRATO_DIVISIONS=SYNCED_LFO_DIVISIONS;
/** Glide (portamento) time in ms; 0 = off. */
export const GLIDE_TIME_RANGE=Object.freeze([0,2000]);
export const GLIDE_MODES=Object.freeze(['always','legato']);
export const GLIDE_CURVES=Object.freeze(['time','rate']);

export const DEFAULT_PITCH_VIBRATO=Object.freeze({
 pitchOffset:0,vibratoDepth:0,vibratoRate:6,vibratoSync:false,vibratoDivision:16,vibratoDelay:0,
 glideTime:0,glideMode:'legato',glideCurve:'time',
 // Step Hz: depth is a fixed frequency step (set at middle C) and moves 50 times a second, as C64 players do.
 vibratoStepHz:false
});

const clamp=(value,[min,max],fallback)=>{
 const number=Number(value);
 return Number.isFinite(number)?Math.max(min,Math.min(max,number)):fallback;
};

/** Reads the six pitch/vibrato fields from a voice, filling defaults and clamping. */
export function normalizePitchVibrato(voice={}){
 const source=voice&&typeof voice==='object'?voice:{};
 const d=DEFAULT_PITCH_VIBRATO;
 const division=Number(source.vibratoDivision);
 return {
  pitchOffset:Math.round(clamp(source.pitchOffset,PITCH_OFFSET_RANGE,d.pitchOffset)),
  vibratoDepth:clamp(source.vibratoDepth,VIBRATO_DEPTH_RANGE,d.vibratoDepth),
  vibratoRate:clamp(source.vibratoRate,VIBRATO_RATE_RANGE,d.vibratoRate),
  vibratoSync:source.vibratoSync===true,
  vibratoDivision:VIBRATO_DIVISIONS.includes(division)?division:d.vibratoDivision,
  vibratoDelay:clamp(source.vibratoDelay,VIBRATO_DELAY_RANGE,d.vibratoDelay),
  glideTime:clamp(source.glideTime,GLIDE_TIME_RANGE,d.glideTime),
  glideMode:GLIDE_MODES.includes(source.glideMode)?source.glideMode:d.glideMode,
  glideCurve:GLIDE_CURVES.includes(source.glideCurve)?source.glideCurve:d.glideCurve,
  vibratoStepHz:source.vibratoStepHz===true
 };
}

/** The vibrato part of a voice, as sent with a note start. */
export function vibratoCommand(voice){
 const v=normalizePitchVibrato(voice);
 return {depth:v.vibratoDepth,rate:v.vibratoRate,sync:v.vibratoSync,division:v.vibratoDivision,delay:v.vibratoDelay,
  ...(v.vibratoStepHz?{stepHz:true}:{})};
}

/** Triangle from 0, rising first: 0 → +1 → 0 → −1 → 0 over one cycle. */
export function vibratoTriangle(phase){
 const p=phase-Math.floor(phase);
 if(p<0.25)return 4*p;
 if(p<0.75)return 2-4*p;
 return 4*p-4;
}

/** Vibrato in semitones `elapsedMs` after note-on, at a fixed rate. */
export function vibratoSemitonesAt({depth=0,rate=6,sync=false,division=16,delay=0}={},elapsedMs,bpm=120){
 if(!(depth>0)||!(elapsedMs>delay))return 0;
 const hz=sync?syncedLfoHz(bpm,division):rate;
 return depth/100*vibratoTriangle((elapsedMs-delay)/1000*hz);
}

export function formatPitchOffset(semitones){
 const value=Math.round(Number(semitones)||0);
 return (value>0?'+':value<0?'−':'')+Math.abs(value)+' st';
}

export const divisionLabel=syncDivisionLabel;

/** Short Pitch readout text: "Off", "+12", "Env · Vib", "−5 · Vib". */
export function pitchReadoutSummary(template,voice){
 const v=normalizePitchVibrato(voice);
 const parts=[];
 if(v.pitchOffset)parts.push(formatPitchOffset(v.pitchOffset).replace(' st',''));
 if(v.glideTime>0)parts.push('Gl');
 if(template&&template!=='off')parts.push('Env');
 if(v.vibratoDepth>0)parts.push('Vib');
 return parts.length?parts.join(' · '):'Off';
}

/** Glide length in ms for a jump of `semitones`: fixed (Time) or per octave (Rate). */
export function glideMilliseconds(glide,semitones){
 const time=Number(glide?.glideTime)||0;
 if(!(time>0)||!semitones)return 0;
 return glide.glideCurve==='rate'?time*Math.abs(semitones)/12:time;
}
