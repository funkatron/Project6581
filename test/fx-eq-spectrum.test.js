import test from 'node:test';
import assert from 'node:assert/strict';
import {createFakeDocument} from './fixtures/ui2-fake-dom.mjs';
import {createEqSpectrum} from '../src/ui2/fx-eq-spectrum.js';
// With the app's own suffix: without it these would be second copies, with a state of their own.
import {eqEngine,onEqEngine,setEqEngine} from '../src/fx-eq-engine.js?v=__BUILD_ID__';
import {FIT_BANDS_HZ} from '../src/fx-eq-fit.js';
import {setVisualPause} from '../src/live-output-telemetry.js?v=__BUILD_ID__';

/** An engine whose probes read a flat frame per chain; `open` counts the probes not closed yet. */
function fakeEngine(levels={synth:-30,drums:-50}){
 const engine={open:0,createProbe(){
  engine.open++;
  return {sampleRate:44100,fftSize:8192,bins:4096,read(chain,frame){frame.fill(levels[chain])},close(){engine.open--}};
 }};
 return engine;
}
/** The FX page's surroundings with a hand-driven clock: tick(ms) runs the animation frames of that time. */
function studio({tab='fx',reducedMotion=false}={}){
 const doc=createFakeDocument(),workspace=doc.createElement('div'),levels={};
 workspace.id='workspace';workspace.dataset.tab=tab;
 doc.body.append(workspace);
 for(const id of ['fxSynthLevel','fxDrumsLevel']){const input=levels[id]=doc.createElement('input');input.id=id;input.value='0';doc.body.append(input)}
 let frame=null,now=1000,tabChanged=()=>{};
 const win={requestAnimationFrame(run){frame=run;return 1},cancelAnimationFrame(){frame=null},
  matchMedia:()=>({matches:reducedMotion}),
  MutationObserver:class{constructor(run){tabChanged=run}observe(){}}};
 const spectrum=createEqSpectrum({$:id=>doc.getElementById(id),doc,win});
 const curve={drawn:0,paint(){curve.drawn++}};
 spectrum.add(curve);
 return {doc,spectrum,curve,levels,
  show(name){workspace.dataset.tab=name;tabChanged()},
  setVisibility(state){doc.visibilityState=state;doc.dispatchEvent(new Event('visibilitychange'))},
  tick(ms){for(const end=now+ms;now<end;){now+=1000/60;const run=frame;frame=null;run?.(now)}}};
}
const withEngine=run=>()=>{try{run()}finally{setEqEngine(null);setVisualPause(false)}};

test('EQ engine hand-over: null until an engine is set and after it is gone, and listeners hear both',()=>{
 const heard=[],stop=onEqEngine(engine=>heard.push(engine)),engine=fakeEngine();
 assert.equal(eqEngine(),null);
 setEqEngine(engine);
 assert.equal(eqEngine(),engine);
 setEqEngine(null);
 assert.equal(eqEngine(),null);
 stop();
 setEqEngine(engine);setEqEngine(null);
 assert.deepEqual(heard,[engine,null]);
});

test('spectrum: nothing is drawn or probed before audio starts; it starts with the engine and ends with it',withEngine(()=>{
 const {spectrum,curve,tick}=studio(),engine=fakeEngine();
 tick(200);
 assert.equal(curve.drawn,0);
 assert.equal(spectrum.levels('synth'),null);
 assert.equal(spectrum.sampleRate(),null);
 setEqEngine(engine);
 tick(200);
 assert.ok(curve.drawn>0);
 assert.equal(engine.open,1,'one probe for the page');
 assert.equal(spectrum.sampleRate(),44100);
 setEqEngine(null);
 assert.equal(engine.open,0);
 assert.equal(spectrum.levels('synth'),null);
 const drawn=curve.drawn;
 tick(200);
 assert.equal(curve.drawn,drawn);
}));

test('spectrum: a new engine gets a probe of its own',withEngine(()=>{
 const {tick}=studio(),first=fakeEngine(),second=fakeEngine();
 setEqEngine(first);tick(100);
 setEqEngine(second);tick(100);
 assert.deepEqual([first.open,second.open],[0,1]);
}));

test('spectrum: it runs only on the FX page, in a visible document, with the visuals not paused',withEngine(()=>{
 const {curve,tick,show,setVisibility}=studio({tab:'voice'}),engine=fakeEngine();
 const running=()=>{const before=curve.drawn;tick(200);return curve.drawn>before};
 const stopped=message=>{tick(50);assert.equal(running(),false,message);assert.equal(engine.open,0,message+': no probe left')};
 setEqEngine(engine);
 stopped('SYNTH page');
 show('fx');assert.ok(running(),'FX page');
 show('voice');stopped('back on SYNTH');
 show('fx');assert.ok(running());
 setVisibility('hidden');stopped('hidden document');
 setVisibility('visible');assert.ok(running(),'visible again');
 setVisualPause(true);stopped('visuals paused');
 // Pause is switched on the Diagnostics page, so the way back is a page change.
 setVisualPause(false);show('fx');assert.ok(running(),'not paused any more');
}));

test('spectrum: levels are dB of the engine\'s full scale with each chain\'s Level added, and each chain sees the other',withEngine(()=>{
 const {spectrum,levels,tick}=studio();
 setEqEngine(fakeEngine({synth:-30,drums:-50}));
 tick(100);
 const at=FIT_BANDS_HZ.indexOf(1000),before=spectrum.levels('synth');
 assert.equal(before.own.length,FIT_BANDS_HZ.length);
 assert.ok(Math.abs(before.own[at]-before.other[at]-20)<1e-6);
 assert.deepEqual(spectrum.levels('drums'),{own:before.other,other:before.own});
 levels.fxSynthLevel.value='-6';
 tick(100);
 const after=spectrum.levels('synth');
 assert.ok(Math.abs(after.own[at]-before.own[at]+6)<1e-6);
 assert.equal(after.other[at],before.other[at]);
}));

test('spectrum: at most 30 drawings a second, and about 4 with reduced motion',withEngine(()=>{
 const drawnInOneSecond=options=>{const page=studio(options);setEqEngine(fakeEngine());page.tick(1000);const {drawn}=page.curve;setEqEngine(null);return drawn};
 const usual=drawnInOneSecond(),reduced=drawnInOneSecond({reducedMotion:true});
 assert.ok(usual>=28&&usual<=31,String(usual));
 assert.ok(reduced>=3&&reduced<=5,String(reduced));
}));
