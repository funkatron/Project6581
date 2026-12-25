// The EQ section's own parts on the FX page (agents/fx-eq-plan.md, E6): the ADV button in
// the section's header and the pop-up it opens, with the bands' Hz and Q faders. The three gain
// faders stay on the panel; page-fx.js mounts those.
//
// The app reads every native input by id from the document, so the four ranges never leave the
// page: the pop-up's body is built once and waits in a hidden holder inside the section. Opening
// moves the body into the pop-up, and closing moves it back.
import {MASTER_FX_RANGE_FORMATS} from '../master-fx-format.js?v=__BUILD_ID__';
import {EQ_HIGH_HZ,EQ_LOW_HZ,EQ_MID_HZ,EQ_MID_Q} from '../fx-eq.js?v=__BUILD_ID__';
import {mountFader} from './fader.js?v=__BUILD_ID__';
import {openPopup} from './popup.js?v=__BUILD_ID__';
import {FX_EQ_SECTION,compactValue} from './fx-logic.js?v=__BUILD_ID__';

/** Every string a person reads or hears from this file. */
const TEXT=Object.freeze({
 advanced:'Adv',
 buttonName:chain=>chain+' EQ advanced: frequency and Q',
 title:chain=>chain+' EQ · Advanced',
 closeName:chain=>'Close '+chain+' EQ advanced',
 bands:Object.freeze({low:'Low',mid:'Mid',high:'High'})
});
/** What a double-tap on each fader returns it to. */
const DEFAULTS=Object.freeze({EqLowFreq:EQ_LOW_HZ.default,EqMidFreq:EQ_MID_HZ.default,EqMidQ:EQ_MID_Q.default,EqHighFreq:EQ_HIGH_HZ.default});

function el(doc,tag,className,text=''){
 const node=doc.createElement(tag);
 node.className=className;
 if(text)node.textContent=text;
 return node;
}

/**
 * Adds ADVANCED to an EQ section's header and builds its pop-up.
 *
 * @param {object} options
 *   chain   the chain from FX_CHAINS (title, prefix, tint)
 *   module  the section's createModule() result; the button goes in `head`, the holder in `body`
 *   $       id → element
 *   keep    (skin) → skin: page-fx.js refreshes every kept skin after a preset load
 * @returns {{button, holder, body, faders, readonly popup}} `popup` is null while closed
 */
export function mountEqSection({chain,module,$,doc=globalThis.document,win=globalThis.window,keep=skin=>skin}){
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
  body.append(group);
 }
 const holder=el(doc,'div','ss-eq-adv-holder');
 holder.hidden=true;
 holder.append(body);
 module.body.append(holder);

 let popup=null;
 button.addEventListener('click',()=>{
  if(popup){popup.close();return}
  popup=openPopup({anchor:button,title:TEXT.title(chain.title),closeName:TEXT.closeName(chain.title),body,arrow:true,doc,win,
   onClose:()=>{popup=null;holder.append(body)}});
 });
 return {button,holder,body,faders,get popup(){return popup}};
}
