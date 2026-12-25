import {defaultDrumKit,validateDrumKit} from './drum-step-sequencer.js?v=__BUILD_ID__';
import {DRUM_LFO_SIDS,validateDrumEngineSlice,validateDrumLfo,validateDrumLfos} from './preset-library.js?v=__BUILD_ID__';
import {createDefaultEngines,DRUM_ENGINE_INDEX} from './sid-engines.js?v=__BUILD_ID__';
import {DEFAULT_DRUMS_TRIM_DB,FACTORY_DRUMS_TRIM_DB,validateDrumsFxChain,validateFxTrim} from './fx-chains.js?v=__BUILD_ID__';
import {convertDrumBoosts,convertedDrumsTrim} from './drum-boost.js?v=__BUILD_ID__';
import {normalizeWaveSteps} from './drum-wave-steps.js?v=__BUILD_ID__';

/**
 * Drum kits: the four lanes plus each drum SID's model, bus filter and drum LFO, and the
 * Drums trim (agents/drum-kits-plan.md, agents/drum-boost-removal-plan.md). Pan stays with the patch. A kit is
 * saved as today's fields (performance.drumKit, sound.engines[3..5],
 * sound.drumBuses, sound.drumLfos); there are no kit keys in presets.
 *
 * A kit may also hold the Drums effect chain as `fx` (agents/fx-chains-plan.md, X1b). A kit
 * without `fx` (a factory kit, or one saved before this) leaves the chain as it is when loaded.
 */

/** The kit's Drums chain, or null when it holds none ("all effects off" is a chain, not null). */
export function validateKitFx(fx){
 return fx===undefined||fx===null?null:validateDrumsFxChain(fx);
}

const KIT_ID=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DRUM_SID_COUNT=DRUM_LFO_SIDS.length;

function object(value,label){
 if(!value||typeof value!=='object'||Array.isArray(value))throw new TypeError(label+' must be an object');
 return value;
}

/** Model and filter of one drum SID, checked by the preset engine validator. */
function validateKitSid(sid,index){
 const row=object(sid,'Drum kit SID '+DRUM_LFO_SIDS[index]);
 const engine=validateDrumEngineSlice({model:row.model,filter:object(row.filter,'Drum kit SID '+DRUM_LFO_SIDS[index]+' filter')});
 return {
  model:engine.model,
  filter:{...engine.filter},
  lfo:validateDrumLfo(object(row.lfo,'Drum kit SID '+DRUM_LFO_SIDS[index]+' lfo'),DRUM_LFO_SIDS[index])
 };
}

/**
 * A kit saved with the old drum Boost (outputBoostDb on its SIDs, src/drum-boost.js): the boosts
 * become its trim (plus the trim of its Drums chain, if it holds one) and lower bus volumes.
 */
function convertKitBoosts(value){
 const converted=Array.isArray(value.sids)?convertDrumBoosts(value.sids.map((row,i)=>object(row,'Drum kit SID '+DRUM_LFO_SIDS[i])),{kickLane:value.lanes?.kick??null}):null;
 if(!converted)return value;
 const fx=value.fx&&typeof value.fx==='object'?value.fx:null;
 const trim=convertedDrumsTrim(fx?.trim,converted.top);
 return {...value,sids:converted.rows,trim,...(fx?{fx:{...fx,trim}}:{})};
}

/**
 * Normalized kit, or TypeError/RangeError like the other validators. `trim` is the Drums trim
 * the kit sets (missing: its chain's, else DEFAULT_DRUMS_TRIM_DB); a kit that holds the Drums
 * chain keeps the chain's trim equal to it.
 */
export function validateKitDefinition(kit){
 const value=convertKitBoosts(object(kit,'Drum kit definition'));
 if(typeof value.id!=='string'||!KIT_ID.test(value.id))throw new TypeError('Drum kit id must be kebab-case text');
 if(typeof value.name!=='string'||!value.name.trim())throw new TypeError('Drum kit name must be text');
 if(!Array.isArray(value.sids)||value.sids.length!==DRUM_SID_COUNT)throw new RangeError('Drum kit sids must list SID 4, 5 and 6');
 const lanes=validateDrumKit({name:value.name,lanes:object(value.lanes,'Drum kit lanes')}).lanes;
 const fx=validateKitFx(value.fx);
 const trim=validateFxTrim(value.trim,fx?fx.trim:DEFAULT_DRUMS_TRIM_DB);
 return {id:value.id,name:value.name.trim(),lanes,sids:value.sids.map(validateKitSid),trim,...(fx?{fx:{...fx,trim}}:{})};
}

/** Factory 6581: today's default lanes, drum SID engines and drum LFOs. */
function factory6581(){
 const engines=createDefaultEngines(6581).slice(DRUM_ENGINE_INDEX,DRUM_ENGINE_INDEX+DRUM_SID_COUNT);
 const lfos=validateDrumLfos(null);
 const kit=defaultDrumKit();
 return {
  id:'factory-6581',name:kit.name,lanes:kit.lanes,
  sids:engines.map((engine,i)=>({model:engine.model,filter:{...engine.filter},lfo:lfos[i]})),
  trim:FACTORY_DRUMS_TRIM_DB
 };
}

function deepFreeze(value){
 if(value&&typeof value==='object'){
  for(const child of Object.values(value))deepFreeze(child);
  Object.freeze(value);
 }
 return value;
}

const lane=(presetId,midiNote,level,pitchOffsetSemitones)=>({presetId,midiNote,level,pitchOffsetSemitones});
const filter=(cutoff,resonance,volume,mode)=>({cutoff,resonance,volume,mode});
/**
 * SID 4–6 for a kit: all 8580 (Edward, 2026-11), drum LFOs off, per-SID bus filter. Each
 * kit's `trim` puts it at KIT_LOUDNESS_DB on the all-lanes groove, so switching kits keeps the
 * level (Edward, 2026-12-22; test/factory-headroom.test.js measures it). That figure and the
 * kits' peak ceiling are dBFS at the output guard since the level retune
 * (agents/level-retune-plan.md, L2: every trim came down 18.5 dB). A sound change that moves a
 * kit's loudness needs its trim set again.
 */
function kitSids(filters){
 const lfos=validateDrumLfos(null);
 return filters.map((busFilter,i)=>({model:8580,filter:busFilter,lfo:lfos[i]}));
}

/**
 * K2 kits: drafts from agents/drum-reference-notes.md; Edward tunes them by ear (K5).
 * Lane notes: midiNote + pitchOffsetSemitones is the note the drum SID plays.
 */
function clean8580(){
 return {
  id:'clean-8580',name:'Clean 8580',trim:8.5,
  lanes:{kick:lane('clean-kick',36,100,12),sn:lane('clean-snare',38,90,24),ch:lane('closed-noise-hat',42,30,36),oh:lane('open-noise-hat',46,28,36)},
  sids:kitSids([filter(4000,20,45.6,'lowpass'),filter(6000,10,85,'lowpass'),filter(4000,10,100,'highpass')])
 };
}
function electro(){
 return {
  id:'electro',name:'Electro',trim:10.8,
  lanes:{kick:lane('pulse-kick',36,100,12),sn:lane('noise-clap',39,70,36),ch:lane('metal-hat-closed',42,22,48),oh:lane('metal-hat-open',46,20,48)},
  // SID 5: the "Snap" clap (Edward, 2026-12-20), high-pass; was band-pass 1500 Hz, resonance 60, volume 80.
  sids:kitSids([filter(1800,60,22.8,'lowpass'),filter(1000,50,90,'highpass'),filter(6000,40,100,'highpass')])
 };
}
/** Toms, rimshot and clap in place of kick, snare and hats; lane names stay Kick/Snare/CH/OH this round. */
function percussion(){
 return {
  id:'percussion',name:'Percussion',trim:8.2,
  lanes:{kick:lane('low-tom',36,100,12),sn:lane('rimshot',37,70,36),ch:lane('mid-tom',45,45,12),oh:lane('noise-clap',39,60,36)},
  sids:kitSids([filter(3000,30,45.6,'lowpass'),filter(2500,30,80,'bandpass'),filter(3000,20,100,'lowpass')])
 };
}

// ── Game and industrial kits (2026-12-13) ────────────────────────────────────
// Each lane starts from a factory Drums sound and reshapes it: waveform (combined SID
// waves for metal), ADSR, pulse width and a pitch envelope. Drafts until Edward
// listens (agents/drum-kits-plan.md, section 8).
/** Lane with voice overrides (wave, ADSR, pulse, PWM, pitch envelope). */
const shaped=(presetId,midiNote,level,pitchOffsetSemitones,voice)=>({...lane(presetId,midiNote,level,pitchOffsetSemitones),voice});
/** Pitch envelope from [ms, semitones] pairs. */
const env=(points,interpolation='linear')=>({enabled:true,interpolation,end:'hold',points:points.map(([ms,semitones])=>({ms,semitones}))});
/** kitSids plus a drum LFO on some SIDs: {index: overrides}. */
function kitSidsWithLfo(filters,lfoRows){
 const sids=kitSids(filters);
 for(const [index,row] of Object.entries(lfoRows))sids[index].lfo={...sids[index].lfo,...row,enabled:true};
 return sids;
}

/** Wave steps from [wave, semitones, pulse %, gate] rows (drum-wave-steps.js). */
const steps=(rows,{stepMs=20,then='lane'}={})=>normalizeWaveSteps({enabled:true,count:rows.length,stepMs,then,
 steps:rows.map(([wave,semitones,pulse=50,gate=true])=>({wave,semitones,pulse,gate}))});
const NO_PITCH_ENVELOPE={enabled:false,interpolation:'linear',end:'hold',points:[{ms:0,semitones:0}]};
/** Shoot-'em-up: a laser-dive kick with a noise click, a "pew" snare (saw falling in octaves into noise), thin pulse hats and a two-note coin pickup on OH. */
function arcadeBlaster(){
 return {
  id:'arcade-blaster',name:'Arcade Blaster',trim:14.2,
  lanes:{
   kick:shaped('pulse-kick',36,100,12,{pulse:30,decay:.16,pitchEnvelope:env([[0,36],[10,12],[40,-6],[90,-18]]),
    waveSteps:steps([['noise',0]],{stepMs:10})}),
   sn:shaped('noise-snare',38,85,24,{decay:.12,waveSteps:steps([['sawtooth',36],['sawtooth',24],['sawtooth',12],['sawtooth',0]],{stepMs:10})}),
   ch:shaped('metal-hat-closed',42,24,48,{pulse:12,decay:.02}),
   oh:shaped('rimshot',71,28,12,{wave:'square',pulse:50,decay:.3,sustain:.4,release:.08,pitchEnvelope:NO_PITCH_ENVELOPE,
    waveSteps:steps([['square',0,50],['square',5,50]],{stepMs:60,then:'hold'})})
  },
  sids:kitSids([filter(5000,10,22.8,'lowpass'),filter(3000,30,85,'bandpass'),filter(8000,10,100,'lowpass')])
 };
}
/** End-of-level boss: a long booming kick, an explosion snare that crumbles in bursts and a war drum on OH. */
function bossFight(){
 return {
  id:'boss-fight',name:'Boss Fight',trim:1.7,
  lanes:{
   kick:shaped('low-thud-kick',36,100,0,{decay:.45,sustain:.2,release:.1,pitchEnvelope:env([[0,24],[30,0],[200,-12]],'curve')}),
   sn:shaped('noise-clap',38,48,12,{decay:.6,release:.3,pitchEnvelope:env([[0,12],[400,-24]]),
    waveSteps:steps([['noise',0],['noise',0,50,false],['noise',0],['noise',0,50,false],['noise',-5],['noise',-5,50,false],['noise',-12]],{stepMs:30,then:'hold'})}),
   ch:shaped('closed-noise-hat',42,30,48,{decay:.03}),
   oh:shaped('high-tom',50,70,0,{decay:.3,pitchEnvelope:env([[0,12],[250,-12]])})
  },
  sids:kitSids([filter(2500,40,100,'lowpass'),filter(3500,50,90,'lowpass'),filter(6000,10,50.1,'lowpass')])
 };
}
/** Alien invaders: a square march thump, a radar ping with falling echoes, pulse ticks and a wobbling saucer with a pulse-width sweep on OH. */
function spaceMarch(){
 return {
  id:'space-march',name:'Space March',trim:8,
  lanes:{
   kick:shaped('low-tom',36,100,0,{wave:'square',pulse:50,decay:.12,pitchEnvelope:env([[0,0],[60,-3]])}),
   sn:shaped('rimshot',37,70,24,{wave:'triangle',decay:.06,pitchEnvelope:NO_PITCH_ENVELOPE,
    waveSteps:steps([['triangle',24],['triangle',24,50,false],['triangle',12],['triangle',12,50,false],['triangle',0]],{stepMs:40,then:'hold'})}),
   ch:shaped('metal-hat-closed',42,22,36,{pulse:25}),
   oh:shaped('mid-tom',64,30,12,{wave:'triangle+square',decay:.5,pitchEnvelope:env([[0,0],[40,2],[80,0],[120,2],[160,0],[200,2],[240,0]],'curve'),
    waveSteps:steps([['square',0,10],['square',0,25],['square',0,40],['square',0,55],['square',0,70],['square',0,55],['square',0,40],['square',0,25]],{stepMs:60})})
  },
  sids:kitSids([filter(3000,20,45.6,'lowpass'),filter(7000,10,85,'lowpass'),filter(9000,10,100,'lowpass')])
 };
}
/** Only noise: the filters make the kick, snare and hats. The kick falls in noise steps; the snare is a flam. */
function lofiNoise(){
 return {
  id:'lofi-noise',name:'Lo-Fi Noise',trim:6.3,
  lanes:{
   kick:shaped('noise-snare',24,100,0,{wave:'noise',decay:.14,pitchEnvelope:NO_PITCH_ENVELOPE,
    waveSteps:steps([['noise',12],['noise',6],['noise',0],['noise',-6],['noise',-12]],{stepMs:20,then:'hold'})}),
   sn:shaped('clean-snare',38,85,12,{wave:'noise',decay:.1,waveSteps:steps([['noise',12],['noise',12,50,false],['noise',0]],{stepMs:20})}),
   ch:shaped('closed-noise-hat',42,30,48,{decay:.025}),
   oh:shaped('open-noise-hat',46,26,36,{decay:.25})
  },
  sids:kitSids([filter(300,70,100,'lowpass'),filter(1200,60,90,'bandpass'),filter(5000,40,100,'highpass')])
 };
}
/** Industrial: a hammer kick (triangle + pulse, sharp pitch drop), an anvil clang that rings by hopping saw and pulse, steam hiss and a valve clunk before a long hydraulic hiss. */
function factoryFloor(){
 return {
  id:'factory-floor',name:'Factory Floor',trim:7.4,
  lanes:{
   kick:shaped('low-thud-kick',36,100,12,{wave:'triangle+square',pulse:35,decay:.24,sustain:.1,pitchEnvelope:env([[0,24],[6,12],[30,0],[150,-5]])}),
   sn:shaped('rimshot',40,90,24,{wave:'sawtooth+square',pulse:35,decay:.35,release:.15,pitchEnvelope:NO_PITCH_ENVELOPE,
    waveSteps:steps([['square',7,10],['sawtooth',0],['square',12,90],['sawtooth',0],['square',7,20],['sawtooth',0]],{stepMs:10})}),
   ch:shaped('closed-noise-hat',42,30,48,{decay:.05}),
   oh:shaped('open-noise-hat',46,28,48,{attack:.02,decay:.9,release:.4,
    waveSteps:steps([['square',-36,50],['square',-36,50,false],['noise',0]],{stepMs:30})})
  },
  sids:kitSidsWithLfo([filter(3000,35,45.6,'lowpass'),filter(2200,50,85,'bandpass'),filter(3000,60,100,'bandpass')],
   {2:{wave:'sine',rate:.5,depth:.5,target:'cutoff'}})
 };
}
/** EBM: a squelchy PWM kick, a ringing clap of four quick hits and saw + pulse hats. */
function powerStation(){
 return {
  id:'power-station',name:'Power Station',trim:5.1,
  lanes:{
   kick:shaped('pulse-kick',36,100,12,{pulse:15,pwmDepth:20,pwmRate:8,decay:.22,pitchEnvelope:env([[0,24],[20,0],[100,-12]])}),
   sn:shaped('noise-clap',39,85,36,{decay:.2,waveSteps:steps([['noise',0],['noise',0,50,false],['noise',0],['noise',0,50,false],['noise',0],['noise',0,50,false],['noise',0]],{stepMs:10})}),
   ch:shaped('metal-hat-closed',42,22,48,{wave:'sawtooth+square',pulse:20,decay:.04}),
   oh:shaped('metal-hat-open',46,20,48,{wave:'sawtooth+square',pulse:20,decay:.4})
  },
  sids:kitSids([filter(900,80,45.6,'lowpass'),filter(1800,70,85,'bandpass'),filter(4000,50,100,'highpass')])
 };
}
/** Junk percussion: an oil drum, a pipe hit, a rattling chain (stuttering noise and pulse) and a wobbling sheet of metal. */
function scrapyard(){
 return {
  id:'scrapyard',name:'Scrapyard',trim:7.8,
  lanes:{
   kick:shaped('mid-tom',40,100,0,{wave:'triangle+sawtooth',decay:.3,pitchEnvelope:env([[0,5],[40,0],[300,-2]])}),
   sn:shaped('rimshot',52,80,12,{wave:'triangle+square',pulse:40,decay:.25,pitchEnvelope:env([[0,0],[5,12],[15,0]])}),
   ch:shaped('metal-hat-closed',42,24,48,{wave:'square',pulse:8,decay:.06,
    waveSteps:steps([['noise',0],['square',3,8,false],['noise',0],['square',-2,12,false],['noise',0],['square',1,6]],{stepMs:10})}),
   oh:shaped('metal-hat-open',46,24,48,{wave:'sawtooth+square',pulse:60,decay:.7,release:.3,pitchEnvelope:env([[0,0],[200,-1],[400,1],[600,-1]],'curve')})
  },
  sids:kitSids([filter(1500,60,45.6,'lowpass'),filter(2500,40,85,'bandpass'),filter(5000,70,100,'bandpass')])
 };
}
/** Stepped pitch and wave, like C64 table drums (wave steps): a stuttering arpeggio kick, a buzzing noise/pulse snare, an 8-step octave arpeggio on OH and a sample-and-hold hat filter. */
function glitchBot(){
 return {
  id:'glitch-bot',name:'Glitch Bot',trim:4.5,
  lanes:{
   kick:shaped('clean-kick',36,100,12,{wave:'square',pulse:50,decay:.1,pitchEnvelope:NO_PITCH_ENVELOPE,
    waveSteps:steps([['noise',24],['square',24,50,false],['square',24,50],['square',12,40],['square',12,40,false],['square',0,30],['triangle',-12]],{then:'hold'})}),
   sn:shaped('noise-snare',38,85,24,{pitchEnvelope:NO_PITCH_ENVELOPE,
    waveSteps:steps([['noise',12],['square',12,10],['noise',0],['square',0,20],['noise',-12],['square',-12,30]],{stepMs:10,then:'hold'})}),
   ch:shaped('closed-noise-hat',42,30,48,{decay:.03}),
   oh:shaped('rimshot',72,40,12,{wave:'triangle',decay:.3,sustain:.3,pitchEnvelope:NO_PITCH_ENVELOPE,
    waveSteps:steps([['sawtooth',0],['sawtooth',12],['square',7,25],['square',19,25],['sawtooth',12],['sawtooth',24],['square',19,40],['triangle',31]],{then:'hold'})})
  },
  sids:kitSidsWithLfo([filter(4000,20,45.6,'lowpass'),filter(5000,30,85,'lowpass'),filter(7000,40,100,'lowpass')],
   {2:{wave:'sample-hold',sync:true,syncDivision:16,depth:.6,target:'cutoff'}})
 };
}

/**
 * C64 tracker drums (2026-12-17), built on wave steps: each hit starts with a noise burst and
 * steps through pulse and triangle. The kick holds its last step, so it ends low; the snare
 * and open hat go back to their noise.
 */
function tracker(){
 return {
  id:'tracker',name:'Tracker',trim:6.2,
  lanes:{
   kick:shaped('clean-kick',36,100,0,{wave:'triangle',decay:.2,sustain:0,release:.05,pitchEnvelope:NO_PITCH_ENVELOPE,
    waveSteps:steps([['noise',24],['square',0,12],['square',-5,14],['square',-10,16],['triangle',-14],['triangle',-17]],{then:'hold'})}),
   sn:shaped('noise-snare',38,85,0,{wave:'noise',decay:.14,pitchEnvelope:NO_PITCH_ENVELOPE,
    waveSteps:steps([['noise',12],['square',0,40],['square',-3,45],['noise',0]])}),
   ch:shaped('closed-noise-hat',42,30,48,{decay:.025}),
   oh:shaped('open-noise-hat',46,26,36,{decay:.3,waveSteps:steps([['square',12,50],['noise',0]],{stepMs:30})})
  },
  sids:kitSids([filter(2500,20,45.6,'lowpass'),filter(4500,30,85,'lowpass'),filter(7000,20,100,'highpass')])
 };
}

/**
 * C64 demo drums (2026-12-18), every lane on wave steps: a noise-click kick that sweeps its pulse
 * as it falls into triangle, a snare that hops noise and saw, a two-step bright hat tick and a
 * minor-chord arpeggio with a pulse-width sweep on OH.
 */
function demoScene(){
 return {
  id:'demo-scene',name:'Demo Scene',trim:7.3,
  lanes:{
   kick:shaped('clean-kick',36,100,0,{wave:'triangle',decay:.18,sustain:0,release:.05,pitchEnvelope:NO_PITCH_ENVELOPE,
    waveSteps:steps([['noise',12],['square',0,20],['square',-3,30],['square',-6,40],['square',-9,50],['triangle',-12],['triangle',-15],['triangle',-18]],{stepMs:10,then:'hold'})}),
   sn:shaped('noise-snare',38,85,0,{wave:'noise',decay:.16,pitchEnvelope:NO_PITCH_ENVELOPE,
    waveSteps:steps([['noise',24],['sawtooth',7],['noise',12],['sawtooth',0],['noise',0]],{stepMs:10})}),
   ch:shaped('closed-noise-hat',42,30,36,{decay:.03,waveSteps:steps([['noise',12],['noise',0]],{stepMs:10})}),
   oh:shaped('mid-tom',60,45,0,{wave:'square',pulse:50,decay:.4,sustain:.4,release:.1,pitchEnvelope:NO_PITCH_ENVELOPE,
    waveSteps:steps([['square',0,15],['square',3,25],['square',7,35],['square',12,45],['square',0,55],['square',3,65],['square',7,75],['square',12,85]],{stepMs:30,then:'hold'})})
  },
  sids:kitSids([filter(3000,30,45.6,'lowpass'),filter(5000,40,85,'lowpass'),filter(6000,50,100,'bandpass')])
 };
}

/**
 * RMS of every factory kit before the effects, all four lanes playing, in dBFS at the output
 * guard: as loud as they go together with the highest peak (Factory 6581, Default Beat) at the
 * -6 dBFS ceiling.
 */
export const KIT_LOUDNESS_DB=-27;
export const FACTORY_DRUM_KITS=deepFreeze([
 factory6581(),clean8580(),electro(),percussion(),
 arcadeBlaster(),bossFight(),spaceMarch(),lofiNoise(),factoryFloor(),powerStation(),scrapyard(),glitchBot(),tracker(),demoScene()
].map(validateKitDefinition));

export function factoryDrumKit(id){
 return FACTORY_DRUM_KITS.find(kit=>kit.id===id)??null;
}
/** The kit with this id in `kits` (factory kits by default), or null. */
export function findKit(id,kits=FACTORY_DRUM_KITS){
 return kits.find(kit=>kit.id===id)??null;
}

/** What applying a kit writes: drumKit, SID 4–6 model/filter, the three drum LFOs, the Drums trim, and `fx` when the kit holds the Drums chain. */
export function kitPatch(kit){
 const k=validateKitDefinition(kit);
 return {
  drumKit:validateDrumKit({name:k.name,lanes:k.lanes}),
  engines:k.sids.map(sid=>({model:sid.model,filter:{...sid.filter}})),
  trim:k.trim,
  drumLfos:validateDrumLfos(k.sids.map(sid=>sid.lfo)),
  ...(k.fx?{fx:k.fx}:{})
 };
}

const EPSILON=1e-9;
/** Deep compare; key order does not matter, numbers match within EPSILON. */
function sameValue(a,b){
 if(typeof a==='number'&&typeof b==='number')return Object.is(a,b)||Math.abs(a-b)<EPSILON;
 if(Array.isArray(a)||Array.isArray(b)){
  return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((item,i)=>sameValue(item,b[i]));
 }
 if(a&&b&&typeof a==='object'&&typeof b==='object'){
  const keys=new Set([...Object.keys(a),...Object.keys(b)]);
  for(const key of keys)if(!sameValue(a[key],b[key]))return false;
  return true;
 }
 return a===b;
}

/**
 * The factory kit named by `drumKit.name`, and whether the current lanes,
 * SID 4–6 model/filter, drum LFOs or Drums trim differ from it. `engines` is the
 * three drum SID engines (or all six; the last three are used). Pan is ignored.
 * `fx` is the current Drums chain: its trim counts, and the rest only for a kit that holds one.
 * Returns null when no factory kit has that name.
 */
export function matchKit(drumKit,engines,drumLfos,kits=FACTORY_DRUM_KITS,fx=null){
 const current=validateDrumKit(drumKit);
 const kit=kits.find(candidate=>candidate.name===current.name);
 if(!kit)return null;
 const expected=kitPatch(kit);
 const drumEngines=engines.length>DRUM_SID_COUNT?engines.slice(DRUM_ENGINE_INDEX,DRUM_ENGINE_INDEX+DRUM_SID_COUNT):engines;
 const actual={
  drumKit:current,
  engines:drumEngines.map(engine=>({model:engine.model,filter:{...engine.filter}})),
  drumLfos:validateDrumLfos(drumLfos),
  trim:fx?validateDrumsFxChain(fx).trim:expected.trim,
  // Compared only when the kit holds a chain and the caller passes the current one.
  ...(expected.fx&&fx?{fx:validateDrumsFxChain(fx)}:expected.fx?{fx:expected.fx}:{})
 };
 return {id:kit.id,edited:!sameValue(expected,actual)};
}
