import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mountTempoSourcePref,tempoSourceState,tempoSourceStatus} from '../src/midi-clock-ui.js';
import {TEMPO_SOURCE_KEY} from '../src/midi-clock-follow.js';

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
