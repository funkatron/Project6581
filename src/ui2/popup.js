// The shared pop-up and close button (agents/fx-eq-plan.md, E5; design system: Pop-up, Close
// button). A pop-up is a black panel anchored to the control that opened it: a header with a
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
 * Opens a pop-up next to `anchor`.
 *
 * @param {object} options
 *   anchor   the control that opened it; focus returns here on close
 *   title    the heading text
 *   tabs     optional [{id, label}]: shown as a tab list in the header
 *   body     an element, or with tabs a function (tabId) → element, shown under the header
 *   onClose  called once, after the pop-up has left the page
 *   onTab    called with the tab id when a tab is chosen (not for the first one)
 *   closeName the close button's accessible name; default "Close " + the title in lower case
 * @returns {{element, close(options?), setTab(id), place(), tab()}}
 */
export function openPopup({anchor,title,tabs=null,body,onClose=()=>{},onTab=()=>{},closeName=null,
 doc=globalThis.document,win=globalThis.window}){
 const element=el(doc,'div','ss-pop');
 element.setAttribute('role','dialog');
 element.setAttribute('aria-label',title);
 const head=el(doc,'div','ss-pop__head');
 const heading=el(doc,'h2','ss-pop__title',title);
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
 head.append(close);
 const holder=el(doc,'div','ss-pop__body');
 element.append(head,holder);

 let open=true,shown=null;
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
  if(!open||!anchor?.getBoundingClientRect||!element.getBoundingClientRect)return;
  holder.style.removeProperty('max-height');
  const box=element.getBoundingClientRect(),headBox=head.getBoundingClientRect?.()??{height:0};
  const spot=placePopup({anchor:anchor.getBoundingClientRect(),size:{width:box.width,height:box.height},viewport:viewportRect(doc,win)});
  element.style.setProperty('left',spot.left+'px');
  element.style.setProperty('top',spot.top+'px');
  element.style.setProperty('max-height',spot.maxHeight+'px');
  if(box.height>spot.maxHeight)holder.style.setProperty('max-height',Math.max(0,spot.maxHeight-(headBox.height||0))+'px');
 }
 const onKey=event=>{
  if(event.key!=='Escape'||!open)return;
  event.preventDefault();
  api.close();
 };
 const onOutside=event=>{
  const target=event.target;
  if(!open||element.contains(target)||anchor?.contains?.(target))return;
  api.close({restoreFocus:false});
 };
 const onResize=()=>place();
 const watcher=typeof win?.ResizeObserver==='function'?new win.ResizeObserver(onResize):null;
 // The keyboard drawer going Slim or Full moves the page under the pop-up without a window resize.
 const drawer=doc.querySelector?.('.ss-drawer')??null;
 const drawerWatcher=drawer&&typeof win?.MutationObserver==='function'?new win.MutationObserver(onResize):null;

 const api={
  element,
  tab:()=>current,
  place,
  setTab(id){
   if(!open||id===current||!tabs?.some(tab=>tab.id===id))return;
   current=id;
   showTab();
   place();
   onTab(id);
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
   element.remove();
   anchor?.setAttribute?.('aria-expanded','false');
   if(restoreFocus)anchor?.focus?.();
   onClose();
  }
 };
 close.addEventListener('click',()=>api.close());
 element.addEventListener('keydown',onKey);
 doc.addEventListener('keydown',onKey,true);
 doc.addEventListener('pointerdown',onOutside,true);
 win?.addEventListener?.('resize',onResize);
 win?.addEventListener?.('orientationchange',onResize);
 showTab();
 doc.body.append(element);
 anchor?.setAttribute?.('aria-expanded','true');
 watcher?.observe(element);
 drawerWatcher?.observe(drawer,{attributes:true,attributeFilter:['class']});
 place();
 (tabButtons.find(button=>button.dataset.tab===current)??close).focus?.();
 return api;
}
