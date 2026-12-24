// UI v2 DRUMS: the Drums trim in the DRUM SIDS header (board "column without Boost", E, Edward
// 2026-12-21). The trim is the gain into the Drums effect chain, so it covers all three drum SIDs:
// one "TRIM +24 dB ›" button in the module header, before (?), opens a pop-up with a large Trim
// fader and the Pre-FX meter. Pop-up and FX page edit one value: the pop-up's fader is its own
// range input that writes #fxDrumsTrim (the control the FX page adopts) and follows it.
// Non-modal like the drum LFO pop-up (drum-sheet.js): Esc, Close or a tap outside closes it and
// focus returns to the button. That part is the shared pop-up (popup.js); the look and the place
// are its own.
import {createPopup} from './popup.js?v=__BUILD_ID__';
import {formatSignedDb} from '../master-fx-format.js?v=__BUILD_ID__';
import {onFxLevels} from '../fx-levels.js?v=__BUILD_ID__';
import {onPresetState} from '../preset-library-ui.js?v=__BUILD_ID__';
import {FX_TRIM_ID} from '../fx-chains-dom.js?v=__BUILD_ID__';
import {createInputGroup} from './fx-input.js?v=__BUILD_ID__';

const TITLE='Drums trim';

function el(doc,tag,className='',text=''){
 const node=doc.createElement(tag);
 if(className)node.className=className;
 if(text)node.textContent=text;
 return node;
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

 const help=el(doc,'button','ss-module__help','?');
 help.type='button';
 help.setAttribute('aria-label','Help: '+TITLE.toLowerCase());
 let stopLevels=null;
 const popup=createPopup({anchor:button,title:TITLE,closeName:'Close '+TITLE.toLowerCase(),
  classes:{root:'ss-dsheet ss-dsheet--pop ss-dtrim',head:'ss-module__head ss-dsheet__head',title:'ss-module__title ss-dsheet__title',body:'ss-dsheet__body ss-dtrim__body',
   arrow:'ss-picker__arrow ss-dsheet__arrow',scrim:'ss-pitchsheet__scrim ss-dsheet__scrim ss-dsheet__scrim--clear'},
  extras:[el(doc,'span','ss-dsheet__spacer'),help],arrow:true,mount:host,keep:true,outside:'scrim',place,
  focus:()=>range,
  onOpen(){
   stopLevels=onFxLevels(levels=>{
    const pre=levels.input?.drums;
    if(pre)input.set(pre[0],pre[1]);
   });
  },
  onClose(){
   stopLevels?.();
   stopLevels=null;
  },doc,win});
 const sheet=popup.element,body=popup.holder,arrow=popup.arrow;
 arrow.dataset.side='top';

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
 button.addEventListener('click',()=>api.isOpen?api.close():api.open());
 help.addEventListener('click',()=>onHelp?.('drums-trim'));

 const api={
  button,element:sheet,
  open(){
   sync();
   popup.open();
  },
  close(){popup.close()},
  refresh:sync,
  get isOpen(){return popup.isOpen}
 };
 button.setAttribute('aria-expanded','false');
 sync();
 return api;
}
