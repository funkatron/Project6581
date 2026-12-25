// The EQ section's own parts on the FX page (agents/fx-eq-plan.md, E6 to E9): the ADV button in
// the section's header, the pop-up it opens with the bands' Hz and Q faders, the EQ's curve, small
// in the section and large in the pop-up, over the spectrum of both chains, and band Listen: the
// band names are buttons to press and hold. The three gain faders stay on the panel; page-fx.js
// mounts those.
//
// The app reads every native input by id from the document, so the four ranges never leave the
// page: the pop-up's body is built once and waits in a hidden holder inside the section. Opening
// moves the body into the pop-up, and closing moves it back.
import {MASTER_FX_RANGE_FORMATS} from '../master-fx-format.js?v=__BUILD_ID__';
import {EQ_GAIN_DB,EQ_HIGH_HZ,EQ_LOW_HZ,EQ_MID_HZ,EQ_MID_Q} from '../fx-eq.js?v=__BUILD_ID__';
import {eqResponseDb,logFrequencies,xAtHz,yAtDb} from '../fx-eq-curve.js?v=__BUILD_ID__';
import {FIT_BANDS_HZ} from '../fx-eq-fit.js?v=__BUILD_ID__';
import {eqEngine,onEqEngine} from '../fx-eq-engine.js?v=__BUILD_ID__';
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
 listenName:(band,chain)=>band+' band, '+chain+' EQ: hold to listen',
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
/**
 * The spectrum has a scale of its own, in dB of the engine's full scale, over the curve's whole
 * height. A full-scale sine reads -11 dB in its band (the analyser's window), so -12 is the top.
 */
const SPECTRUM_TOP_DB=-12,SPECTRUM_BOTTOM_DB=-72;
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
 * Draws one chain's EQ curve on a canvas: a log axis from 20 Hz to 20 kHz, the curve, and one dot
 * per band at the band's Hz. Behind it, while there is one, the spectrum: this chain's filled, the
 * other chain's as a line. Display only: nothing on it can be pressed or dragged.
 *
 * It redraws when one of the chain's eight EQ controls changes, when the canvas changes size, and
 * on refresh() (page-fx.js calls that after a preset load). paint() draws again with the size,
 * colours and curve of the last refresh, for the spectrum's loop: it reads no layout and no style.
 * Colours come from the canvas's CSS: `color` for the curve, --eq-dot for the dots, --eq-grid for
 * the grid, --eq-own and --eq-other for the spectra.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {object} options chain, $, spectrum (createEqSpectrum()'s result, or null for no spectrum)
 * @returns {{element, refresh(), paint()}}
 */
export function mountEqCurve(canvas,{chain,$,spectrum=null,win=globalThis.window}){
 canvas.setAttribute('role','img');
 const frequencies=logFrequencies(CURVE_POINTS);
 /** What paint() needs, from the last refresh: size, colours, EQ. Null until the curve can be drawn. */
 let drawing=null;
 let response={rate:0,curve:[],dots:[]};
 function respond(rate){
  const {eq}=drawing;
  response={rate,curve:eqResponseDb(eq,frequencies,rate),dots:eqResponseDb(eq,drawing.dotsHz,rate)};
 }
 function draw(){
  drawing=null;
  const eq=readEq(chain,$);
  if(!eq)return;
  canvas.setAttribute('aria-label',(eq.enabled?TEXT.curveName:TEXT.curveOff)(chain.title));
  const box=canvas.getBoundingClientRect?.(),width=box?.width??0,height=box?.height??0;
  const context=canvas.getContext?.('2d');
  if(!context||!width||!height)return;
  const ratio=win?.devicePixelRatio||1,css=win?.getComputedStyle?.(canvas)??null;
  const colour=(name,fallback)=>css?.getPropertyValue(name).trim()||fallback;
  const pixelWidth=Math.round(width*ratio),pixelHeight=Math.round(height*ratio);
  if(canvas.width!==pixelWidth)canvas.width=pixelWidth;
  if(canvas.height!==pixelHeight)canvas.height=pixelHeight;
  const line=css?.color||'#f3ebe2';
  drawing={context,width,height,ratio,eq,dotsHz:[eq.lowFreq,eq.midFreq,eq.highFreq],mini:height<MINI_MAX_HEIGHT,
   colours:{line,grid:colour('--eq-grid','#57504a'),dot:colour('--eq-dot',line),own:colour('--eq-own',line),other:colour('--eq-other',line)}};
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
   context.arc(xAtHz(hz,width),y(response.dots[i]),mini?2.5:4,0,2*Math.PI);
   context.fill();
   context.stroke();
  });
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
 const curve={element:canvas,refresh,paint};
 spectrum?.add(curve);
 refresh();
 return curve;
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
 * @returns {{hold(button, chainKey, band), stop(button?), readonly held}} `held` is {button, chain, band} or null
 */
export function createEqListen({$,doc=globalThis.document,win=globalThis.window}){
 let held=null;
 const show=(button,on)=>button.setAttribute('aria-pressed',String(on));
 function start(button,chain,band){
  if(held?.button===button)return;
  if(held)show(held.button,false);
  held={button,chain,band};
  show(button,true);
  // The engine ends Listen on the other chain itself.
  eqEngine()?.setListen(chain,band);
 }
 function stop(button=held?.button){
  if(!held||held.button!==button)return;
  const {chain}=held;
  show(button,false);
  held=null;
  eqEngine()?.setListen(chain,null);
 }
 function hold(button,chain,band){
  button.addEventListener('pointerdown',event=>{
   if(event.button>0)return;
   // No focus change and no text selection: a hold is not a click.
   event.preventDefault?.();
   button.setPointerCapture?.(event.pointerId);
   start(button,chain,band);
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture','blur'])button.addEventListener(type,()=>stop(button));
  button.addEventListener('keydown',event=>{
   if(event.key!==LISTEN_KEY)return;
   event.preventDefault?.();
   if(!event.repeat)start(button,chain,band);
  });
  button.addEventListener('keyup',event=>{
   if(event.key!==LISTEN_KEY)return;
   event.preventDefault?.();
   stop(button);
  });
 }
 // The first press on a fresh page also starts the engine: the band is set once it runs.
 onEqEngine(engine=>{if(engine&&held)engine.setListen(held.chain,held.band)});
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
 *   module  the section's createModule() result; the button goes in `head`, the holder in `body`
 *   top     the section's top row: the mini curve goes there. Without it there is no mini curve
 *   spectrum  createEqSpectrum()'s result, for the curves; see mountEqCurve()
 *   listen  createEqListen()'s result. With it the band names are hold buttons: the names above the
 *           gain faders (`gains`) and the group names in the pop-up. Without it they stay text
 *   gains   {low, mid, high}: the mountFader() results of the three gain faders
 *   $       id → element
 *   keep    (skin) → skin: page-fx.js refreshes every kept skin after a preset load
 * @returns {{button, holder, body, faders, curves: {mini, large}, listen: {section, popup}, readonly popup}}
 *   `popup` is null while closed; `listen.section` and `listen.popup` are {low, mid, high} buttons, or empty
 */
export function mountEqSection({chain,module,$,top=null,spectrum=null,listen=null,gains={},doc=globalThis.document,win=globalThis.window,keep=skin=>skin}){
 const button=el(doc,'button','ss-module__act ss-eq-adv-btn',TEXT.advanced);
 button.type='button';
 button.setAttribute('aria-haspopup','dialog');
 button.setAttribute('aria-expanded','false');
 button.setAttribute('aria-label',TEXT.buttonName(chain.title));
 const help=[...module.head.children].find(node=>node.classList.contains('ss-module__help'));
 if(help)module.head.insertBefore(button,help);else module.head.append(button);

 const listenButton=(band,className)=>{
  const hold=el(doc,'button',className,TEXT.bands[band]);
  hold.type='button';
  hold.dataset.band=band;
  hold.setAttribute('aria-label',TEXT.listenName(TEXT.bands[band],chain.title));
  hold.setAttribute('aria-pressed','false');
  listen.hold(hold,chain.key,band);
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
 const faders={};
 for(const band of Object.keys(TEXT.bands)){
  const items=FX_EQ_SECTION.advanced.filter(item=>item.band===band);
  const group=el(doc,'div','ss-eq-adv__band');
  group.dataset.band=band;
  group.setAttribute('role','group');
  group.setAttribute('aria-label',TEXT.bands[band]);
  const row=el(doc,'div','ss-eq-adv__faders');
  if(listen)names.popup[band]=listenButton(band,'ss-eq__band');
  group.append(names.popup[band]??el(doc,'span','ss-eq-adv__name',TEXT.bands[band]),row);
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
 const other=FX_CHAINS.find(entry=>entry.key!==chain.key&&entry.key!=='master');
 const curve=canvas=>{
  canvas.style.setProperty('--eq-other-tint','var(--drum-'+other.tint+')');
  return keep(mountEqCurve(canvas,{chain,$,spectrum,win}));
 };
 const curves={mini:mini?curve(mini):null,large:curve(large)};

 let popup=null;
 button.addEventListener('click',()=>{
  if(popup){popup.close();return}
  popup=openPopup({anchor:button,title:TEXT.title(chain.title),closeName:TEXT.closeName(chain.title),body,arrow:true,doc,win,
   onClose:()=>{
    popup=null;
    for(const hold of Object.values(names.popup))listen.stop(hold);
    holder.append(body);
   }});
 });
 return {button,holder,body,faders,curves,listen:names,get popup(){return popup}};
}
