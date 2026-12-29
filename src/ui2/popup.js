// The shared pop-up and close button (agents/fx-eq-plan.md, E5 and E5b; design system: Pop-up,
// Close button). A pop-up is a black panel anchored to the control that opened it: a header with a
// title, optional tabs and the close button, then a body. It never extends past an edge of the
// app's viewport: placePopup() shifts it to fit, and a pop-up taller than the viewport sits at the
// top and scrolls its body.
//
// All strings a person can read come from the caller (title, tab labels), except CLOSE_LABEL.

const SVG_NS='http://www.w3.org/2000/svg';
const CLOSE_PATH='M3 3L15 15M15 3L3 15';
/** The start of every close button's accessible name; the caller adds what it closes. */
export const CLOSE_LABEL='Close';
/** Space between the anchor and the pop-up, and between the pop-up and a viewport edge, in px. */
export const POPUP_GAP=6,POPUP_MARGIN=8;

function el(doc,tag,className,text){
 const node=doc.createElement(tag);
 if(className)node.className=className;
 if(text)node.textContent=text;
 return node;
}

/**
 * The one close button (.ss-close): a bordered button with a cross. `name` is its accessible
 * name, such as "Close pitch designer".
 */
export function createCloseButton(doc,name=CLOSE_LABEL){
 const button=el(doc,'button','ss-close');
 button.type='button';
 button.setAttribute('aria-label',name);
 const svg=doc.createElementNS?doc.createElementNS(SVG_NS,'svg'):doc.createElement('svg');
 svg.setAttribute('viewBox','0 0 18 18');
 svg.setAttribute('aria-hidden','true');
 const path=doc.createElementNS?doc.createElementNS(SVG_NS,'path'):doc.createElement('path');
 path.setAttribute('d',CLOSE_PATH);
 svg.append(path);
 button.append(svg);
 return button;
}

/**
 * Where a pop-up goes. `anchor` and `viewport` are rectangles {left, top, right, bottom} in the
 * same coordinates; `size` is the pop-up's {width, height}.
 *
 * It opens below the anchor, left edges lined up. Too low: it moves up. Too far right or left:
 * it moves sideways. Taller than the viewport: it sits at the viewport's top and `maxHeight` is
 * what the viewport leaves, so the caller's body can scroll. Returns {left, top, maxHeight}.
 */
export function placePopup({anchor,size,viewport,gap=POPUP_GAP,margin=POPUP_MARGIN}){
 const room={left:viewport.left+margin,top:viewport.top+margin,right:viewport.right-margin,bottom:viewport.bottom-margin};
 const maxHeight=Math.max(0,room.bottom-room.top);
 const height=Math.min(size.height,maxHeight);
 let top=anchor.bottom+gap;
 if(top+height>room.bottom)top=room.bottom-height;
 if(top<room.top)top=room.top;
 let left=anchor.left;
 if(left+size.width>room.right)left=room.right-size.width;
 if(left<room.left)left=room.left;
 return {left:Math.round(left),top:Math.round(top),maxHeight:Math.round(maxHeight)};
}

function viewportRect(doc,win){
 const box=doc.querySelector?.('main')?.getBoundingClientRect?.();
 if(box&&box.right>box.left&&box.bottom>box.top)return box;
 return {left:0,top:0,right:win?.innerWidth??1366,bottom:win?.innerHeight??1024};
}

/**
 * Where the arrow of a pop-up placed by placePopup() goes: on the pop-up's top edge when the
 * pop-up sits under its anchor, pointing at the anchor's middle. Null when the pop-up had to move
 * over its anchor. `spot` is placePopup()'s result; `offset` is px from the pop-up's left edge.
 */
export function popupArrow({anchor,spot,size}){
 if(spot.top<anchor.bottom)return null;
 const middle=(anchor.left+anchor.right)/2-spot.left-8;
 return {side:'top',offset:Math.round(Math.max(12,Math.min(size.width-28,middle)))};
}

const POPUP_CLASSES=Object.freeze({root:'ss-pop',head:'ss-pop__head',title:'ss-pop__title',body:'ss-pop__body',arrow:'ss-pop__arrow',scrim:'ss-pop__scrim'});
/** With an arrow the pop-up stands this far from its anchor, so the arrow has room. */
const POPUP_ARROW_GAP=12;

/**
 * A pop-up that can be opened and closed many times. openPopup() is the one-shot form.
 *
 * @param {object} options
 *   anchor   the control that opens it; focus returns there on close. open(from) can name another
 *   title    the heading text; label: the dialog's accessible name when it differs from the title
 *   tabs     optional [{id, label}]: shown as a tab list in the header
 *   body     an element, or with tabs a function (tabId) → element, shown under the header.
 *            Without it the caller fills `holder` itself
 *   extras   elements for the header, between the title (and tabs) and the close button
 *   arrow    true: a small arrow that points at the opener (`arrow` in the result)
 *   classes  {root, head, title, body, arrow, scrim}: class names used in place of the ss-pop ones,
 *            for the pop-ups that keep their own look
 *   mount    the element it lives in; default the page body
 *   keep     true: it stays in `mount`, hidden, between openings, so its body keeps its nodes
 *   outside  'pass' (default): a press outside closes it and still reaches what was pressed.
 *            'scrim': a clear layer over `mount` takes the press, which only closes it
 *   place    (popup) → void: the caller's own placement; default placePopup() under the anchor
 *   focus    (popup) → the element that gets focus on open; default the chosen tab, else Close
 *   onOpen   called after it is shown and before it is placed: the place to fill the body
 *   onClose  called once per closing, after it has left the page (or is hidden)
 *   onTab    called with the tab id when a tab is chosen (not for the first one)
 *   closeName the close button's accessible name; default "Close " + the title in lower case
 * @returns {{element, head, heading, holder, closeButton, arrow, scrim, readonly isOpen,
 *   readonly anchor, open(from?), close(options?), setTab(id), place(), tab()}}
 */
export function createPopup({anchor=null,title='',label=null,tabs=null,body=null,extras=[],arrow=false,classes=null,mount=null,keep=false,
 outside='pass',place:placer=null,focus=null,onOpen=()=>{},onClose=()=>{},onTab=()=>{},closeName=null,
 doc=globalThis.document,win=globalThis.window}){
 const names={...POPUP_CLASSES,...classes};
 const parent=mount??doc.body;
 const element=el(doc,'div',names.root);
 element.setAttribute('role','dialog');
 element.setAttribute('aria-label',label??title);
 element.tabIndex=-1;
 const head=el(doc,'div',names.head);
 const heading=el(doc,'h2',names.title,title);
 head.append(heading);
 const tabButtons=[];
 let current=tabs?.[0]?.id??null;
 if(tabs?.length){
  const list=el(doc,'div','ss-pop__tabs');
  list.setAttribute('role','tablist');
  for(const tab of tabs){
   const button=el(doc,'button','ss-pop__tab',tab.label);
   button.type='button';
   button.setAttribute('role','tab');
   button.dataset.tab=tab.id;
   button.addEventListener('click',()=>api.setTab(tab.id));
   tabButtons.push(button);
   list.append(button);
  }
  list.addEventListener('keydown',event=>{
   const step=event.key==='ArrowRight'?1:event.key==='ArrowLeft'?-1:0;
   if(!step)return;
   event.preventDefault();
   const at=tabs.findIndex(tab=>tab.id===current),next=tabs[(at+step+tabs.length)%tabs.length];
   api.setTab(next.id);
   tabButtons[tabs.indexOf(next)].focus?.();
  });
  head.append(list);
 }
 const close=createCloseButton(doc,closeName??CLOSE_LABEL+' '+String(title).toLowerCase());
 head.append(...extras,close);
 const holder=el(doc,'div',names.body);
 element.append(head,holder);
 let pointer=null;
 if(arrow){
  pointer=el(doc,'div',names.arrow);
  pointer.setAttribute('aria-hidden','true');
  element.append(pointer);
 }
 const scrim=outside==='scrim'?el(doc,'div',names.scrim):null;
 if(keep){
  element.hidden=true;
  if(scrim){scrim.hidden=true;parent.append(scrim)}
  parent.append(element);
 }

 let open=false,shown=null,opener=anchor;
 const contentFor=id=>typeof body==='function'?body(id):body;
 function showTab(){
  for(const button of tabButtons){
   const on=button.dataset.tab===current;
   button.setAttribute('aria-selected',String(on));
   button.tabIndex=on?0:-1;
  }
  const next=contentFor(current);
  if(next===shown)return;
  if(shown&&shown.parentNode===holder)holder.removeChild(shown);
  shown=next;
  if(shown)holder.append(shown);
 }
 function place(){
  if(!open)return;
  if(placer){placer(api);return}
  if(!opener?.getBoundingClientRect||!element.getBoundingClientRect)return;
  holder.style.removeProperty('max-height');
  const box=element.getBoundingClientRect(),headBox=head.getBoundingClientRect?.()??{height:0};
  const from=opener.getBoundingClientRect(),size={width:box.width,height:box.height};
  const spot=placePopup({anchor:from,size,viewport:viewportRect(doc,win),gap:pointer?POPUP_ARROW_GAP:POPUP_GAP});
  element.style.setProperty('left',spot.left+'px');
  element.style.setProperty('top',spot.top+'px');
  element.style.setProperty('max-height',spot.maxHeight+'px');
  if(box.height>spot.maxHeight)holder.style.setProperty('max-height',Math.max(0,spot.maxHeight-(headBox.height||0))+'px');
  if(!pointer)return;
  const tip=popupArrow({anchor:from,spot,size});
  pointer.hidden=!tip;
  if(tip){pointer.dataset.side=tip.side;pointer.style.setProperty('left',tip.offset+'px')}
 }
 // Help, or any dialog opened over the pop-up: a press or a key in it is not for the pop-up below.
 const inDialogAbove=target=>{
  const dialog=target?.closest?.('dialog');
  return Boolean(dialog)&&!dialog.contains(element);
 };
 const onKey=event=>{
  if(event.key!=='Escape'||!open||inDialogAbove(event.target))return;
  event.preventDefault();
  api.close();
 };
 // A list opened from inside the pop-up (readout.js, .ss-popover) lives on the page body: a press
 // in it is not a press outside.
 const onOutside=event=>{
  const target=event.target;
  if(!open||element.contains(target)||opener?.contains?.(target)||target?.closest?.('.ss-popover')||inDialogAbove(target))return;
  api.close({restoreFocus:false});
 };
 const onResize=()=>place();
 let watcher=null,drawerWatcher=null;

 const api={
  element,head,heading,holder,closeButton:close,arrow:pointer,scrim,
  get isOpen(){return open},
  get anchor(){return opener},
  tab:()=>current,
  place,
  setTab(id){
   if(!open||id===current||!tabs?.some(tab=>tab.id===id))return;
   current=id;
   showTab();
   place();
   onTab(id);
  },
  open(from=opener){
   if(open)return;
   open=true;
   opener=from;
   showTab();
   if(keep){
    if(scrim)scrim.hidden=false;
    element.hidden=false;
   }else{
    if(scrim)parent.append(scrim);
    parent.append(element);
   }
   opener?.setAttribute?.('aria-expanded','true');
   doc.addEventListener('keydown',onKey,true);
   if(!scrim)doc.addEventListener('pointerdown',onOutside,true);
   win?.addEventListener?.('resize',onResize);
   win?.addEventListener?.('orientationchange',onResize);
   watcher=typeof win?.ResizeObserver==='function'?new win.ResizeObserver(onResize):null;
   watcher?.observe(element);
   // The keyboard drawer going Slim or Full moves the page under the pop-up without a window resize.
   const drawer=doc.querySelector?.('.ss-drawer')??null;
   drawerWatcher=drawer&&typeof win?.MutationObserver==='function'?new win.MutationObserver(onResize):null;
   drawerWatcher?.observe(drawer,{attributes:true,attributeFilter:['class']});
   onOpen(api);
   place();
   (focus?.(api)??tabButtons.find(button=>button.dataset.tab===current)??close).focus?.();
  },
  close({restoreFocus=true}={}){
   if(!open)return;
   open=false;
   doc.removeEventListener('keydown',onKey,true);
   doc.removeEventListener('pointerdown',onOutside,true);
   win?.removeEventListener?.('resize',onResize);
   win?.removeEventListener?.('orientationchange',onResize);
   watcher?.disconnect();
   drawerWatcher?.disconnect();
   watcher=drawerWatcher=null;
   if(keep){
    element.hidden=true;
    if(scrim)scrim.hidden=true;
   }else{
    element.remove();
    scrim?.remove();
   }
   const back=opener;
   back?.setAttribute?.('aria-expanded','false');
   if(restoreFocus)back?.focus?.();
   onClose();
  }
 };
 close.addEventListener('click',()=>api.close());
 scrim?.addEventListener('click',()=>api.close());
 element.addEventListener('keydown',onKey);
 return api;
}

/**
 * Opens a pop-up next to `anchor` and throws it away when it closes. The options are
 * createPopup()'s; see there.
 * @returns the pop-up, already open
 */
export function openPopup(options){
 const popup=createPopup(options);
 popup.open();
 return popup;
}
