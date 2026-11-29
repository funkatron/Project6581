// Master-bus effects after the SID mix. Bypass keeps the dry path,
// so a disabled compressor does not add the compressor's lookahead.

export function defaultMasterFx(){
 return {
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

export function validateMasterFx(value){
 if(value===undefined||value===null)return defaultMasterFx();
 const root=object(value,'master fx');
 const defaults=defaultMasterFx().compressor;
 const row=root.compressor===undefined||root.compressor===null
  ?defaults
  :object(root.compressor,'compressor');
 return {
  compressor:{
   enabled:row.enabled===undefined?defaults.enabled:boolean(row.enabled,'compressor enabled'),
   threshold:row.threshold===undefined?defaults.threshold:numeric(row.threshold,'compressor threshold',-60,0),
   ratio:row.ratio===undefined?defaults.ratio:numeric(row.ratio,'compressor ratio',1,20),
   makeup:row.makeup===undefined?defaults.makeup:numeric(row.makeup,'compressor makeup',0,24)
  }
 };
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

/** One stereo frame, already in -1..1, to a mono 16-bit sample. */
export function floatFrameToPcm16(left,right){
 const mono=((Number(left)||0)+(Number(right)||0))/2;
 const clamped=Math.max(-1,Math.min(1,mono));
 return Math.round(clamped*32767);
}
