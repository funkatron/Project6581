// UI v2 SYNTH page (U3a): pure helpers, no DOM. Value text for the faders, the
// envelope shape under each SID's A/D/S/R, and the active-voices indicator.
import {defaultEngineSettings} from '../sid-engines.js?v=__BUILD_ID__';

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
export {formatFinePercent} from '../control-format.js?v=__BUILD_ID__';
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

// ── U3b: Filter and Mix ──────────────────────────────────────────────────────

export const FILTER_LABELS={lowpass:'LP',bandpass:'BP',highpass:'HP'};

/** Cutoff text as on the board: 820 Hz, 2.2k, 7.4k. */
export function formatHz(value){
 const n=Math.round(Number(value));
 if(!Number.isFinite(n))return '—';
 if(n>=1000)return (n/1000).toFixed(1).replace(/\.0$/,'')+'k';
 return n+' Hz';
}
/** Pan text: L44, C, R12. */
export function formatPan(value){
 const n=Math.round(Number(value));
 if(!Number.isFinite(n))return '—';
 if(n===0)return 'C';
 return (n<0?'L':'R')+Math.abs(n);
}

/** Filter and Mix faders per SID; defaults from the factory init engine. */
export function mixFaderSpecs(engine=defaultEngineSettings()){
 return {
  filter:[
   {key:'cutoff',label:'Cut',name:'filter cutoff',format:formatHz,curve:'log',defaultValue:engine.filter.cutoff},
   {key:'resonance',label:'Res',name:'filter resonance',format:formatPercent,defaultValue:engine.filter.resonance}
  ],
  mix:[
   {prop:'pan',label:'Pan',name:'pan',format:formatPan,defaultValue:engine.pan},
   {key:'volume',label:'Vol',name:'volume',format:formatPercent,defaultValue:engine.filter.volume}
  ]
 };
}

/** Display boxes (viewBox units) for the Filter response and the Mix scope + meter. */
export const RESPONSE_BOX={width:132,height:84,left:4,right:128,top:6,bottom:80,zeroDb:34,dbScale:1.2,minHz:50,maxHz:10000};
export const SCOPE_BOX={width:132,height:84,left:4,right:128,mid:37,swing:24,meterTop:69,meterRow:6,meterCellH:4,cells:16};

/**
 * Two-pole response for the SID filter type, on a log axis over the Cutoff
 * fader's range (50 Hz – 10 kHz). Resonance 0–100 raises Q. A picture of the
 * settings, not a measurement of the chip.
 */
export function filterResponsePoints({mode='lowpass',cutoff=1000,resonance=0},box=RESPONSE_BOX,points=61){
 const fc=Math.max(box.minHz,Math.min(box.maxHz,Number(cutoff)||box.minHz));
 const q=0.6+Math.max(0,Math.min(100,Number(resonance)||0))/100*3.4;
 const span=Math.log(box.maxHz/box.minHz);
 const out=[];
 for(let i=0;i<points;i++){
  const t=i/(points-1);
  const f=box.minHz*Math.exp(t*span);
  const r=f/fc;
  const den=Math.sqrt((1-r*r)**2+(r/q)**2);
  const num=mode==='highpass'?r*r:mode==='bandpass'?r/q:1;
  const db=20*Math.log10(Math.max(1e-6,num/den));
  const y=Math.max(box.top,Math.min(box.bottom,box.zeroDb-db*box.dbScale));
  const x=box.left+t*(box.right-box.left);
  out.push((Math.round(x*10)/10)+','+(Math.round(y*10)/10));
 }
 return out.join(' ');
}

/**
 * Scope line for the Mix display: the selected wave's shape (pulse width for
 * Pulse) at the SID's current output level (0…1). The engine sends levels, not
 * samples, so the shape comes from the settings and the height from the level.
 */
export function scopePoints({wave='triangle',pulse=50,level=0},box=SCOPE_BOX,points=81,cycles=3.5){
 const amp=Math.max(0,Math.min(1,Number(level)||0))*box.swing;
 const duty=Math.max(0.05,Math.min(0.95,(Number(pulse)||50)/100));
 let seed=0x2a;
 const out=[];
 for(let i=0;i<points;i++){
  const t=i/(points-1);
  const phase=(t*cycles)%1;
  let v;
  if(wave==='square')v=phase<duty?1:-1;
  else if(wave==='sawtooth')v=phase*2-1;
  else if(wave==='noise'){seed=(seed*1103515245+12345)&0x7fffffff;v=(seed/0x7fffffff)*2-1}
  else v=phase<0.5?phase*4-1:3-phase*4;
  const x=box.left+t*(box.right-box.left);
  const y=box.mid-v*amp;
  out.push((Math.round(x*10)/10)+','+(Math.round(y*10)/10));
 }
 return out.join(' ');
}

// ── U3c: LFOs ────────────────────────────────────────────────────────────────

export const LFO_WAVE_ICONS={
 sine:'M1 6 C4 -2 8 -2 12 6 S20 14 23 6',
 triangle:'M1 10 L6.5 2 L12 10 L17.5 2 L23 10',
 sawtooth:'M1 10 L11 2 L11 10 L21 2 L21 10 L23 9',
 square:'M1 10 L1 2 L12 2 L12 10 L23 10 L23 2',
 'sample-hold':'M1 9 H5 V3 H9 V7 H13 V2 H17 V10 H21 V5 H23'
};
export const LFO_WAVE_NAMES={sine:'Sine',triangle:'Triangle',sawtooth:'Sawtooth',square:'Square','sample-hold':'Sample and hold'};

/** Picker rows (board `Picker`): label, then target values with button text. */
export const LFO_TARGET_GROUPS=[
 {label:'Oscillators',pulseOnly:true,targets:[['pulse','Pulse width'],['pwmDepth','PWM depth'],['pwmRate','PWM rate']]},
 {label:'Envelope',targets:[['attack','Attack'],['decay','Decay'],['sustain','Sustain'],['release','Release']]},
 {label:'Filter',targets:[['cutoff','Cutoff'],['resonance','Resonance']]},
 {label:'Mix',targets:[['volume','Volume'],['pan','Pan']]},
 {label:'Voices',targets:[['detune','Detune']]},
 {label:'Pitch',targets:[['pitchOffset','Pitch offset'],['vibratoDepth','Vibrato depth'],['vibratoRate','Vibrato rate']]}
];
export const LFO_TARGET_SHORT={pulse:'PW',pwmDepth:'PWM',pwmRate:'PWM Rt',attack:'Att',decay:'Dec',sustain:'Sus',release:'Rel',
 cutoff:'Cut',resonance:'Res',volume:'Vol',pan:'Pan',detune:'Det',
 pitchOffset:'Pitch',vibratoDepth:'Vib',vibratoRate:'Vib Rt'};
export const LFO_ENGINE_CHOICES=[['all','All'],['1','SID 1'],['2','SID 2'],['3','SID 3']];

/** Colour token for an LFO's engines: All → global, SID n → sidN. */
export function lfoEngineTint(engines){
 return engines==='1'||engines==='2'||engines==='3'?'sid'+engines:'global';
}
/** Readout text, e.g. "PWM · S3" or "Cut · All". */
export function lfoReadoutText(target,engines){
 const short=LFO_TARGET_SHORT[target]??target;
 return short+' · '+(engines==='all'||!engines?'All':'S'+engines);
}
/** PWM targets apply only to a SID on Pulse: shown when any chosen SID is on Pulse (or already selected). */
export function showPulseTargets({engines,waves,target}){
 if(target==='pulse'||target==='pwmDepth'||target==='pwmRate')return true;
 const chips=engines==='all'||!engines?[0,1,2]:[Number(engines)-1];
 return chips.some(chip=>waves[chip]==='square');
}

/**
 * LFO modulation range on a fader, in value units: base ± the summed depth of
 * every enabled LFO on that target and SID (chip null = a global control such
 * as Detune), clamped to the control's range. Returns null when nothing
 * modulates it. tint is the first matching LFO's engine colour.
 */
export function modulationBand({base,min,max,target,chip=null,lfos=[]}){
 const hits=lfos.filter(lfo=>lfo.enabled&&Number(lfo.depth)>0&&lfo.target===target
  &&(chip==null||lfo.engines==='all'||!lfo.engines||Number(lfo.engines)===chip+1));
 if(!hits.length)return null;
 const depth=hits.reduce((sum,lfo)=>sum+Math.min(1,Number(lfo.depth)),0);
 const swing=depth*(max-min)/2;
 const b=Number(base);
 return {lo:Math.max(min,b-swing),hi:Math.min(max,b+swing),tint:lfoEngineTint(hits[0].engines??'all')};
}
export const LFO_TARGET_LABELS_LONG={pitchOffset:'Pitch offset',vibratoDepth:'Vibrato depth',vibratoRate:'Vibrato rate',pulse:'Pulse width',pwmDepth:'PWM depth',pwmRate:'PWM rate',attack:'Attack',decay:'Decay',
 sustain:'Sustain',release:'Release',cutoff:'Cutoff',resonance:'Resonance',volume:'Volume',pan:'Pan',detune:'Detune'};
