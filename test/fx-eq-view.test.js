import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createFakeDocument,rangeInput,fire} from './fixtures/ui2-fake-dom.mjs';
import {createEqListen,mountEqSection,readEq} from '../src/ui2/fx-eq-view.js';
import {mountFader} from '../src/ui2/fader.js';
// With the app's own suffix: without it this would be a second copy, with an engine of its own.
import {setEqEngine} from '../src/fx-eq-engine.js?v=__BUILD_ID__';
import {createModule} from '../src/ui2/module.js';
import {FX_CHAINS,FX_EQ_SECTION} from '../src/ui2/fx-logic.js';
import {fxCopyId} from '../src/fx-chains-dom.js';
import {EQ_HIGH_HZ,EQ_LOW_HZ,EQ_MID_HZ,EQ_MID_Q,EQ_SHELF_Q} from '../src/fx-eq.js';
import {xAtHz,yAtDb} from '../src/fx-eq-curve.js';
import {FIT_BANDS_HZ} from '../src/fx-eq-fit.js';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const RANGES={EqLowFreq:EQ_LOW_HZ,EqLowQ:EQ_SHELF_Q,EqMidFreq:EQ_MID_HZ,EqMidQ:EQ_MID_Q,EqHighFreq:EQ_HIGH_HZ,EqHighQ:EQ_SHELF_Q};
const ADVANCED_IDS=FX_EQ_SECTION.advanced.map(item=>item.id);
const chains=FX_CHAINS.filter(chain=>chain.key!=='master');

/** A canvas whose 2D context counts the paths drawn on it. */
function countingCanvases(doc){
 const make=doc.createElement,canvases=[];
 doc.createElement=tag=>{
  const node=make(tag);
  if(tag!=='canvas')return node;
  node.rect={left:0,top:0,right:330,bottom:180,width:330,height:180};
  node.paths=0;node.dots=0;
  const noop=()=>{};
  node.getContext=()=>({setTransform:noop,clearRect:noop,moveTo:noop,lineTo:noop,stroke:noop,fill:noop,
   beginPath(){node.paths++},arc(x,y){node.dots++;node.lastDot={x,y}},setLineDash(dash){if(dash.length)node.dashed=(node.dashed??0)+1}});
  canvases.push(node);
  return node;
 };
 return canvases;
}

/** A page with the chain's real EQ controls (read from index.html) waiting in a natives holder. */
function mounted(chain,{name='eq',spectrum=null,listen=null,onHelp=null,win={innerWidth:1366,innerHeight:1024}}={}){
 const doc=createFakeDocument(),natives=doc.createElement('div'),kept=[];
 countingCanvases(doc);
 doc.body.append(natives);
 const enabled=doc.createElement('input');
 enabled.type='checkbox';enabled.id=chain.prefix+fxCopyId(FX_EQ_SECTION.enabledId,name);
 natives.append(enabled);
 for(const item of [...FX_EQ_SECTION.faders,...FX_EQ_SECTION.advanced]){
  const id=chain.prefix+item.id,tag=new RegExp('<input id="'+id+'"[^>]*>').exec(html)[0];
  const attr=name=>new RegExp('\\b'+name+'="([^"]+)"').exec(tag)[1];
  const input=rangeInput(doc,{min:attr('min'),max:attr('max'),step:attr('step'),value:attr('value')});
  input.id=chain.prefix+fxCopyId(item.id,name);
  natives.append(input);
 }
 const module=createModule({title:'EQ',helpKey:'fx-eq',onHelp(){},doc}),top=doc.createElement('div');
 module.body.append(top);
 doc.body.append(module.element);
 const $=id=>doc.getElementById(id);
 // With Listen, the three gain faders are on the panel as page-fx.js mounts them.
 const gains={};
 if(listen){
  const row=doc.createElement('div');
  module.body.append(row);
  for(const item of FX_EQ_SECTION.faders){const range=$(chain.prefix+fxCopyId(item.id,name));row.append(range);gains[item.band]=mountFader(range,{label:item.label,doc})}
 }
 const eq=mountEqSection({chain,name,module,top,spectrum,listen:typeof listen==='function'?listen({$,doc,win}):listen,gains,onHelp,$,doc,win,keep:skin=>{kept.push(skin);return skin}});
 return {doc,module,top,eq,kept,enabled,gains,win};
}
const allFound=(doc,chain)=>ADVANCED_IDS.every(id=>doc.getElementById(chain.prefix+id)?.id===chain.prefix+id);

test('EQ section: ADV is a button for a dialog, before the help button in the header',()=>{
 for(const chain of chains){
  const {module,eq}=mounted(chain),kids=module.head.children;
  assert.equal(eq.button.tagName,'BUTTON');
  assert.equal(eq.button.type,'button');
  assert.equal(eq.button.getAttribute('aria-haspopup'),'dialog');
  assert.equal(eq.button.getAttribute('aria-expanded'),'false');
  assert.ok(eq.button.getAttribute('aria-label').toLowerCase().split(/\W+/).includes(eq.button.textContent.toLowerCase()),'its name holds the text it shows');
  assert.equal(kids.indexOf(eq.button),kids.findIndex(node=>node.classList.contains('ss-module__help'))-1);
 }
});

test('EQ pop-up body: Gain, Hz and Q faders, grouped by band, with the EQ\'s own ranges',()=>{
 for(const chain of chains){
  const {doc,eq,kept}=mounted(chain);
  assert.deepEqual(Object.keys(eq.faders),ADVANCED_IDS);
  assert.equal(kept.length,12,'page-fx.js refreshes the nine faders, the two curves and Fit\'s Undo after a preset load');
  for(const id of ADVANCED_IDS){
   const {input}=eq.faders[id],range=RANGES[id];
   assert.equal(input.id,chain.prefix+id);
   assert.deepEqual([Number(input.min),Number(input.max),Number(input.step),Number(input.value)],[range.min,range.max,range.step,range.default],id);
   assert.equal(input.dataset.curve,'log',id+' travels on a log curve');
   assert.ok(eq.body.contains(input));
  }
  const groups=eq.body.find(node=>node.classList.contains('ss-eq-adv__bands')).children;
  assert.deepEqual(groups.map(group=>group.dataset.band),['low','mid','high']);
  assert.deepEqual(groups.map(group=>group.findAll(node=>node.type==='range').length),[3,3,3]);
  assert.ok(groups.every(group=>group.getAttribute('role')==='group'&&group.getAttribute('aria-label')));
  for(const {id,band} of FX_EQ_SECTION.faders){
   const native=doc.getElementById(chain.prefix+id),twin=eq.twins[band].input;
   assert.ok(!eq.body.contains(native),'the real gain control stays on the panel');
   assert.equal(groups.find(group=>group.dataset.band===band).find(node=>node.type==='range'),twin,'Gain comes first');
   assert.deepEqual([twin.min,twin.max,twin.step,twin.value],[native.min,native.max,native.step,native.value]);
   assert.ok(!twin.id,'it takes no id from the real control');
   assert.ok(twin.getAttribute('aria-label'));
  }
 }
});

test('EQ pop-up Gain: a move is an edit of the real control, and the real control\'s edits show in it',()=>{
 for(const chain of chains){
  const {doc,eq}=mounted(chain),native=doc.getElementById(chain.prefix+'EqMidGain'),twin=eq.twins.mid.input;
  const heard=[];
  for(const type of ['input','change'])native.addEventListener(type,()=>heard.push(type+' '+native.value));
  twin.value='-4.5';fire(twin,'input');
  assert.equal(native.value,'-4.5');
  fire(twin,'change');
  assert.deepEqual(heard,['input -4.5','change -4.5'],'the app hears each edit once');
  native.value='3';fire(native,'input');
  assert.equal(twin.value,'3','the panel\'s fader moves this one');
  native.value='6';eq.twins.mid.refresh();
  assert.equal(twin.value,'6','and so does a preset load, which fires no event');
  assert.equal(doc.getElementById(chain.prefix+'EqLowGain').value,'0','the other bands stay');
 }
});

test('EQ curve: a dot is dragged sideways for Hz and up or down for Gain, as edits of the real controls',()=>{
 for(const chain of chains){
  const {doc,eq}=mounted(chain),canvas=eq.curves.large.element,{width,height}=canvas.rect,heard=[];
  const input=name=>doc.getElementById(chain.prefix+name),value=name=>Number(input(name).value);
  for(const name of ['EqMidFreq','EqMidGain','EqLowGain'])for(const type of ['input','change'])input(name).addEventListener(type,()=>heard.push(type+' '+name));
  const at=(hz,db)=>({clientX:xAtHz(hz,width),clientY:yAtDb(db,height,15),pointerId:7,button:0});
  // Pressed a little off the dot: it keeps that distance and does not jump.
  const press=at(1000,0);press.clientX+=5;press.clientY-=4;
  assert.equal(fire(canvas,'pointerdown',press).defaultPrevented,true);
  assert.deepEqual(heard,[],'a press alone changes nothing');
  const move=at(2500,-6);move.clientX+=5;move.clientY-=4;
  fire(canvas,'pointermove',{...move,pointerId:9});
  assert.deepEqual(heard,[],'another finger does not move it');
  fire(canvas,'pointermove',move);
  assert.deepEqual([value('EqMidFreq'),value('EqMidGain')],[2500,-6]);
  assert.equal(eq.twins.mid.input.value,'-6','the fader under it follows');
  fire(canvas,'pointermove',at(20,40));
  assert.deepEqual([value('EqMidFreq'),value('EqMidGain')],[EQ_MID_HZ.min,12],'held inside the band\'s own range');
  assert.ok(heard.every(entry=>entry.startsWith('input')));
  fire(canvas,'pointerup',move);fire(canvas,'lostpointercapture',move);
  assert.deepEqual(heard.filter(entry=>entry.startsWith('change')).sort(),['change EqMidFreq','change EqMidGain'],'one change each at the end');
  fire(canvas,'pointermove',at(5000,3));
  assert.equal(value('EqMidGain'),12,'let go is let go');
  assert.deepEqual([value('EqLowGain'),value('EqHighGain')],[0,0]);
 }
});

test('EQ curve: a press away from the dots or with another button moves nothing',()=>{
 const chain=chains[0],{doc,eq}=mounted(chain),canvas=eq.curves.large.element,{width,height}=canvas.rect;
 const gain=doc.getElementById(chain.prefix+'EqMidGain'),drag=(from,button=0)=>{
  const at=db=>({clientX:xAtHz(1000,width),clientY:yAtDb(db,height,15),pointerId:1,button});
  fire(canvas,'pointerdown',at(from));fire(canvas,'pointermove',at(from-3));fire(canvas,'pointerup',at(from-3));
  return gain.value;
 };
 assert.equal(drag(14),'0','too far from the dot');
 assert.equal(drag(0,2),'0','the right button');
 assert.equal(drag(0),'-3','a press on the dot does');
});

test('EQ pop-up: the inputs are found by id before it opens, while it is open and after it closes',()=>{
 for(const chain of chains){
  const {doc,module,eq}=mounted(chain);
  assert.equal(eq.holder.hidden,true);
  assert.ok(module.body.contains(eq.holder)&&eq.holder.contains(eq.body),'the body waits in the section');
  assert.ok(allFound(doc,chain),'before');
  fire(eq.button,'click');
  const popup=eq.popup;
  assert.equal(popup.isOpen,true);
  assert.ok(popup.arrow,'it has an arrow (Edward, 2026-12-24)');
  assert.equal(eq.button.getAttribute('aria-expanded'),'true');
  assert.ok(popup.holder.contains(eq.body)&&!eq.holder.contains(eq.body),'the body moved into the pop-up');
  assert.ok(doc.body.contains(popup.element));
  assert.ok(allFound(doc,chain),'while open');
  popup.close();
  assert.equal(eq.popup,null);
  assert.ok(eq.holder.contains(eq.body),'the body is back in the section');
  assert.equal(eq.button.getAttribute('aria-expanded'),'false');
  assert.equal(doc.activeElement,eq.button,'focus returns to ADV');
  assert.ok(allFound(doc,chain),'after');
 }
});

test('EQ pop-up: Escape closes it, ADV pressed again closes it, and it opens again with the same faders',()=>{
 const {doc,eq}=mounted(chains[0]);
 const input=eq.faders.EqMidFreq.input;
 fire(eq.button,'click');
 fire(doc,'keydown',{key:'Escape'});
 assert.equal(eq.popup,null,'Escape');
 fire(eq.button,'click');
 assert.ok(eq.popup.isOpen);
 fire(eq.button,'click');
 assert.equal(eq.popup,null,'ADV again');
 fire(eq.button,'click');
 assert.ok(eq.popup.holder.contains(input),'the same input, not a copy');
 const heard=[];
 input.addEventListener('input',()=>heard.push(input.value));
 input.value='2000';
 fire(input,'input');
 assert.deepEqual(heard,['2000'],'a listener on the input itself hears it while the pop-up is open');
});

test('EQ curves: a mini one in the section\'s top row and a large one at the top of the pop-up body, each a named image',()=>{
 for(const chain of chains){
  const {top,eq}=mounted(chain),{mini,large}=eq.curves;
  assert.ok(top.contains(mini.element),'the mini curve is in the top row');
  assert.equal(eq.body.children[0],large.element,'the large curve is first in the pop-up body');
  for(const curve of [mini,large]){
   assert.equal(curve.element.tagName,'CANVAS');
   assert.equal(curve.element.getAttribute('role'),'img');
   assert.ok(curve.element.getAttribute('aria-label').includes(chain.title),'its name says which chain');
  }
  assert.ok(mini.element.paths>0&&large.element.paths>0,'both are drawn on mount, before any key is pressed');
  assert.equal(large.element.dots,3,'one dot per band');
 }
});

test('EQ curves: a change of gain, Hz or the on switch redraws both, and the High dot follows High Hz',()=>{
 const chain=chains[0],{doc,eq,enabled}=mounted(chain),{mini,large}=eq.curves;
 const set=(id,value)=>{const input=doc.getElementById(chain.prefix+id);input.value=String(value);fire(input,'input')};
 let before=[mini.element.paths,large.element.paths];
 set('EqMidGain',-6);
 assert.ok(mini.element.paths>before[0]&&large.element.paths>before[1],'Mid gain redraws both');
 assert.equal(readEq(chain,id=>doc.getElementById(id)).midGain,-6);
 const high=large.element.lastDot;
 before=[mini.element.paths,large.element.paths];
 set('EqHighFreq',12000);
 assert.ok(mini.element.paths>before[0]&&large.element.paths>before[1],'High Hz redraws both');
 assert.ok(large.element.lastDot.x>high.x,'the High dot moved to the right');
 before=large.element.paths;
 enabled.checked=true;
 fire(enabled,'change');
 assert.ok(large.element.paths>before,'the on switch redraws');
 assert.equal(readEq(chain,id=>doc.getElementById(id)).enabled,true);
 before=large.element.paths;
 eq.curves.large.refresh();
 assert.ok(large.element.paths>before,'refresh() redraws, for a preset load that fires no event');
});

test('EQ curve: with no canvas support or no size yet, mounting and refreshing do nothing and do not throw',()=>{
 const chain=chains[0],{eq}=mounted(chain),canvas=eq.curves.large.element;
 canvas.rect={left:0,top:0,right:0,bottom:0,width:0,height:0};
 const before=canvas.paths;
 eq.curves.large.refresh();
 assert.equal(canvas.paths,before,'a hidden canvas is not drawn');
 canvas.getContext=undefined;
 canvas.rect={left:0,top:0,right:330,bottom:180,width:330,height:180};
 eq.curves.large.refresh();
});

test('EQ curves: mounted while the page is still being built outside the document (as page-fx.js does), they draw on the next refresh',()=>{
 const chain=chains[0],doc=createFakeDocument(),natives=doc.createElement('div'),page=doc.createElement('div');
 countingCanvases(doc);
 doc.body.append(natives);
 const enabled=doc.createElement('input');
 enabled.type='checkbox';enabled.id=chain.prefix+FX_EQ_SECTION.enabledId;
 natives.append(enabled);
 for(const item of [...FX_EQ_SECTION.faders,...FX_EQ_SECTION.advanced]){
  const input=rangeInput(doc,item.band?{min:30,max:16000,step:1,value:1000}:{min:-12,max:12,step:0.5,value:0});
  input.id=chain.prefix+item.id;
  natives.append(input);
 }
 const $=id=>doc.getElementById(id);
 const module=createModule({title:'EQ',doc}),top=doc.createElement('div');
 // page-fx.js moves the gain faders into the page before the page is in the document.
 const gains=Object.fromEntries(FX_EQ_SECTION.faders.map(item=>{const input=$(chain.prefix+item.id);page.append(input);return [item.band,mountFader(input,{label:item.label,doc})]}));
 page.append(module.element,top);
 let eq;
 assert.doesNotThrow(()=>{eq=mountEqSection({chain,module,top,gains,$,doc,win:{}})});
 const {mini,large}=eq.curves;
 assert.equal(Object.keys(eq.faders).length,6,'the Hz and Q faders were still found');
 assert.deepEqual(Object.keys(eq.twins),['low','mid','high'],'and the pop-up has its Gain faders');
 assert.equal(mini.element.paths+large.element.paths,0,'nothing to draw from yet');
 doc.body.append(page);
 mini.refresh();large.refresh();
 assert.ok(mini.element.paths>0&&large.element.paths>0,'drawn once the page is in the document');
 const before=large.element.paths,gain=$(chain.prefix+'EqMidGain');
 gain.value='-6';
 fire(gain,'input');
 assert.ok(large.element.paths>before,'and from then on a change redraws');
});

test('EQ curves: a spectrum\'s levels are drawn behind both curves, and silence or no spectrum draws the curve alone',()=>{
 const chain=chains[0];
 let levels=null;
 const added=[],spectrum={add:curve=>added.push(curve),levels:key=>key===chain.key?levels:null,sampleRate:()=>null};
 const {eq}=mounted(chain,{spectrum}),{mini,large}=eq.curves;
 assert.deepEqual(added,[mini,large],'the spectrum\'s loop draws both');
 const pathsOf=curve=>{const before=curve.element.paths;curve.paint();return curve.element.paths-before};
 const flat=db=>FIT_BANDS_HZ.map(()=>db);
 for(const curve of [mini,large]){
  levels=null;
  const alone=pathsOf(curve);
  levels={own:flat(-30),other:flat(-40)};
  assert.equal(pathsOf(curve),alone+2,'this chain and the other one');
  levels={own:flat(-30),other:flat(-Infinity)};
  assert.equal(pathsOf(curve),alone+1,'the other chain is silent');
  levels={own:flat(-Infinity),other:flat(-Infinity)};
  assert.equal(pathsOf(curve),alone,'both are silent');
 }
});

test('EQ curves: paint() reads no layout, so the spectrum\'s loop does not force one',()=>{
 const {eq}=mounted(chains[0]),{large}=eq.curves,reads=large.element.layoutReads;
 large.paint();
 assert.equal(large.element.layoutReads,reads);
});

/** A window that can lose focus, and a #workspace whose page changes are seen as the app's are. */
function listenPage(chain,{tab='fx',name='eq'}={}){
 const calls=[],names=[],engine={setListen(chainKey,band,eqName){calls.push([chainKey,band]);names.push(eqName)}};
 let tabChanged=()=>{};
 const win=Object.assign(new globalThis.EventTarget(),{innerWidth:1366,innerHeight:1024,MutationObserver:class{constructor(run){tabChanged=run}observe(){}}});
 let workspace;
 const page=mounted(chain,{name,win,listen:options=>{
  workspace=options.doc.createElement('div');
  workspace.id='workspace';workspace.dataset.tab=tab;
  options.doc.body.append(workspace);
  return createEqListen(options);
 }});
 setEqEngine(engine);
 return {...page,calls,names,engine,show(name){workspace.dataset.tab=name;tabChanged()},heard:()=>calls.splice(0)};
}
const withListen=run=>()=>{try{run()}finally{setEqEngine(null)}};
const pressed=button=>button.getAttribute('aria-pressed');
const SPACE={key:' '};

test('Listen: the names above the gain faders and the pop-up\'s group names are hold buttons',withListen(()=>{
 for(const chain of chains){
  const {eq,gains}=listenPage(chain);
  assert.deepEqual(Object.keys(eq.listen.section),['low','mid','high']);
  assert.deepEqual(Object.keys(eq.listen.popup),['low','mid','high']);
  const names=new Set();
  for(const [place,buttons] of Object.entries(eq.listen))for(const [band,button] of Object.entries(buttons)){
   assert.equal(button.tagName,'BUTTON',place+' '+band);
   assert.equal(button.type,'button');
   assert.equal(pressed(button),'false');
   assert.ok(button.getAttribute('aria-label'),'it has a name of its own');
   names.add(button.getAttribute('aria-label'));
  }
  assert.equal(names.size,3,'one name per band, the same in the section and the pop-up');
  for(const [band,fader] of Object.entries(gains)){
   assert.equal(fader.element.children[0],eq.listen.section[band],'the button is where the fader\'s name was');
   assert.equal(fader.label.parentNode,null,'the name is not shown twice');
  }
 }
}));

test('Listen: without it the section is as before, with no buttons',()=>{
 const {eq}=mounted(chains[0]);
 assert.deepEqual(eq.listen,{section:{},popup:{}});
});

test('Listen: pressing a band name plays that band of that chain, and lifting ends it',withListen(()=>{
 for(const chain of chains){
  const {eq,heard}=listenPage(chain),mid=eq.listen.section.mid;
  const down=fire(mid,'pointerdown',{pointerId:4,button:0});
  assert.deepEqual(heard(),[[chain.key,'mid']]);
  assert.equal(pressed(mid),'true');
  assert.equal(down.defaultPrevented,true,'a hold moves no focus and selects no text');
  assert.ok(mid.captured.has(4),'the lift is heard wherever the pointer is by then');
  fire(mid,'pointerup',{pointerId:4});
  assert.deepEqual(heard(),[[chain.key,null]]);
  assert.equal(pressed(mid),'false');
  fire(mid,'pointerup',{pointerId:4});
  assert.deepEqual(heard(),[],'a second lift does nothing');
  for(const end of ['pointercancel','lostpointercapture','blur']){
   fire(eq.listen.popup.high,'pointerdown',{pointerId:5,button:0});
   fire(eq.listen.popup.high,end,{pointerId:5});
   assert.deepEqual(heard(),[[chain.key,'high'],[chain.key,null]],end);
  }
  fire(mid,'pointerdown',{pointerId:6,button:2});
  assert.deepEqual(heard(),[],'the right mouse button does not listen');
 }
}));

test('Listen from the keyboard: Space held, once; Enter does nothing',withListen(()=>{
 const chain=chains[0],{eq,heard}=listenPage(chain),low=eq.listen.section.low;
 const down=fire(low,'keydown',SPACE);
 fire(low,'keydown',{...SPACE,repeat:true});
 fire(low,'keydown',{...SPACE,repeat:true});
 assert.deepEqual(heard(),[[chain.key,'low']],'key repeats start nothing new');
 assert.equal(down.defaultPrevented,true,'Space does not scroll the page');
 assert.equal(pressed(low),'true');
 fire(low,'keyup',SPACE);
 assert.deepEqual(heard(),[[chain.key,null]]);
 assert.equal(pressed(low),'false');
 const enter=fire(low,'keydown',{key:'Enter'});
 fire(low,'keyup',{key:'Enter'});
 assert.deepEqual(heard(),[]);
 assert.equal(enter.defaultPrevented,false);
 assert.equal(pressed(low),'false');
}));

test('Listen writes no control: no input or change event reaches an EQ input',withListen(()=>{
 const chain=chains[0],{doc,eq}=listenPage(chain),seen=[];
 const inputs=[...FX_EQ_SECTION.faders,...FX_EQ_SECTION.advanced].map(item=>doc.getElementById(chain.prefix+item.id));
 const values=inputs.map(input=>input.value);
 for(const input of inputs)for(const type of ['input','change'])input.addEventListener(type,()=>seen.push(input.id+' '+type));
 for(const button of [...Object.values(eq.listen.section),...Object.values(eq.listen.popup)]){
  fire(button,'pointerdown',{pointerId:1,button:0});fire(button,'pointerup',{pointerId:1});
  fire(button,'keydown',SPACE);fire(button,'keyup',SPACE);
 }
 assert.deepEqual(seen,[]);
 assert.deepEqual(inputs.map(input=>input.value),values);
}));

test('Listen: a second hold takes over, and the first one\'s lift then ends nothing',withListen(()=>{
 const chain=chains[0],{eq,heard}=listenPage(chain),{low,high}=eq.listen.section;
 fire(low,'pointerdown',{pointerId:1,button:0});
 fire(high,'pointerdown',{pointerId:2,button:0});
 assert.deepEqual(heard(),[[chain.key,'low'],[chain.key,'high']]);
 assert.deepEqual([pressed(low),pressed(high)],['false','true']);
 fire(low,'pointerup',{pointerId:1});
 assert.deepEqual(heard(),[],'High is still held');
 assert.equal(pressed(high),'true');
 fire(high,'pointerup',{pointerId:2});
 assert.deepEqual(heard(),[[chain.key,null]]);
}));

test('Listen ends when the document is hidden, the window loses focus, FX is left or the pop-up closes',withListen(()=>{
 const chain=chains[0],{doc,win,eq,heard,show}=listenPage(chain),mid=eq.listen.section.mid;
 const held=()=>{fire(mid,'pointerdown',{pointerId:1,button:0});return heard()};
 const ended=message=>{assert.deepEqual(heard(),[[chain.key,null]],message);assert.equal(pressed(mid),'false',message)};
 held();doc.visibilityState='hidden';doc.dispatchEvent(new Event('visibilitychange'));ended('hidden document');
 doc.visibilityState='visible';doc.dispatchEvent(new Event('visibilitychange'));
 assert.deepEqual(heard(),[],'becoming visible starts nothing');
 held();win.dispatchEvent(new Event('blur'));ended('window without focus');
 held();show('voice');ended('SYNTH page');
 show('fx');
 assert.deepEqual(heard(),[],'coming back starts nothing');
 // The pop-up's own buttons end with it; a hold in the section is not the pop-up's to end.
 eq.button.dispatchEvent(new Event('click'));
 const popMid=eq.listen.popup.mid;
 fire(popMid,'pointerdown',{pointerId:2,button:0});heard();
 eq.popup.close();
 assert.deepEqual(heard(),[[chain.key,null]],'pop-up closed');
 assert.equal(pressed(popMid),'false');
 eq.button.dispatchEvent(new Event('click'));
 held();
 eq.popup.close();
 assert.deepEqual(heard(),[],'the section\'s hold goes on');
 assert.equal(pressed(mid),'true');
 fire(mid,'pointerup',{pointerId:1});
}));

test('Listen: a press that also starts the engine is heard once the engine runs; with no engine it shows and does nothing',withListen(()=>{
 const chain=chains[0],{eq,engine,heard}=listenPage(chain),high=eq.listen.section.high;
 setEqEngine(null);
 fire(high,'pointerdown',{pointerId:1,button:0});
 assert.deepEqual(heard(),[]);
 assert.equal(pressed(high),'true');
 setEqEngine(engine);
 assert.deepEqual(heard(),[[chain.key,'high']]);
 fire(high,'pointerup',{pointerId:1});
 assert.deepEqual(heard(),[[chain.key,null]]);
 setEqEngine(null);setEqEngine(engine);
 assert.deepEqual(heard(),[],'a new engine with nothing held is left alone');
}));


// ── Fit (E10) ──
const FIT_RATE=48000,FIT_FFT=8192;
/**
 * A page with an engine whose probe reads one tone per chain (dB per bin of the engine's scale),
 * and a clock the test runs by hand. `finish()` runs a whole capture and lets its result arrive.
 */
function fitPage(chain,{synth={hz:2500,db:-20},drums={hz:2500,db:-20},listen=false}={}){
 const timers=[],probes=[],tones={synth,drums};
 const engine={setListen(){},createProbe(){
  const probe={sampleRate:FIT_RATE,fftSize:FIT_FFT,bins:FIT_FFT/2,closed:false,reads:0,
   read(name,buffer){probe.reads++;buffer.fill(-200);if(tones[name])buffer[Math.round(tones[name].hz*FIT_FFT/FIT_RATE)]=tones[name].db},
   close(){probe.closed=true}};
  probes.push(probe);
  return probe;
 }};
 const win=Object.assign(new globalThis.EventTarget(),{innerWidth:1366,innerHeight:1024,setTimeout:(fn,ms)=>timers.push({fn,ms})});
 const page=mounted(chain,{win,listen:listen?options=>createEqListen(options):null});
 setEqEngine(engine);
 const $=id=>page.doc.getElementById(id);
 const events=[];
 for(const id of ['EqEnabled',...FX_EQ_SECTION.faders.map(item=>item.id),...ADVANCED_IDS])
  for(const type of ['input','change'])$(chain.prefix+id).addEventListener(type,()=>events.push(type+':'+id));
 const arrived=()=>new Promise(resolve=>globalThis.setImmediate(resolve));
 return {...page,$,timers,probes,tones,events,arrived,
  openFit(){fire(page.eq.button,'click');page.eq.popup.setTab('fit')},
  async finish(){while(timers.length)timers.shift().fn();await arrived()}};
}
const withEngine=run=>async()=>{try{await run()}finally{setEqEngine(null)}};
const eqOf=(chain,$)=>readEq(chain,$);

test('Fit: the pop-up has two tabs, and BANDS is the one shown when it opens, each time',withEngine(async()=>{
 const chain=chains[0],{eq,timers}=fitPage(chain),bands=eq.body.find(node=>node.classList.contains('ss-eq-adv__bands'));
 assert.ok(eq.body.contains(eq.fit.panel),'the FIT tab waits in the same body');
 fire(eq.button,'click');
 const tabs=eq.popup.head.findAll(node=>node.getAttribute('role')==='tab');
 assert.deepEqual(tabs.map(tab=>tab.dataset.tab),['bands','fit']);
 assert.deepEqual([bands.hidden,eq.fit.panel.hidden],[false,true]);
 assert.equal(timers.length,0,'opening the pop-up listens to nothing');
 fire(tabs[1],'click');
 assert.deepEqual([bands.hidden,eq.fit.panel.hidden],[true,false]);
 assert.ok(eq.popup.holder.contains(eq.curves.large.element),'the large curve is on both tabs');
 eq.popup.close();
 fire(eq.button,'click');
 assert.deepEqual([eq.popup.tab(),bands.hidden,eq.fit.panel.hidden],['bands',false,true]);
}));

test('Fit: choosing the FIT tab listens with a probe of its own, 80 frames, and closes it',withEngine(async()=>{
 const chain=chains[0],page=fitPage(chain),{eq,probes,timers}=page;
 page.openFit();
 assert.equal(probes.length,1);
 assert.equal(eq.fit.busy,true);
 assert.equal(eq.fit.again.disabled,true,'no second capture while one runs');
 fire(eq.fit.again,'click');
 assert.equal(probes.length,1);
 assert.equal(timers[0].ms,50);
 await page.finish();
 assert.equal(probes[0].reads,160,'80 frames of two chains');
 assert.equal(probes[0].closed,true);
 assert.equal(eq.fit.busy,false);
 assert.equal(eq.fit.again.disabled,false);
}));

test('Fit: a capture changes nothing. It shows a suggestion: reasons, a dashed curve, APPLY and CANCEL',withEngine(async()=>{
 for(const chain of chains){
  const page=fitPage(chain),{eq,$,events}=page,before=eqOf(chain,$),large=eq.curves.large.element;
  assert.deepEqual([eq.fit.apply.disabled,eq.fit.cancel.disabled,eq.fit.undo.hidden],[true,true,true]);
  page.openFit();
  await page.finish();
  assert.deepEqual(eqOf(chain,$),before,'no control was written');
  assert.deepEqual(events,[],'and no event fired: nothing is marked as changed');
  assert.ok(eq.fit.suggestion.eq.midGain<0,'both chains play the same band: a Mid cut');
  assert.equal(eq.fit.suggestion.eq.midFreq,2500);
  assert.equal(eq.fit.reasons.children.length,eq.fit.suggestion.reasons.length);
  assert.ok(eq.fit.status.textContent,'it says what it found');
  assert.deepEqual([eq.fit.apply.disabled,eq.fit.cancel.disabled,eq.fit.undo.hidden],[false,false,true]);
  assert.ok(large.dashed>0,'the suggestion is drawn dashed on the large curve');
  assert.ok(!eq.curves.mini.element.dashed,'and not on the mini curve');
 }
}));

test('Fit: APPLY writes the suggestion as one edit, and UNDO puts back exactly what was there',withEngine(async()=>{
 const chain=chains[0],page=fitPage(chain),{eq,$,events,enabled}=page;
 const set=(id,value)=>{$(chain.prefix+id).value=String(value)};
 set('EqLowGain',2.5);set('EqHighFreq',9000);set('EqMidGain',3);set('EqMidQ',0.7);
 const before=eqOf(chain,$);
 assert.equal(before.enabled,false);
 page.openFit();
 await page.finish();
 const {suggestion}=eq.fit;
 fire(eq.fit.apply,'click');
 assert.deepEqual(events,['change:EqEnabled'],'the app hears one change, on the on switch');
 const after=eqOf(chain,$);
 assert.equal(enabled.checked,true,'the EQ is switched on');
 assert.deepEqual([after.midGain,after.midFreq,after.midQ],[suggestion.eq.midGain,2500,suggestion.eq.midQ]);
 assert.deepEqual([after.lowGain,after.highFreq],[2.5,9000],'the bands with no reason are left alone');
 assert.equal(eq.fit.suggestion,null);
 assert.deepEqual([eq.fit.apply.disabled,eq.fit.cancel.disabled,eq.fit.undo.hidden],[true,true,false]);
 assert.equal(eq.faders.EqMidFreq.input.value,'2500');
 events.length=0;
 fire(eq.fit.undo,'click');
 assert.deepEqual(events,['change:EqEnabled']);
 assert.deepEqual(eqOf(chain,$),before);
 assert.equal(eq.fit.undo.hidden,true);
}));

test('Fit: an edit made to another band after the capture is kept by APPLY',withEngine(async()=>{
 const chain=chains[0],page=fitPage(chain),{eq,$}=page;
 page.openFit();
 await page.finish();
 const low=$(chain.prefix+'EqLowGain');
 low.value='-4.5';
 fire(low,'input');
 fire(eq.fit.apply,'click');
 assert.equal(eqOf(chain,$).lowGain,-4.5);
}));

test('Fit: the dots are frozen only while it listens',withEngine(async()=>{
 const chain=chains[0],page=fitPage(chain),{eq,$}=page,canvas=eq.curves.large.element,{width,height}=canvas.rect;
 const gain=()=>Number($(chain.prefix+'EqLowGain').value);
 const at=db=>({clientX:xAtHz(Number($(chain.prefix+'EqLowFreq').value),width),clientY:yAtDb(db,height,15),pointerId:1,button:0});
 const drag=(from,to)=>{fire(canvas,'pointerdown',at(from));fire(canvas,'pointermove',at(to));fire(canvas,'pointerup',at(to));return gain()};
 page.openFit();
 assert.equal(drag(0,-3),0,'listening');
 await page.finish();
 const dashed=canvas.dashed;
 assert.equal(drag(0,-3),-3,'a suggestion is waiting');
 assert.ok(eq.fit.suggestion,'the drag keeps the suggestion');
 assert.ok(canvas.dashed>dashed,'and it is still drawn');
 fire(eq.fit.apply,'click');
 assert.equal(gain(),-3,'APPLY keeps the dragged band, which had no reason');
 assert.equal(drag(-3,2),2,'after APPLY');
 fire(canvas,'pointerdown',at(2));
 fire(eq.fit.again,'click');
 fire(canvas,'pointermove',at(6));
 assert.equal(gain(),2,'a drag that was under way stops when it starts to listen');
 await page.finish();
 fire(canvas,'pointermove',at(6));
 assert.equal(gain(),2,'and does not start again by itself');
}));

test('EQ curves: many edits in one frame are drawn once, without reading the layout again',()=>{
 const frames=[],win={innerWidth:1366,innerHeight:1024,requestAnimationFrame:fn=>frames.push(fn)};
 const chain=chains[0],{doc,eq}=mounted(chain,{win}),canvas=eq.curves.large.element,gain=doc.getElementById(chain.prefix+'EqMidGain');
 const measure=canvas.getBoundingClientRect;
 let reads=0;
 canvas.getBoundingClientRect=(...args)=>{reads++;return measure.apply(canvas,args)};
 const paths=canvas.paths;
 for(const value of ['1','2','6']){gain.value=value;fire(gain,'input')}
 assert.equal(canvas.paths,paths,'nothing is drawn before the frame');
 while(frames.length)frames.shift()();
 const once=canvas.paths-paths;
 assert.ok(once>0);
 assert.equal(canvas.lastDot.y,yAtDb(0,canvas.rect.height,15),'High is the last dot, still at 0 dB');
 gain.value='-6';fire(gain,'input');
 while(frames.length)frames.shift()();
 assert.equal(canvas.paths-paths,2*once,'three edits cost one drawing, as one edit does');
 assert.equal(reads,0);
});

test('Fit: UNDO is there until the next edit of the chain\'s EQ, by hand or by a load',withEngine(async()=>{
 const chain=chains[0];
 const applied=async()=>{const page=fitPage(chain);page.openFit();await page.finish();fire(page.eq.fit.apply,'click');return page};
 const byHand=await applied(),high=byHand.$(chain.prefix+'EqHighGain');
 high.value='1';
 fire(high,'input');
 assert.equal(byHand.eq.fit.canUndo,false,'a fader moved');
 assert.equal(byHand.eq.fit.undo.hidden,true);
 const closed=await applied();
 closed.eq.popup.close();
 assert.equal(closed.eq.fit.canUndo,true,'closing the pop-up keeps it');
 const loaded=await applied();
 for(const skin of loaded.kept)skin.refresh?.();
 assert.equal(loaded.eq.fit.canUndo,true,'a refresh with nothing changed keeps it');
 // A preset load writes the controls and fires no event; page-fx.js then refreshes every skin.
 loaded.$(chain.prefix+'EqMidGain').value='0';
 for(const skin of loaded.kept)skin.refresh?.();
 assert.equal(loaded.eq.fit.canUndo,false,'a load');
}));

test('Fit: CANCEL drops the suggestion, and so does closing the pop-up; neither writes a control',withEngine(async()=>{
 const chain=chains[1],page=fitPage(chain),{eq,$,events}=page,before=eqOf(chain,$),large=eq.curves.large.element;
 page.openFit();
 await page.finish();
 const dashed=large.dashed;
 fire(eq.fit.cancel,'click');
 assert.equal(eq.fit.suggestion,null);
 assert.equal(eq.fit.reasons.children.length,0);
 assert.deepEqual([eq.fit.apply.disabled,eq.fit.cancel.disabled],[true,true]);
 eq.curves.large.refresh();
 assert.equal(large.dashed,dashed,'the dashed curve is gone');
 fire(eq.fit.again,'click');
 await page.finish();
 assert.ok(eq.fit.suggestion,'LISTEN AGAIN listens again');
 eq.popup.close();
 assert.equal(eq.fit.suggestion,null);
 assert.deepEqual(eqOf(chain,$),before);
 assert.deepEqual(events,[]);
}));

test('Fit: closing the pop-up or going back to BANDS ends a capture, and its probe is closed',withEngine(async()=>{
 const chain=chains[0],page=fitPage(chain),{eq,probes,timers}=page;
 page.openFit();
 timers.shift().fn();
 eq.popup.close();
 await page.arrived();
 assert.equal(probes[0].closed,true);
 assert.equal(eq.fit.busy,false);
 await page.finish();
 assert.equal(eq.fit.suggestion,null,'the frame that was waiting brings no suggestion');
 page.openFit();
 eq.popup.setTab('bands');
 await page.arrived();
 assert.equal(probes[1].closed,true);
 assert.equal(eq.fit.again.disabled,false);
}));

test('Fit: one chain silent, spectra apart, or no engine: no suggestion, nothing to apply, and it says why',withEngine(async()=>{
 const chain=chains[0];
 const quiet=fitPage(chain,{drums:null});
 quiet.openFit();
 await quiet.finish();
 const apart=fitPage(chain,{synth:{hz:4000,db:-20},drums:{hz:63,db:-20}});
 apart.openFit();
 await apart.finish();
 const off=fitPage(chain);
 setEqEngine(null);
 off.openFit();
 for(const page of [quiet,apart,off]){
  assert.equal(page.eq.fit.suggestion,null);
  assert.equal(page.eq.fit.apply.disabled,true);
  assert.ok(page.eq.fit.status.textContent);
  assert.equal(page.eq.fit.again.disabled,false);
 }
 assert.equal(off.probes.length,0);
 assert.equal(off.timers.length,0);
}));

test('Fit and Listen: a capture ends a held band, and frames during a new hold do not count',withEngine(async()=>{
 const chain=chains[0],page=fitPage(chain,{listen:true}),{eq,timers}=page,mid=eq.listen.section.mid;
 fire(mid,'pointerdown',{pointerId:1,button:0});
 assert.equal(pressed(mid),'true');
 page.openFit();
 assert.equal(pressed(mid),'false','the capture ended the hold');
 // Held again for 60 of the 80 frames: 20 are left, fewer than a capture needs.
 fire(mid,'pointerdown',{pointerId:2,button:0});
 for(let n=0;n<60;n++)timers.shift().fn();
 fire(mid,'pointerup',{pointerId:2});
 await page.finish();
 assert.equal(eq.fit.suggestion,null);
}));

test('with onHelp the pop-up has a help button right before Close, for the tab that shows; without it none',()=>{
 const isHelp=node=>node.classList.contains('ss-module__help');
 const asked=[],{eq}=mounted(chains[0],{onHelp:key=>asked.push(key)});
 fire(eq.button,'click');
 const {head,closeButton}=eq.popup,help=head.find(isHelp);
 assert.equal([...head.children].indexOf(help),[...head.children].indexOf(closeButton)-1);
 fire(help,'click');
 const bandsName=help.getAttribute('aria-label');
 eq.popup.setTab('fit');
 fire(help,'click');
 assert.deepEqual(asked,['fx-eq','fx-eq-fit']);
 assert.notEqual(help.getAttribute('aria-label'),bandsName);
 eq.popup.close();
 const without=mounted(chains[0]).eq;
 fire(without.button,'click');
 assert.equal(without.popup.head.find(isHelp),null);
});

test('a second EQ: reads and moves its own controls, and Listen names it to the engine',withListen(()=>{
 for(const chain of chains){
  const {eq,doc,names,heard}=listenPage(chain,{name:'eq2'}),$=id=>doc.getElementById(id);
  const gain=$(chain.prefix+'Eq2MidGain'),twin=eq.twins.mid.input;
  twin.value='5';
  fire(twin,'input');
  assert.equal(gain.value,'5');
  assert.equal(readEq(chain,$,'eq2').midGain,5);
  assert.equal(readEq(chain,$),null,'this page has no first EQ');
  fire(eq.listen.section.mid,'pointerdown',{pointerId:1,button:0});
  assert.deepEqual([heard(),names],[[[chain.key,'mid']],['eq2']]);
  fire(eq.listen.section.mid,'pointerup',{pointerId:1});
 }
}));

test('an EQ taken out of the chain closes its pop-up, ends its Listen and its Fit',withEngine(async()=>{
 const {eq,openFit}=fitPage(chains[0]);
 openFit();
 assert.equal(eq.fit.busy,true);
 eq.park();
 assert.equal(eq.popup,null);
 assert.equal(eq.fit.busy,false);
 assert.ok(eq.holder.contains(eq.body),'its controls are back in the section');
 eq.park();
}));

test('an EQ taken out of the chain ends a band held on the panel',withListen(()=>{
 const {eq,heard}=listenPage(chains[0]);
 fire(eq.listen.section.low,'pointerdown',{pointerId:1,button:0});
 heard();
 eq.park();
 assert.deepEqual(heard(),[[chains[0].key,null]]);
}));
