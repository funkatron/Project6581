// MIDI map mode (as Ableton Live's): MAP tints every mappable control, tags
// mapped ones with the controller control that drives them, and while it is on
// a tap selects a control (without changing it) and the next control change
// from the controller is assigned to it. Mappings apply only outside map mode.
//
// The tint and tags are an overlay laid over the controls (pointer-events off),
// so no control reflows; taps are caught in the capture phase before any
// control's own listeners.
import {mappableTargets,controlKey,visualFor,controlLabel} from './midi-map-targets.js?v=__BUILD_ID__';
import {announceStatus} from './status-messages.js?v=__BUILD_ID__';

/** Control changes map mode never learns: sustain (CC64) keeps holding notes. */
export const UNLEARNABLE_CCS=Object.freeze([64]);
const LAYOUT_INTERVAL_MS=400;

/**
 * Pure learning step: assign a control change to the selected target.
 * Returns the new mapping list (one mapping per control change and per target).
 */
export function assignMapping(mappings,{channel,cc,key,kind,label,msg='cc'}){
 const rest=mappings.filter(m=>!(m.channel===channel&&m.cc===cc&&(m.msg??'cc')===msg)&&m.key!==key);
 return [...rest,{channel,cc,key,kind,label,msg}];
}

/** Tags for the overlay: key → {text, title, profile}. User mappings win over the profile's. */
export function mappingTags({mappings,profileTags=[],ccName}){
 const tags=new Map();
 const userCcs=new Set(mappings.filter(m=>(m.msg??'cc')==='cc').map(m=>m.channel+':'+m.cc));
 for(const tag of profileTags){
  if(userCcs.has(tag.channel+':'+tag.cc))continue;
  tags.set(tag.key,{text:tag.short,title:tag.label+' (controller default)',profile:true});
 }
 for(const m of mappings){
  const msg=m.msg??'cc';
  tags.set(m.key,{text:ccName(m.channel,m.cc,{short:true,msg}),title:ccName(m.channel,m.cc,{msg}),profile:false});
 }
 return tags;
}

/**
 * @param {object} options
 * @param {Document} options.doc
 * @param {Window} options.win
 * @param {()=>Array} options.getMappings the current controller's mappings
 * @param {(list:Array)=>void} options.setMappings save them
 * @param {()=>Array} [options.getProfileTags] [{key, channel, cc, label, short}] for built-in mappings
 * @param {(channel:number,cc:number,opts?:{short?:boolean})=>string} options.ccName
 * @param {()=>{ready:boolean,controller:string}} options.midiState MIDI on and which controller
 * @param {()=>Array<{key:string,visual:Element}>} [options.getDisplayTargets] controls that only show
 *   their controller default (e.g. the on-screen drum pads, played by the Launchkey pads); not mappable
 */
export function createMidiMapMode({doc,win,getMappings,setMappings,getProfileTags=()=>[],ccName,midiState,toggle=null,getDisplayTargets=()=>[]}){
 let active=false,selected=null,message='',timer=null,frame=0;
 let targets=[];
 const layer=doc.createElement('div');
 layer.id='midiMapLayer';
 layer.className='ss-map-layer';
 layer.hidden=true;
 const boxes=doc.createElement('div');
 boxes.className='ss-map-boxes';
 boxes.setAttribute('aria-hidden','true');
 const banner=doc.createElement('div');
 banner.className='ss-map-banner';
 banner.setAttribute('role','status');
 const text=doc.createElement('span');
 text.className='ss-map-banner__text';
 const clear=doc.createElement('button');
 clear.type='button';clear.className='ss-map-banner__btn';clear.textContent='Clear';
 const done=doc.createElement('button');
 done.type='button';done.className='ss-map-banner__btn';done.textContent='Done';
 banner.append(text,clear,done);
 layer.append(boxes,banner);
 doc.body.append(layer);

 const selectedMapping=()=>selected&&getMappings().find(m=>m.key===selected.key);
 function renderBanner(){
  const midi=midiState();
  let line=message;
  if(!line){
   if(!midi.ready)line='MIDI map · MIDI input is off: turn it on in Prefs → MIDI controller.';
   else if(!selected)line='MIDI map · Tap a highlighted control, then move or press a control on the '+midi.controller+'.';
   else{
    const m=selectedMapping();
    line=selected.label+(m?' ← '+ccName(m.channel,m.cc,{msg:m.msg??'cc'}):'')+' · Move or press a control on the controller.';
   }
  }
  text.textContent=line;
  clear.disabled=!selectedMapping();
 }
 function layout(){
  frame=0;
  if(!active)return;
  targets=mappableTargets(doc);
  const tags=mappingTags({mappings:getMappings(),profileTags:getProfileTags(),ccName});
  const nodes=[];
  // Display-only controls: boxed and tagged only when they have a controller default.
  const shown=[...targets,...getDisplayTargets().filter(target=>tags.has(target.key)).map(target=>({...target,display:true}))];
  for(const target of shown){
   const rect=target.visual.getBoundingClientRect();
   if(rect.width<2||rect.height<2||rect.bottom<0||rect.top>(win.innerHeight??Infinity))continue;
   const box=doc.createElement('div');
   box.className='ss-map-box';
   // 1 px inside the control, so neighbours' boxes never touch.
   box.style.left=(rect.left+1)+'px';box.style.top=(rect.top+1)+'px';
   box.style.width=(rect.width-2)+'px';box.style.height=(rect.height-2)+'px';
   const tag=tags.get(target.key);
   if(target.display)box.classList.add('is-display');
   if(tag){
    box.classList.add(tag.profile?'is-profile':'is-mapped');
    const label=doc.createElement('span');
    label.className='ss-map-tag';
    label.textContent=tag.text;
    box.title=tag.title;
    box.append(label);
   }
   if(selected?.key===target.key)box.classList.add('is-selected');
   nodes.push(box);
  }
  boxes.replaceChildren(...nodes);
  renderBanner();
 }
 function schedule(){
  if(active&&!frame)frame=(win.requestAnimationFrame??(fn=>setTimeout(fn,16)))(layout);
 }
 // The tapped mappable control, if any: its fader skin or the button itself.
 function targetAt(node){
  for(const target of targets)if(target.visual.contains?.(node)||target.element===node)return target;
  // Not laid out yet (a page just switched): look it up directly.
  for(const target of mappableTargets(doc))if(target.visual.contains?.(node))return target;
  return null;
 }
 function swallow(event){
  if(!active||banner.contains(event.target)||event.target===toggle||toggle?.contains?.(event.target))return;
  const target=targetAt(event.target);
  if(!target)return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if(event.type==='pointerdown'){
   selected={key:target.key,kind:target.kind,label:target.label};
   message='';
   layout();
  }
 }
 function onKey(event){
  if(!active)return;
  if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();setActive(false)}
  else if((event.key==='Delete'||event.key==='Backspace')&&selected&&!event.target.closest?.('input,textarea,select')){
   event.preventDefault();clearSelected();
  }
 }
 const capture={capture:true};
 function listen(on){
  const method=on?'addEventListener':'removeEventListener';
  for(const type of ['pointerdown','mousedown','touchstart','click','dblclick','contextmenu'])win[method](type,swallow,{capture:true,passive:false});
  win[method]('keydown',onKey,capture);
  win[method]('scroll',schedule,{capture:true,passive:true});
  win[method]('resize',schedule);
  // Page switches and re-rendered cards move controls; re-lay out after any tap.
  win[method]('pointerup',schedule,capture);
 }
 function setActive(next){
  next=Boolean(next);
  if(next===active)return active;
  active=next;
  selected=null;message='';
  layer.hidden=!active;
  doc.documentElement.classList.toggle('midi-map',active);
  toggle?.setAttribute('aria-pressed',String(active));
  listen(active);
  if(active){layout();timer=setInterval(schedule,LAYOUT_INTERVAL_MS)}
  else{clearInterval(timer);timer=null;boxes.replaceChildren()}
  return active;
 }
 function clearSelected(){
  if(!selected)return false;
  const before=getMappings();
  const after=before.filter(m=>m.key!==selected.key);
  if(after.length===before.length)return false;
  setMappings(after);
  message=selected.label+' unmapped. Tap another control.';
  announceStatus('Unmapped: '+selected.label);
  layout();
  return true;
 }
 /**
  * A control change (msg 'cc') or note (msg 'note', `pressed` for a note-on) while map mode
  * is on: learned if a control is selected; consumed (true) unless unlearnable. Notes are
  * learned on press only, and never play while mapping.
  */
 function learn(channel,cc,{msg='cc',pressed=true}={}){
  if(!active||(msg==='cc'&&UNLEARNABLE_CCS.includes(cc)))return false;
  if(!selected||!pressed)return true;
  setMappings(assignMapping(getMappings(),{channel,cc,key:selected.key,kind:selected.kind,label:selected.label,msg}));
  message=selected.label+' ← '+ccName(channel,cc,{msg})+'. Tap another control, or Done.';
  announceStatus('Mapped: '+selected.label+' ← '+ccName(channel,cc,{msg}));
  layout();
  return true;
 }
 clear.addEventListener('click',clearSelected);
 done.addEventListener('click',()=>setActive(false));
 toggle?.addEventListener('click',()=>setActive(!active));
 return {
  get active(){return active},
  get selected(){return selected},
  setActive,learn,clearSelected,refresh:schedule,
  /** For tests: select a control as a tap would. */
  select(element){
   const key=controlKey(element);
   if(!key)return false;
   selected={key,kind:element.type==='range'?'slider':'button',label:controlLabel(element)};
   message='';
   if(active)layout();
   return true;
  },
  visualFor
 };
}
