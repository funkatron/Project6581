// The EQ section's own parts on the FX page (agents/fx-eq-plan.md, E6 and E7): the ADV button in
// the section's header, the pop-up it opens with the bands' Hz and Q faders, and the EQ's curve,
// small in the section and large in the pop-up. The three gain faders stay on the panel;
// page-fx.js mounts those.
//
// The app reads every native input by id from the document, so the four ranges never leave the
// page: the pop-up's body is built once and waits in a hidden holder inside the section. Opening
// moves the body into the pop-up, and closing moves it back.
import {MASTER_FX_RANGE_FORMATS} from '../master-fx-format.js?v=__BUILD_ID__';
import {EQ_GAIN_DB,EQ_HIGH_HZ,EQ_LOW_HZ,EQ_MID_HZ,EQ_MID_Q} from '../fx-eq.js?v=__BUILD_ID__';
import {eqResponseDb,logFrequencies,xAtHz,yAtDb} from '../fx-eq-curve.js?v=__BUILD_ID__';
import {mountFader} from './fader.js?v=__BUILD_ID__';
import {openPopup} from './popup.js?v=__BUILD_ID__';
import {FX_EQ_SECTION,compactValue} from './fx-logic.js?v=__BUILD_ID__';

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
 * per band at the band's Hz. Display only: nothing on it can be pressed or dragged.
 *
 * It redraws when one of the chain's eight EQ controls changes, when the canvas changes size, and
 * on refresh() (page-fx.js calls that after a preset load). Colours come from the canvas's CSS:
 * `color` for the curve, --eq-dot for the dots and --eq-grid for the grid.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {object} options chain, $, sampleRate (a number, or a function that returns one)
 * @returns {{element, refresh()}}
 */
export function mountEqCurve(canvas,{chain,$,sampleRate=FALLBACK_SAMPLE_RATE,doc=globalThis.document,win=globalThis.window}){
 canvas.setAttribute('role','img');
 const frequencies=logFrequencies(CURVE_POINTS);
 const rate=()=>(typeof sampleRate==='function'?sampleRate():sampleRate)||FALLBACK_SAMPLE_RATE;
 const style=()=>win?.getComputedStyle?.(canvas)??null;
 function draw(){
  const eq=readEq(chain,$);
  if(!eq)return;
  canvas.setAttribute('aria-label',(eq.enabled?TEXT.curveName:TEXT.curveOff)(chain.title));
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
 *   $       id → element
 *   keep    (skin) → skin: page-fx.js refreshes every kept skin after a preset load
 * @returns {{button, holder, body, faders, curves: {mini, large}, readonly popup}} `popup` is null while closed
 */
export function mountEqSection({chain,module,$,top=null,sampleRate=FALLBACK_SAMPLE_RATE,doc=globalThis.document,win=globalThis.window,keep=skin=>skin}){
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
 const curve=canvas=>keep(mountEqCurve(canvas,{chain,$,sampleRate,doc,win}));
 const curves={mini:mini?curve(mini):null,large:curve(large)};

 let popup=null;
 button.addEventListener('click',()=>{
  if(popup){popup.close();return}
  popup=openPopup({anchor:button,title:TEXT.title(chain.title),closeName:TEXT.closeName(chain.title),body,arrow:true,doc,win,
   onClose:()=>{popup=null;holder.append(body)}});
 });
 return {button,holder,body,faders,curves,get popup(){return popup}};
}
