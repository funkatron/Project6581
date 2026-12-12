import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mountTempoSourcePref,tempoSourceState,tempoSourceStatus,mountClockOffsetPref,mountClockTransportPref,paintMasterTempo} from '../src/midi-clock-ui.js';
import {TEMPO_SOURCE_KEY,CLOCK_OFFSET_KEY,CLOCK_TRANSPORT_KEY} from '../src/midi-clock-follow.js';

function harness({saved=null,snapshot=()=>null}={}){
 const listeners=new Map();
 const el=id=>({id,value:'',textContent:'',dataset:{},addEventListener(type,fn){listeners.set(id+':'+type,fn)}});
 const elements={tempoSource:el('tempoSource'),tempoSourceStatus:el('tempoSourceStatus'),preferencesOpen:el('preferencesOpen')};
 const data=new Map(saved?[[TEMPO_SOURCE_KEY,saved]]:[]);
 const storage={getItem:key=>data.has(key)?data.get(key):null,setItem:(key,value)=>data.set(key,String(value))};
 const changes=[];
 const api=mountTempoSourcePref(id=>elements[id]??null,{storage,getSnapshot:snapshot,onChange:source=>changes.push(source)});
 const choose=value=>{elements.tempoSource.value=value;listeners.get('tempoSource:change')()};
 return {api,elements,data,changes,choose,open:()=>listeners.get('preferencesOpen:click')()};
}

test('Prefs has the Tempo source control with both choices and a status line',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const select=html.match(/<select id="tempoSource">(.*?)<\/select>/s);
 assert.ok(select,'select#tempoSource');
 assert.deepEqual([...select[1].matchAll(/<option value="([^"]+)"( selected)?>/g)].map(m=>[m[1],Boolean(m[2])]),
  [['internal',true],['midi-clock',false]]);
 assert.match(html,/<p id="tempoSourceStatus"[^>]*role="status"[^>]*data-state="internal"/);
});

test('internal by default; a change is saved, reported and shown at once',()=>{
 let source='internal';
 const env=harness({snapshot:()=>({source,present:false,bpm:null})});
 assert.equal(env.api.source,'internal');
 assert.equal(env.elements.tempoSource.value,'internal');
 assert.equal(env.elements.tempoSourceStatus.dataset.state,'internal');
 source='midi-clock';
 env.choose('midi-clock');
 assert.equal(env.api.source,'midi-clock');
 assert.equal(env.data.get(TEMPO_SOURCE_KEY),'midi-clock');
 assert.deepEqual(env.changes,['midi-clock']);
 assert.equal(env.elements.tempoSourceStatus.dataset.state,'waiting');
 source='internal';
 env.choose('something else');
 assert.equal(env.api.source,'internal');
 assert.equal(env.elements.tempoSource.value,'internal');
 assert.equal(env.data.get(TEMPO_SOURCE_KEY),'internal');
});

test('the saved choice is restored; the status follows the clock when refreshed or Prefs opens',()=>{
 let snapshot={source:'midi-clock',present:false,bpm:null};
 const env=harness({saved:'midi-clock',snapshot:()=>snapshot});
 assert.equal(env.api.source,'midi-clock');
 assert.equal(env.elements.tempoSource.value,'midi-clock');
 assert.equal(env.elements.tempoSourceStatus.dataset.state,'waiting');
 snapshot={source:'midi-clock',present:true,bpm:127.53,tempoOnly:false};
 env.api.refresh();
 assert.equal(env.elements.tempoSourceStatus.dataset.state,'following');
 assert.match(env.elements.tempoSourceStatus.textContent,/127\.5 BPM/);
 snapshot={source:'midi-clock',present:false,bpm:127.53};
 env.open();
 assert.equal(env.elements.tempoSourceStatus.dataset.state,'waiting');
 assert.match(env.elements.tempoSourceStatus.textContent,/127\.5 BPM/,'the held tempo is named');
 assert.deepEqual(env.changes,[],'no change reported without the user');
});

test('states and the measured tempo in the status text',()=>{
 assert.equal(tempoSourceState(null),'internal');
 assert.equal(tempoSourceState({source:'internal',present:true,bpm:120}),'internal');
 assert.equal(tempoSourceState({source:'midi-clock',present:true,bpm:null}),'waiting');
 assert.equal(tempoSourceState({source:'midi-clock',present:true,bpm:90}),'following');
 assert.match(tempoSourceStatus({source:'internal',present:true,bpm:98.76}),/98\.8 BPM/);
 assert.doesNotMatch(tempoSourceStatus({source:'internal',present:false,bpm:98.76}),/BPM\./);
});

// Step A3c1: Clock offset, Follow start and stop, the master tempo in the header.
function prefsWorld(saved={}){
 const listeners=new Map();
 const el=id=>({id,value:'',checked:false,disabled:false,textContent:'',dataset:{},addEventListener(type,fn){listeners.set(id+':'+type,fn)}});
 const elements={clockOffset:el('clockOffset'),clockOffsetValue:el('clockOffsetValue'),clockTransport:el('clockTransport')};
 const data=new Map(Object.entries(saved));
 const storage={getItem:key=>data.has(key)?data.get(key):null,setItem:(key,value)=>data.set(key,String(value))};
 return {elements,data,storage,$:id=>elements[id]??null,fire:(id,type)=>listeners.get(id+':'+type)()};
}

test('Prefs has Clock offset (−50…50 ms) and Follow start and stop (on) in the Tempo group',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const tempo=html.slice(html.indexOf('id="tempoSource"'),html.indexOf('id="tempoSourceStatus"'));
 assert.match(tempo,/<input id="clockOffset" type="range" min="-50" max="50" step="1" value="0">/);
 assert.match(tempo,/<output id="clockOffsetValue" for="clockOffset"/);
 assert.match(tempo,/<input id="clockTransport" type="checkbox" checked>/);
});

test('Clock offset: restored, clamped, saved on input and reported as a number',()=>{
 const w=prefsWorld({[CLOCK_OFFSET_KEY]:'-12'});
 const changes=[];
 const api=mountClockOffsetPref(w.$,{storage:w.storage,onChange:ms=>changes.push(ms)});
 assert.equal(api.offsetMs,-12);
 assert.equal(w.elements.clockOffset.value,'-12');
 assert.equal(w.elements.clockOffsetValue.dataset.ms,'-12');
 w.elements.clockOffset.value='20';w.fire('clockOffset','input');
 assert.deepEqual(changes,[20]);
 assert.equal(w.data.get(CLOCK_OFFSET_KEY),'20');
 assert.equal(w.elements.clockOffsetValue.dataset.ms,'20');
 w.elements.clockOffset.value='80';w.fire('clockOffset','input');
 assert.equal(api.offsetMs,50);
 assert.equal(w.elements.clockOffset.value,'50');
});

test('Follow start and stop: on by default, unchecking saves off and reports it',()=>{
 const w=prefsWorld();
 const changes=[];
 const api=mountClockTransportPref(w.$,{storage:w.storage,onChange:on=>changes.push(on)});
 assert.equal(api.on,true);
 assert.equal(w.elements.clockTransport.checked,true);
 w.elements.clockTransport.checked=false;w.fire('clockTransport','change');
 assert.deepEqual(changes,[false]);
 assert.equal(w.data.get(CLOCK_TRANSPORT_KEY),'off');
 assert.equal(mountClockTransportPref(prefsWorld({[CLOCK_TRANSPORT_KEY]:'off'}).$,{storage:prefsWorld({[CLOCK_TRANSPORT_KEY]:'off'}).storage}).on,false);
});

test('master tempo: the clock BPM is shown and the slider disabled without changing its value',()=>{
 const fired=[];
 const slider={value:'100',disabled:false,dataset:{},dispatchEvent:event=>fired.push(event.type)};
 const out={textContent:'100',dataset:{}};
 const $=id=>({masterBpm:slider,masterBpmValue:out})[id]??null;
 paintMasterTempo($,127.5);
 assert.equal(slider.disabled,true);
 assert.equal(slider.value,'100','the patch keeps its master BPM');
 assert.equal(slider.dataset.tempoSource,'midi-clock');
 assert.equal(slider.dataset.displayBpm,'127.5');
 assert.equal(out.dataset.bpm,'127.5');
 assert.deepEqual(fired,['tempo-display'],'other readouts are told');
 paintMasterTempo($,null);
 assert.equal(slider.disabled,false);
 assert.equal(slider.dataset.tempoSource,'internal');
 assert.equal(slider.dataset.displayBpm,'100');
 assert.equal(out.dataset.bpm,'100');
});

test('sid-studio.js writes the master BPM readout only through paintMasterTempo',()=>{
 const source=readFileSync(new URL('../src/sid-studio.js',import.meta.url),'utf8');
 assert.doesNotMatch(source,/masterBpmValue'\)\.textContent\s*=/);
 assert.doesNotMatch(source,/\$\('masterBpm'\)\.disabled\s*=/);
});

test('Prefs → Audio engine links to the DAW routing guide (A4)',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(html,/<a id="routingHelp" href="https:\/\/github\.com\/funkatron\/Project6581\/blob\/main\/docs\/daw-routing\.md" target="_blank" rel="noopener">/);
 const guide=readFileSync(new URL('../docs/daw-routing.md',import.meta.url),'utf8');
 // Every shell command in the guide is one line (Raiden's terminal rejects multi-line pastes).
 assert.doesNotMatch(guide,/```/);
 for(const id of ['Linux','macOS','Windows'])assert.match(guide,new RegExp('^## '+id,'m'));
});
