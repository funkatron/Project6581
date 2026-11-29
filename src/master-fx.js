// Master-bus effects after the SID mix. Each bypass keeps its own dry path,
// so a disabled compressor adds no lookahead and a disabled waveshaper adds no oversample delay.

export function defaultMasterFx(){
 return {
  distortion:{enabled:false,drive:12,tone:5000,mix:1,level:0},
  compressor:{enabled:false,threshold:-18,ratio:4,makeup:0}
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

export function validateMasterFx(value){
 if(value===undefined||value===null)return defaultMasterFx();
 const root=object(value,'master fx');
 const distortionDefaults=defaultMasterFx().distortion;
 const compressorDefaults=defaultMasterFx().compressor;
 const distortion=effectRow(root,'distortion');
 const compressor=effectRow(root,'compressor');
 return {
  distortion:{
   enabled:optionalBoolean(distortion,'enabled',distortionDefaults.enabled,'distortion enabled'),
   drive:optionalNumber(distortion,'drive',distortionDefaults.drive,'distortion drive',0,24),
   tone:optionalNumber(distortion,'tone',distortionDefaults.tone,'distortion tone',400,14000),
   mix:optionalNumber(distortion,'mix',distortionDefaults.mix,'distortion mix',0,1),
   level:optionalNumber(distortion,'level',distortionDefaults.level,'distortion level',-12,12)
  },
  compressor:{
   enabled:optionalBoolean(compressor,'enabled',compressorDefaults.enabled,'compressor enabled'),
   threshold:optionalNumber(compressor,'threshold',compressorDefaults.threshold,'compressor threshold',-60,0),
   ratio:optionalNumber(compressor,'ratio',compressorDefaults.ratio,'compressor ratio',1,20),
   makeup:optionalNumber(compressor,'makeup',compressorDefaults.makeup,'compressor makeup',0,24)
  }
 };
}

/** How many times the wet path folds. Drive 0 is almost linear. */
export function distortionFold(driveDb){
 const drive=10**(driveDb/20);
 return 1+(drive-1)*12;
}

/** Lowpass before the fold, in hertz. Higher drive rounds a pulse so the fold can change it. */
export function distortionPreHz(driveDb){
 return 8000*Math.pow(450/8000,driveDb/16);
}

/** One sample through the fold. An odd function, so a raw pulse is unchanged until it is rounded. */
export function distortionShape(x,driveDb){
 return Math.sin(distortionFold(driveDb)*x);
}

/**
 * Wet-path curve. The fold is baked in, because a gain before a gentle clip
 * comes back out as volume once the makeup undoes that gain.
 */
export function distortionCurve(driveDb=12,length=8193){
 const curve=new Float32Array(length);
 const fold=distortionFold(driveDb);
 for(let i=0;i<length;i++){
  const x=(i/(length-1))*2-1;
  curve[i]=Math.sin(fold*x);
 }
 return curve;
}

/** Gain that puts a medium pulse back near its dry loudness after the fold. */
export function distortionCompensation(driveDb){
 const sampleRate=44100;
 const mix=1-Math.exp(-2*Math.PI*distortionPreHz(driveDb)/sampleRate);
 const period=200;
 let state=0;
 let input=0;
 let output=0;
 for(let i=0;i<period*3;i++){
  const x=i%period<period/2?0.25:-0.25;
  state+=(x-state)*mix;
  const y=distortionShape(state,driveDb);
  if(i<period)continue;
  input+=x*x;
  output+=y*y;
 }
 if(output<1e-12)return 1;
 return Math.sqrt(input/output);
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
 * Dry/wet gains for the wavefolder.
 * The pre-gain stays at 1. Drive lives in the curve, and level trims after
 * compensation, so the effect is grit rather than a louder copy.
 * Disabled uses the dry wire and silences the wet path.
 */
export function distortionAudioParams(distortion){
 const settings=validateMasterFx({distortion}).distortion;
 if(!settings.enabled){
  return {dry:1,wet:0,drive:1,pre:8000,tone:settings.tone,level:1};
 }
 return {
  dry:1-settings.mix,
  wet:settings.mix,
  drive:1,
  pre:distortionPreHz(settings.drive),
  tone:settings.tone,
  level:makeupGain(settings.level)*distortionCompensation(settings.drive)
 };
}

/** One stereo frame, already in -1..1, to a mono 16-bit sample. */
export function floatFrameToPcm16(left,right){
 const mono=((Number(left)||0)+(Number(right)||0))/2;
 const clamped=Math.max(-1,Math.min(1,mono));
 return Math.round(clamped*32767);
}
