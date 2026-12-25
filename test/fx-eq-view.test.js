import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createFakeDocument,rangeInput,fire} from './fixtures/ui2-fake-dom.mjs';
import {mountEqSection} from '../src/ui2/fx-eq-view.js';
import {createModule} from '../src/ui2/module.js';
import {FX_CHAINS,FX_EQ_SECTION} from '../src/ui2/fx-logic.js';
import {EQ_HIGH_HZ,EQ_LOW_HZ,EQ_MID_HZ,EQ_MID_Q} from '../src/fx-eq.js';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const RANGES={EqLowFreq:EQ_LOW_HZ,EqMidFreq:EQ_MID_HZ,EqMidQ:EQ_MID_Q,EqHighFreq:EQ_HIGH_HZ};
const ADVANCED_IDS=FX_EQ_SECTION.advanced.map(item=>item.id);
const chains=FX_CHAINS.filter(chain=>chain.key!=='master');

/** A page with the chain's real EQ ranges (read from index.html) waiting in a natives holder. */
function mounted(chain){
 const doc=createFakeDocument(),natives=doc.createElement('div'),kept=[];
 doc.body.append(natives);
 for(const item of [...FX_EQ_SECTION.faders,...FX_EQ_SECTION.advanced]){
  const id=chain.prefix+item.id,tag=new RegExp('<input id="'+id+'"[^>]*>').exec(html)[0];
  const attr=name=>new RegExp('\\b'+name+'="([^"]+)"').exec(tag)[1];
  const input=rangeInput(doc,{min:attr('min'),max:attr('max'),step:attr('step'),value:attr('value')});
  input.id=id;
  natives.append(input);
 }
 const module=createModule({title:'EQ',helpKey:'fx-eq',onHelp(){},doc});
 doc.body.append(module.element);
 const eq=mountEqSection({chain,module,$:id=>doc.getElementById(id),doc,win:{innerWidth:1366,innerHeight:1024},keep:skin=>{kept.push(skin);return skin}});
 return {doc,module,eq,kept};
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
  assert.equal(kept.length,4,'page-fx.js refreshes each one after a preset load');
  for(const id of ADVANCED_IDS){
   const {input}=eq.faders[id],range=RANGES[id];
   assert.equal(input.id,chain.prefix+id);
   assert.deepEqual([Number(input.min),Number(input.max),Number(input.step),Number(input.value)],[range.min,range.max,range.step,range.default],id);
   assert.equal(input.dataset.curve,'log',id+' travels on a log curve');
   assert.ok(eq.body.contains(input));
  }
  const groups=eq.body.children;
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
