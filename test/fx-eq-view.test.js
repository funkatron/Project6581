import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createFakeDocument,rangeInput,fire} from './fixtures/ui2-fake-dom.mjs';
import {createEqSpectrum,mountEqSection,readEq} from '../src/ui2/fx-eq-view.js';
import {createModule} from '../src/ui2/module.js';
import {FX_CHAINS,FX_EQ_SECTION} from '../src/ui2/fx-logic.js';
import {EQ_HIGH_HZ,EQ_LOW_HZ,EQ_MID_HZ,EQ_MID_Q} from '../src/fx-eq.js';
import {bandLevels} from '../src/fx-eq-fit.js';
import {BUS_OUTPUT_GAIN_DB} from '../src/fx-chains.js';
// The same copy of the module the view imports: its timing and pause state are per copy.
import {beginVisualMeasurement,endVisualMeasurement,setVisualPause} from '../src/live-output-telemetry.js?v=__BUILD_ID__';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const RANGES={EqLowFreq:EQ_LOW_HZ,EqMidFreq:EQ_MID_HZ,EqMidQ:EQ_MID_Q,EqHighFreq:EQ_HIGH_HZ};
const ADVANCED_IDS=FX_EQ_SECTION.advanced.map(item=>item.id);
const chains=FX_CHAINS.filter(chain=>chain.key!=='master');

/** A canvas whose 2D context counts the paths drawn on it, and notes the colour of each filled area and each line. */
function countingCanvases(doc){
 const make=doc.createElement,canvases=[];
 doc.createElement=tag=>{
  const node=make(tag);
  if(tag!=='canvas')return node;
  node.rect={left:0,top:0,right:330,bottom:180,width:330,height:180};
  node.paths=0;node.dots=0;node.areas=[];node.lines=[];
  const noop=()=>{};
  let dot=false;
  const context={setTransform:noop,clearRect:noop,moveTo:noop,lineTo:noop,closePath:noop,
   stroke(){if(!dot)node.lines.push(context.strokeStyle)},fill(){if(!dot)node.areas.push(context.fillStyle)},
   beginPath(){node.paths++;dot=false},arc(x,y){dot=true;node.dots++;node.lastDot={x,y}}};
  node.getContext=()=>context;
  canvases.push(node);
  return node;
 };
 return canvases;
}

/** A page with the chain's real EQ controls (read from index.html) waiting in a natives holder. */
function mounted(chain,{doc=createFakeDocument(),spectrum=null,win={innerWidth:1366,innerHeight:1024}}={}){
 const natives=doc.createElement('div'),kept=[];
 countingCanvases(doc);
 doc.body.append(natives);
 const enabled=doc.createElement('input');
 enabled.type='checkbox';enabled.id=chain.prefix+FX_EQ_SECTION.enabledId;
 natives.append(enabled);
 for(const item of [...FX_EQ_SECTION.faders,...FX_EQ_SECTION.advanced]){
  const id=chain.prefix+item.id,tag=new RegExp('<input id="'+id+'"[^>]*>').exec(html)[0];
  const attr=name=>new RegExp('\\b'+name+'="([^"]+)"').exec(tag)[1];
  const input=rangeInput(doc,{min:attr('min'),max:attr('max'),step:attr('step'),value:attr('value')});
  input.id=id;
  natives.append(input);
 }
 const module=createModule({title:'EQ',helpKey:'fx-eq',onHelp(){},doc}),top=doc.createElement('div');
 module.body.append(top);
 doc.body.append(module.element);
 const eq=mountEqSection({chain,module,top,spectrum,$:id=>doc.getElementById(id),doc,win,keep:skin=>{kept.push(skin);return skin}});
 return {doc,module,top,eq,kept,enabled};
}
const allFound=(doc,chain)=>ADVANCED_IDS.every(id=>doc.getElementById(chain.prefix+id)?.id===chain.prefix+id);

test('EQ section: ADV is a button for a dialog, before the help button in the header',()=>{
 for(const chain of chains){
  const {module,eq}=mounted(chain),kids=module.head.children;
  assert.equal(eq.button.tagName,'BUTTON');
  assert.equal(eq.button.type,'button');
  assert.equal(eq.button.getAttribute('aria-haspopup'),'dialog');
  assert.equal(eq.button.getAttribute('aria-expanded'),'false');
  assert.ok(eq.button.getAttribute('aria-label'),'it has a name of its own');
  assert.equal(kids.indexOf(eq.button),kids.findIndex(node=>node.classList.contains('ss-module__help'))-1);
 }
});

test('EQ pop-up body: the four Hz and Q faders, grouped by band, with the EQ\'s own ranges',()=>{
 for(const chain of chains){
  const {doc,eq,kept}=mounted(chain);
  assert.deepEqual(Object.keys(eq.faders),ADVANCED_IDS);
  assert.equal(kept.length,6,'page-fx.js refreshes the four faders and the two curves after a preset load');
  for(const id of ADVANCED_IDS){
   const {input}=eq.faders[id],range=RANGES[id];
   assert.equal(input.id,chain.prefix+id);
   assert.deepEqual([Number(input.min),Number(input.max),Number(input.step),Number(input.value)],[range.min,range.max,range.step,range.default],id);
   assert.equal(input.dataset.curve,'log',id+' travels on a log curve');
   assert.ok(eq.body.contains(input));
  }
  const groups=eq.body.find(node=>node.classList.contains('ss-eq-adv__bands')).children;
  assert.deepEqual(groups.map(group=>group.dataset.band),['low','mid','high']);
  assert.deepEqual(groups.map(group=>group.findAll(node=>node.type==='range').length),[1,2,1]);
  assert.ok(groups.every(group=>group.getAttribute('role')==='group'&&group.getAttribute('aria-label')));
  assert.ok(!eq.body.contains(doc.getElementById(chain.prefix+'EqLowGain')),'gain stays on the panel');
 }
});

test('EQ pop-up: the four inputs are found by id before it opens, while it is open and after it closes',()=>{
 for(const chain of chains){
  const {doc,module,eq}=mounted(chain);
  assert.equal(eq.holder.hidden,true);
  assert.ok(module.body.contains(eq.holder)&&eq.holder.contains(eq.body),'the body waits in the section');
  assert.ok(allFound(doc,chain),'before');
  fire(eq.button,'click');
  const popup=eq.popup;
  assert.equal(popup.isOpen,true);
  assert.ok(popup.arrow,'it has an arrow (Edward, 2026-12-24)');
  assert.equal(eq.button.getAttribute('aria-expanded'),'true');
  assert.ok(popup.holder.contains(eq.body)&&!eq.holder.contains(eq.body),'the body moved into the pop-up');
  assert.ok(doc.body.contains(popup.element));
  assert.ok(allFound(doc,chain),'while open');
  popup.close();
  assert.equal(eq.popup,null);
  assert.ok(eq.holder.contains(eq.body),'the body is back in the section');
  assert.equal(eq.button.getAttribute('aria-expanded'),'false');
  assert.equal(doc.activeElement,eq.button,'focus returns to ADV');
  assert.ok(allFound(doc,chain),'after');
 }
});

test('EQ pop-up: Escape closes it, ADV pressed again closes it, and it opens again with the same faders',()=>{
 const {doc,eq}=mounted(chains[0]);
 const input=eq.faders.EqMidFreq.input;
 fire(eq.button,'click');
 fire(doc,'keydown',{key:'Escape'});
 assert.equal(eq.popup,null,'Escape');
 fire(eq.button,'click');
 assert.ok(eq.popup.isOpen);
 fire(eq.button,'click');
 assert.equal(eq.popup,null,'ADV again');
 fire(eq.button,'click');
 assert.ok(eq.popup.holder.contains(input),'the same input, not a copy');
 const heard=[];
 input.addEventListener('input',()=>heard.push(input.value));
 input.value='2000';
 fire(input,'input');
 assert.deepEqual(heard,['2000'],'a listener on the input itself hears it while the pop-up is open');
});

test('EQ curves: a mini one in the section\'s top row and a large one at the top of the pop-up body, each a named image',()=>{
 for(const chain of chains){
  const {top,eq}=mounted(chain),{mini,large}=eq.curves;
  assert.ok(top.contains(mini.element),'the mini curve is in the top row');
  assert.equal(eq.body.children[0],large.element,'the large curve is first in the pop-up body');
  for(const curve of [mini,large]){
   assert.equal(curve.element.tagName,'CANVAS');
   assert.equal(curve.element.getAttribute('role'),'img');
   assert.ok(curve.element.getAttribute('aria-label').includes(chain.title),'its name says which chain');
  }
  assert.ok(mini.element.paths>0&&large.element.paths>0,'both are drawn on mount, before any key is pressed');
  assert.equal(large.element.dots,3,'one dot per band');
 }
});

test('EQ curves: a change of gain, Hz or the on switch redraws both, and the High dot follows High Hz',()=>{
 const chain=chains[0],{doc,eq,enabled}=mounted(chain),{mini,large}=eq.curves;
 const set=(id,value)=>{const input=doc.getElementById(chain.prefix+id);input.value=String(value);fire(input,'input')};
 let before=[mini.element.paths,large.element.paths];
 set('EqMidGain',-6);
 assert.ok(mini.element.paths>before[0]&&large.element.paths>before[1],'Mid gain redraws both');
 assert.equal(readEq(chain,id=>doc.getElementById(id)).midGain,-6);
 const high=large.element.lastDot;
 before=[mini.element.paths,large.element.paths];
 set('EqHighFreq',12000);
 assert.ok(mini.element.paths>before[0]&&large.element.paths>before[1],'High Hz redraws both');
 assert.ok(large.element.lastDot.x>high.x,'the High dot moved to the right');
 before=large.element.paths;
 enabled.checked=true;
 fire(enabled,'change');
 assert.ok(large.element.paths>before,'the on switch redraws');
 assert.equal(readEq(chain,id=>doc.getElementById(id)).enabled,true);
 before=large.element.paths;
 eq.curves.large.refresh();
 assert.ok(large.element.paths>before,'refresh() redraws, for a preset load that fires no event');
});

test('EQ curve: with no canvas support or no size yet, mounting and refreshing do nothing and do not throw',()=>{
 const chain=chains[0],{eq}=mounted(chain),canvas=eq.curves.large.element;
 canvas.rect={left:0,top:0,right:0,bottom:0,width:0,height:0};
 const before=canvas.paths;
 eq.curves.large.refresh();
 assert.equal(canvas.paths,before,'a hidden canvas is not drawn');
 canvas.getContext=undefined;
 canvas.rect={left:0,top:0,right:330,bottom:180,width:330,height:180};
 eq.curves.large.refresh();
});

test('EQ curves: mounted while the page is still being built outside the document (as page-fx.js does), they draw on the next refresh',()=>{
 const chain=chains[0],doc=createFakeDocument(),natives=doc.createElement('div'),page=doc.createElement('div');
 countingCanvases(doc);
 doc.body.append(natives);
 const enabled=doc.createElement('input');
 enabled.type='checkbox';enabled.id=chain.prefix+FX_EQ_SECTION.enabledId;
 natives.append(enabled);
 for(const item of [...FX_EQ_SECTION.faders,...FX_EQ_SECTION.advanced]){
  const input=rangeInput(doc,item.band?{min:30,max:16000,step:1,value:1000}:{min:-12,max:12,step:0.5,value:0});
  input.id=chain.prefix+item.id;
  natives.append(input);
 }
 const $=id=>doc.getElementById(id);
 const module=createModule({title:'EQ',doc}),top=doc.createElement('div');
 // page-fx.js moves the gain faders into the page before the page is in the document.
 page.append(module.element,top,...FX_EQ_SECTION.faders.map(item=>$(chain.prefix+item.id)));
 let eq;
 assert.doesNotThrow(()=>{eq=mountEqSection({chain,module,top,$,doc,win:{}})});
 const {mini,large}=eq.curves;
 assert.equal(Object.keys(eq.faders).length,4,'the Hz and Q faders were still found');
 assert.equal(mini.element.paths+large.element.paths,0,'nothing to draw from yet');
 doc.body.append(page);
 mini.refresh();large.refresh();
 assert.ok(mini.element.paths>0&&large.element.paths>0,'drawn once the page is in the document');
 const before=large.element.paths,gain=$(chain.prefix+'EqMidGain');
 gain.value='-6';
 fire(gain,'input');
 assert.ok(large.element.paths>before,'and from then on a change redraws');
});

// ── Spectrum overlay (E8) ──

const FFT_SIZE=8192,BINS=FFT_SIZE/2,RATE=48000,FRAME_MS=1000/30;
/** A canvas's CSS as the page gives it: the two spectra's colours. */
const SPECTRUM_CSS={'--eq-own':'own-colour','--eq-other':'other-colour'};

/**
 * A document with #workspace and the two chain Level controls, an engine whose probes read a flat
 * frame per chain (`perBin` dB in every bin), and animation frames stepped by hand.
 */
function spectrumRig({tab='fx',engineOn=true,reducedMotion=false}={}){
 const doc=createFakeDocument(),$=id=>doc.getElementById(id);
 const workspace=doc.createElement('div');
 workspace.id='workspace';workspace.dataset.tab=tab;
 doc.body.append(workspace);
 for(const id of ['fxSynthLevel','fxDrumsLevel']){
  const level=rangeInput(doc,{min:-24,max:12,step:0.5,value:0});
  level.id=id;
  doc.body.append(level);
 }
 const perBin={synth:-200,drums:-200},probes=[],waiting=[],engineListeners=[],motion={matches:reducedMotion};
 const makeEngine=()=>({sampleRate:RATE,setListen(){},createProbe(){
  const probe={sampleRate:RATE,fftSize:FFT_SIZE,bins:BINS,closed:false,reads:0,
   read(name,array){probe.reads++;array.fill(perBin[name])},close(){probe.closed=true}};
  probes.push(probe);
  return probe;
 }});
 let engine=engineOn?makeEngine():null;
 const win={innerWidth:1366,innerHeight:1024,matchMedia:()=>motion,getComputedStyle:()=>({color:'curve-colour',getPropertyValue:name=>SPECTRUM_CSS[name]??''})};
 const spectrum=createEqSpectrum({$,doc,win,raf:run=>{waiting.push(run)},engine:()=>engine,onEngine:listener=>{engineListeners.push(listener)}});
 return {doc,$,workspace,win,spectrum,probes,perBin,motion,
  /** Runs the animation frame that is waiting, at `time` ms. Returns false when none was. */
  step(time){const runs=waiting.splice(0);for(const run of runs)run(time);return runs.length>0},
  showTab(next){workspace.dataset.tab=next;spectrum.update()},
  setEngine(on){engine=on?makeEngine():null;for(const listener of engineListeners)listener(engine)},
  get open(){return probes.filter(probe=>!probe.closed)}};
}
const expectedBands=(perBin,level=0)=>bandLevels(new Float32Array(BINS).fill(perBin),RATE,FFT_SIZE).map(db=>db-BUS_OUTPUT_GAIN_DB+level);
const close=(actual,expected)=>actual.every((db,i)=>Math.abs(db-expected[i])<1e-3);

test('EQ spectrum: one probe while the FX page shows and a curve watches; leaving the page closes it, coming back makes a new one',()=>{
 const rig=spectrumRig();
 assert.equal(rig.probes.length,0,'no curve to draw for yet');
 mounted(chains[0],rig);
 mounted(chains[1],rig);
 assert.equal(rig.probes.length,1,'both chains share one probe');
 assert.equal(rig.spectrum.running,true);
 rig.showTab('synth');
 assert.equal(rig.open.length,0,'closed away from FX');
 assert.equal(rig.spectrum.running,false);
 assert.equal(rig.spectrum.bands('synth'),null);
 rig.step(0);
 assert.equal(rig.step(FRAME_MS),false,'and no animation frame is asked for');
 rig.showTab('fx');
 assert.deepEqual([rig.probes.length,rig.open.length],[2,1]);
});

test('EQ spectrum: band levels are in dB of the engine\'s full scale with the chain\'s Level added',()=>{
 const rig=spectrumRig();
 mounted(chains[0],rig);
 rig.perBin.synth=-40;rig.perBin.drums=-55;
 rig.$('fxDrumsLevel').value='-6';
 rig.step(0);
 assert.ok(close(rig.spectrum.bands('synth'),expectedBands(-40)),'synth');
 assert.ok(close(rig.spectrum.bands('drums'),expectedBands(-55,-6)),'drums, 6 dB down at its Level');
 assert.equal(rig.spectrum.bands('master'),null);
});

test('EQ spectrum: a curve is drawn over its own chain filled in its colour and the other chain as a line',()=>{
 const rig=spectrumRig(),{eq}=mounted(chains[0],rig),canvas=eq.curves.mini.element;
 canvas.areas.length=0;canvas.lines.length=0;
 rig.perBin.synth=-40;
 rig.step(0);
 assert.deepEqual(canvas.areas,['own-colour'],'its own spectrum, filled');
 assert.ok(!canvas.lines.includes('other-colour'),'the silent chain has no line');
 canvas.areas.length=0;
 rig.perBin.synth=-200;rig.perBin.drums=-40;
 rig.step(FRAME_MS);
 assert.deepEqual(canvas.areas,[],'nothing of its own to fill');
 assert.ok(canvas.lines.includes('other-colour'),'the other chain, as a line');
});

test('EQ spectrum: at most 30 drawings a second, 4 with reduced motion, and none while visuals are paused',()=>{
 const rig=spectrumRig(),{eq}=mounted(chains[0],rig),probe=rig.probes[0];
 rig.perBin.synth=-40;
 const drawn=()=>probe.reads/2;
 rig.step(0);rig.step(16.7);rig.step(33.4);rig.step(50.1);rig.step(66.8);
 assert.equal(drawn(),3,'every other frame of a 60 Hz screen');
 rig.motion.matches=true;
 rig.step(200);rig.step(316.8);rig.step(400);rig.step(500);rig.step(566.8);
 assert.equal(drawn(),5,'reduced motion: one every 250 ms');
 rig.motion.matches=false;
 setVisualPause(true);
 try{
  const before=drawn(),paths=eq.curves.mini.element.paths;
  rig.step(2000);rig.step(2100);
  assert.equal(drawn(),before);
  assert.equal(eq.curves.mini.element.paths,paths);
 }finally{setVisualPause(false)}
 rig.step(2200);
 assert.equal(drawn(),6,'it carries on when the pause ends');
});

test('EQ spectrum: its work is timed as eqView, and the count stops rising away from the FX page',()=>{
 const rig=spectrumRig();
 mounted(chains[0],rig);
 const stats=beginVisualMeasurement();
 try{
  rig.step(0);rig.step(100);
  assert.equal(stats.eqView.calls,2);
  rig.showTab('synth');
  rig.step(200);rig.step(300);
  assert.equal(stats.eqView.calls,2);
 }finally{endVisualMeasurement()}
});

test('EQ spectrum: silence is drawn once, to clear the last sound, and then left alone',()=>{
 const rig=spectrumRig(),{eq}=mounted(chains[0],rig),canvas=eq.curves.mini.element;
 rig.perBin.synth=-40;
 rig.step(0);
 rig.perBin.synth=-200;
 let paths=canvas.paths;
 rig.step(100);
 assert.ok(canvas.paths>paths,'the curve is redrawn without the spectrum');
 paths=canvas.paths;
 rig.step(200);rig.step(300);
 assert.equal(canvas.paths,paths,'no redraw while nothing sounds');
 rig.perBin.drums=-40;
 rig.step(400);
 assert.ok(canvas.paths>paths,'sound on either chain draws again');
});

test('EQ spectrum: no engine, no probe; it starts when the engine does, and a new engine gets a new probe',()=>{
 const rig=spectrumRig({engineOn:false}),{eq}=mounted(chains[0],rig),canvas=eq.curves.mini.element;
 assert.equal(rig.probes.length,0);
 assert.equal(rig.step(0),false,'nothing runs before audio starts');
 assert.ok(canvas.paths>0,'the curve itself is drawn all the same');
 rig.setEngine(true);
 assert.equal(rig.open.length,1);
 rig.perBin.synth=-40;
 rig.step(0);
 assert.ok(rig.spectrum.bands('synth'));
 const paths=canvas.paths;
 rig.setEngine(false);
 assert.equal(rig.open.length,0,'the old engine\'s probe is closed');
 assert.equal(rig.spectrum.bands('synth'),null);
 assert.ok(canvas.paths>paths,'and the curve is redrawn without a spectrum');
 rig.setEngine(true);
 rig.setEngine(true);
 assert.deepEqual([rig.probes.length,rig.open.length],[3,1],'each engine has its own probe');
});

test('EQ spectrum: an engine that cannot make a probe leaves the curves as they are',()=>{
 const doc=createFakeDocument(),workspace=doc.createElement('div');
 workspace.id='workspace';workspace.dataset.tab='fx';
 doc.body.append(workspace);
 const waiting=[];
 const spectrum=createEqSpectrum({$:id=>doc.getElementById(id),doc,win:{},raf:run=>waiting.push(run),
  engine:()=>({createProbe(){throw new Error('EQ probe is unavailable')}}),onEngine(){}});
 assert.doesNotThrow(()=>mounted(chains[0],{doc,spectrum}));
 assert.equal(spectrum.running,false);
 assert.equal(waiting.length,0);
});

test('EQ spectrum: a hidden document stops it, and showing the document again starts it',()=>{
 const rig=spectrumRig();
 mounted(chains[0],rig);
 rig.doc.hidden=true;
 fire(rig.doc,'visibilitychange');
 assert.equal(rig.open.length,0);
 rig.doc.hidden=false;
 fire(rig.doc,'visibilitychange');
 assert.equal(rig.open.length,1);
});

test('EQ spectrum: an open ADV pop-up keeps it running away from the FX page, until the pop-up closes',()=>{
 const rig=spectrumRig(),{eq}=mounted(chains[0],rig);
 fire(eq.button,'click');
 rig.showTab('synth');
 assert.equal(rig.open.length,1,'the pop-up\'s large curve still has its spectrum');
 eq.popup.close();
 assert.equal(rig.open.length,0);
 rig.showTab('fx');
 fire(eq.button,'click');
 eq.popup.close();
 assert.equal(rig.open.length,1,'closing the pop-up on the FX page leaves the mini curves running');
});

test('EQ section: without a spectrum the curves are drawn alone, as before',()=>{
 const {eq}=mounted(chains[0]);
 assert.deepEqual(eq.curves.large.element.areas,[]);
 assert.ok(eq.curves.large.element.paths>0);
});
