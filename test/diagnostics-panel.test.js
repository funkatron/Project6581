import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createStudioTraceLog} from '../src/studio-trace-log.js';
import {createSidEventLog} from '../src/sid-event-log.js';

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

test('Send to support asks for a message, sends the bundle and closes on success',async()=>{
 const {mountDiagnosticsPanel}=await import('../src/diagnostics-panel.js');
 const nodes=new Map();
 const node=id=>{
  if(!nodes.has(id)){const attrs={},listeners={};nodes.set(id,{id,hidden:false,value:'',textContent:'',disabled:false,open:false,attrs,listeners,
   setAttribute(k,v){attrs[k]=v},getAttribute(k){return attrs[k]},addEventListener(t,f){(listeners[t]??=[]).push(f)},focus(){},
   showModal(){this.open=true},close(){this.open=false},
   async fire(t,event={preventDefault(){}}){for(const f of listeners[t]??[])await f(event)}})}
  return nodes.get(id);
 };
 const ids=['diagPanel','diagnosticsSend','diagnosticsSendDialog','diagnosticsSendForm','diagnosticsSendMessage','diagnosticsSendReplyTo','diagnosticsSendStatus','diagnosticsSendConfirm','diagnosticsSendCancel','diagnosticsStatus'];
 const $=id=>ids.includes(id)?node(id):null;
 const posts=[];
 const fetchImpl=async(url,init)=>{posts.push(JSON.parse(init.body));return new Response(JSON.stringify({ok:true}),{status:200})};
 const trace=createStudioTraceLog();
 mountDiagnosticsPanel({$,studioTrace:trace,sidEventLog:createSidEventLog(),getReportContext:()=>({build:'t'}),fetchImpl,mailEndpoint:'https://example.test/'});
 await node('diagnosticsSend').fire('click');
 assert.equal(node('diagnosticsSendDialog').open,true);
 await node('diagnosticsSendForm').fire('submit');
 assert.equal(posts.length,0);
 assert.equal(node('diagnosticsSendDialog').open,true);
 node('diagnosticsSendMessage').value='Notes stick';
 node('diagnosticsSendReplyTo').value='me@example.com';
 await node('diagnosticsSendForm').fire('submit');
 assert.equal(posts.length,1);
 assert.equal(posts[0].message,'Notes stick');
 assert.equal(posts[0].replyTo,'me@example.com');
 assert.equal(typeof JSON.parse(posts[0].bundle).studioTrace,'object');
 assert.equal(node('diagnosticsSendDialog').open,false);
 assert.equal(node('diagnosticsSendMessage').value,'');
 assert.equal(node('diagnosticsSendConfirm').disabled,false);
 assert.equal(trace.snapshot().entries.at(-1).type,'support-send');
 assert.equal(trace.snapshot().entries.at(-1).status,200);
});

test('Send to support keeps the dialog and message open when sending fails',async()=>{
 const {mountDiagnosticsPanel}=await import('../src/diagnostics-panel.js');
 const nodes=new Map();
 const node=id=>{
  if(!nodes.has(id)){const listeners={};nodes.set(id,{id,hidden:false,value:'',textContent:'',disabled:false,open:false,listeners,
   setAttribute(){},getAttribute(){},addEventListener(t,f){(listeners[t]??=[]).push(f)},focus(){},showModal(){this.open=true},close(){this.open=false},
   async fire(t,event={preventDefault(){}}){for(const f of listeners[t]??[])await f(event)}})}
  return nodes.get(id);
 };
 const ids=['diagPanel','diagnosticsSend','diagnosticsSendDialog','diagnosticsSendForm','diagnosticsSendMessage','diagnosticsSendReplyTo','diagnosticsSendStatus','diagnosticsSendConfirm','diagnosticsSendCancel','diagnosticsStatus'];
 const trace=createStudioTraceLog();
 mountDiagnosticsPanel({$:id=>ids.includes(id)?node(id):null,studioTrace:trace,sidEventLog:createSidEventLog(),
  fetchImpl:async()=>new Response(JSON.stringify({ok:false,error:'send-failed',detail:'E_X'}),{status:502})});
 await node('diagnosticsSend').fire('click');
 node('diagnosticsSendMessage').value='Still broken';
 await node('diagnosticsSendForm').fire('submit');
 assert.equal(node('diagnosticsSendDialog').open,true);
 assert.equal(node('diagnosticsSendMessage').value,'Still broken');
 assert.notEqual(node('diagnosticsSendStatus').textContent,'');
 assert.equal(node('diagnosticsSendConfirm').disabled,false);
 const logged=trace.snapshot().entries.at(-1);
 assert.equal(logged.type,'support-send-failed');
 assert.equal(logged.error,'send-failed');
 assert.equal(logged.status,502);
 assert.equal(logged.detail,'E_X');
});
