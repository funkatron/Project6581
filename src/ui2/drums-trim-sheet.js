// UI v2 DRUMS: the Drums trim in the DRUM SIDS header (board "column without Boost", E, Edward
// 2026-12-21). The trim is the gain into the Drums effect chain, so it covers all three drum SIDs:
// one "TRIM +24 dB ›" button in the module header, before (?), opens a pop-up with a large Trim
// fader and the Pre-FX meter. Pop-up and FX page edit one value: the pop-up's fader is its own
// range input that writes #fxDrumsTrim (the control the FX page adopts) and follows it.
// Non-modal like the drum LFO pop-up (drum-sheet.js): Esc, Close or a tap outside closes it and
// focus returns to the button.
import {formatSignedDb} from '../master-fx-format.js?v=__BUILD_ID__';
import {onFxLevels} from '../fx-levels.js?v=__BUILD_ID__';
import {onPresetState} from '../preset-library-ui.js?v=__BUILD_ID__';
import {FX_TRIM_ID} from '../fx-chains-dom.js?v=__BUILD_ID__';
import {createInputGroup} from './fx-input.js?v=__BUILD_ID__';

const SVG_NS='http://www.w3.org/2000/svg';
const TITLE='Drums trim';

function el(doc,tag,className='',text=''){
 const node=doc.createElement(tag);
 if(className)node.className=className;
 if(text)node.textContent=text;
 return node;
}
function closeIcon(doc){
 const make=tag=>doc.createElementNS?doc.createElementNS(SVG_NS,tag):doc.createElement(tag);
 const svg=make('svg');
 svg.setAttribute('viewBox','0 0 24 24');
 svg.setAttribute('aria-hidden','true');
 const path=make('path');
 path.setAttribute('d','M5 5 L19 19 M19 5 L5 19');
 svg.append(path);
 return svg;
}
/** "+24 dB", "0 dB", "−6 dB": the header button's value. */
export function trimButtonText(value){
 return formatSignedDb(Number(value));
}
/**
 * Where the pop-up goes, in px from the host's left and top edges, its right edge level with the
 * button's and kept inside the host. Under the button when it fits (arrow on top), else over it
 * (arrow at the bottom), else as low as the host allows (no arrow).
 * @returns {{left:number,top:number,side:'top'|'bottom'|null}}
 */
export function placeTrimSheet({host,button,width,height=0,gap=8,edge=8}){
 const hostWidth=host.right-host.left,hostHeight=host.bottom-host.top;
 const left=Math.round(Math.max(edge,Math.min(button.right-host.left-width,hostWidth-width-edge)));
 const below=button.bottom-host.top+gap,above=button.top-host.top-gap-height;
 if(below+height+edge<=hostHeight)return {left,top:Math.round(below),side:'top'};
 if(above>=edge)return {left,top:Math.round(above),side:'bottom'};
 return {left,top:Math.round(Math.max(edge,hostHeight-height-edge)),side:null};
}

/**
 * @param {object} options host (the DRUMS page element), head (the DRUM SIDS module header),
 *   $ (id lookup), onHelp, doc, win
 * @returns {{button, element, open(), close(), refresh(), readonly isOpen}}
 */
export function createDrumsTrimSheet({host,head,$=id=>globalThis.document.getElementById(id),onHelp,doc=globalThis.document,win=globalThis.window}={}){
 const source=$(FX_TRIM_ID.drums);
 const button=el(doc,'button','ss-dtrim-btn');
 button.type='button';
 button.setAttribute('aria-haspopup','dialog');
 const name=el(doc,'span','ss-dtrim-btn__name','Trim');
 const text=el(doc,'span','ss-dtrim-btn__text');
 const arrowText=el(doc,'span','ss-dtrim-btn__arr','›');
 arrowText.setAttribute('aria-hidden','true');
 button.append(name,text,arrowText);
 const helpButton=head.querySelector('.ss-module__help');
 if(helpButton)helpButton.before(button);else head.append(button);

 const scrim=el(doc,'div','ss-pitchsheet__scrim ss-dsheet__scrim ss-dsheet__scrim--clear');
 scrim.hidden=true;
 const sheet=el(doc,'section','ss-dsheet ss-dsheet--pop ss-dtrim');
 sheet.setAttribute('role','dialog');
 sheet.setAttribute('aria-label',TITLE);
 sheet.hidden=true;
 sheet.tabIndex=-1;
 const top=el(doc,'div','ss-module__head ss-dsheet__head');
 const title=el(doc,'h2','ss-module__title ss-dsheet__title',TITLE);
 const help=el(doc,'button','ss-module__help','?');
 help.type='button';
 help.setAttribute('aria-label','Help: '+TITLE.toLowerCase());
 const close=el(doc,'button','ss-pitchsheet__close ss-dsheet__close');
 close.type='button';
 close.setAttribute('aria-label','Close '+TITLE.toLowerCase());
 close.append(closeIcon(doc));
 top.append(title,el(doc,'span','ss-dsheet__spacer'),help,close);
 const body=el(doc,'div','ss-dsheet__body ss-dtrim__body');
 const arrow=el(doc,'div','ss-picker__arrow ss-dsheet__arrow');
 arrow.dataset.side='top';
 arrow.setAttribute('aria-hidden','true');
 sheet.append(top,body,arrow);
 host.append(scrim,sheet);

 // The pop-up's own fader: same range as #fxDrumsTrim, writes it and fires its events.
 const range=doc.createElement('input');
 range.type='range';
 range.id='drumsTrimPop';
 for(const attr of ['min','max','step'])if(source?.getAttribute(attr)!=null)range.setAttribute(attr,source.getAttribute(attr));
 range.defaultValue=source?.defaultValue??'24';
 range.value=source?.value??'24';
 range.setAttribute('aria-label',TITLE);
 const skins=[];
 const input=createInputGroup({chain:{title:'Drums',tint:'snare'},range,doc,keep:skin=>{skins.push(skin);return skin}});
 body.append(input.element);

 function sync(){
  if(!source)return;
  const value=source.value;
  const label=trimButtonText(value);
  if(text.textContent!==label)text.textContent=label;
  button.setAttribute('aria-label','Drums trim, '+formatSignedDb(Number(value))+'. Opens the trim and Pre-FX meter');
  if(range.value!==value){range.value=value;for(const skin of skins)skin.refresh?.()}
 }
 for(const type of ['input','change'])range.addEventListener(type,()=>{
  if(!source||source.value===range.value)return;
  source.value=range.value;
  source.dispatchEvent(new Event(type,{bubbles:true}));
  sync();
 });
 // The FX page and kit, groove and preset loads write #fxDrumsTrim; some write without events
 // and then fire `change` on #fxPanel.
 source?.addEventListener('input',sync);
 source?.addEventListener('change',sync);
 $('fxPanel')?.addEventListener('change',sync);
 onPresetState(()=>sync());

 let stopLevels=null;
 function place(){
  if(!host.getBoundingClientRect||!sheet.getBoundingClientRect)return;
  const hostBox=host.getBoundingClientRect(),buttonBox=button.getBoundingClientRect(),size=sheet.getBoundingClientRect();
  const spot=placeTrimSheet({host:hostBox,button:buttonBox,width:size.width,height:size.height});
  sheet.style.setProperty('left',spot.left+'px');
  sheet.style.setProperty('top',spot.top+'px');
  arrow.hidden=!spot.side;
  if(spot.side)arrow.dataset.side=spot.side;
  arrow.style.setProperty('left',Math.max(12,Math.min(size.width-28,(buttonBox.left+buttonBox.right)/2-hostBox.left-spot.left-8))+'px');
 }
 const onDocKey=event=>{
  if(event.key!=='Escape'||sheet.hidden)return;
  event.preventDefault();
  api.close();
 };
 button.addEventListener('click',()=>api.isOpen?api.close():api.open());
 help.addEventListener('click',()=>onHelp?.('drums-trim'));
 close.addEventListener('click',()=>api.close());
 scrim.addEventListener('click',()=>api.close());
 win?.addEventListener?.('resize',()=>{if(!sheet.hidden)place()});

 const api={
  button,element:sheet,
  open(){
   sync();
   scrim.hidden=false;
   sheet.hidden=false;
   button.setAttribute('aria-expanded','true');
   doc.addEventListener('keydown',onDocKey);
   stopLevels=onFxLevels(levels=>{
    const pre=levels.input?.drums;
    if(pre)input.set(pre[0],pre[1]);
   });
   place();
   range.focus?.();
  },
  close(){
   if(sheet.hidden)return;
   sheet.hidden=true;
   scrim.hidden=true;
   button.setAttribute('aria-expanded','false');
   doc.removeEventListener('keydown',onDocKey);
   stopLevels?.();
   stopLevels=null;
   button.focus?.();
  },
  refresh:sync,
  get isOpen(){return !sheet.hidden}
 };
 button.setAttribute('aria-expanded','false');
 sync();
 return api;
}
