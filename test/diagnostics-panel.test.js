import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('diagnostics panel is footer-driven and not in the tab bar',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const studio=readFileSync(new URL('../src/sid-studio.js',import.meta.url),'utf8');
 const tabs=readFileSync(new URL('../src/editor-tabs.js',import.meta.url),'utf8');
 assert.match(html,/id="diagPanel"/);
 assert.match(html,/footer-diagnostics-link/);
 assert.match(html,/id="diagnosticsDownload"/);
 assert.match(html,/id="diagnosticsActivityView"/);
 assert.match(html,/id="diagnosticsTimingView"[^>]*hidden/);
 assert.match(html,/id="diagnosticsShowActivity"/);
 assert.match(html,/id="diagnosticsShowTiming"/);
 assert.doesNotMatch(html,/id="studioDiagnostics"/);
 assert.doesNotMatch(html,/header-icon-btn[^>]*id="diagnosticsOpen"/);
 assert.match(studio,/mountDiagnosticsPanel/);
 assert.match(tabs,/diagPanel/);
});
test('diagnostics reports are views of the one log screen',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const main=html.slice(html.indexOf('class="ss-module ss-diag__mod ss-diag__main"'));
 for(const [button,view] of [['diagnosticsShowMeasurement','outputDiagnosticReport'],['diagnosticsShowFxCost','fxProbeReport']]){
  assert.match(html,new RegExp('id="'+button+'"[^>]*aria-controls="'+view+'"'));
  assert.match(main,new RegExp('<pre id="'+view+'"[^>]*ss-diag__log[^>]*hidden'));
 }
});

test('diagnostics views show one at a time and a measurement opens its view',async()=>{
 const {mountDiagnosticsPanel}=await import('../src/diagnostics-panel.js');
 const nodes=new Map();
 const node=id=>{
  if(!nodes.has(id)){const attrs={},listeners={};nodes.set(id,{id,hidden:false,attrs,listeners,
   setAttribute(k,v){attrs[k]=v},getAttribute(k){return attrs[k]},addEventListener(t,f){(listeners[t]??=[]).push(f)},
   click(){for(const f of listeners.click??[])f()}})}
  return nodes.get(id);
 };
 const $=id=>['diagPanel','diagnosticsActivityView','diagnosticsTimingView','outputDiagnosticReport','fxProbeReport',
  'diagnosticsShowActivity','diagnosticsShowTiming','diagnosticsShowMeasurement','diagnosticsShowFxCost','outputDiagnosticMeasure','fxProbeRun'].includes(id)?node(id):null;
 const ui=mountDiagnosticsPanel({$,studioTrace:{snapshot:()=>[]},sidEventLog:{snapshot:()=>[]}});
 const shown=()=>['diagnosticsActivityView','diagnosticsTimingView','outputDiagnosticReport','fxProbeReport'].filter(id=>!node(id).hidden);
 ui.showView('timing');
 assert.deepEqual(shown(),['diagnosticsTimingView']);
 assert.equal(node('diagnosticsShowTiming').attrs['aria-pressed'],'true');
 node('outputDiagnosticMeasure').click();
 assert.deepEqual(shown(),['outputDiagnosticReport']);
 node('fxProbeRun').click();
 assert.deepEqual(shown(),['fxProbeReport']);
 assert.equal(node('diagnosticsShowFxCost').attrs['aria-pressed'],'true');
 node('diagnosticsShowActivity').click();
 assert.deepEqual(shown(),['diagnosticsActivityView']);
});

test('opening Diagnostics shows which device this is, on every view',async()=>{
 const {mountDiagnosticsPanel}=await import('../src/diagnostics-panel.js');
 const nodes=new Map();
 const node=id=>{
  if(!nodes.has(id)){const attrs={},listeners={};nodes.set(id,{id,hidden:true,textContent:'',attrs,listeners,dataset:{},classList:{add(){},remove(){},toggle(){}},
   setAttribute(k,v){attrs[k]=v},getAttribute(k){return attrs[k]},removeAttribute(k){delete attrs[k]},addEventListener(t,f){(listeners[t]??=[]).push(f)},focus(){},
   click(){for(const f of listeners.click??[])f()}})}
  return nodes.get(id);
 };
 const $=id=>['diagPanel','diagnosticsOpen','diagnosticsDevice','diagnosticsActivityView'].includes(id)?node(id):null;
 mountDiagnosticsPanel({$,getDevice:()=>'iPad · Safari 27.0.1',studioTrace:{snapshot:()=>[]},sidEventLog:{snapshot:()=>[]}});
 try{node('diagnosticsOpen').click()}catch{/* the rest of opening needs the page; the device line comes first */}
 assert.equal(node('diagnosticsDevice').textContent,'Device: iPad · Safari 27.0.1');
 assert.equal(node('diagnosticsDevice').hidden,false);
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(html,/<div class="ss-diag__bar">.*<p id="diagnosticsDevice"/);
});
