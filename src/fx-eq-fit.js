/**
 * Chain EQ (agents/fx-eq-plan.md, E8 and E10): analyser frames as levels per one-third-octave band,
 * and Fit, which compares the two chains' levels and suggests an EQ for one of them. No audio and no
 * DOM here. The spectrum overlay (ui2/fx-eq-spectrum.js) draws the levels; the FIT tab
 * (ui2/fx-eq-view.js) runs a capture and shows the suggestion.
 *
 * A frame is what AnalyserNode.getFloatFrequencyData fills in: one level in dB per bin, bin k at
 * k × sampleRate / fftSize Hz. Silence is −Infinity.
 */

import {BUS_OUTPUT_GAIN_DB} from './fx-chains.js?v=__BUILD_ID__';
import {EQ_BANDS,EQ_GAIN_DB,EQ_HIGH_HZ,EQ_LOW_HZ,EQ_MID_HZ,EQ_MID_Q,EQ_SHELF_Q,validateFxEq} from './fx-eq.js?v=__BUILD_ID__';
import {eqResponseDb} from './fx-eq-curve.js?v=__BUILD_ID__';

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

// ── Fit ──
// The numbers below are starting values (the plan's "Fit"): Edward tunes them by ear.

/** A capture: one frame of both chains every FIT_FRAME_MS for FIT_CAPTURE_MS. */
export const FIT_CAPTURE_MS=4000,FIT_FRAME_MS=50;
/**
 * A frame counts when both chains are above this, in dB of the engine's full scale. Measured after
 * the level retune (2026-12-26): the factory kits play at -51 to -59 (median), held factory patches at
 * -44 to -52, and a chain with nothing playing is under -110.
 */
export const FIT_PRESENT_DB=-75;
/** Fewer counted frames than this (1.5 s with both chains playing) is too little to compare. */
export const FIT_MIN_FRAMES=30;
/** A band clashes when the quieter chain there is within the window of the loudest band of either, and the other chain is no more than the margin under the target. */
export const FIT_CLASH_WINDOW_DB=18,FIT_YIELD_MARGIN_DB=3;
export const FIT_MIN_CUT_DB=3,FIT_MAX_CUT_DB=6,FIT_MAX_HIGH_CUT_DB=3;
/** A band has room when the other chain is at least this far under the target. */
export const FIT_ROOM_MARGIN_DB=9;
export const FIT_MIN_BOOST_DB=1.5,FIT_MAX_BOOST_DB=3;
/** The Low and High cuts: the other chain's lead over the target in that region, in dB, for the smallest cut and for the full one. */
export const FIT_SHELF_LEAD_DB=3,FIT_SHELF_FULL_LEAD_DB=12;
/** A region of the target quieter than this has nothing to cut. */
export const FIT_AUDIBLE_DB=-78;
/** Band levels with no band above this are silence. */
export const FIT_SILENT_DB=-108;
/** The EQ's Low band works under this, its High band above FIT_HIGH_REGION_HZ, its Mid band between. */
export const FIT_LOW_REGION_HZ=160,FIT_HIGH_REGION_HZ=5000;
/** Mid Q by how many bands in a row clash: one, two, three, more. */
export const FIT_MID_Q=Object.freeze([4,2.9,1.4,1]);
/** Room at which the boost is the full one, in dB. */
export const FIT_FULL_ROOM_DB=18;

const FIT_CHAINS=Object.freeze(['synth','drums']);
const regionOf=hz=>hz<FIT_LOW_REGION_HZ?'low':hz>FIT_HIGH_REGION_HZ?'high':'mid';
/** For each EQ band, the indexes of the bands of FIT_BANDS_HZ in its region. */
const REGIONS=Object.freeze(Object.fromEntries(EQ_BANDS.map(band=>[band,Object.freeze(FIT_BANDS_HZ.flatMap((hz,i)=>regionOf(hz)===band?[i]:[]))])));
const HZ_RANGE=Object.freeze({low:EQ_LOW_HZ,mid:EQ_MID_HZ,high:EQ_HIGH_HZ});

/** `from` at `x0` to `to` at `x1`, in a straight line, and no further at either end. */
const ramp=(x,x0,x1,from,to)=>from+(to-from)*Math.min(1,Math.max(0,(x-x0)/(x1-x0)));
/** A value inside its control's range and on one of its steps. */
function snap(range,value){
 const inside=Math.min(range.max,Math.max(range.min,value));
 return Math.round(Math.round(inside/range.step)*range.step*1000)/1000;
}
const regionDb=(levels,indexes)=>dbOf(indexes.reduce((sum,i)=>sum+powerOf(levels[i]),0));
const loudest=(levels,indexes)=>indexes.reduce((best,i)=>levels[i]>levels[best]?i:best);
const heard=levels=>Array.isArray(levels)&&levels.length===FIT_BANDS_HZ.length&&levels.some(db=>db>FIT_SILENT_DB);

/**
 * Band levels with an EQ's curve taken back off: what the chain would read with a flat EQ. Exact
 * when nothing after the EQ reacts to level, close when a compressor follows it. Returns `bands`
 * itself when the EQ is off.
 */
export function withoutEq(bands,eq,sampleRate){
 if(!eq?.enabled)return bands;
 const response=eqResponseDb(eq,FIT_BANDS_HZ,sampleRate);
 return bands.map((db,i)=>db-response[i]);
}

/**
 * An EQ for the target chain that leaves room for the other chain. `target` and `other` are dB per
 * band of FIT_BANDS_HZ, as heard (chain Level added); `target` is with its own EQ taken off
 * (withoutEq()). `currentEq` is the target's EQ now.
 *
 * - Mid cut: where both chains are loud in the same band from 160 Hz to 5 kHz and the other chain
 *   is not clearly under the target, at the worst such band.
 * - Low cut, High cut: where the other chain has more power than the target under 160 Hz, or above
 *   5 kHz, and the target is heard there.
 * - One boost at most, and only with a cut: in the EQ band that got no cut and whose region has
 *   the most room (the other chain far under the target).
 *
 * @returns {{eq, reasons:[{band, hz, db}]}} `eq` is currentEq switched on, with the fields of each
 *   band that has a reason changed: `hz` and `db` are that band's new frequency and gain (negative
 *   for a cut). Or {eq:null, reason:'quiet'} when either chain is silent, or
 *   {eq:null, reason:'no-clash'} when no cut fired.
 */
export function suggestEqFit(target,other,currentEq){
 if(!heard(target)||!heard(other))return {eq:null,reason:'quiet'};
 const top=Math.max(...target,...other),targetTop=Math.max(...target);
 const clash=target.map((db,i)=>Math.min(db,other[i])-top);
 const clashes=i=>clash[i]>=-FIT_CLASH_WINDOW_DB&&other[i]>=target[i]-FIT_YIELD_MARGIN_DB;
 const eq={...validateFxEq(currentEq),enabled:true},set={};
 const put=(band,hz,db,q=null)=>{
  eq[band+'Freq']=snap(HZ_RANGE[band],hz);
  eq[band+'Gain']=snap(EQ_GAIN_DB,db);
  // A shelf is suggested as a plain one: its rules count on where a plain shelf reaches its full gain.
  eq[band+'Q']=band==='mid'?snap(EQ_MID_Q,q):EQ_SHELF_Q.default;
  set[band]={band,hz:eq[band+'Freq'],db:eq[band+'Gain']};
 };

 const midHits=REGIONS.mid.filter(clashes);
 if(midHits.length){
  const at=midHits.reduce((best,i)=>clash[i]>clash[best]?i:best);
  let run=1;
  for(let i=at-1;i>=0&&clashes(i);i--)run++;
  for(let i=at+1;i<clash.length&&clashes(i);i++)run++;
  put('mid',FIT_BANDS_HZ[at],ramp(clash[at],-FIT_CLASH_WINDOW_DB,0,-FIT_MIN_CUT_DB,-FIT_MAX_CUT_DB),FIT_MID_Q[Math.min(run,FIT_MID_Q.length)-1]);
 }
 // A shelf's full gain is reached about an octave past its frequency: the frequency is put an
 // octave on the near side of the band it is for.
 const shelves=[['low',2,FIT_MIN_CUT_DB,FIT_MAX_CUT_DB],['high',0.5,FIT_MAX_HIGH_CUT_DB/2,FIT_MAX_HIGH_CUT_DB]];
 for(const [band,octave,least,most] of shelves){
  const region=REGIONS[band],own=regionDb(target,region),lead=regionDb(other,region)-own;
  if(lead>=FIT_SHELF_LEAD_DB&&own>FIT_AUDIBLE_DB)
   put(band,FIT_BANDS_HZ[loudest(other,region)]*octave,ramp(lead,FIT_SHELF_LEAD_DB,FIT_SHELF_FULL_LEAD_DB,-least,-most));
 }
 if(!Object.keys(set).length)return {eq:null,reason:'no-clash'};

 const room=target.map((db,i)=>db-other[i]);
 const hasRoom=i=>room[i]>=FIT_ROOM_MARGIN_DB&&target[i]>=targetTop-FIT_CLASH_WINDOW_DB;
 let best=null;
 for(const band of EQ_BANDS){
  if(set[band])continue;
  for(const i of REGIONS[band])if(hasRoom(i)&&(!best||room[i]>room[best.at]))best={band,at:i};
 }
 if(best){
  const db=ramp(room[best.at],FIT_ROOM_MARGIN_DB,FIT_FULL_ROOM_DB,FIT_MIN_BOOST_DB,FIT_MAX_BOOST_DB);
  if(best.band==='mid')put('mid',FIT_BANDS_HZ[best.at],db,1);
  else put(best.band,FIT_BANDS_HZ[loudest(target,REGIONS[best.band])]*(best.band==='low'?2:0.5),db);
 }
 return {eq:validateFxEq(eq),reasons:EQ_BANDS.flatMap(band=>set[band]?[set[band]]:[])};
}

/**
 * Listens to both chains for FIT_CAPTURE_MS: one frame of each every FIT_FRAME_MS. A frame counts
 * when both chains are above FIT_PRESENT_DB and usable() is true.
 *
 * @param {object} options
 *   read        (chainKey, Float32Array) → void: the EQ probe's read (createEqProbe(), master-fx-bus.js)
 *   level       (chainKey) → that chain's Level in dB
 *   schedule    (fn, ms) → void: setTimeout in the app, a fake in tests
 *   now         () → ms: a clock. With it a late timer is made up for, so 80 frames take 4 seconds
 *   sampleRate, fftSize, bins   the probe's
 *   usable      () → false while a frame must not count (a band is held for Listen)
 * @returns {{result: Promise, cancel()}} `result` resolves with {synth, drums}: dB per band of
 *   FIT_BANDS_HZ, as heard (BUS_OUTPUT_GAIN_DB taken off, the chain's Level added). Or with
 *   {quiet:true} after fewer than FIT_MIN_FRAMES counted frames, or {cancelled:true} after cancel().
 */
export function createFitCapture({read,level,schedule,sampleRate,fftSize,bins=fftSize/2,usable=()=>true,now=null}){
 const buffer=new Float32Array(bins),frames={synth:[],drums:[]};
 const total=Math.round(FIT_CAPTURE_MS/FIT_FRAME_MS),start=now?.()??0;
 let taken=0,cancelled=false,settle;
 /** Time until frame `taken`+1 is due: FIT_FRAME_MS, less what the last timer was late by. */
 const wait=()=>now?Math.max(0,start+(taken+1)*FIT_FRAME_MS-now()):FIT_FRAME_MS;
 const result=new Promise(resolve=>{settle=resolve});
 function finish(){
  if(frames.synth.length<FIT_MIN_FRAMES)return {quiet:true};
  const heardAs=chain=>{const offset=level(chain)-BUS_OUTPUT_GAIN_DB;return averageBands(frames[chain]).map(db=>db+offset)};
  return {synth:heardAs('synth'),drums:heardAs('drums')};
 }
 function frame(){
  if(cancelled)return;
  const now={};
  let counts=usable();
  for(const chain of FIT_CHAINS){
   read(chain,buffer);
   if(!(frameLevelDb(buffer)-BUS_OUTPUT_GAIN_DB>FIT_PRESENT_DB))counts=false;
   else if(counts)now[chain]=bandLevels(buffer,sampleRate,fftSize);
  }
  if(counts)for(const chain of FIT_CHAINS)frames[chain].push(now[chain]);
  if(++taken<total)schedule(frame,wait());else settle(finish());
 }
 schedule(frame,wait());
 return {result,cancel(){if(cancelled)return;cancelled=true;settle({cancelled:true})}};
}

/**
 * A capture's result as a suggestion for the chain `targetKey` ('synth' or 'drums'): its own levels
 * with `currentEq` taken off, against the other chain's. A quiet or cancelled capture is
 * {eq:null, reason:'quiet'}.
 */
export function fitSuggestion(capture,targetKey,currentEq,sampleRate){
 if(!capture?.synth||!capture?.drums)return {eq:null,reason:'quiet'};
 const otherKey=targetKey==='synth'?'drums':'synth';
 return suggestEqFit(withoutEq(capture[targetKey],currentEq,sampleRate),capture[otherKey],currentEq);
}
