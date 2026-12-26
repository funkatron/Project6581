/**
 * Chain EQ (agents/fx-eq-plan.md, E1): the data for one chain's three-band EQ. No audio and no
 * DOM here.
 *
 * An EQ is {enabled, lowGain, lowFreq, lowQ, midGain, midFreq, midQ, highGain, highFreq, highQ}: a
 * low shelf, a sweepable mid bell and a high shelf. Gains in dB, frequencies in Hz. An EQ saved
 * before the shelves had a Q (2026-12-25) has no lowQ or highQ and gets the default: it sounds the same.
 */

export const EQ_GAIN_DB=Object.freeze({min:-12,max:12,step:0.5,default:0});
export const EQ_LOW_HZ=Object.freeze({min:30,max:600,step:1,default:120});
export const EQ_MID_HZ=Object.freeze({min:120,max:10000,step:10,default:1000});
export const EQ_HIGH_HZ=Object.freeze({min:1500,max:16000,step:100,default:6000});
export const EQ_MID_Q=Object.freeze({min:0.3,max:8,step:0.1,default:1});
/** A shelf's Q. The default is the plain shelf; higher bends past the gain and dips on the other side, lower is gentler. */
export const EQ_SHELF_Q=Object.freeze({min:0.3,max:2,step:0.1,default:0.7});
export const EQ_BANDS=Object.freeze(['low','mid','high']);
/** Time constant of a filter value's glide, in seconds: a swept fader makes no zipper noise. */
export const EQ_SMOOTH_SECONDS=0.015;

/** Each number field, its range and the words an error names it by. */
const NUMBER_FIELDS=Object.freeze([
 ['lowGain',EQ_GAIN_DB,'EQ low gain','dB'],['lowFreq',EQ_LOW_HZ,'EQ low frequency','Hz'],['lowQ',EQ_SHELF_Q,'EQ low Q',''],
 ['midGain',EQ_GAIN_DB,'EQ mid gain','dB'],['midFreq',EQ_MID_HZ,'EQ mid frequency','Hz'],['midQ',EQ_MID_Q,'EQ mid Q',''],
 ['highGain',EQ_GAIN_DB,'EQ high gain','dB'],['highFreq',EQ_HIGH_HZ,'EQ high frequency','Hz'],['highQ',EQ_SHELF_Q,'EQ high Q','']
]);

/** An EQ that is off, with every band flat. */
export function defaultFxEq(){
 const eq={enabled:false};
 for(const [field,range] of NUMBER_FIELDS)eq[field]=range.default;
 return eq;
}

/**
 * A checked EQ. A missing EQ or field gets its default. Not an object, or `enabled` not a
 * boolean: TypeError. A number that is not finite or is out of range: RangeError. No rounding.
 */
export function validateFxEq(value){
 if(value===undefined||value===null)return defaultFxEq();
 if(typeof value!=='object'||Array.isArray(value))throw new TypeError('EQ must be an object');
 const enabled=value.enabled??false;
 if(typeof enabled!=='boolean')throw new TypeError('EQ enabled must be true or false');
 const eq={enabled};
 for(const [field,range,name,unit] of NUMBER_FIELDS){
  const number=value[field]??range.default;
  if(typeof number!=='number'||!Number.isFinite(number)||number<range.min||number>range.max)
   throw new RangeError(name+' must be between '+range.min+' and '+range.max+(unit?' '+unit:''));
  eq[field]=number;
 }
 return eq;
}
