import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createFakeDocument,fire} from './fixtures/ui2-fake-dom.mjs';
import {createCloseButton,createPopup,openPopup,placePopup,popupArrow,POPUP_GAP,POPUP_MARGIN} from '../src/ui2/popup.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const VIEW={left:0,top:0,right:1366,bottom:1024};
const box=(left,top,width,height)=>({left,top,right:left+width,bottom:top+height,width,height});
const inside=(spot,size,view)=>spot.left>=view.left&&spot.top>=view.top&&spot.left+size.width<=view.right&&spot.top+Math.min(size.height,spot.maxHeight)<=view.bottom;

test('placePopup: with room below, it sits under the anchor with left edges lined up',()=>{
 const spot=placePopup({anchor:box(400,200,120,24),size:{width:354,height:300},viewport:VIEW});
 assert.deepEqual({left:spot.left,top:spot.top},{left:400,top:224+POPUP_GAP});
});

test('placePopup: too low, it moves up and stays inside the viewport',()=>{
 const size={width:354,height:420},spot=placePopup({anchor:box(400,800,120,24),size,viewport:VIEW});
 assert.equal(spot.top,1024-POPUP_MARGIN-420);
 assert.ok(inside(spot,size,VIEW));
});

test('placePopup: too far right or left, it moves sideways',()=>{
 const size={width:354,height:200};
 const right=placePopup({anchor:box(1300,100,60,24),size,viewport:VIEW});
 assert.equal(right.left,1366-POPUP_MARGIN-354);
 const left=placePopup({anchor:box(-40,100,60,24),size,viewport:VIEW});
 assert.equal(left.left,POPUP_MARGIN);
 assert.ok(inside(right,size,VIEW)&&inside(left,size,VIEW));
});

test('placePopup: taller than the viewport, it sits at the top and maxHeight is what the viewport leaves',()=>{
 const spot=placePopup({anchor:box(400,500,120,24),size:{width:354,height:2000},viewport:VIEW});
 assert.equal(spot.top,POPUP_MARGIN);
 assert.equal(spot.maxHeight,1024-2*POPUP_MARGIN);
});

test('placePopup: a viewport that does not start at 0,0 (the app letterboxed in the window)',()=>{
 const view={left:100,top:50,right:1100,bottom:800},size={width:354,height:400};
 const spot=placePopup({anchor:box(900,700,120,24),size,viewport:view});
 assert.ok(inside(spot,size,view));
});

test('close button: one class, a name, and a cross that is hidden from assistive technology',()=>{
 const doc=createFakeDocument(),button=createCloseButton(doc,'Close pitch designer');
 assert.equal(button.tagName,'BUTTON');
 assert.equal(button.type,'button');
 assert.ok(button.classList.contains('ss-close'));
 assert.equal(button.getAttribute('aria-label'),'Close pitch designer');
 assert.equal(button.children[0].getAttribute('aria-hidden'),'true');
});

function opened({tabs=null,body=null}={}){
 const doc=createFakeDocument(),anchor=doc.createElement('button'),closed=[],tabbed=[];
 doc.body.append(anchor);
 const content=body??doc.createElement('div');
 const popup=openPopup({anchor,title:'Synth EQ',tabs,body:content,onClose:()=>closed.push(true),onTab:id=>tabbed.push(id),doc,win:{innerWidth:1366,innerHeight:1024}});
 const find=(node,test)=>{if(test(node))return node;for(const child of node.children){const hit=find(child,test);if(hit)return hit}return null};
 return {doc,anchor,popup,closed,tabbed,content,find:test=>find(popup.element,test)};
}

test('openPopup: a dialog with the title, the body and a close button, on the page',()=>{
 const {doc,anchor,popup,content,find}=opened();
 assert.equal(popup.element.getAttribute('role'),'dialog');
 assert.equal(popup.element.parentNode,doc.body);
 assert.equal(anchor.getAttribute('aria-expanded'),'true');
 assert.ok(popup.element.contains(content));
 assert.ok(find(node=>node.classList.contains('ss-close')));
});

test('openPopup: Escape closes it once and focus returns to the anchor',()=>{
 const {doc,anchor,popup,closed}=opened();
 fire(popup.element,'keydown',{key:'Escape'});
 assert.equal(popup.element.parentNode,null);
 assert.equal(doc.activeElement,anchor);
 assert.equal(anchor.getAttribute('aria-expanded'),'false');
 assert.deepEqual(closed,[true]);
 fire(doc,'keydown',{key:'Escape'});
 popup.close();
 assert.deepEqual(closed,[true],'closing twice calls onClose once');
});

test('openPopup: the close button closes it; a press outside closes it without moving focus',()=>{
 const first=opened();
 fire(first.find(node=>node.classList.contains('ss-close')),'click');
 assert.deepEqual(first.closed,[true]);
 assert.equal(first.doc.activeElement,first.anchor);
 const second=opened(),other=second.doc.createElement('div');
 second.doc.body.append(other);
 second.doc.activeElement=other;
 const press=new Event('pointerdown');
 Object.defineProperty(press,'target',{value:other});
 second.doc.dispatchEvent(press);
 assert.deepEqual(second.closed,[true]);
 assert.equal(second.doc.activeElement,other);
});

test('openPopup: a press inside it or on its anchor does not close it',()=>{
 const {doc,anchor,closed,content}=opened();
 for(const target of [content,anchor]){
  const press=new Event('pointerdown');
  Object.defineProperty(press,'target',{value:target});
  doc.dispatchEvent(press);
 }
 assert.deepEqual(closed,[]);
});

test('openPopup: tabs show one body at a time and report the choice',()=>{
 const doc0=createFakeDocument(),bands=doc0.createElement('div'),fit=doc0.createElement('div');
 const {popup,tabbed,find}=opened({tabs:[{id:'bands',label:'BANDS'},{id:'fit',label:'FIT'}],body:id=>id==='fit'?fit:bands});
 const tab=id=>find(node=>node.dataset.tab===id);
 assert.equal(find(node=>node.getAttribute('role')==='tablist')!==null,true);
 assert.equal(tab('bands').getAttribute('aria-selected'),'true');
 assert.ok(popup.element.contains(bands)&&!popup.element.contains(fit));
 fire(tab('fit'),'click');
 assert.equal(popup.tab(),'fit');
 assert.equal(tab('fit').getAttribute('aria-selected'),'true');
 assert.equal(tab('bands').getAttribute('aria-selected'),'false');
 assert.ok(popup.element.contains(fit)&&!popup.element.contains(bands));
 assert.deepEqual(tabbed,['fit']);
 popup.setTab('nope');
 assert.equal(popup.tab(),'fit');
});

test('openPopup: place() puts it inside the viewport from the measured boxes',()=>{
 const {anchor,popup}=opened();
 anchor.rect=box(1200,950,100,24);
 popup.element.rect=box(0,0,354,420);
 popup.place();
 assert.equal(popup.element.style.getPropertyValue('left'),(1366-POPUP_MARGIN-354)+'px');
 assert.equal(popup.element.style.getPropertyValue('top'),(1024-POPUP_MARGIN-420)+'px');
});

test('popupArrow: on the top edge under the middle of the anchor, kept off the corners, none when the pop-up covers the anchor',()=>{
 const size={width:354,height:300},anchor=box(400,200,120,24);
 assert.deepEqual(popupArrow({anchor,spot:{left:400,top:236},size}),{side:'top',offset:52});
 assert.equal(popupArrow({anchor,spot:{left:100,top:236},size}).offset,354-28);
 assert.equal(popupArrow({anchor,spot:{left:455,top:236},size}).offset,12);
 assert.equal(popupArrow({anchor,spot:{left:400,top:100},size}),null);
});

function kept({outside='pass',place=null,focus=null}={}){
 const doc=createFakeDocument(),host=doc.createElement('section'),anchor=doc.createElement('button'),other=doc.createElement('button');
 const extra=doc.createElement('button'),inner=doc.createElement('input'),log=[];
 doc.body.append(host,anchor,other);
 const popup=createPopup({anchor,title:'Drums trim',extras:[extra],arrow:true,mount:host,keep:true,outside,place,focus:focus?()=>inner:null,
  classes:{root:'sheet',scrim:'veil'},onOpen:p=>{log.push('open');p.holder.append(inner)},onClose:()=>log.push('close'),doc,win:{innerWidth:1366,innerHeight:1024}});
 return {doc,host,anchor,other,extra,inner,log,popup};
}

test('createPopup, kept: it lives hidden in its parent, opens and closes many times, and keeps its body',()=>{
 const {host,anchor,inner,log,popup}=kept();
 assert.equal(popup.element.parentNode,host);
 assert.equal(popup.element.hidden,true);
 assert.equal(popup.isOpen,false);
 assert.ok(popup.element.classList.contains('sheet')&&!popup.element.classList.contains('ss-pop'),'the class from the caller replaces the shared one');
 for(let round=0;round<2;round++){
  popup.open();
  assert.equal(popup.isOpen,true);
  assert.equal(popup.element.hidden,false);
  assert.equal(anchor.getAttribute('aria-expanded'),'true');
  popup.close();
  assert.equal(popup.element.hidden,true);
  assert.equal(popup.element.parentNode,host,'still in the page');
  assert.ok(popup.holder.contains(inner),'the body keeps its nodes');
  assert.equal(anchor.getAttribute('aria-expanded'),'false');
 }
 assert.deepEqual(log,['open','close','open','close']);
});

test('createPopup: header extras sit before the close button, and the arrow is part of the pop-up',()=>{
 const {extra,popup}=kept();
 const head=popup.head.children;
 assert.equal(head[head.length-1],popup.closeButton);
 assert.equal(head[head.length-2],extra);
 assert.equal(popup.arrow.parentNode,popup.element);
 assert.equal(popup.arrow.getAttribute('aria-hidden'),'true');
});

test('createPopup: focus goes where the caller says, and open(from) names the control focus returns to',()=>{
 const {doc,other,inner,anchor,popup}=kept({focus:true});
 popup.open(other);
 assert.equal(doc.activeElement,inner);
 assert.equal(popup.anchor,other);
 assert.equal(other.getAttribute('aria-expanded'),'true');
 fire(doc,'keydown',{key:'Escape'});
 assert.equal(popup.isOpen,false);
 assert.equal(doc.activeElement,other);
 assert.equal(anchor.getAttribute('aria-expanded'),null);
});

test('createPopup, outside scrim: a press on the scrim closes it and returns focus; a press elsewhere on the page does not close it',()=>{
 const {doc,host,anchor,other,popup}=kept({outside:'scrim'});
 assert.equal(popup.scrim.parentNode,host);
 assert.equal(popup.scrim.hidden,true);
 popup.open();
 assert.equal(popup.scrim.hidden,false);
 const press=new Event('pointerdown');
 Object.defineProperty(press,'target',{value:other});
 doc.dispatchEvent(press);
 assert.equal(popup.isOpen,true);
 fire(popup.scrim,'click');
 assert.equal(popup.isOpen,false);
 assert.equal(popup.scrim.hidden,true);
 assert.equal(doc.activeElement,anchor);
});

test('a dialog open over the pop-up, such as Help: a press or Escape in it leaves the pop-up open',()=>{
 const {doc,popup}=opened(),dialog=doc.createElement('dialog');
 doc.body.append(dialog);
 const send=(type,target,init={})=>{
  const event=Object.assign(new Event(type,{cancelable:true}),init);
  Object.defineProperty(event,'target',{value:target});
  doc.dispatchEvent(event);
 };
 const above={closest:selector=>selector==='dialog'?dialog:null};
 send('pointerdown',above);
 assert.equal(popup.isOpen,true,'after the press');
 send('keydown',above,{key:'Escape'});
 assert.equal(popup.isOpen,true,'after Escape in the dialog');
 send('keydown',popup.element,{key:'Escape'});
 assert.equal(popup.isOpen,false);
});

test('createPopup, outside pass: a press in a list opened from the pop-up is not a press outside',()=>{
 const {doc,other,popup}=kept();
 popup.open();
 const inList=new Event('pointerdown');
 Object.defineProperty(inList,'target',{value:{closest:selector=>selector==='.ss-popover'?{}:null}});
 doc.dispatchEvent(inList);
 assert.equal(popup.isOpen,true);
 const out=new Event('pointerdown');
 Object.defineProperty(out,'target',{value:other});
 doc.dispatchEvent(out);
 assert.equal(popup.isOpen,false);
});

test('createPopup: placement by the caller replaces the shared one, and only runs while open',()=>{
 const calls=[],{popup}=kept({place:p=>calls.push(p.isOpen)});
 popup.place();
 assert.deepEqual(calls,[]);
 popup.open();
 popup.place();
 assert.deepEqual(calls,[true,true]);
 assert.equal(popup.element.style.getPropertyValue('left'),'');
});

test('openPopup with an arrow: it stands further from its anchor and the arrow points at the middle of the anchor',()=>{
 const doc=createFakeDocument(),anchor=doc.createElement('button');
 doc.body.append(anchor);
 const popup=openPopup({anchor,title:'Synth EQ',arrow:true,body:doc.createElement('div'),doc,win:{innerWidth:1366,innerHeight:1024}});
 anchor.rect=box(400,200,120,24);
 popup.element.rect=box(0,0,354,300);
 popup.place();
 assert.ok(parseFloat(popup.element.style.getPropertyValue('top'))>224+POPUP_GAP);
 assert.equal(popup.arrow.dataset.side,'top');
 assert.equal(popup.arrow.style.getPropertyValue('left'),'52px');
 assert.equal(popup.arrow.hidden,false);
 anchor.rect=box(400,900,120,24);
 popup.place();
 assert.equal(popup.arrow.hidden,true,'no arrow when the pop-up had to cover its anchor');
});

test('the LFO picker, the drum pop-up and Drums trim are the shared pop-up; the pitch designer stays a sheet',()=>{
 for(const file of ['lfo-picker.js','drum-sheet.js','drums-trim-sheet.js']){
  const src=read('src/ui2/'+file);
  assert.match(src,/createPopup\(\{/,file);
  assert.doesNotMatch(src,/addEventListener\('(keydown|pointerdown)'/,file+' has no close handling of its own');
 }
 for(const file of ['drum-sheet.js','drums-trim-sheet.js'])assert.match(read('src/ui2/'+file),/mount:host,keep:true,outside:'scrim'/,file);
 assert.doesNotMatch(read('src/ui2/pitch-sheet.js'),/createPopup/);
});

test('every close button in the app is the shared one',()=>{
 const html=read('index.html');
 const buttons=html.match(/<button[^>]*aria-label="Close[^"]*"[^>]*>/g)??[];
 assert.ok(buttons.length>=7,'the libraries, Preferences, the chord picker and Help');
 for(const button of buttons)assert.match(button,/class="ss-close"/,button);
 // The pitch designer makes its own; the other three get theirs from createPopup.
 for(const file of ['lfo-picker','pitch-sheet','drum-sheet','drums-trim-sheet']){
  const src=read('src/ui2/'+file+'.js');
  assert.match(src,file==='pitch-sheet'?/const close=createCloseButton\(doc/:/createPopup\(\{/,file);
  assert.doesNotMatch(src,/__close/,file);
 }
 for(const css of ['src/ui2/pages.css','src/ui2/shell.css','src/v1-base.css'])
  assert.doesNotMatch(read(css),/(picker|pitchsheet|dsheet)__close|#(studioHelp|preferences|preset|drumKit|gameSequence|drumGroove)Close\{/,css);
});
