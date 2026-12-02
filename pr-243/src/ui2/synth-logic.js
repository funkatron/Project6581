// UI v2 SYNTH page (U3a): pure helpers, no DOM. Value text for the faders, the
// envelope shape under each SID's A/D/S/R, and the active-voices indicator.
import {defaultEngineSettings} from '../sid-engines.js?v=0.42.0+20261202T231220047Z';

/** Wave switch icons (24 × 12 stroke paths), as on the SYNTH board. */
export const WAVE_ICONS={
 triangle:'M1 10 L6.5 2 L12 10 L17.5 2 L23 10',
 sawtooth:'M1 10 L11 2 L11 10 L21 2 L21 10 L23 9',
 square:'M1 10 L1 2 L8 2 L8 10 L16 10 L16 2 L23 2',
 noise:'M1 6 L3 2 L5 9 L7 4 L9 10 L11 3 L13 8 L15 2 L17 9 L19 5 L21 10 L23 4'
};

export const ASSIGN_LABELS={mono:'Mono',legato:'Leg',duo:'Duo',poly:'Poly'};

/** Fader value text as on the board: 5ms, 0.14s, 92%, 2.6 Hz, 24¢. */
export function formatSeconds(value){
 const n=Number(value);
 if(!Number.isFinite(n))return '—';
 if(n<0.01)return Math.round(n*1000)+'ms';
 return n.toFixed(2)+'s';
}
export function formatPercent(value){
 const n=Number(value);
 return Number.isFinite(n)?Math.round(n)+'%':'—';
}
export function formatFraction(value){
 const n=Number(value);
 return Number.isFinite(n)?Math.round(n*100)+'%':'—';
}
export function formatRate(value){
 const n=Number(value);
 return Number.isFinite(n)?n.toFixed(1).replace(/\.0$/,'')+' Hz':'—';
}
export function formatCents(value){
 const n=Number(value);
 return Number.isFinite(n)?n.toFixed(1).replace(/\.0$/,'')+'¢':'—';
}

/**
 * Faders per SID column: data-prop, fader label, spoken name, value text and the
 * double-tap default (the factory init voice). Pulse rows apply only to Pulse.
 */
export function synthFaderSpecs(voice=defaultEngineSettings().voice){
 return {
  oscillator:[
   {prop:'pulse',label:'PW',name:'pulse width',format:formatPercent,defaultValue:voice.pulse,pulseOnly:true},
   {prop:'pwmDepth',label:'PWM',name:'PWM depth',format:formatPercent,defaultValue:voice.pwmDepth,pulseOnly:true},
   {prop:'pwmRate',label:'Rate',name:'PWM rate',format:formatRate,defaultValue:voice.pwmRate,pulseOnly:true}
  ],
  envelope:[
   {prop:'attack',label:'A',name:'attack',format:formatSeconds,defaultValue:voice.attack},
   {prop:'decay',label:'D',name:'decay',format:formatSeconds,defaultValue:voice.decay},
   {prop:'sustain',label:'S',name:'sustain',format:formatFraction,defaultValue:voice.sustain},
   {prop:'release',label:'R',name:'release',format:formatSeconds,defaultValue:voice.release}
  ]
 };
}

export const DETUNE_DEFAULT=12;

/** Envelope shape box (viewBox units) and the fader ranges the shape scales by. */
export const ENVELOPE_BOX={width:176,height:44,left:4,right:172,top:8,bottom:39};
export const ENVELOPE_RANGES={attack:2,decay:3,release:4};

/**
 * Polyline points for an ADSR shape. A, D and R each take a quarter-width
 * segment that grows with the square root of the time (short times stay
 * visible); sustain holds for the rest. Sustain 0–1 sets the plateau height.
 */
export function envelopePoints({attack,decay,sustain,release},box=ENVELOPE_BOX,ranges=ENVELOPE_RANGES){
 const quarter=(box.right-box.left)/4;
 const seg=(t,max)=>{
  const x=Math.max(0,Math.min(1,Number(t)/max||0));
  return quarter*(0.2+0.75*Math.sqrt(x));
 };
 const a=seg(attack,ranges.attack),d=seg(decay,ranges.decay),r=seg(release,ranges.release);
 const s=Math.max(0,Math.min(1,Number(sustain)||0));
 const sy=box.bottom-s*(box.bottom-box.top);
 const x1=box.left+a,x2=x1+d,x4=box.right,x3=x4-r;
 const f=n=>String(Math.round(n*10)/10);
 return [[box.left,box.bottom],[x1,box.top],[x2,sy],[x3,sy],[x4,box.bottom]].map(([x,y])=>f(x)+','+f(y)).join(' ');
}

/**
 * Active-voices indicator: which of the nine oscillators (three per SID 1–3)
 * the instrument uses, filled SID by SID as the voice allocator does. The
 * engine reports no per-voice gate state, so this shows allocation, not gates.
 */
export function voiceSlots(voiceCount){
 const count=Math.max(0,Math.min(9,Math.round(Number(voiceCount)||0)));
 return [0,1,2].map(chip=>[0,1,2].map(voice=>chip*3+voice<count));
}

export function voiceSlotsLabel(slots){
 const parts=slots.map((voices,chip)=>'SID '+(chip+1)+' '+voices.filter(Boolean).length+' of 3');
 return 'Oscillators in use: '+parts.join(', ');
}
