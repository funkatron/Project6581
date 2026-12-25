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
import {EQ_HIGH_HZ,EQ_LOW_HZ,EQ_MID_HZ,EQ_MID_Q} from '../src/fx-eq.js';
import {FIT_BANDS_HZ} from '../src/fx-eq-fit.js';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const RANGES={EqLowFreq:EQ_LOW_HZ,EqMidFreq:EQ_MID_HZ,EqMidQ:EQ_MID_Q,EqHighFreq:EQ_HIGH_HZ};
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
   beginPath(){node.paths++},arc(x,y){node.dots++;node.lastDot={x,y}}});
  canvases.push(node);
  return node;
 };
 return canvases;
}

/** A page with the chain's real EQ controls (read from index.html) waiting in a natives holder. */
function mounted(chain,{spectrum=null,listen=null,win={innerWidth:1366,innerHeight:1024}}={}){
 const doc=createFakeDocument(),natives=doc.createElement('div'),kept=[];
 countingCanvases(doc);
 doc.body.append(natives);
 const enabled=doc.createElement('input');
 enabled.type='checkbox';enabled.id=chain.prefix+FX_EQ_SECTION.enabledId;
 natives.append(enabled);
 for(const item of [...FX_EQ_SECTION.faders,...FX_EQ_SECTION.advanced]){
  const id=chain.prefix+item.id,tag=new RegExp('<input id="'+id+'"[^>]*>').exec(html)[0];
  const attr=name=>new RegExp('\\b'+name+'="([^"]+)"').exec(tag)[1];
  const input=rangeInput(doc,{min:attr('min'),max:attr('max'),step:attr('step'),value:attr('value')});
  input.id=id;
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
  for(const item of FX_EQ_SECTION.faders){row.append($(chain.prefix+item.id));gains[item.band]=mountFader($(chain.prefix+item.id),{label:item.label,doc})}
 }
 const eq=mountEqSection({chain,module,top,spectrum,listen:typeof listen==='function'?listen({$,doc,win}):listen,gains,$,doc,win,keep:skin=>{kept.push(skin);return skin}});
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
  assert.ok(eq.button.getAttribute('aria-label'),'it has a name of its own');
  assert.equal(kids.indexOf(eq.button),kids.findIndex(node=>node.classList.contains('ss-module__help'))-1);
 }
});

test('EQ pop-up body: the four Hz and Q faders, grouped by band, with the EQ\'s own ranges',()=>{
 for(const chain of chains){
  const {doc,eq,kept}=mounted(chain);
  assert.deepEqual(Object.keys(eq.faders),ADVANCED_IDS);
  assert.equal(kept.length,6,'page-fx.js refreshes the four faders and the two curves after a preset load');
  for(const id of ADVANCED_IDS){
   const {input}=eq.faders[id],range=RANGES[id];
   assert.equal(input.id,chain.prefix+id);
   assert.deepEqual([Number(input.min),Number(input.max),Number(input.step),Number(input.value)],[range.min,range.max,range.step,range.default],id);
   assert.equal(input.dataset.curve,'log',id+' travels on a log curve');
   assert.ok(eq.body.contains(input));
  }
  const groups=eq.body.find(node=>node.classList.contains('ss-eq-adv__bands')).children;
  assert.deepEqual(groups.map(group=>group.dataset.band),['low','mid','high']);
  assert.deepEqual(groups.map(group=>group.findAll(node=>node.type==='range').length),[1,2,1]);
  assert.ok(groups.every(group=>group.getAttribute('role')==='group'&&group.getAttribute('aria-label')));
  assert.ok(!eq.body.contains(doc.getElementById(chain.prefix+'EqLowGain')),'gain stays on the panel');
 }
});

test('EQ pop-up: the four inputs are found by id before it opens, while it is open and after it closes',()=>{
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
 page.append(module.element,top,...FX_EQ_SECTION.faders.map(item=>$(chain.prefix+item.id)));
 let eq;
 assert.doesNotThrow(()=>{eq=mountEqSection({chain,module,top,$,doc,win:{}})});
 const {mini,large}=eq.curves;
 assert.equal(Object.keys(eq.faders).length,4,'the Hz and Q faders were still found');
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
function listenPage(chain,{tab='fx'}={}){
 const calls=[],engine={setListen(chainKey,band){calls.push([chainKey,band])}};
 let tabChanged=()=>{};
 const win=Object.assign(new globalThis.EventTarget(),{innerWidth:1366,innerHeight:1024,MutationObserver:class{constructor(run){tabChanged=run}observe(){}}});
 let workspace;
 const page=mounted(chain,{win,listen:options=>{
  workspace=options.doc.createElement('div');
  workspace.id='workspace';workspace.dataset.tab=tab;
  options.doc.body.append(workspace);
  return createEqListen(options);
 }});
 setEqEngine(engine);
 return {...page,calls,engine,show(name){workspace.dataset.tab=name;tabChanged()},heard:()=>calls.splice(0)};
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

