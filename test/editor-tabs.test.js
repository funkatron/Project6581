import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const tabsModule=readFileSync(new URL('../src/editor-tabs.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../src/v1-base.css',import.meta.url),'utf8');
test('each editor tab hides both inactive panels and retains the existing controls',()=>{
 const events=new Map(),nodes=new Map();
 const tabs=['tabVoice','tabPlay','tabDrum','tabFx'],panels=['voicePanel','playPanel','drumPanel','fxPanel'];
 for(const [i,id] of tabs.entries()){
  nodes.set(id,{attributes:{},addEventListener:(type,handler)=>events.set(id,handler),
   setAttribute(name,value){this.attributes[name]=value;}});
  nodes.set(panels[i],{hidden:i!==0,getAttribute:()=>id,control:{value:17}});
 }
 const diagPanel={id:'diagPanel',hidden:true,getAttribute:()=>null,control:{value:0}};
 nodes.set('diagPanel',diagPanel);
 nodes.set('workspace',{dataset:{tab:'voice'},querySelectorAll:()=>[...panels.map(id=>nodes.get(id)),diagPanel]});
 const sandbox={$:id=>nodes.get(id)};
 const script=tabsModule.replace(/export function /g,'function ')+'\nmountEditorTabs({$});';
 vm.runInNewContext(script,sandbox);
 for(const selected of [2,0,3,1,2,0]){
  const controls=panels.map(id=>nodes.get(id).control);
  events.get(tabs[selected])();
  assert.equal(nodes.get('workspace').dataset.tab,['voice','play','drum','fx'][selected]);
  assert.equal(diagPanel.hidden,true);
  panels.forEach((id,i)=>{
   assert.equal(nodes.get(id).hidden,i!==selected);
   assert.equal(nodes.get(tabs[i]).attributes['aria-selected'],String(i===selected));
   assert.equal(nodes.get(id).control,controls[i]);
  });
 }
});
test('inactive panels start hidden and the hidden rule wins at every viewport',()=>{
 for(const id of ['playPanel','drumPanel','fxPanel'])assert.match(html,new RegExp('id="'+id+'" hidden role="tabpanel"'));
 assert.match(css,/\.workspace\s*>\s*\[role="tabpanel"\]\[hidden\]\s*\{display:none!important\}/);
});

test('U11c: no LFOs tab; the LFO panel is a region that the shell moves onto SYNTH',()=>{
 assert.doesNotMatch(html,/id="tabLfos"/);
 assert.match(html,/<section class="panel lfo-panel" id="lfoPanel" role="region" aria-label="LFOs">/);
 assert.doesNotMatch(tabsModule,/lfos|tabLfos/);
 assert.match(readFileSync(new URL('../src/ui2/shell.js',import.meta.url),'utf8'),/if\(lfoPanel&&voicePanel\)voicePanel\.append\(lfoPanel\);/);
});
