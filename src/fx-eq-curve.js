/**
 * Chain EQ (agents/fx-eq-plan.md, E7): the maths of the EQ's curve. No audio and no DOM here.
 *
 * The three bands are the filters the EQ stage runs (master-fx-bus.js): a low shelf, a peaking
 * bell and a high shelf, with the coefficients the Web Audio spec gives a BiquadFilterNode. So the
 * curve drawn is the curve heard.
 */

/** The curve's frequency axis: logarithmic from 20 Hz to 20 kHz. */
export const CURVE_MIN_HZ=20,CURVE_MAX_HZ=20000;
const CURVE_RATIO=CURVE_MAX_HZ/CURVE_MIN_HZ;

/** [b0,b1,b2,a0,a1,a2] for 'lowshelf' | 'peaking' | 'highshelf'. `q` is used by 'peaking' only. */
export function biquadCoefficients(type,freq,gainDb,q,sampleRate){
 const A=10**(gainDb/40),w=2*Math.PI*freq/sampleRate,c=Math.cos(w),s=Math.sin(w);
 if(type==='peaking'){
  const al=s/(2*q);
  return [1+al*A,-2*c,1-al*A,1+al/A,-2*c,1-al/A];
 }
 const r=Math.SQRT2*s*Math.sqrt(A);
 if(type==='lowshelf')return [
  A*((A+1)-(A-1)*c+r),2*A*((A-1)-(A+1)*c),A*((A+1)-(A-1)*c-r),
  (A+1)+(A-1)*c+r,-2*((A-1)+(A+1)*c),(A+1)+(A-1)*c-r];
 if(type==='highshelf')return [
  A*((A+1)+(A-1)*c+r),-2*A*((A-1)+(A+1)*c),A*((A+1)+(A-1)*c-r),
  (A+1)-(A-1)*c+r,2*((A-1)-(A+1)*c),(A+1)-(A-1)*c-r];
 throw new RangeError('Unknown filter type: '+type);
}

/** Gain in dB of one biquad at `hz`. */
export function biquadGainDb([b0,b1,b2,a0,a1,a2],hz,sampleRate){
 const t=2*Math.PI*hz/sampleRate,c1=Math.cos(t),c2=Math.cos(2*t),s1=Math.sin(t),s2=Math.sin(2*t);
 const num=(b0+b1*c1+b2*c2)**2+(b1*s1+b2*s2)**2;
 const den=(a0+a1*c1+a2*c2)**2+(a1*s1+a2*s2)**2;
 return 10*Math.log10(num/den);
}

/**
 * The three bands added up, in dB, at each frequency. Ignores `eq.enabled`: the caller decides
 * whether to draw it.
 */
export function eqResponseDb(eq,frequencies,sampleRate){
 const bands=[
  biquadCoefficients('lowshelf',eq.lowFreq,eq.lowGain,1,sampleRate),
  biquadCoefficients('peaking',eq.midFreq,eq.midGain,eq.midQ,sampleRate),
  biquadCoefficients('highshelf',eq.highFreq,eq.highGain,1,sampleRate)];
 return frequencies.map(hz=>bands.reduce((sum,band)=>sum+biquadGainDb(band,hz,sampleRate),0));
}

/** `count` frequencies from `min` to `max`, an equal ratio apart. */
export function logFrequencies(count=128,min=CURVE_MIN_HZ,max=CURVE_MAX_HZ){
 if(count<2)return [min];
 return Array.from({length:count},(_,i)=>min*(max/min)**(i/(count-1)));
}

/** Where `hz` is on an axis `width` wide. */
export function xAtHz(hz,width){
 return width*Math.log(hz/CURVE_MIN_HZ)/Math.log(CURVE_RATIO);
}
/** The frequency at `x` on an axis `width` wide. */
export function hzAtX(x,width){
 return CURVE_MIN_HZ*CURVE_RATIO**(x/width);
}
/** Where `db` is on an axis `height` tall that shows +rangeDb at the top and -rangeDb at the bottom. */
export function yAtDb(db,height,rangeDb){
 return height*(rangeDb-db)/(2*rangeDb);
}
/** The gain at `y` on that axis. */
export function dbAtY(y,height,rangeDb){
 return rangeDb-2*rangeDb*y/height;
}
