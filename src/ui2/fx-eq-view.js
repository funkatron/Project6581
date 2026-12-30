// The EQ section's own parts on the FX page (agents/fx-eq-plan.md, E6 to E10): the ADV button in
// the section's header, the pop-up it opens with the bands' Gain, Hz and Q faders, the EQ's curve, small
// in the section and large in the pop-up, over the spectrum of both chains, and band Listen: the
// band names are buttons to press and hold. The dots of the large curve can be dragged: sideways for
// Hz, up and down for Gain (Edward, 2026-12-25). The three gain faders are on the panel, where
// page-fx.js mounts them, and the pop-up has a second set (Edward, 2026-12-25). The pop-up's second tab is Fit: it listens to both chains and suggests settings
// for this chain's EQ. Nothing changes until APPLY.
//
// The app reads every native input by id from the document, so the six Hz and Q ranges never leave the
// page: the pop-up's body is built once and waits in a hidden holder inside the section. Opening
// moves the body into the pop-up, and closing moves it back.
import {MASTER_FX_RANGE_FORMATS} from '../master-fx-format.js?v=__BUILD_ID__';
import {EQ_GAIN_DB,EQ_HIGH_HZ,EQ_LOW_HZ,EQ_MID_HZ,EQ_MID_Q,EQ_SHELF_Q} from '../fx-eq.js?v=__BUILD_ID__';
import {dbAtY,eqResponseDb,hzAtX,logFrequencies,xAtHz,yAtDb} from '../fx-eq-curve.js?v=__BUILD_ID__';
import {FIT_BANDS_HZ,createFitCapture,fitSuggestion} from '../fx-eq-fit.js?v=__BUILD_ID__';
import {eqEngine,onEqEngine} from '../fx-eq-engine.js?v=__BUILD_ID__';
import {setControlChecked,setControlValue} from '../ui-control.js?v=__BUILD_ID__';
import {mountFader} from './fader.js?v=__BUILD_ID__';
import {openPopup} from './popup.js?v=__BUILD_ID__';
import {FX_CHAINS,compactValue,fxSectionFor} from './fx-logic.js?v=__BUILD_ID__';
import {fxCopyId} from '../fx-chains-dom.js?v=__BUILD_ID__';
import {onThemeChange} from '../ui-theme.js?v=__BUILD_ID__';

/** Every string a person reads or hears from this file. `eq` is an EQ's name with its chain: "Synth EQ", "Drums EQ 2". */
const TEXT=Object.freeze({
 advanced:'Adv',
 // Holds the button's own text, so that voice control finds it by what is on the screen.
 buttonName:eq=>eq+' Adv, advanced: gain, frequency and Q',
 gain:'Gain',
 title:eq=>eq+' · Advanced',
 closeName:eq=>'Close '+eq+' advanced',
 bands:Object.freeze({low:'Low',mid:'Mid',high:'High'}),
 listenName:(band,eq)=>band+' band, '+eq+': hold to listen',
 curveName:eq=>eq+' curve',
 curveOff:eq=>eq+' curve, EQ off',
 tabs:Object.freeze({bands:'BANDS',fit:'FIT'}),
 helpNames:Object.freeze({bands:'Help: EQ',fit:'Help: EQ Fit'}),
 fit:Object.freeze({
  to:other=>'Fit to '+other,
  again:'Listen again (4 s)',
  apply:'Apply',
  cancel:'Cancel',
  undo:'Undo',
  listening:'Listening for 4 seconds. Keep both playing.',
  quiet:'Not enough of both to compare. Play the synth and the drums together, then press Listen again.',
  'no-clash':'Nothing to change: the two are not in each other’s way.',
  found:'Suggested, shown as the dashed line:',
  applied:'Applied. Undo puts the EQ back as it was.',
  undone:'The EQ is back as it was.',
  cancelled:'Suggestion dropped.',
  /** One line of a suggestion, such as "Mid: -4 dB at 2.5 kHz". */
  reason:(band,db,hz)=>band+': '+db+' at '+hz
 })
});
/** What a double-tap on each fader returns it to. */
const DEFAULTS=Object.freeze({EqLowFreq:EQ_LOW_HZ.default,EqLowQ:EQ_SHELF_Q.default,EqMidFreq:EQ_MID_HZ.default,EqMidQ:EQ_MID_Q.default,EqHighFreq:EQ_HIGH_HZ.default,EqHighQ:EQ_SHELF_Q.default});

/** The help entry each tab of the pop-up opens. */
const TAB_HELP=Object.freeze({bands:'fx-eq',fit:'fx-eq-fit'});

/** The eq object's fields and the controls they are read from. */
const EQ_FIELDS=Object.freeze({lowGain:'EqLowGain',lowFreq:'EqLowFreq',lowQ:'EqLowQ',midGain:'EqMidGain',midFreq:'EqMidFreq',midQ:'EqMidQ',highGain:'EqHighGain',highFreq:'EqHighFreq',highQ:'EqHighQ'});
const EQ_ENABLED_ID='EqEnabled';
/** The fields Fit may set in each band. */
const BAND_FIELDS=Object.freeze({low:['lowGain','lowFreq','lowQ'],mid:['midGain','midFreq','midQ'],high:['highGain','highFreq','highQ']});
/** Each band's Hz range, for a dragged dot. */
const HZ_RANGE=Object.freeze({low:EQ_LOW_HZ,mid:EQ_MID_HZ,high:EQ_HIGH_HZ});
/** How near a press must be to a dot of the large curve to take hold of it, in CSS px. */
const DOT_REACH=28;
/** The chain Level controls: Fit compares the chains as they are heard. */
const LEVEL_ID=Object.freeze({synth:'fxSynthLevel',drums:'fxDrumsLevel'});
/** Fit's suggested curve: dashes and gaps, in CSS px. */
const SUGGEST_DASH=Object.freeze([6,4]);
/** The curve shows 3 dB more than the gain range, above and below. */
const CURVE_RANGE_DB=EQ_GAIN_DB.max+3;
const CURVE_POINTS=128;
/** A curve shorter than this, in CSS px, is drawn as the mini curve: thinner line, smaller dots. */
const MINI_MAX_HEIGHT=60;
/**
 * The spectrum has a scale of its own, in dB of the engine's full scale, over the curve's whole
 * height. After the level retune the factory patches and kits peak near -45 dB in their loudest band:
 * the top leaves room for louder ones.
 */
const SPECTRUM_TOP_DB=-30,SPECTRUM_BOTTOM_DB=-90;
/** This chain's fill is see-through, so the grid and the other chain's line show through it. The line is dimmed: it is the background. */
const SPECTRUM_OWN_ALPHA=0.6,SPECTRUM_OTHER_ALPHA=0.7;
/** How far under the bottom edge a silent band is put, in CSS px, so its line does not show there. */
const SPECTRUM_BELOW_EDGE=3;
/** Used until the engine's sample rate is known. */
const FALLBACK_SAMPLE_RATE=48000;
/** Grid lines: the decades, and half the gain range each way. */
const GRID_HZ=Object.freeze([100,1000,10000]),GRID_DB=Object.freeze([-EQ_GAIN_DB.max/2,EQ_GAIN_DB.max/2]);

function el(doc,tag,className,text=''){
 const node=doc.createElement(tag);
 node.className=className;
 if(text)node.textContent=text;
 return node;
}

/** "Synth EQ", "Synth EQ 2". */
const eqTitle=(chain,name)=>chain.title+' '+fxSectionFor(name).title;
/** The document id of an EQ control: of the chain's EQ, or of its second one ('eq2'). */
const eqId=(chain,name,id)=>chain.prefix+fxCopyId(id,name);

/**
 * A chain's EQ, `name` being 'eq' or 'eq2', as the controls have it now: {enabled, lowGain, …, highFreq}. Null
 * while a control is not in the document, as while page-fx.js is still building the page.
 */
export function readEq(chain,$,name='eq'){
 const eq={enabled:$(eqId(chain,name,EQ_ENABLED_ID))?.checked===true};
 for(const [field,id] of Object.entries(EQ_FIELDS)){
  const input=$(eqId(chain,name,id));
  if(!input)return null;
  eq[field]=Number(input.value);
 }
 return eq;
}

/**
 * Draws one chain's EQ curve on a canvas: a log axis from 20 Hz to 20 kHz, the curve, and one dot
 * per band at the band's Hz: on the curve in the mini one, and at the band's own Gain in the large
 * one, where mountEqDots() makes them handles. Behind it, while there is one, the spectrum: this chain's filled, the
 * other chain's as a line.
 *
 * It redraws when one of the chain's EQ controls changes, when the canvas changes size, and
 * on refresh() (page-fx.js calls that after a preset load). An edit keeps the size and colours of the
 * last refresh and is drawn on the next animation frame, once for however many edits came before it:
 * measuring the canvas on every edit made a drag slow. paint() draws again with the size,
 * colours and curve of the last refresh, for the spectrum's loop: it reads no layout and no style.
 * Colours come from the canvas's CSS: `color` for the curve, --eq-dot for the dots, --eq-grid for
 * the grid, --eq-own and --eq-other for the spectra, --eq-suggest for Fit's suggestion.
 *
 * suggest(eq) draws that EQ's curve dashed over the chain's own, until suggest(null) (E10).
 *
 * @param {HTMLCanvasElement} canvas
 * @param {object} options chain, name ('eq' or 'eq2'), $, spectrum (createEqSpectrum()'s result, or null for no spectrum)
 * @returns {{element, refresh(), paint(), suggest(eq)}}
 */
export function mountEqCurve(canvas,{chain,name='eq',$,spectrum=null,win=globalThis.window}){
 canvas.setAttribute('role','img');
 const frequencies=logFrequencies(CURVE_POINTS);
 /** What paint() needs, from the last refresh: size, colours, EQ. Null until the curve can be drawn. */
 let drawing=null;
 let response={rate:0,curve:[],dots:[]};
 /** Fit's suggestion, {eq, rate, curve}, or null. */
 let overlay=null;
 function respond(rate){
  const {eq}=drawing;
  response={rate,curve:eqResponseDb(eq,frequencies,rate),dots:drawing.mini?eqResponseDb(eq,drawing.dotsHz,rate):[eq.lowGain,eq.midGain,eq.highGain]};
 }
 const nameOf=eq=>(eq.enabled?TEXT.curveName:TEXT.curveOff)(eqTitle(chain,name));
 const dotsHzOf=eq=>[eq.lowFreq,eq.midFreq,eq.highFreq];
 function draw(){
  drawing=null;
  const eq=readEq(chain,$,name);
  if(!eq)return;
  canvas.setAttribute('aria-label',nameOf(eq));
  const box=canvas.getBoundingClientRect?.(),width=box?.width??0,height=box?.height??0;
  const context=canvas.getContext?.('2d');
  if(!context||!width||!height)return;
  const ratio=win?.devicePixelRatio||1,css=win?.getComputedStyle?.(canvas)??null;
  const colour=(property,fallback)=>css?.getPropertyValue(property).trim()||fallback;
  const pixelWidth=Math.round(width*ratio),pixelHeight=Math.round(height*ratio);
  if(canvas.width!==pixelWidth)canvas.width=pixelWidth;
  if(canvas.height!==pixelHeight)canvas.height=pixelHeight;
  const line=css?.color||'#f3ebe2';
  drawing={context,width,height,ratio,eq,dotsHz:dotsHzOf(eq),mini:height<MINI_MAX_HEIGHT,
   colours:{line,grid:colour('--eq-grid','#57504a'),dot:colour('--eq-dot',line),own:colour('--eq-own',line),other:colour('--eq-other',line),
    suggest:colour('--eq-suggest','#ff4b2b')}};
  response.rate=0;
  paint();
 }
 function paintGrid(){
  const {context,width,height,colours,mini}=drawing;
  const y=db=>Math.round(yAtDb(db,height,CURVE_RANGE_DB))+0.5;
  context.lineWidth=1;
  context.strokeStyle=colours.grid;
  context.globalAlpha=0.5;
  context.beginPath();
  for(const hz of GRID_HZ){const x=Math.round(xAtHz(hz,width))+0.5;context.moveTo(x,0);context.lineTo(x,height)}
  // The mini curve is too short for the gain lines: it keeps the decades and the 0 dB line.
  if(!mini)for(const db of GRID_DB){context.moveTo(0,y(db));context.lineTo(width,y(db))}
  context.stroke();
  context.globalAlpha=1;
  context.beginPath();
  context.moveTo(0,y(0));context.lineTo(width,y(0));
  context.stroke();
 }
 /** One chain's band levels as a path. A band below the scale is under the bottom edge: nothing shows. */
 function spectrumPath(levels){
  const {context,width,height}=drawing;
  context.beginPath();
  levels.forEach((db,i)=>{
   const x=xAtHz(FIT_BANDS_HZ[i],width),share=(SPECTRUM_TOP_DB-db)/(SPECTRUM_TOP_DB-SPECTRUM_BOTTOM_DB);
   const at=share<1?height*Math.max(0,share):height+SPECTRUM_BELOW_EDGE;
   if(i)context.lineTo(x,at);else context.moveTo(x,at);
  });
 }
 const heard=levels=>levels.some(db=>db>SPECTRUM_BOTTOM_DB);
 function paintSpectra({own,other}){
  const {context,width,height,colours,mini}=drawing;
  if(heard(own)){
   spectrumPath(own);
   const bottom=height+SPECTRUM_BELOW_EDGE;
   context.lineTo(xAtHz(FIT_BANDS_HZ.at(-1),width),bottom);
   context.lineTo(xAtHz(FIT_BANDS_HZ[0],width),bottom);
   context.fillStyle=colours.own;
   context.globalAlpha=SPECTRUM_OWN_ALPHA;
   context.fill();
  }
  if(heard(other)){
   spectrumPath(other);
   context.strokeStyle=colours.other;
   context.lineWidth=mini?1:1.5;
   context.globalAlpha=SPECTRUM_OTHER_ALPHA;
   context.stroke();
  }
 }
 function paintCurve(){
  const {context,width,height,eq,dotsHz,colours,mini}=drawing;
  const y=db=>yAtDb(db,height,CURVE_RANGE_DB);
  // A switched-off EQ changes nothing, so its curve is drawn faint.
  context.globalAlpha=eq.enabled?1:0.45;
  context.strokeStyle=colours.line;
  context.lineWidth=mini?1.5:2;
  context.beginPath();
  frequencies.forEach((hz,i)=>{const x=xAtHz(hz,width),at=y(response.curve[i]);if(i)context.lineTo(x,at);else context.moveTo(x,at)});
  context.stroke();
  context.fillStyle=colours.dot;
  dotsHz.forEach((hz,i)=>{
   context.beginPath();
   context.arc(xAtHz(hz,width),y(response.dots[i]),mini?2.5:7,0,2*Math.PI);
   context.fill();
   context.stroke();
  });
 }
 function paintSuggestion(){
  const {context,width,height,colours}=drawing;
  if(overlay.rate!==response.rate){overlay.rate=response.rate;overlay.curve=eqResponseDb(overlay.eq,frequencies,response.rate)}
  context.globalAlpha=1;
  context.strokeStyle=colours.suggest;
  context.lineWidth=2;
  context.setLineDash?.(SUGGEST_DASH);
  context.beginPath();
  frequencies.forEach((hz,i)=>{const x=xAtHz(hz,width),at=yAtDb(overlay.curve[i],height,CURVE_RANGE_DB);if(i)context.lineTo(x,at);else context.moveTo(x,at)});
  context.stroke();
  context.setLineDash?.([]);
 }
 function paint(){
  if(!drawing)return;
  const {context,width,height,ratio}=drawing,rate=spectrum?.sampleRate()||FALLBACK_SAMPLE_RATE;
  if(response.rate!==rate)respond(rate);
  context.setTransform(ratio,0,0,ratio,0,0);
  context.clearRect(0,0,width,height);
  context.lineJoin='round';
  paintGrid();
  const levels=spectrum?.levels(chain.key);
  if(levels)paintSpectra(levels);
  paintCurve();
  if(overlay)paintSuggestion();
  context.globalAlpha=1;
 }
 const observed=typeof win?.ResizeObserver==='function';
 let queued=false;
 /** One of the EQ's controls changed. A curve that is not on screen is drawn when it gets its size. */
 function edited(){
  if(!drawing){if(!observed)draw();return}
  if(queued)return;
  if(typeof win?.requestAnimationFrame!=='function'){redraw();return}
  queued=true;
  win.requestAnimationFrame(()=>{queued=false;redraw()});
 }
 function redraw(){
  const eq=drawing&&readEq(chain,$,name);
  if(!eq)return;
  canvas.setAttribute('aria-label',nameOf(eq));
  Object.assign(drawing,{eq,dotsHz:dotsHzOf(eq)});
  response.rate=0;
  paint();
 }
 // The controls are looked up when the first drawing succeeds: before that the page may not be
 // in the document yet.
 let listening=false;
 function listen(){
  if(listening||!readEq(chain,$,name))return;
  listening=true;
  for(const id of [EQ_ENABLED_ID,...Object.values(EQ_FIELDS)]){
   const input=$(eqId(chain,name,id));
   input?.addEventListener('input',edited);
   input?.addEventListener('change',edited);
  }
 }
 const refresh=()=>{listen();draw()};
 if(observed)new win.ResizeObserver(refresh).observe(canvas);
 // draw() reads the colours from the styles.
 onThemeChange(refresh);
 const curve={element:canvas,refresh,paint,suggest(eq){if(!eq&&!overlay)return;overlay=eq?{eq,rate:0,curve:[]}:null;paint()}};
 spectrum?.add(curve);
 refresh();
 return curve;
}

/**
 * Makes the large curve's dots handles: a drag moves the band's Hz sideways and its Gain up and
 * down, as the same `input` and `change` events its faders send. A press takes the nearest dot
 * within DOT_REACH and keeps the distance to it, so the dot does not jump under the finger. The
 * faders do the same from the keyboard. `enabled()` false (Fit is listening) leaves the curve alone and
 * ends a drag.
 */
function mountEqDots(canvas,{chain,name,$,enabled}){
 let drag=null;
 const range=(band,part)=>$(eqId(chain,name,EQ_FIELDS[band+part]));
 const place=(event,box=canvas.getBoundingClientRect())=>({x:event.clientX-box.left,y:event.clientY-box.top,width:box.width,height:box.height});
 function dotAt({x,y,width,height}){
  let best=null;
  for(const band of Object.keys(HZ_RANGE)){
   const dx=xAtHz(Number(range(band,'Freq').value),width)-x,dy=yAtDb(Number(range(band,'Gain').value),height,CURVE_RANGE_DB)-y,far=Math.hypot(dx,dy);
   if(far<=DOT_REACH&&(!best||far<best.far))best={band,dx,dy,far};
  }
  return best;
 }
 function write(input,value,{min,max,step}){
  const next=Math.min(max,Math.max(min,Math.round(value/step)*step));
  if(Number(input.value)===next)return;
  setControlValue(input,next,{emitChange:false});
  input.dispatchEvent(new Event('input',{bubbles:true}));
  drag.moved.add(input);
 }
 canvas.addEventListener('pointerdown',event=>{
  if(drag||event.button>0||!enabled())return;
  // The only layout read of the drag: the curve does not move under it.
  const box=canvas.getBoundingClientRect(),dot=dotAt(place(event,box));
  if(!dot)return;
  event.preventDefault?.();
  canvas.setPointerCapture?.(event.pointerId);
  drag={...dot,box,id:event.pointerId,moved:new Set()};
  canvas.classList.add('is-dragging');
 });
 canvas.addEventListener('pointermove',event=>{
  const at=place(event,drag?.box);
  if(!drag){canvas.classList.toggle('is-over-dot',enabled()&&Boolean(dotAt(at)));return}
  if(event.pointerId!==drag.id)return;
  if(!enabled()){end(event);return}
  write(range(drag.band,'Freq'),hzAtX(at.x+drag.dx,at.width),HZ_RANGE[drag.band]);
  write(range(drag.band,'Gain'),dbAtY(at.y+drag.dy,at.height,CURVE_RANGE_DB),EQ_GAIN_DB);
 });
 const end=event=>{
  if(!drag||event.pointerId!==drag.id)return;
  const {moved}=drag;
  drag=null;
  canvas.classList.remove('is-dragging');
  for(const input of moved)input.dispatchEvent(new Event('change',{bubbles:true}));
 };
 for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,end);
}

/**
 * A second fader for a range that already has one on the panel. The range itself stays there, so
 * this one drives a range of its own: every move is written to the real control as the same `input`
 * and `change` events, and every edit of the real control is shown here.
 */
function mountTwinFader(native,options){
 const {doc}=options,range=el(doc,'input','');
 range.type='range';
 for(const name of ['min','max','step','value'])range[name]=native[name];
 range.setAttribute('aria-label',native.getAttribute('aria-label')??options.label);
 const fader=mountFader(range,options);
 const show=()=>{range.value=native.value;fader.refresh()};
 for(const type of ['input','change']){
  range.addEventListener(type,()=>{
   setControlValue(native,range.value,{emitChange:false});
   native.dispatchEvent(new Event(type,{bubbles:true}));
  });
  native.addEventListener(type,show);
 }
 return {...fader,refresh:show};
}

/** The key that holds a Listen from the keyboard. */
const LISTEN_KEY=' ';

/**
 * Band Listen (E9) for the whole FX page: while a band's name is held, the engine plays that band of
 * that chain's EQ alone (the other chain keeps playing). One band is held at a time: a second hold
 * takes over from the first. It never writes a control, so it marks nothing as changed.
 *
 * A hold ends when the pointer lifts or is cancelled, when Space comes up, when the button loses
 * focus, when the document is hidden or the window loses focus, and when FX is left. stop(button)
 * ends that button's hold, and stop() ends any (the pop-up calls it for its buttons when it closes).
 *
 * @param {object} options $ (id → element), doc, win
 * @returns {{hold(button, chainKey, band, name), stop(button?), readonly held}} `name` is 'eq' or 'eq2';
 *   `held` is {button, chain, band, name} or null
 */
export function createEqListen({$,doc=globalThis.document,win=globalThis.window}){
 let held=null;
 const show=(button,on)=>button.setAttribute('aria-pressed',String(on));
 function start(button,chain,band,name){
  if(held?.button===button)return;
  if(held)show(held.button,false);
  held={button,chain,band,name};
  show(button,true);
  // The engine ends Listen on the other EQs itself.
  eqEngine()?.setListen(chain,band,name);
 }
 function stop(button=held?.button){
  if(!held||held.button!==button)return;
  const {chain}=held;
  show(button,false);
  held=null;
  eqEngine()?.setListen(chain,null);
 }
 function hold(button,chain,band,name='eq'){
  button.addEventListener('pointerdown',event=>{
   if(event.button>0)return;
   // No focus change and no text selection: a hold is not a click.
   event.preventDefault?.();
   button.setPointerCapture?.(event.pointerId);
   start(button,chain,band,name);
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture','blur'])button.addEventListener(type,()=>stop(button));
  button.addEventListener('keydown',event=>{
   if(event.key!==LISTEN_KEY)return;
   event.preventDefault?.();
   if(!event.repeat)start(button,chain,band,name);
  });
  button.addEventListener('keyup',event=>{
   if(event.key!==LISTEN_KEY)return;
   event.preventDefault?.();
   stop(button);
  });
 }
 // The first press on a fresh page also starts the engine: the band is set once it runs.
 onEqEngine(engine=>{if(engine&&held)engine.setListen(held.chain,held.band,held.name)});
 doc.addEventListener('visibilitychange',()=>{if(doc.visibilityState==='hidden')stop()});
 win?.addEventListener?.('blur',()=>stop());
 const workspace=$('workspace');
 if(workspace&&typeof win?.MutationObserver==='function'){
  new win.MutationObserver(()=>{if(workspace.dataset.tab!=='fx')stop()}).observe(workspace,{attributes:true,attributeFilter:['data-tab']});
 }
 return {hold,stop:button=>stop(button),get held(){return held}};
}

/**
 * Adds ADV to an EQ section's header and builds its curves, its pop-up and its Listen buttons.
 *
 * @param {object} options
 *   chain   the chain from FX_CHAINS (title, prefix, tint)
 *   name    which of the chain's EQs: 'eq' or 'eq2'
 *   module  the section's createModule() result; the button goes in `head`, the holder in `body`
 *   top     the section's top row: the mini curve goes there. Without it there is no mini curve
 *   spectrum  createEqSpectrum()'s result, for the curves; see mountEqCurve()
 *   listen  createEqListen()'s result. With it the band names are hold buttons: the names above the
 *           gain faders (`gains`) and the group names in the pop-up. Without it they stay text
 *   gains   {low, mid, high}: the mountFader() results of the three gain faders
 *   $       id → element
 *   onHelp  (helpKey) → void: with it the pop-up has a help button beside Close, for the tab that shows
 *   keep    (skin) → skin: page-fx.js refreshes every kept skin after a preset load
 * @returns {{button, holder, body, faders, twins, curves: {mini, large}, listen: {section, popup}, fit, park(), readonly popup}}
 *   `faders` are the pop-up's Hz and Q faders by control, `twins` its Gain faders by band.
 *   `popup` is null while closed; `listen.section` and `listen.popup` are {low, mid, high} buttons, or empty.
 *   `fit` is the FIT tab: {panel, status, reasons, again, apply, cancel, undo, readonly busy,
 *   readonly suggestion, readonly canUndo}. park() is for when the EQ leaves the chain: it closes the pop-up
 *   and ends a Listen and a capture.
 */
export function mountEqSection({chain,name='eq',module,$,top=null,spectrum=null,listen=null,gains={},onHelp=null,doc=globalThis.document,win=globalThis.window,keep=skin=>skin}){
 const spec=fxSectionFor(name),title=eqTitle(chain,name);
 const button=el(doc,'button','ss-module__act ss-eq-adv-btn',TEXT.advanced);
 button.type='button';
 button.setAttribute('aria-haspopup','dialog');
 button.setAttribute('aria-expanded','false');
 button.setAttribute('aria-label',TEXT.buttonName(title));
 const help=[...module.head.children].find(node=>node.classList.contains('ss-module__help'));
 if(help)module.head.insertBefore(button,help);else module.head.append(button);

 const listenButton=(band,className)=>{
  const hold=el(doc,'button',className,TEXT.bands[band]);
  hold.type='button';
  hold.dataset.band=band;
  hold.setAttribute('aria-label',TEXT.listenName(TEXT.bands[band],title));
  hold.setAttribute('aria-pressed','false');
  listen.hold(hold,chain.key,band,name);
  return hold;
 };
 const names={section:{},popup:{}};
 // In the section the names above the gain faders are the buttons (Edward, 2026-12-24): the mini
 // curve has the row the art board gave them. Each takes its fader's name's place.
 if(listen)for(const [band,fader] of Object.entries(gains)){
  const hold=names.section[band]=listenButton(band,'ss-eq__band ss-eq__band--name');
  fader.label.parentNode.insertBefore(hold,fader.label);
  fader.label.remove();
 }

 const body=el(doc,'div','ss-eq-adv');
 // The controls sit on their chain's colour, as the drum pop-ups' do on their SID's.
 body.style.setProperty('--eq-tint','var(--drum-'+chain.tint+')');
 const bands=el(doc,'div','ss-eq-adv__bands');
 const faders={},twins={};
 for(const band of Object.keys(TEXT.bands)){
  const items=spec.advanced.filter(item=>item.band===band);
  const group=el(doc,'div','ss-eq-adv__band');
  group.dataset.band=band;
  group.setAttribute('role','group');
  group.setAttribute('aria-label',TEXT.bands[band]);
  const row=el(doc,'div','ss-eq-adv__faders');
  if(listen)names.popup[band]=listenButton(band,'ss-eq__band');
  group.append(names.popup[band]??el(doc,'span','ss-eq-adv__name',TEXT.bands[band]),row);
  // The panel's faders are not in the document yet while page-fx.js builds the page: ask them first.
  const gain=spec.faders.find(item=>item.band===band),native=gains[band]?.input??$(chain.prefix+gain.id);
  if(native){
   const text=MASTER_FX_RANGE_FORMATS['fx'+gain.format];
   const twin=twins[band]=keep(mountTwinFader(native,{label:TEXT.gain,color:chain.tint,defaultValue:gain.defaultValue,
    format:value=>compactValue(text(value)),spoken:text,doc}));
   row.append(twin.element);
  }
  for(const item of items){
   const range=$(chain.prefix+item.id);
   if(!range)continue;
   const text=MASTER_FX_RANGE_FORMATS['fx'+item.format];
   row.append(range);
   faders[item.id]=keep(mountFader(range,{label:item.label,color:chain.tint,curve:item.curve,defaultValue:DEFAULTS[item.format]??null,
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
 // Only now are the ranges back in the document, where a curve reads them.
 const other=FX_CHAINS.find(entry=>entry.key!==chain.key&&entry.key!=='master');
 const curve=canvas=>{
  canvas.style.setProperty('--eq-other-tint','var(--drum-'+other.tint+')');
  return keep(mountEqCurve(canvas,{chain,name,$,spectrum,win}));
 };
 const curves={mini:mini?curve(mini):null,large:curve(large)};
 mountEqDots(large,{chain,name,$,enabled:()=>!fit.capture});
 let popup=null;

 // ── The FIT tab (E10) ──
 // It shares the body with BANDS: the large curve stays, and under it one panel or the other shows.
 bands.setAttribute('role','tabpanel');
 bands.setAttribute('aria-label',TEXT.tabs.bands);
 const panel=el(doc,'div','ss-eq-fit');
 panel.setAttribute('role','tabpanel');
 panel.setAttribute('aria-label',TEXT.tabs.fit);
 panel.hidden=true;
 const fitHead=el(doc,'div','ss-eq-fit__head');
 fitHead.append(el(doc,'p','ss-eq-fit__to',TEXT.fit.to(other.title)));
 const popupHelp=onHelp?el(doc,'button','ss-module__help','?'):null;
 if(popupHelp){
  popupHelp.type='button';
  popupHelp.setAttribute('aria-label',TEXT.helpNames.bands);
  popupHelp.addEventListener('click',()=>onHelp(TAB_HELP[popup?.tab()??'bands']));
 }
 const status=el(doc,'p','ss-eq-fit__status');
 status.setAttribute('role','status');
 const reasons=el(doc,'ul','ss-eq-fit__reasons');
 const actions=el(doc,'div','ss-eq-fit__actions');
 const action=(text,extra='')=>{
  const act=el(doc,'button','ss-eq-fit__btn'+extra,text);
  act.type='button';
  actions.append(act);
  return act;
 };
 const again=action(TEXT.fit.again),apply=action(TEXT.fit.apply,' ss-eq-fit__btn--go'),cancel=action(TEXT.fit.cancel),undo=action(TEXT.fit.undo);
 panel.append(fitHead,status,reasons,actions);
 body.append(panel);

 /**
  * capture: the one running, or null. suggestion: {eq, reasons} waiting for APPLY or CANCEL.
  * undone: {before, applied}, the EQ from before the last APPLY and what APPLY left, until the next
  * edit of this chain's EQ. writing: true while APPLY or UNDO writes the controls.
  */
 const fit={capture:null,suggestion:null,undone:null,writing:false,watching:false};
 const spoken=id=>MASTER_FX_RANGE_FORMATS['fx'+id];
 const reasonText=({band,hz,db})=>TEXT.fit.reason(TEXT.bands[band],spoken(EQ_FIELDS[band+'Gain'])(db),spoken(EQ_FIELDS[band+'Freq'])(hz));
 /** The EQ that APPLY would leave: only the bands with a reason, so an edit made to another band since the capture is kept. */
 function suggested(){
  const now=fit.suggestion&&readEq(chain,$,name);
  if(!now)return null;
  const next={...now,enabled:true};
  for(const {band} of fit.suggestion.reasons)for(const field of BAND_FIELDS[band])next[field]=fit.suggestion.eq[field];
  return next;
 }
 const showSuggestion=()=>curves.large.suggest(popup?.tab()==='fit'?suggested():null);
 /** Shows the FIT tab as `fit` has it. `text`, when given, replaces the status line. */
 function showFit(text){
  if(text!==undefined)status.textContent=text;
  again.disabled=Boolean(fit.capture);
  apply.disabled=cancel.disabled=!fit.suggestion;
  undo.hidden=!fit.undone;
  for(const item of [...reasons.children])item.remove();
  for(const reason of fit.suggestion?.reasons??[])reasons.append(el(doc,'li','ss-eq-fit__reason',reasonText(reason)));
  showSuggestion();
  popup?.place();
 }
 function stopCapture(){
  const run=fit.capture;
  fit.capture=null;
  run?.cancel();
 }
 /** Listens for 4 seconds, then shows a suggestion or why there is none. It writes no control. */
 function capture(){
  if(fit.capture)return;
  fit.suggestion=null;
  const engine=eqEngine();
  if(!engine||!readEq(chain,$,name)){showFit(TEXT.fit.quiet);return}
  // A held band filters this chain's output: a capture ends Listen, and frames during a new hold do not count.
  listen?.stop();
  // A probe of its own: every read is one smoothing step, so the spectrum's analysers are not shared.
  const probe=engine.createProbe();
  const hadFocus=doc.activeElement===again;
  const run=fit.capture=createFitCapture({read:(name,buffer)=>probe.read(name,buffer),level:key=>Number($(LEVEL_ID[key])?.value||0),
   schedule:(fn,ms)=>win?.setTimeout?win.setTimeout(fn,ms):setTimeout(fn,ms),now:win?.performance?()=>win.performance.now():null,
   sampleRate:probe.sampleRate,fftSize:probe.fftSize,bins:probe.bins,usable:()=>!listen?.held});
  showFit(TEXT.fit.listening);
  run.result.then(levels=>{
   probe.close();
   if(fit.capture!==run)return;
   fit.capture=null;
   const result=fitSuggestion(levels,chain.key,readEq(chain,$,name),probe.sampleRate);
   if(result.eq)fit.suggestion={eq:result.eq,reasons:result.reasons};
   showFit(result.eq?TEXT.fit.found:TEXT.fit[result.reason]);
   // The button was disabled under the finger or the key that pressed it.
   if(hadFocus&&popup&&(!doc.activeElement||doc.activeElement===doc.body||doc.activeElement===again))again.focus?.();
  });
 }
 /** Writes an EQ to the chain's controls as one edit: the app hears one `change`, on the on switch. */
 function writeEq(eq){
  fit.writing=true;
  for(const [field,id] of Object.entries(EQ_FIELDS))setControlValue($(eqId(chain,name,id)),eq[field],{emitChange:false});
  const box=$(eqId(chain,name,EQ_ENABLED_ID));
  setControlChecked(box,eq.enabled,{emitChange:false});
  box.dispatchEvent(new Event('change',{bubbles:true}));
  fit.writing=false;
  for(const fader of [...Object.values(faders),...Object.values(gains),...Object.values(twins)])fader.refresh?.();
 }
 const sameEq=(a,b)=>Boolean(a&&b)&&Object.keys(b).every(key=>a[key]===b[key]);
 /** UNDO lasts until the next edit of this chain's EQ: by hand (an event), or by a load (no event, seen on refresh). */
 function dropUndo(){
  if(!fit.undone||fit.writing)return;
  fit.undone=null;
  showFit('');
 }
 function onEdit(){
  dropUndo();
  if(fit.suggestion)showSuggestion();
 }
 function watchEdits(){
  if(fit.watching)return;
  const inputs=[EQ_ENABLED_ID,...Object.values(EQ_FIELDS)].map(id=>$(eqId(chain,name,id)));
  if(inputs.some(input=>!input))return;
  fit.watching=true;
  for(const input of inputs){
   input.addEventListener('input',onEdit);
   input.addEventListener('change',onEdit);
  }
 }
 keep({refresh(){if(fit.undone&&!sameEq(readEq(chain,$,name),fit.undone.applied))dropUndo()}});
 again.addEventListener('click',capture);
 apply.addEventListener('click',()=>{
  const before=readEq(chain,$,name),next=suggested();
  if(!next)return;
  fit.suggestion=null;
  fit.undone=null;
  writeEq(next);
  fit.undone={before,applied:readEq(chain,$,name)};
  showFit(TEXT.fit.applied);
  undo.focus?.();
 });
 undo.addEventListener('click',()=>{
  if(!fit.undone)return;
  const {before}=fit.undone;
  fit.undone=null;
  writeEq(before);
  showFit(TEXT.fit.undone);
  again.focus?.();
 });
 cancel.addEventListener('click',()=>{
  if(!fit.suggestion)return;
  fit.suggestion=null;
  showFit(TEXT.fit.cancelled);
  again.focus?.();
 });
 function showTab(id){
  for(const hold of Object.values(names.popup))listen.stop(hold);
  bands.hidden=id!=='bands';
  panel.hidden=id!=='fit';
  popupHelp?.setAttribute('aria-label',TEXT.helpNames[id]);
  if(id==='fit'){
   watchEdits();
   // Opening the tab listens (the plan's "FIT tab"); a suggestion left from before is replaced.
   capture();
  }else{
   stopCapture();
   showFit('');
  }
 }
 showFit('');

 button.addEventListener('click',()=>{
  if(popup){popup.close();return}
  popup=openPopup({anchor:button,title:TEXT.title(title),closeName:TEXT.closeName(title),body,arrow:true,doc,win,
   extras:popupHelp?[popupHelp]:[],
   tabs:[{id:'bands',label:TEXT.tabs.bands},{id:'fit',label:TEXT.tabs.fit}],
   onTab:showTab,
   onClose:()=>{
    popup=null;
    // Closing is CANCEL: the suggestion goes. UNDO stays until the next edit.
    fit.suggestion=null;
    showTab('bands');
    holder.append(body);
   }});
 });
 /** The EQ leaves the chain: nothing of it stays open, held or listening. */
 function park(){
  popup?.close({restoreFocus:false});
  for(const hold of Object.values(names.section))listen.stop(hold);
 }
 return {button,holder,body,faders,twins,curves,listen:names,park,
  fit:{panel,status,reasons,again,apply,cancel,undo,get busy(){return Boolean(fit.capture)},get suggestion(){return fit.suggestion},get canUndo(){return Boolean(fit.undone)}},
  get popup(){return popup}};
}
