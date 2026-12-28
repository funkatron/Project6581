// Master-bus effects after the SID mix. Each bypass keeps its own dry path,
// so a disabled compressor adds no lookahead and a disabled waveshaper adds no oversample delay.

// Beats per echo, longest first: dotted (D) ×1.5, triplet (T) ×⅔, as on the LFO and vibrato sync.
export const DELAY_DIVISIONS=Object.freeze([3,2,3/2,4/3,1,3/4,2/3,1/2,3/8,1/3,1/4,3/16,1/6,1/8,1/12,1/16]);
export const DELAY_MAX_SECONDS=4;
export const DISTORTION_VOICES=Object.freeze(['metal','crunch','fuzz']);
export const SWEEP_MODES=Object.freeze(['phaser','flanger']);
export const SWEEP_PHASER_CENTER=1400;
export const SWEEP_PHASER_DEPTH=1100;
export const SWEEP_FLANGER_BASE=0.004;
export const SWEEP_FLANGER_DEPTH=0.0025;
export const SWEEP_FEEDBACK_GAIN=1.5;

/** The Gate's fader at the bottom: no gate. Above it, the level in dB full scale where the gate opens. */
export const DISTORTION_GATE_OFF_DB=-80;
export const DISTORTION_GATE_MAX_DB=-20;

const DISTORTION_VOICE={
 metal:{clip:8,tilt:0.45,edge:20,scoop:-22,presence:14},
 crunch:{clip:3,tilt:0.2,edge:8,scoop:-8,presence:6},
 fuzz:{clip:12,tilt:0,edge:4,scoop:0,presence:2}
};

export function defaultMasterFx(){
 return {
  input:{keys:true,drums:true},
  distortion:{enabled:false,voice:'metal',drive:12,tone:14000,presence:14,mix:1,level:0,gate:DISTORTION_GATE_OFF_DB},
  compressor:{enabled:false,threshold:-18,ratio:4,makeup:0},
  delay:{enabled:false,sync:true,division:0.75,timeMs:375,feedback:0.35,mix:0.35},
  phaser:{enabled:false,mode:'phaser',stereo:false,rate:0.4,depth:0.65,feedback:0.35,mix:0.5},
  limiter:{enabled:false,input:0,ceiling:-0.3,release:120}
 };
}

function object(value,name){
 if(!value||typeof value!=='object'||Array.isArray(value))throw new TypeError(name+' must be an object');
 return value;
}

function numeric(value,name,min,max){
 if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)
  throw new RangeError(name+' must be between '+min+' and '+max);
 return value;
}

function boolean(value,name){
 if(typeof value!=='boolean')throw new TypeError(name+' must be true or false');
 return value;
}

function effectRow(root,key){
 const row=root[key];
 if(row===undefined||row===null)return defaultMasterFx()[key];
 return object(row,key);
}

function optionalBoolean(row,key,fallback,label){
 if(row[key]===undefined)return fallback;
 return boolean(row[key],label);
}

function optionalNumber(row,key,fallback,label,min,max){
 if(row[key]===undefined)return fallback;
 return numeric(row[key],label,min,max);
}

function delayDivision(value){
 if(typeof value!=='number'||!Number.isFinite(value))throw new TypeError('delay division must be a number');
 for(const option of DELAY_DIVISIONS){
  if(value===option)return option;
 }
 throw new RangeError('delay division must be a listed note value (1/2D to 1/64)');
}

function distortionVoice(value){
 if(value===undefined)return 'metal';
 if(typeof value!=='string')throw new TypeError('distortion voice must be metal, crunch, or fuzz');
 for(const option of DISTORTION_VOICES){
  if(value===option)return option;
 }
 throw new RangeError('distortion voice must be metal, crunch, or fuzz');
}

/** Presence in dB when a voice is chosen and the knob has not been saved yet. */
export function distortionPresenceDefault(voice){
 return DISTORTION_VOICE[distortionVoice(voice)].presence;
}

function sweepMode(value){
 if(value===undefined)return 'phaser';
 if(typeof value!=='string')throw new TypeError('phaser mode must be phaser or flanger');
 for(const option of SWEEP_MODES){
  if(value===option)return option;
 }
 throw new RangeError('phaser mode must be phaser or flanger');
}

/**
 * Which buses go through the effects: Keys (SID 1–3) and Drums (SID 4–6).
 * Both off is Bypass. A missing input (every patch before E5) has both on.
 */
function validateInput(value){
 if(value===undefined||value===null)return {keys:true,drums:true};
 const row=object(value,'fx input');
 return {
  keys:optionalBoolean(row,'keys',true,'fx input keys'),
  drums:optionalBoolean(row,'drums',true,'fx input drums')
 };
}

/** True when neither bus goes through the effects. */
export function fxBypassed(fx){
 return !fx.input.keys&&!fx.input.drums;
}

function validateDistortion(distortion){
 const defaults=defaultMasterFx().distortion;
 const voice=distortionVoice(distortion.voice);
 return {
  enabled:optionalBoolean(distortion,'enabled',defaults.enabled,'distortion enabled'),
  voice,
  drive:optionalNumber(distortion,'drive',defaults.drive,'distortion drive',0,24),
  tone:optionalNumber(distortion,'tone',defaults.tone,'distortion tone',400,14000),
  presence:optionalNumber(distortion,'presence',distortionPresenceDefault(voice),'distortion presence',0,24),
  mix:optionalNumber(distortion,'mix',defaults.mix,'distortion mix',0,1),
  level:optionalNumber(distortion,'level',defaults.level,'distortion level',-12,12),
  gate:optionalNumber(distortion,'gate',defaults.gate,'distortion gate',DISTORTION_GATE_OFF_DB,DISTORTION_GATE_MAX_DB)
 };
}

function validateDelay(delay){
 const defaults=defaultMasterFx().delay;
 const division=delay.division===undefined?defaults.division:delayDivision(delay.division);
 return {
  enabled:optionalBoolean(delay,'enabled',defaults.enabled,'delay enabled'),
  sync:optionalBoolean(delay,'sync',defaults.sync,'delay sync'),
  division,
  timeMs:optionalNumber(delay,'timeMs',defaults.timeMs,'delay time',20,2000),
  feedback:optionalNumber(delay,'feedback',defaults.feedback,'delay feedback',0,0.85),
  mix:optionalNumber(delay,'mix',defaults.mix,'delay mix',0,1)
 };
}

function validatePhaser(phaser){
 const defaults=defaultMasterFx().phaser;
 return {
  enabled:optionalBoolean(phaser,'enabled',defaults.enabled,'phaser enabled'),
  mode:sweepMode(phaser.mode),
  stereo:optionalBoolean(phaser,'stereo',defaults.stereo,'phaser stereo'),
  rate:optionalNumber(phaser,'rate',defaults.rate,'phaser rate',0.05,8),
  depth:optionalNumber(phaser,'depth',defaults.depth,'phaser depth',0,1),
  feedback:optionalNumber(phaser,'feedback',defaults.feedback,'phaser feedback',0,1),
  mix:optionalNumber(phaser,'mix',defaults.mix,'phaser mix',0,1)
 };
}

/**
 * Master FX: one shared chain (distortion, phaser, delay, compressor) and the
 * input routing. Patches saved with the old split bus (`bus`, `keys`, `drums`)
 * load as the shared chain from their top-level inserts; those keys are dropped.
 */
export function validateMasterFx(value){
 if(value===undefined||value===null)return defaultMasterFx();
 const root=object(value,'master fx');
 const defaults=defaultMasterFx();
 const compressor=effectRow(root,'compressor');
 const pick=(key,validate)=>root[key]===undefined||root[key]===null?defaults[key]:validate(object(root[key],key));
 return {
  input:validateInput(root.input),
  distortion:pick('distortion',validateDistortion),
  compressor:{
   enabled:optionalBoolean(compressor,'enabled',defaults.compressor.enabled,'compressor enabled'),
   threshold:optionalNumber(compressor,'threshold',defaults.compressor.threshold,'compressor threshold',-60,0),
   ratio:optionalNumber(compressor,'ratio',defaults.compressor.ratio,'compressor ratio',1,20),
   makeup:optionalNumber(compressor,'makeup',defaults.compressor.makeup,'compressor makeup',0,24)
  },
  delay:pick('delay',validateDelay),
  phaser:pick('phaser',validatePhaser),
  limiter:validateLimiter(effectRow(root,'limiter'),defaults.limiter)
 };
}

/** Limiter (last): input gain 0–12 dB, ceiling −12…0 dB, release 10–1000 ms. Off by default. */
function validateLimiter(row,defaults){
 return {
  enabled:optionalBoolean(row,'enabled',defaults.enabled,'limiter enabled'),
  input:optionalNumber(row,'input',defaults.input,'limiter input',0,12),
  ceiling:optionalNumber(row,'ceiling',defaults.ceiling,'limiter ceiling',-12,0),
  release:optionalNumber(row,'release',defaults.release,'limiter release',10,1000)
 };
}

function driveOpened(driveDb){
 return 1-Math.exp(-driveDb/6);
}

function voiceRecipe(voice){
 return DISTORTION_VOICE[distortionVoice(voice)];
}

/** How hard the clipper is pushed. Drive 0 stays near unity. */
export function distortionClip(driveDb,voice){
 const drive=10**(driveDb/20);
 return 1+(drive-1)*voiceRecipe(voice).clip;
}

/** High shelf into the clipper, in dB. This is what makes the edge bite. */
export function distortionEdgeDb(driveDb,voice){
 return voiceRecipe(voice).edge*driveOpened(driveDb);
}

/** Mid cut after the clipper, in dB. The scoop is what lets the top end lead. */
export function distortionScoopDb(driveDb,voice){
 return voiceRecipe(voice).scoop*driveOpened(driveDb);
}

/**
 * One sample through the clip. Metal saturates the positive side sooner.
 * Fuzz stays even on both sides.
 */
export function distortionShape(x,driveDb,voice){
 const clip=distortionClip(driveDb,voice);
 const tilt=voiceRecipe(voice).tilt*(clip-1)/clip;
 let amount=1-tilt;
 if(x>=0)amount=1+tilt;
 return Math.tanh(x*clip*amount);
}

/**
 * Wet-path curve. Drive lives here, because a gain before a gentle clip
 * comes back out as volume once the makeup undoes that gain.
 */
export function distortionCurve(driveDb=12,length=8193,voice){
 const curve=new Float32Array(length);
 for(let i=0;i<length;i++){
  const x=(i/(length-1))*2-1;
  curve[i]=distortionShape(x,driveDb,voice);
 }
 return curve;
}

function biquadCoefficients(type,frequency,q,gainDb,sampleRate){
 const a=10**(gainDb/40);
 const w0=2*Math.PI*frequency/sampleRate;
 const cos=Math.cos(w0);
 const sin=Math.sin(w0);
 let alpha=sin/(2*q);
 let b0;
 let b1;
 let b2;
 let a0;
 let a1;
 let a2;
 if(type==='highshelf'){
  alpha=sin/2*Math.sqrt((a+1/a)*(1/q-1)+2);
  const beta=2*Math.sqrt(a)*alpha;
  b0=a*((a+1)+(a-1)*cos+beta);
  b1=-2*a*((a-1)+(a+1)*cos);
  b2=a*((a+1)+(a-1)*cos-beta);
  a0=(a+1)-(a-1)*cos+beta;
  a1=2*((a-1)-(a+1)*cos);
  a2=(a+1)-(a-1)*cos-beta;
 }
 else if(type==='peaking'){
  b0=1+alpha*a;
  b1=-2*cos;
  b2=1-alpha*a;
  a0=1+alpha/a;
  a1=-2*cos;
  a2=1-alpha/a;
 }
 else {
  b0=(1-cos)/2;
  b1=1-cos;
  b2=(1-cos)/2;
  a0=1+alpha;
  a1=-2*cos;
  a2=1-alpha;
 }
 return {b0:b0/a0,b1:b1/a0,b2:b2/a0,a1:a1/a0,a2:a2/a0};
}

function createBiquad(type,frequency,q,gainDb,sampleRate){
 return {coeff:biquadCoefficients(type,frequency,q,gainDb,sampleRate),z1:0,z2:0};
}

function biquadStep(filter,x){
 const coeff=filter.coeff;
 const y=coeff.b0*x+filter.z1;
 filter.z1=coeff.b1*x-coeff.a1*y+filter.z2;
 filter.z2=coeff.b2*x-coeff.a2*y;
 return y;
}

/**
 * The wet path a pulse hears: voice shelf, clip, mid scoop, the Presence
 * shelf, then the Tone lowpass. Used to keep the trim honest.
 */
export function distortionProcess(samples,driveDb,toneHz,presenceDb,voice,sampleRate=44100){
 const resolved=distortionVoice(voice);
 const shelf=presenceDb===undefined?distortionPresenceDefault(resolved):presenceDb;
 const pre=createBiquad('highshelf',1400,1,distortionEdgeDb(driveDb,resolved),sampleRate);
 const scoop=createBiquad('peaking',700,0.8,distortionScoopDb(driveDb,resolved),sampleRate);
 const presence=createBiquad('highshelf',3200,1,shelf,sampleRate);
 const tone=createBiquad('lowpass',toneHz,0.707,0,sampleRate);
 const out=new Float32Array(samples.length);
 for(let i=0;i<samples.length;i++){
  let y=biquadStep(pre,samples[i]);
  y=distortionShape(y,driveDb,resolved);
  y=biquadStep(scoop,y);
  y=biquadStep(presence,y);
  y=biquadStep(tone,y);
  out[i]=y;
 }
 return out;
}

/** Gain that puts a medium pulse back near its dry loudness after the clip and the shelves. */
export function distortionCompensation(driveDb,presenceDb,voice){
 const sampleRate=44100;
 const period=Math.round(sampleRate/110);
 const count=period*4;
 const input=new Float32Array(count);
 for(let i=0;i<count;i++){
  input[i]=i%period<period/2?0.22:-0.22;
 }
 const output=distortionProcess(input,driveDb,14000,presenceDb,voice,sampleRate);
 let dry=0;
 let wet=0;
 for(let i=period;i<count;i++){
  dry+=input[i]*input[i];
  wet+=output[i]*output[i];
 }
 if(wet<1e-12)return 1;
 return Math.sqrt(dry/wet);
}

/** Linear gain for a makeup level in decibels. */
export function makeupGain(db){
 return 10**(db/20);
}

/**
 * Dry/wet gains and compressor curve.
 * Disabled uses the dry wire (gain 1) and silences the wet path.
 */
export function compressorAudioParams(compressor){
 const settings=validateMasterFx({compressor}).compressor;
 if(!settings.enabled){
  return {dry:1,wet:0,threshold:settings.threshold,ratio:1,makeup:1,knee:6,attack:0.003,release:0.25};
 }
 return {
  dry:0,
  wet:1,
  threshold:settings.threshold,
  ratio:settings.ratio,
  makeup:makeupGain(settings.makeup),
  knee:6,
  attack:0.003,
  release:0.25
 };
}

/**
 * Limiter audio settings. A fast compressor (ratio 20, no knee) pulls peaks
 * down to the ceiling; a hard clip at the ceiling after it catches the
 * compressor's overshoot, so the output never goes above the ceiling.
 * Disabled is a straight wire (dry 1, wet 0).
 */
export function limiterAudioParams(limiter){
 const settings=validateMasterFx({limiter}).limiter;
 return {
  dry:settings.enabled?0:1,
  wet:settings.enabled?1:0,
  inputGain:makeupGain(settings.input),
  threshold:settings.ceiling,
  ratio:20,
  knee:0,
  attack:0,
  release:settings.release/1000,
  ceiling:makeupGain(settings.ceiling)
 };
}

/**
 * Hard clip curve for the limiter: unity up to the ceiling (linear gain),
 * flat beyond. Every point is within ±ceiling, so interpolation between
 * points can't exceed it either.
 */
/**
 * Fixed gain before the output guard, in dB. The safety limiter that used to follow the guard
 * added this much make-up gain; it was removed for its 6 ms look-ahead, and the level is kept.
 */
export const OUTPUT_TRIM_DB=0.57;
/** The output guard's input range: the shaper curve spans ±4× full scale (+12 dB). */
export const OUTPUT_GUARD_RANGE=4;
/** Where the output guard starts to bend: −1 dBFS. */
export const OUTPUT_GUARD_KNEE=10**(-1/20);
/** One sample through the output guard: unchanged up to the knee, then the excess d is folded
 *  into the room r left under full scale as r·d/(r+d) (slope 1 at the knee, always below 1). */
export function outputGuard(x,knee=OUTPUT_GUARD_KNEE){
 const magnitude=Math.abs(x);
 if(!(magnitude>knee))return x;
 const excess=magnitude-knee,room=1-knee;
 return Math.sign(x)*(knee+room*excess/(room+excess));
}
/**
 * WaveShaper curve for the output guard (create-residfp-audio.js). Input u in −1…1 stands
 * for a signal of u × OUTPUT_GUARD_RANGE. The knee falls on a table point on each side,
 * so the straight part is exact under the shaper's linear interpolation.
 */
export function outputGuardCurve(samples=8193,range=OUTPUT_GUARD_RANGE,knee=OUTPUT_GUARD_KNEE){
 const curve=new Float32Array(samples),half=(samples-1)/2;
 // Move the knee down to the nearest table point, so no segment straddles it.
 const step=range/half,snapped=Math.floor(knee/step)*step;
 for(let i=0;i<samples;i++)curve[i]=outputGuard((i-half)*step,snapped);
 return curve;
}

export function limiterCeilingCurve(ceiling,samples=4097){
 const curve=new Float32Array(samples);
 // A hair under the ceiling, so float32 rounding can't land above it.
 const c=Math.fround(Math.min(1,Math.max(0,ceiling))*0.999999);
 for(let i=0;i<samples;i++){
  const x=i*2/(samples-1)-1;
  curve[i]=Math.max(-c,Math.min(c,x));
 }
 return curve;
}

/**
 * Dry/wet gains for the clipper.
 * The pre-gain stays at 1. Drive lives in the curve and the shelves, and level
 * trims after compensation, so the effect is bite rather than a louder copy.
 * Disabled uses the dry wire and silences the wet path.
 */
export function distortionAudioParams(distortion){
 const settings=validateMasterFx({distortion}).distortion;
 if(!settings.enabled){
  return {dry:1,wet:0,drive:1,edge:0,scoop:0,presence:0,tone:settings.tone,level:1};
 }
 return {
  dry:1-settings.mix,
  wet:settings.mix,
  drive:1,
  edge:distortionEdgeDb(settings.drive,settings.voice),
  scoop:distortionScoopDb(settings.drive,settings.voice),
  presence:settings.presence,
  tone:settings.tone,
  level:makeupGain(settings.level)*distortionCompensation(settings.drive,settings.presence,settings.voice)
 };
}

/** The Gate's opening level, linear, or null when the gate is out of the path. */
export function distortionGateThreshold(distortion){
 const {enabled,gate}=validateMasterFx({distortion}).distortion;
 return enabled&&gate>DISTORTION_GATE_OFF_DB?10**(gate/20):null;
}

/** Echo time in seconds. Synced delay follows the master tempo. */
export function delayTimeSeconds(delay,bpm){
 const settings=validateMasterFx({delay}).delay;
 if(!settings.sync)return Math.min(DELAY_MAX_SECONDS,settings.timeMs/1000);
 const tempo=typeof bpm==='number'&&Number.isFinite(bpm)&&bpm>0?bpm:120;
 const seconds=settings.division*60/tempo;
 return Math.min(DELAY_MAX_SECONDS,Math.max(0.02,seconds));
}

/**
 * The dry sound stays at full level. Mix is the echo level.
 * Disabled closes the send and the feedback so the line drains.
 */
export function delayAudioParams(delay,bpm){
 const settings=validateMasterFx({delay}).delay;
 const time=delayTimeSeconds(settings,bpm);
 if(!settings.enabled)return {dry:1,wet:0,send:0,feedback:0,time};
 return {dry:1,wet:settings.mix,send:1,feedback:settings.feedback,time};
}

/** Soft clip in the sweep feedback loop. Slope is 1 through zero, then it flattens. */
export function sweepScreamCurve(length=1025){
 const curve=new Float32Array(length);
 for(let i=0;i<length;i++){
  const x=(i/(length-1))*2-1;
  curve[i]=Math.tanh(x);
 }
 return curve;
}

/** Loop gain. The top of the knob is past unity, so the soft clip holds a scream. */
export function sweepFeedbackGain(amount){
 return amount*SWEEP_FEEDBACK_GAIN;
}

/**
 * The dry sound stays full. Mix is the swept level.
 * Disabled closes both circuits and the feedback so a scream can drain.
 */
export function phaserAudioParams(phaser){
 const settings=validateMasterFx({phaser}).phaser;
 const phaserOn=settings.enabled&&settings.mode==='phaser';
 const flangerOn=settings.enabled&&settings.mode==='flanger';
 let rightSign=1;
 if(settings.stereo)rightSign=-1;
 return {
  dry:1,
  wet:settings.enabled?settings.mix:0,
  phaser:phaserOn?1:0,
  flanger:flangerOn?1:0,
  feedback:settings.enabled?sweepFeedbackGain(settings.feedback):0,
  rate:settings.rate,
  phaseDepth:settings.depth*SWEEP_PHASER_DEPTH,
  flangeDepth:settings.depth*SWEEP_FLANGER_DEPTH,
  rightSign
 };
}

/** One stereo frame, already in -1..1, to a mono 16-bit sample. */
export function floatFrameToPcm16(left,right){
 const mono=((Number(left)||0)+(Number(right)||0))/2;
 const clamped=Math.max(-1,Math.min(1,mono));
 return Math.round(clamped*32767);
}
