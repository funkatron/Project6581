// The spectrum behind the EQ curves (agents/fx-eq-plan.md, E8): one probe and one animation loop
// for every curve on the FX page. fx-eq-view.js draws the levels it gives.
//
// It runs only while the FX page is on screen, the audio engine runs, the document is visible and
// Diagnostics has not paused the visuals. When it stops it takes the probe's analysers off again
// and has every curve drawn once more without a spectrum.
import {BUS_OUTPUT_GAIN_DB} from '../fx-chains.js?v=__BUILD_ID__';
import {bandLevels} from '../fx-eq-fit.js?v=__BUILD_ID__';
import {eqEngine,onEqEngine} from '../fx-eq-engine.js?v=__BUILD_ID__';
import {timeVisualWork,visualPaused} from '../live-output-telemetry.js?v=__BUILD_ID__';

const CHAIN_TITLES=Object.freeze({synth:'Synth',drums:'Drums'});
const OTHER_CHAIN=Object.freeze({synth:'drums',drums:'synth'});
/** Time between two drawings, in ms: 30 a second, or 4 a second with reduced motion. */
const FRAME_MS=1000/30,REDUCED_MOTION_FRAME_MS=250;
/** Animation frames do not arrive exactly on time: one this much early, in ms, still counts. */
const FRAME_SLACK_MS=4;
/** How much of the last drawing's levels each drawing keeps. At 30 a second a sound that stops falls 20 dB in about 0.1 s. */
const SMOOTHING=0.5;

/**
 * @param {object} options $ (id → element), doc, win
 * @returns {{add(curve), levels(chainKey), sampleRate(), readonly running}}
 *   add         a curve with paint(); the loop calls it for every drawing
 *   levels      {own, other}: dB of the engine's full scale per band of FIT_BANDS_HZ, with each
 *               chain's Level added, so the two compare as they are heard. Null while stopped
 *   sampleRate  the engine's, or null until the first probe
 */
export function createEqSpectrum({$,doc=globalThis.document,win=globalThis.window}){
 const curves=[],workspace=$('workspace');
 const reducedMotion=win?.matchMedia?.('(prefers-reduced-motion: reduce)');
 let probe=null,buffer=null,request=null,lastDrawn=-Infinity,rate=null,bands=null;

 const wanted=()=>Boolean(eqEngine())&&workspace?.dataset.tab==='fx'&&doc.visibilityState!=='hidden'&&!visualPaused();
 const paint=()=>{for(const curve of curves)curve.paint()};
 function readBands(chain){
  probe.read(chain,buffer);
  const offset=Number($('fx'+CHAIN_TITLES[chain]+'Level')?.value||0)-BUS_OUTPUT_GAIN_DB;
  return bandLevels(buffer,probe.sampleRate,probe.fftSize).map(db=>db+offset);
 }
 function openProbe(){
  probe=eqEngine().createProbe({smoothing:SMOOTHING});
  buffer=new Float32Array(probe.bins);
  rate=probe.sampleRate;
 }
 function frame(now){
  request=null;
  if(!wanted()){stop();return}
  request=win.requestAnimationFrame(frame);
  if(now-lastDrawn<(reducedMotion?.matches?REDUCED_MOTION_FRAME_MS:FRAME_MS)-FRAME_SLACK_MS)return;
  lastDrawn=now;
  timeVisualWork('eqView',()=>{
   if(!probe)openProbe();
   bands={synth:readBands('synth'),drums:readBands('drums')};
   paint();
  });
 }
 function stop(){
  if(request!==null){win.cancelAnimationFrame(request);request=null}
  probe?.close();
  probe=null;
  if(!bands)return;
  bands=null;
  paint();
 }
 function sync(){
  if(!wanted()){stop();return}
  if(request===null){lastDrawn=-Infinity;request=win.requestAnimationFrame(frame)}
 }
 // The probe belongs to one engine: a new engine needs a new one.
 onEqEngine(()=>{stop();sync()});
 doc.addEventListener('visibilitychange',sync);
 if(workspace&&typeof win?.MutationObserver==='function')new win.MutationObserver(sync).observe(workspace,{attributes:true,attributeFilter:['data-tab']});
 sync();
 return {
  add(curve){curves.push(curve)},
  levels:chain=>bands&&{own:bands[chain],other:bands[OTHER_CHAIN[chain]]},
  sampleRate:()=>rate,
  get running(){return request!==null}
 };
}
