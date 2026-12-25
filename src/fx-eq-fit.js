/**
 * Chain EQ (agents/fx-eq-plan.md, E8 and E10): analyser frames as levels per one-third-octave band.
 * No audio and no DOM here. The spectrum overlay (ui2/fx-eq-spectrum.js) draws these levels, and
 * Fit (E10) will compare them.
 *
 * A frame is what AnalyserNode.getFloatFrequencyData fills in: one level in dB per bin, bin k at
 * k × sampleRate / fftSize Hz. Silence is −Infinity.
 */

/** One-third-octave centres, in Hz. */
export const FIT_BANDS_HZ=Object.freeze([31.5,40,50,63,80,100,125,160,200,250,315,400,500,630,800,
 1000,1250,1600,2000,2500,3150,4000,5000,6300,8000,10000,12500,16000]);
/** From a band's centre to its edge, as a ratio: a sixth of an octave. */
const BAND_EDGE=2**(1/6);

const powerOf=db=>10**(db/10);
const dbOf=power=>10*Math.log10(power);

/**
 * One frame as dB per band of FIT_BANDS_HZ: the power sum of the bins from the band's lower edge up
 * to its upper edge. A band with no bin of its own takes the bin nearest its centre.
 */
export function bandLevels(frame,sampleRate,fftSize){
 const binHz=sampleRate/fftSize,last=frame.length-1;
 return FIT_BANDS_HZ.map(centre=>{
  const from=Math.ceil(centre/BAND_EDGE/binHz),to=Math.min(last,Math.ceil(centre*BAND_EDGE/binHz)-1);
  if(to<from)return frame[Math.min(last,Math.round(centre/binHz))];
  let power=0;
  for(let bin=from;bin<=to;bin++)power+=powerOf(frame[bin]);
  return dbOf(power);
 });
}

/** A frame's overall level in dB: the power sum of its bins. */
export function frameLevelDb(frame){
 let power=0;
 for(const db of frame)power+=powerOf(db);
 return dbOf(power);
}

/** Power average of several frames' band levels, in dB per band. */
export function averageBands(frames){
 if(!frames.length)return [];
 return frames[0].map((_,band)=>dbOf(frames.reduce((sum,levels)=>sum+powerOf(levels[band]),0)/frames.length));
}
