// The EQ section's own parts on the FX page (agents/fx-eq-plan.md, E6 to E8): the ADV button in
// the section's header, the pop-up it opens with the bands' Hz and Q faders, and the EQ's curve,
// small in the section and large in the pop-up, drawn over the spectrum of both chains. The three
// gain faders stay on the panel; page-fx.js mounts those.
//
// The app reads every native input by id from the document, so the four ranges never leave the
// page: the pop-up's body is built once and waits in a hidden holder inside the section. Opening
// moves the body into the pop-up, and closing moves it back.
import {MASTER_FX_RANGE_FORMATS} from '../master-fx-format.js?v=__BUILD_ID__';
import {EQ_GAIN_DB,EQ_HIGH_HZ,EQ_LOW_HZ,EQ_MID_HZ,EQ_MID_Q} from '../fx-eq.js?v=__BUILD_ID__';
import {CURVE_MAX_HZ,CURVE_MIN_HZ,eqResponseDb,logFrequencies,xAtHz,yAtDb} from '../fx-eq-curve.js?v=__BUILD_ID__';
import {FIT_BANDS_HZ,FIT_BAND_EDGE,bandLevels} from '../fx-eq-fit.js?v=__BUILD_ID__';
import {eqEngine,onEqEngine} from '../fx-eq-engine.js?v=__BUILD_ID__';
import {BUS_OUTPUT_GAIN_DB} from '../fx-chains.js?v=__BUILD_ID__';
import {timeVisualWork,visualPaused} from '../live-output-telemetry.js?v=__BUILD_ID__';
import {mountFader} from './fader.js?v=__BUILD_ID__';
import {openPopup} from './popup.js?v=__BUILD_ID__';
import {FX_CHAINS,FX_EQ_SECTION,compactValue} from './fx-logic.js?v=__BUILD_ID__';

/** Every string a person reads or hears from this file. */
const TEXT=Object.freeze({
 advanced:'Adv',
 buttonName:chain=>chain+' EQ advanced: frequency and Q',
 title:chain=>chain+' EQ · Advanced',
 closeName:chain=>'Close '+chain+' EQ advanced',
 bands:Object.freeze({low:'Low',mid:'Mid',high:'High'}),
 curveName:chain=>chain+' EQ curve',
 curveOff:chain=>chain+' EQ curve, EQ off'
});
/** What a double-tap on each fader returns it to. */
const DEFAULTS=Object.freeze({EqLowFreq:EQ_LOW_HZ.default,EqMidFreq:EQ_MID_HZ.default,EqMidQ:EQ_MID_Q.default,EqHighFreq:EQ_HIGH_HZ.default});

/** The eq object's fields and the controls they are read from. */
const EQ_FIELDS=Object.freeze({lowGain:'EqLowGain',lowFreq:'EqLowFreq',midGain:'EqMidGain',midFreq:'EqMidFreq',midQ:'EqMidQ',highGain:'EqHighGain',highFreq:'EqHighFreq'});
const EQ_ENABLED_ID='EqEnabled';
/** The curve shows 3 dB more than the gain range, above and below. */
const CURVE_RANGE_DB=EQ_GAIN_DB.max+3;
const CURVE_POINTS=128;
/** A curve shorter than this, in CSS px, is drawn as the mini curve: thinner line, smaller dots. */
const MINI_MAX_HEIGHT=60;
/** Used until the engine's sample rate is passed in. */
const FALLBACK_SAMPLE_RATE=48000;
/** Grid lines: the decades, and half the gain range each way. */
const GRID_HZ=Object.freeze([100,1000,10000]),GRID_DB=Object.freeze([-EQ_GAIN_DB.max/2,EQ_GAIN_DB.max/2]);

/**
 * The spectrum overlay (E8). Its own scale, in dB of the engine's full scale: the top of the canvas
 * and the bottom. One held note of the Init patch reads about -45 dB in its loudest band and the
 * factory kit about the same, so they land near the middle. Louder than the top is drawn at the top.
 */
const SPECTRUM_TOP_DB=-12,SPECTRUM_FLOOR_DB=-72;
/** At most 30 drawings a second; 4 a second with reduced motion. */
const SPECTRUM_FRAME_MS=1000/30,SPECTRUM_REDUCED_MS=250;
/** A frame this much early still counts: a 60 Hz screen's frames are not exactly 16.7 ms apart. */
const SPECTRUM_FRAME_SLACK_MS=4;
/** This chain's spectrum is filled at this opacity; the other chain's is a line at this one. */
const SPECTRUM_FILL_ALPHA=0.7,SPECTRUM_OTHER_ALPHA=0.6;
/** The chains that have an EQ: the probe reads each by its key, and page-fx.js names each one's Level control so. */
const EQ_CHAINS=Object.freeze(FX_CHAINS.filter(chain=>chain.effects.includes(FX_EQ_SECTION.key)));
const levelId=chain=>'fx'+chain.title+'Level';
const REDUCED_MOTION='(prefers-reduced-motion: reduce)';
const WORKSPACE_ID='workspace',FX_TAB='fx';

/** Band levels with something above the spectrum's floor. */
const audible=bands=>Boolean(bands)&&bands.some(db=>db>SPECTRUM_FLOOR_DB);

function el(doc,tag,className,text=''){
 const node=doc.createElement(tag);
 node.className=className;
 if(text)node.textContent=text;
 return node;
}

/**
 * The chain's EQ as the controls have it now: {enabled, lowGain, …, highFreq}. Null while a control
 * is not in the document, as while page-fx.js is still building the page.
 */
export function readEq(chain,$){
 const eq={enabled:$(chain.prefix+EQ_ENABLED_ID)?.checked===true};
 for(const [field,id] of Object.entries(EQ_FIELDS)){
  const input=$(chain.prefix+id);
  if(!input)return null;
  eq[field]=Number(input.value);
 }
 return eq;
}

/**
 * The spectrum of both chains for the EQ's curves (agents/fx-eq-plan.md, E8): reads the engine's EQ
 * probe and hands each curve 28 band levels per chain, in dB of the engine's full scale with the
 * chain's Level added, so the two compare as they are heard.
 *
 * It runs only while there is something to see and an engine to read: the FX page is showing
 * (#workspace has data-tab="fx") or a pop-up holds it, the document is not hidden, and the engine's
 * hand-over is set (fx-eq-engine.js). While it runs it has one probe; when it stops it closes the
 * probe and the curves lose their spectrum. Visual pause (Diagnostics) skips the frames.
 *
 * @param {object} options $ (id → element), and for tests: raf, engine, onEngine
 * @returns {{watch(draw), bands(chain), hold(token), release(token), update(), readonly running}}
 */
export function createEqSpectrum({$,doc=globalThis.document,win=globalThis.window,
 raf=win?.requestAnimationFrame?.bind(win)??null,engine=eqEngine,onEngine=onEqEngine}={}){
 const draws=new Set(),holds=new Set();
 let probe=null,frame=null,levels=null,scheduled=false,last=-Infinity,drewSound=false;
 const reduced=typeof win?.matchMedia==='function'?win.matchMedia(REDUCED_MOTION):null;
 const showing=()=>$(WORKSPACE_ID)?.dataset?.tab===FX_TAB||holds.size>0;
 const wanted=()=>Boolean(raf)&&draws.size>0&&showing()&&doc?.hidden!==true&&Boolean(engine());
 const redraw=()=>{for(const draw of draws)draw()};
 function read(){
  const next={};
  let sound=false;
  for(const chain of EQ_CHAINS){
   probe.read(chain.key,frame);
   const offset=(Number($(levelId(chain))?.value)||0)-BUS_OUTPUT_GAIN_DB;
   next[chain.key]=bandLevels(frame,probe.sampleRate,probe.fftSize).map(db=>db+offset);
   sound||=audible(next[chain.key]);
  }
  levels=next;
  // Silence is drawn once, to clear the last sound, and then left alone.
  if(sound||drewSound)redraw();
  drewSound=sound;
 }
 function tick(time){
  scheduled=false;
  if(!probe)return;
  schedule();
  if(visualPaused())return;
  const every=reduced?.matches?SPECTRUM_REDUCED_MS:SPECTRUM_FRAME_MS;
  if(time-last<every-SPECTRUM_FRAME_SLACK_MS)return;
  last=time;
  timeVisualWork('eqView',read);
 }
 function schedule(){
  if(scheduled)return;
  scheduled=true;
  raf(tick);
 }
 function start(){
  // The engine throws when it is closing: there is nothing to draw then.
  try{probe=engine().createProbe()}catch{probe=null}
  if(!probe)return;
  frame=new Float32Array(probe.bins);
  last=-Infinity;
  schedule();
 }
 function stop(){
  try{probe.close()}catch{}
  probe=null;frame=null;levels=null;drewSound=false;
  redraw();
 }
 let probeEngine=null;
 function update(){
  const current=wanted()?engine():null;
  if(probe&&current!==probeEngine)stop();
  probeEngine=current;
  if(current&&!probe)start();
 }
 onEngine(update);
 doc?.addEventListener?.('visibilitychange',update);
 const workspace=$(WORKSPACE_ID);
 if(workspace&&typeof win?.MutationObserver==='function')new win.MutationObserver(update).observe(workspace,{attributes:true,attributeFilter:['data-tab']});
 return {
  /** `draw` is called for every new set of band levels. Returns a function that stops it. */
  watch(draw){draws.add(draw);update();return ()=>{draws.delete(draw);update()}},
  /** The chain's 28 band levels in dB, or null while there is nothing to draw. */
  bands:chain=>levels?.[chain]??null,
  /** Keeps the spectrum running away from the FX page, as for an open pop-up, until release(token). */
  hold(token){holds.add(token);update()},
  release(token){holds.delete(token);update()},
  update,
  get running(){return Boolean(probe)}
 };
}

/** Where a level in dB of full scale is on the spectrum's own scale, `height` tall. */
function yAtLevel(db,height){
 const level=Math.max(SPECTRUM_FLOOR_DB,Math.min(SPECTRUM_TOP_DB,db));
 return height*(SPECTRUM_TOP_DB-level)/(SPECTRUM_TOP_DB-SPECTRUM_FLOOR_DB);
}
/** The outline of 28 band levels from the first band's lower edge to the last band's upper edge. */
function traceBands(context,bands,width,height){
 const first=Math.max(CURVE_MIN_HZ,FIT_BANDS_HZ[0]/FIT_BAND_EDGE),last=Math.min(CURVE_MAX_HZ,FIT_BANDS_HZ.at(-1)*FIT_BAND_EDGE);
 context.beginPath();
 context.moveTo(xAtHz(first,width),yAtLevel(bands[0],height));
 bands.forEach((db,i)=>context.lineTo(xAtHz(FIT_BANDS_HZ[i],width),yAtLevel(db,height)));
 context.lineTo(xAtHz(last,width),yAtLevel(bands.at(-1),height));
 return [xAtHz(first,width),xAtHz(last,width)];
}
/** The other chain's spectrum as a dimmed line, then this chain's filled in its colour over it. */
function drawSpectrum(context,{own,other},width,height,colours){
 context.lineJoin='round';
 if(audible(other)){
  traceBands(context,other,width,height);
  context.globalAlpha=SPECTRUM_OTHER_ALPHA;
  context.strokeStyle=colours.other;
  context.lineWidth=height<MINI_MAX_HEIGHT?1:1.5;
  context.stroke();
 }
 if(audible(own)){
  const [left,right]=traceBands(context,own,width,height);
  context.lineTo(right,height);
  context.lineTo(left,height);
  context.closePath();
  context.globalAlpha=SPECTRUM_FILL_ALPHA;
  context.fillStyle=colours.own;
  context.fill();
 }
 context.globalAlpha=1;
}

/**
 * Draws one chain's EQ curve on a canvas: a log axis from 20 Hz to 20 kHz, the curve, and one dot
 * per band at the band's Hz. With a `spectrum`, the curve is drawn over this chain's output
 * spectrum, filled, and the other chain's as a dimmed line. Display only: nothing on it can be
 * pressed or dragged.
 *
 * It redraws when one of the chain's eight EQ controls changes, when the canvas changes size, on
 * refresh() (page-fx.js calls that after a preset load), and for each new spectrum. Colours come
 * from the canvas's CSS: `color` for the curve, --eq-dot for the dots, --eq-grid for the grid,
 * --eq-own and --eq-other for the two spectra.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {object} options chain, $, sampleRate (a number, or a function that returns one),
 *   spectrum (createEqSpectrum()'s result, or null for a curve alone)
 * @returns {{element, refresh()}}
 */
export function mountEqCurve(canvas,{chain,$,sampleRate=FALLBACK_SAMPLE_RATE,spectrum=null,doc=globalThis.document,win=globalThis.window}){
 canvas.setAttribute('role','img');
 const otherChain=EQ_CHAINS.find(other=>other.key!==chain.key)?.key;
 const frequencies=logFrequencies(CURVE_POINTS);
 const rate=()=>(typeof sampleRate==='function'?sampleRate():sampleRate)||FALLBACK_SAMPLE_RATE;
 const style=()=>win?.getComputedStyle?.(canvas)??null;
 function draw(){
  const eq=readEq(chain,$);
  if(!eq)return;
  // Written only when it changes: with a spectrum this runs 30 times a second.
  const name=(eq.enabled?TEXT.curveName:TEXT.curveOff)(chain.title);
  if(canvas.getAttribute('aria-label')!==name)canvas.setAttribute('aria-label',name);
  const box=canvas.getBoundingClientRect?.(),width=box?.width??0,height=box?.height??0;
  const context=canvas.getContext?.('2d');
  if(!context||!width||!height)return;
  const ratio=win?.devicePixelRatio||1,css=style();
  const pixelWidth=Math.round(width*ratio),pixelHeight=Math.round(height*ratio);
  if(canvas.width!==pixelWidth)canvas.width=pixelWidth;
  if(canvas.height!==pixelHeight)canvas.height=pixelHeight;
  context.setTransform(ratio,0,0,ratio,0,0);
  context.clearRect(0,0,width,height);
  const y=db=>yAtDb(db,height,CURVE_RANGE_DB);
  context.lineWidth=1;
  context.strokeStyle=css?.getPropertyValue('--eq-grid').trim()||'#57504a';
  context.globalAlpha=0.5;
  context.beginPath();
  for(const hz of GRID_HZ){const x=Math.round(xAtHz(hz,width))+0.5;context.moveTo(x,0);context.lineTo(x,height)}
  // The mini curve is too short for the gain lines: it keeps the decades and the 0 dB line.
  if(height>=MINI_MAX_HEIGHT)for(const db of GRID_DB){const at=Math.round(y(db))+0.5;context.moveTo(0,at);context.lineTo(width,at)}
  context.stroke();
  context.globalAlpha=1;
  context.beginPath();
  context.moveTo(0,Math.round(y(0))+0.5);context.lineTo(width,Math.round(y(0))+0.5);
  context.stroke();
  const bands={own:spectrum?.bands(chain.key)??null,other:spectrum?.bands(otherChain)??null};
  if(bands.own||bands.other)drawSpectrum(context,bands,width,height,{
   own:css?.getPropertyValue('--eq-own').trim()||'#8a8178',other:css?.getPropertyValue('--eq-other').trim()||'#8a8178'});
  // A switched-off EQ changes nothing, so its curve is drawn faint.
  context.globalAlpha=eq.enabled?1:0.45;
  const response=eqResponseDb(eq,frequencies,rate());
  context.strokeStyle=css?.color||'#f3ebe2';
  context.lineWidth=height<MINI_MAX_HEIGHT?1.5:2;
  context.lineJoin='round';
  context.beginPath();
  frequencies.forEach((hz,i)=>{const x=xAtHz(hz,width),at=y(response[i]);if(i)context.lineTo(x,at);else context.moveTo(x,at)});
  context.stroke();
  context.fillStyle=css?.getPropertyValue('--eq-dot').trim()||context.strokeStyle;
  const radius=height<MINI_MAX_HEIGHT?2.5:4;
  for(const hz of [eq.lowFreq,eq.midFreq,eq.highFreq]){
   const [db]=eqResponseDb(eq,[hz],rate());
   context.beginPath();
   context.arc(xAtHz(hz,width),y(db),radius,0,2*Math.PI);
   context.fill();
   context.stroke();
  }
  context.globalAlpha=1;
 }
 // The controls are looked up when the first drawing succeeds: before that the page may not be
 // in the document yet.
 let listening=false;
 function listen(){
  if(listening||!readEq(chain,$))return;
  listening=true;
  for(const id of [EQ_ENABLED_ID,...Object.values(EQ_FIELDS)]){
   const input=$(chain.prefix+id);
   input?.addEventListener('input',draw);
   input?.addEventListener('change',draw);
  }
 }
 const refresh=()=>{listen();draw()};
 if(typeof win?.ResizeObserver==='function')new win.ResizeObserver(refresh).observe(canvas);
 refresh();
 spectrum?.watch(draw);
 return {element:canvas,refresh};
}

/**
 * Adds ADV to an EQ section's header and builds its curves and its pop-up.
 *
 * @param {object} options
 *   chain   the chain from FX_CHAINS (title, prefix, tint)
 *   module  the section's createModule() result; the button goes in `head`, the holder in `body`
 *   top     the section's top row: the mini curve goes there. Without it there is no mini curve
 *   sampleRate  for the curves; see mountEqCurve()
 *   spectrum    createEqSpectrum()'s result, shared by both chains' sections; null for curves alone
 *   $       id → element
 *   keep    (skin) → skin: page-fx.js refreshes every kept skin after a preset load
 * @returns {{button, holder, body, faders, curves: {mini, large}, readonly popup}} `popup` is null while closed
 */
export function mountEqSection({chain,module,$,top=null,sampleRate=FALLBACK_SAMPLE_RATE,spectrum=null,doc=globalThis.document,win=globalThis.window,keep=skin=>skin}){
 const button=el(doc,'button','ss-module__act ss-eq-adv-btn',TEXT.advanced);
 button.type='button';
 button.setAttribute('aria-haspopup','dialog');
 button.setAttribute('aria-expanded','false');
 button.setAttribute('aria-label',TEXT.buttonName(chain.title));
 const help=[...module.head.children].find(node=>node.classList.contains('ss-module__help'));
 if(help)module.head.insertBefore(button,help);else module.head.append(button);

 const body=el(doc,'div','ss-eq-adv');
 // The controls sit on their chain's colour, as the drum pop-ups' do on their SID's.
 body.style.setProperty('--eq-tint','var(--drum-'+chain.tint+')');
 const bands=el(doc,'div','ss-eq-adv__bands');
 const faders={};
 for(const band of Object.keys(TEXT.bands)){
  const items=FX_EQ_SECTION.advanced.filter(item=>item.band===band);
  const group=el(doc,'div','ss-eq-adv__band');
  group.dataset.band=band;
  group.setAttribute('role','group');
  group.setAttribute('aria-label',TEXT.bands[band]);
  const row=el(doc,'div','ss-eq-adv__faders');
  group.append(el(doc,'span','ss-eq-adv__name',TEXT.bands[band]),row);
  for(const item of items){
   const range=$(chain.prefix+item.id);
   if(!range)continue;
   const text=MASTER_FX_RANGE_FORMATS['fx'+item.id];
   row.append(range);
   faders[item.id]=keep(mountFader(range,{label:item.label,color:chain.tint,curve:item.curve,defaultValue:DEFAULTS[item.id]??null,
    format:value=>compactValue(text(value)),spoken:text,doc}));
  }
  bands.append(group);
 }
 const large=el(doc,'canvas','ss-eq__curve ss-eq__curve--large');
 body.append(large,bands);
 const mini=top?el(doc,'canvas','ss-eq__curve ss-eq__curve--mini'):null;
 if(mini)top.append(mini);
 const holder=el(doc,'div','ss-eq-adv-holder');
 holder.hidden=true;
 holder.append(body);
 module.body.append(holder);
 // Only now are the four ranges back in the document, where a curve reads them.
 const otherTint=EQ_CHAINS.find(other=>other.key!==chain.key)?.tint;
 const curve=canvas=>{
  // The other chain's colour, for its spectrum behind this one's (pages.css makes --eq-other of it).
  if(otherTint)canvas.style.setProperty('--eq-other-tint','var(--drum-'+otherTint+')');
  return keep(mountEqCurve(canvas,{chain,$,sampleRate,spectrum,doc,win}));
 };
 const curves={mini:mini?curve(mini):null,large:curve(large)};

 let popup=null;
 button.addEventListener('click',()=>{
  if(popup){popup.close();return}
  popup=openPopup({anchor:button,title:TEXT.title(chain.title),closeName:TEXT.closeName(chain.title),body,arrow:true,doc,win,
   onClose:()=>{popup=null;holder.append(body);spectrum?.release(body)}});
  // The pop-up's large curve keeps its spectrum whatever is behind the pop-up.
  spectrum?.hold(body);
 });
 return {button,holder,body,faders,curves,get popup(){return popup}};
}
