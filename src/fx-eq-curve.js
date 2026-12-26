/**
 * Chain EQ (agents/fx-eq-plan.md, E7): the maths of the EQ's curve. No audio and no DOM here.
 *
 * The bands are the filters the EQ stage runs (master-fx-bus.js): a low shelf, a peaking bell and a
 * high shelf, with the coefficients the Web Audio spec gives a BiquadFilterNode, and the bells that
 * give a shelf its Q. So the curve drawn is the curve heard.
 */
import {EQ_SHELF_Q} from './fx-eq.js?v=__BUILD_ID__';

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

/**
 * A BiquadFilterNode shelf ignores its Q. A shelf with a Q is exactly the node's own shelf times two
 * bells: this gives them, as [{freq, gain, q}, {freq, gain, q}] for two 'peaking' nodes.
 *
 * Why: with w relative to the shelf's frequency and A = 10^(gain/40), the low shelf is
 * A(w² + √A/Q·w + A) / (A·w² + √A/Q·w + 1). The node's Q is 1/√2. Divided by the node's shelf, the
 * numerators leave a bell at √A times the frequency and the denominators one at 1/√A times it, of
 * opposite gains. The high shelf is the same with the two swapped. The factor is applied before the
 * filter's frequency warping (tan), so it is exact at every sample rate.
 *
 * At the default Q both gains are 0 dB: the plain shelf, unchanged.
 */
export function shelfQBells(type,freq,gainDb,q,sampleRate){
 const shelfQ=q/EQ_SHELF_Q.default*Math.SQRT1_2,ratio=10**(gainDb/80),bellQ=Math.sqrt(shelfQ*Math.SQRT1_2);
 const db=q===EQ_SHELF_Q.default?0:20*Math.log10(Math.SQRT2*shelfQ),warp=Math.tan(Math.PI*freq/sampleRate);
 const at=factor=>Math.atan(warp*factor)*sampleRate/Math.PI;
 return [{freq:at(ratio),gain:type==='lowshelf'?-db:db,q:bellQ},{freq:at(1/ratio),gain:type==='lowshelf'?db:-db,q:bellQ}];
}

/** Gain in dB of one biquad at `hz`. */
export function biquadGainDb([b0,b1,b2,a0,a1,a2],hz,sampleRate){
 const t=2*Math.PI*hz/sampleRate,c1=Math.cos(t),c2=Math.cos(2*t),s1=Math.sin(t),s2=Math.sin(2*t);
 const num=(b0+b1*c1+b2*c2)**2+(b1*s1+b2*s2)**2;
 const den=(a0+a1*c1+a2*c2)**2+(a1*s1+a2*s2)**2;
 return 10*Math.log10(num/den);
}

/**
 * The bands added up, in dB, at each frequency. Ignores `eq.enabled`: the caller decides
 * whether to draw it.
 */
export function eqResponseDb(eq,frequencies,sampleRate){
 const shelf=(type,freq,gain,q)=>[biquadCoefficients(type,freq,gain,1,sampleRate),
  ...(q===EQ_SHELF_Q.default?[]:shelfQBells(type,freq,gain,q,sampleRate).map(bell=>biquadCoefficients('peaking',bell.freq,bell.gain,bell.q,sampleRate)))];
 const bands=[...shelf('lowshelf',eq.lowFreq,eq.lowGain,eq.lowQ),
  biquadCoefficients('peaking',eq.midFreq,eq.midGain,eq.midQ,sampleRate),
  ...shelf('highshelf',eq.highFreq,eq.highGain,eq.highQ)];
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
