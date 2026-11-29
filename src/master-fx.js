// Master-bus effects after the SID mix. Each bypass keeps its own dry path,
// so a disabled compressor adds no lookahead and a disabled waveshaper adds no oversample delay.

export const DELAY_DIVISIONS=Object.freeze([2,1,0.75,0.5,0.375,0.25]);
export const DELAY_MAX_SECONDS=4;

export function defaultMasterFx(){
 return {
  distortion:{enabled:false,drive:12,tone:5000,mix:1,level:0},
  compressor:{enabled:false,threshold:-18,ratio:4,makeup:0},
  delay:{enabled:false,sync:true,division:0.75,timeMs:375,feedback:0.35,mix:0.35}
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
 throw new RangeError('delay division must be 1/2, 1/4, dotted 1/8, 1/8, dotted 1/16, or 1/16');
}

export function validateMasterFx(value){
 if(value===undefined||value===null)return defaultMasterFx();
 const root=object(value,'master fx');
 const distortionDefaults=defaultMasterFx().distortion;
 const compressorDefaults=defaultMasterFx().compressor;
 const delayDefaults=defaultMasterFx().delay;
 const distortion=effectRow(root,'distortion');
 const compressor=effectRow(root,'compressor');
 const delay=effectRow(root,'delay');
 const division=delay.division===undefined?delayDefaults.division:delayDivision(delay.division);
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
  },
  delay:{
   enabled:optionalBoolean(delay,'enabled',delayDefaults.enabled,'delay enabled'),
   sync:optionalBoolean(delay,'sync',delayDefaults.sync,'delay sync'),
   division,
   timeMs:optionalNumber(delay,'timeMs',delayDefaults.timeMs,'delay time',20,2000),
   feedback:optionalNumber(delay,'feedback',delayDefaults.feedback,'delay feedback',0,0.85),
   mix:optionalNumber(delay,'mix',delayDefaults.mix,'delay mix',0,1)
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

/** One stereo frame, already in -1..1, to a mono 16-bit sample. */
export function floatFrameToPcm16(left,right){
 const mono=((Number(left)||0)+(Number(right)||0))/2;
 const clamped=Math.max(-1,Math.min(1,mono));
 return Math.round(clamped*32767);
}
