/**
 * Chain EQ (agents/fx-eq-plan.md): what Fit and the spectrum overlay measure. No audio and no DOM here.
 *
 * Step E8 has the band functions only: an analyser's frame, 4096 bins of dB, as 28 one-third-octave
 * band levels. Step E10 adds the suggestion.
 */

/** One-third-octave band centres, in Hz. */
export const FIT_BANDS_HZ=Object.freeze([31.5,40,50,63,80,100,125,160,200,250,315,400,500,630,800,
 1000,1250,1600,2000,2500,3150,4000,5000,6300,8000,10000,12500,16000]);
/** A band runs from its centre divided by this to its centre times this: a sixth of an octave each way. */
export const FIT_BAND_EDGE=2**(1/6);

/** dB to power. exp() is several times quicker than 10**x, and the overlay does this 8000 times a frame. */
const DB_TO_NEPER=Math.LN10/10;
const power=db=>Math.exp(db*DB_TO_NEPER);
const toDb=value=>10*Math.log10(value);

/**
 * The bins of each band as [first, last], both counted in. A band too narrow to hold a bin (the
 * lowest ones at a high sample rate) takes the one bin nearest its centre.
 */
export function bandBins(sampleRate,fftSize){
 const width=sampleRate/fftSize,top=fftSize/2-1;
 return FIT_BANDS_HZ.map(centre=>{
  const first=Math.ceil(centre/FIT_BAND_EDGE/width),last=Math.min(top,Math.floor(centre*FIT_BAND_EDGE/width));
  if(first<=last)return [first,last];
  const nearest=Math.max(0,Math.min(top,Math.round(centre/width)));
  return [nearest,nearest];
 });
}

// The overlay asks for the same bins 60 times a second.
let binsFor=null;
function cachedBins(sampleRate,fftSize){
 if(binsFor?.sampleRate!==sampleRate||binsFor.fftSize!==fftSize)binsFor={sampleRate,fftSize,bins:bandBins(sampleRate,fftSize)};
 return binsFor.bins;
}

/**
 * One getFloatFrequencyData frame (dB per bin) as dB per band: the power sum of the band's bins.
 * A silent band is -Infinity.
 */
export function bandLevels(frame,sampleRate,fftSize){
 return cachedBins(sampleRate,fftSize).map(([first,last])=>{
  let sum=0;
  for(let bin=first;bin<=last;bin++)sum+=power(frame[bin]);
  return toDb(sum);
 });
}

/** A frame's overall level in dB: the power sum of its bins. */
export function frameLevelDb(frame){
 let sum=0;
 for(const db of frame)sum+=power(db);
 return toDb(sum);
}

/** The power average of several frames' band levels, in dB per band. No frames: every band is -Infinity. */
export function averageBands(frames){
 return FIT_BANDS_HZ.map((_,band)=>{
  if(!frames.length)return -Infinity;
  let sum=0;
  for(const frame of frames)sum+=power(frame[band]);
  return toDb(sum/frames.length);
 });
}
