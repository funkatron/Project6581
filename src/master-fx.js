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

/** Soft-clip curve for the wet path. Ends are exactly -1 and 1. */
export function distortionCurve(length=2049){
 const curve=new Float32Array(length);
 const amount=2.5;
 const norm=Math.tanh(amount);
 for(let i=0;i<length;i++){
  const x=(i/(length-1))*2-1;
  curve[i]=Math.tanh(amount*x)/norm;
 }
 return curve;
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
 * Dry/wet gains for the waveshaper.
 * Drive raises the input, and the wet level is turned back down by the same amount
 * before the Level trim, so the effect adds grit more than volume.
 * Disabled uses the dry wire and silences the wet path.
 */
export function distortionAudioParams(distortion){
 const settings=validateMasterFx({distortion}).distortion;
 if(!settings.enabled){
  return {dry:1,wet:0,drive:1,tone:settings.tone,level:1};
 }
 const drive=makeupGain(settings.drive);
 return {
  dry:1-settings.mix,
  wet:settings.mix,
  drive,
  tone:settings.tone,
  level:makeupGain(settings.level)/drive
 };
}

/** One stereo frame, already in -1..1, to a mono 16-bit sample. */
export function floatFrameToPcm16(left,right){
 const mono=((Number(left)||0)+(Number(right)||0))/2;
 const clamped=Math.max(-1,Math.min(1,mono));
 return Math.round(clamped*32767);
}
