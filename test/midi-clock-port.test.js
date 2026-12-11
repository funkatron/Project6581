// Clock port (audio output plan, step A3c2): which input the MIDI clock is read from.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createClockPortFilter,readClockPort,writeClockPort,CLOCK_PORT_KEY} from '../src/midi-clock-port.js';
import {mountClockPortPref,clockPortState} from '../src/midi-clock-ui.js';
import {mountMidiInput} from '../src/midi-input.js';
import {createMidiSettings} from '../src/midi-settings.js';

const CLOCK=[0xf8],START=[0xfa],SENSE=[0xfe];
const DAW={id:'daw',name:'Launchkey MK3 37 LKMK3 DAW In'};
const KEYS={id:'midi',name:'Launchkey MK3 37 LKMK3 MIDI In'};
const BITWIG={id:'loop',name:'Bitwig Clock Out'};
const OTHER={id:'aux',name:'Clock Source'};
const memory=(entries={})=>{
 const data=new Map(Object.entries(entries));
 return {data,getItem:key=>data.has(key)?data.get(key):null,setItem:(key,value)=>data.set(key,String(value))};
};

test('the clock port choice is saved per machine; Auto by default and when unreadable',()=>{
 const storage=memory();
 assert.deepEqual(readClockPort(storage),{mode:'auto'});
 writeClockPort(storage,{mode:'port',id:'loop',name:'Bitwig Clock Out'});
 assert.deepEqual(JSON.parse(storage.data.get(CLOCK_PORT_KEY)),{id:'loop',name:'Bitwig Clock Out'});
 assert.deepEqual(readClockPort(storage),{mode:'port',id:'loop',name:'Bitwig Clock Out'});
 writeClockPort(storage,{mode:'auto'});
 assert.equal(storage.data.get(CLOCK_PORT_KEY),'auto');
 assert.deepEqual(readClockPort(memory({[CLOCK_PORT_KEY]:'{oops'})),{mode:'auto'});
 assert.deepEqual(readClockPort({getItem(){throw new Error('blocked')}}),{mode:'auto'});
});

test('Auto locks to the first input sending clock; a second sender is refused and listed',()=>{
 const switches=[];
 const filter=createClockPortFilter({onSwitch:port=>switches.push(port?.id??null)});
 assert.equal(filter.accept(BITWIG,CLOCK,0),true);
 assert.equal(filter.accept(OTHER,CLOCK,5),false);
 assert.equal(filter.accept(OTHER,START,6),false,'transport from another input is ignored');
 assert.equal(filter.accept(BITWIG,START,10),true);
 assert.deepEqual(switches,['loop']);
 assert.deepEqual(filter.snapshot(20),{mode:'auto',chosen:null,source:'Bitwig Clock Out',others:['Clock Source']});
});

test('Auto: start before the first clock locks; active sensing never does; DAW ports are skipped',()=>{
 const filter=createClockPortFilter();
 assert.equal(filter.accept(KEYS,SENSE,0),false,'active sensing does not lock');
 assert.equal(filter.accept(DAW,CLOCK,1),false,'a controller DAW port is not taken in Auto');
 assert.equal(filter.accept(BITWIG,START,2),true,'a DAW sends start before its first clock');
 assert.equal(filter.accept(BITWIG,CLOCK,3),true);
});

test('Auto lets go after 2 s of silence or a disconnect; the next sender takes over',()=>{
 const switches=[];
 const filter=createClockPortFilter({onSwitch:port=>switches.push(port?.id??null)});
 filter.accept(BITWIG,CLOCK,0);
 assert.equal(filter.accept(OTHER,CLOCK,1500),false);
 assert.equal(filter.accept(OTHER,CLOCK,2100),true,'Bitwig quiet for 2.1 s');
 assert.deepEqual(switches,['loop','aux']);
 filter.drop('aux');
 assert.equal(filter.accept(BITWIG,CLOCK,2200),true,'dropped: the next sender locks at once');
 assert.deepEqual(switches,['loop','aux','loop']);
});

test('a chosen input: only it, matched by id or by name when the id changed; DAW ports allowed',()=>{
 let choice={mode:'port',id:'daw',name:DAW.name},ids=['daw','midi'];
 const switches=[];
 const filter=createClockPortFilter({choice:()=>choice,portIds:()=>ids,onSwitch:port=>switches.push(port?.id??null)});
 assert.equal(filter.accept(DAW,CLOCK,0),true);
 assert.equal(filter.accept(KEYS,CLOCK,1),false);
 assert.equal(filter.snapshot(5).source,DAW.name);
 ids=['daw2','midi'];
 assert.equal(filter.accept({id:'daw2',name:DAW.name},CLOCK,10),true,'same name, new id');
 choice={mode:'port',id:'loop',name:'Bitwig Clock Out'};
 filter.choiceChanged();
 assert.equal(switches.at(-1),null,'a new choice starts over');
 assert.equal(filter.accept(BITWIG,CLOCK,20),true);
 assert.equal(filter.snapshot(20).chosen,'Bitwig Clock Out');
});

test('a call without a port (the notes port path) is accepted as before',()=>{
 assert.equal(createClockPortFilter().accept(null,CLOCK,0),true);
});

// ── MIDI input: listeners on every input while the tempo source is MIDI clock ──
function fakeInput(id,name){
 const port={id,name,onmidimessage:null,listeners:[],opened:0,
  addEventListener(type,fn){if(type==='midimessage')this.listeners.push(fn)},
  removeEventListener(type,fn){this.listeners=this.listeners.filter(l=>l!==fn)},
  open(){this.opened++;return Promise.resolve(this)},
  emit(bytes,timeStamp=0){const event={data:bytes,timeStamp};this.onmidimessage?.(event);for(const fn of this.listeners)fn(event)}};
 return port;
}
function inputWorld(){
 const listeners=new Map();
 const el=(id)=>({id,value:'',checked:false,disabled:false,textContent:'',options:[],
  addEventListener(type,fn){listeners.set(id+':'+type,fn)},replaceChildren(){this.options=[]},append(o){this.options.push(o)}});
 const select=id=>{const node=el(id);let value='';Object.defineProperty(node,'value',{get:()=>value,set:v=>{value=String(v)}});return node};
 const elements={midiEnable:el('midiEnable'),midiPort:select('midiPort'),midiChannel:select('midiChannel'),midiStatus:el('midiStatus')};
 elements.midiChannel.value='0';
 const inputs=new Map([['midi',fakeInput('midi',KEYS.name)],['daw',fakeInput('daw',DAW.name)],['loop',fakeInput('loop',BITWIG.name)]]);
 const access={inputs,outputs:new Map(),onstatechange:null};
 globalThis.document={createElement:()=>({value:'',textContent:''})};
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{requestMIDIAccess:async()=>access}});
 const state={listening:false};
 const realtime=[],keys=[],ports=[];
 const api=mountMidiInput({$:id=>elements[id],traceInput:(_n,_s,_d,run)=>run(),keyDown:note=>keys.push(note),keyUp(){},
  settings:createMidiSettings({storage:memory()}),permissions:{query:async()=>({state:'prompt'})},
  onRealtime:(bytes,at,port)=>realtime.push([bytes[0],at,port?.id??null]),
  clockListening:()=>state.listening,onPorts:list=>ports.push(list.map(port=>port.id))});
 return {api,elements,inputs,access,state,realtime,keys,ports,fire:id=>listeners.get(id+':change')?.()};
}
const settle=async()=>{for(let i=0;i<20;i++)await Promise.resolve()};

test('MIDI input: other inputs get clock listeners only while asked; clock from each arrives once with its port',async()=>{
 const w=inputWorld();
 w.elements.midiEnable.checked=true;w.fire('midiEnable');await settle();
 assert.deepEqual(w.ports.at(-1),['loop','daw','midi'],'the inputs are listed (by name)');
 for(const input of w.inputs.values())assert.equal(input.listeners.length,0,'Internal: nothing new is listened to or opened');
 w.inputs.get('loop').emit(CLOCK,1);
 w.inputs.get('midi').emit(CLOCK,2);
 assert.deepEqual(w.realtime,[[0xf8,2,'midi']],'notes port only, as before');

 w.state.listening=true;w.api.syncClockListeners();
 for(const input of w.inputs.values()){assert.equal(input.listeners.length,1);assert.equal(input.opened,1)}
 w.realtime.length=0;
 w.inputs.get('loop').emit(CLOCK,3);
 w.inputs.get('daw').emit(CLOCK,4);
 w.inputs.get('midi').emit(CLOCK,5);
 w.inputs.get('loop').emit([0x90,60,100],6);
 assert.deepEqual(w.realtime,[[0xf8,3,'loop'],[0xf8,4,'daw'],[0xf8,5,'midi']],'each once, with its port');
 assert.deepEqual(w.keys,[],'a note from another input plays nothing');

 // A new input through statechange gets a listener; a removed one loses it.
 const added=fakeInput('new','New Clock');
 w.inputs.set('new',added);
 const gone=w.inputs.get('loop');
 w.inputs.delete('loop');
 w.access.onstatechange();await settle();
 assert.equal(added.listeners.length,1);
 assert.equal(gone.listeners.length,0);

 w.state.listening=false;w.api.syncClockListeners();
 for(const input of w.inputs.values())assert.equal(input.listeners.length,0,'back to Internal: removed');
 w.state.listening=true;w.api.syncClockListeners();
 w.elements.midiEnable.checked=false;w.fire('midiEnable');
 for(const input of w.inputs.values())assert.equal(input.listeners.length,0,'MIDI off: removed');
 assert.deepEqual(w.ports.at(-1),[]);
});

// ── Prefs → Clock port ──
function prefsWorld(saved={}){
 const listeners=new Map();
 const select={id:'clockPort',value:'',disabled:false,options:[],
  addEventListener(type,fn){listeners.set(type,fn)},replaceChildren(...items){this.options=items}};
 const status={textContent:'',dataset:{}};
 const doc={createElement:()=>({value:'',textContent:'',dataset:{}})};
 const storage=memory(saved);
 return {select,status,storage,doc,$:id=>({clockPort:select,clockPortStatus:status})[id]??null,change:value=>{select.value=value;listeners.get('change')()}};
}

test('Prefs has the Clock port select (Auto) and its status line in the Tempo group',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const tempo=html.slice(html.indexOf('id="tempoSource"'),html.indexOf('id="tempoSourceStatus"'));
 assert.match(tempo,/<select id="clockPort" disabled><option value="auto" selected>Auto<\/option><\/select>/);
 assert.match(tempo,/<p id="clockPortStatus"[^>]*role="status"[^>]*data-state="off"/);
});

test('Clock port: inputs listed after Auto; a change is saved; a missing saved input stays listed',()=>{
 const w=prefsWorld({[CLOCK_PORT_KEY]:JSON.stringify({id:'gone',name:'Old Clock'})});
 let active=true,snapshot={mode:'port',chosen:'Old Clock',source:null,others:[]};
 const changes=[];
 const api=mountClockPortPref(w.$,{storage:w.storage,doc:w.doc,active:()=>active,getSnapshot:()=>snapshot,onChange:c=>changes.push(c)});
 api.setPorts([{id:'loop',name:'Bitwig Clock Out'},{id:'midi',name:KEYS.name}]);
 assert.deepEqual(w.select.options.map(o=>o.value),['auto','loop','midi','gone']);
 assert.equal(w.select.options.at(-1).dataset.missing,'true');
 assert.equal(w.select.value,'gone');
 assert.equal(w.status.dataset.state,'port-waiting');
 w.change('loop');
 assert.deepEqual(api.choice,{mode:'port',id:'loop',name:'Bitwig Clock Out'});
 assert.deepEqual(JSON.parse(w.storage.data.get(CLOCK_PORT_KEY)),{id:'loop',name:'Bitwig Clock Out'});
 assert.equal(changes.length,1);
 assert.deepEqual(w.select.options.map(o=>o.value),['auto','loop','midi'],'no missing entry any more');
 snapshot={mode:'port',chosen:'Bitwig Clock Out',source:'Bitwig Clock Out',others:['Clock Source']};
 api.refresh();
 assert.equal(w.status.dataset.state,'port-receiving');
 assert.equal(w.status.dataset.port,'Bitwig Clock Out');
 assert.equal(w.status.dataset.others,'1');
 active=false;api.refresh();
 assert.equal(w.select.disabled,true,'disabled (not hidden) while the tempo source is internal');
 assert.equal(w.status.dataset.state,'off');
});

test('Clock port: a saved input with a new id is selected by name',()=>{
 const w=prefsWorld({[CLOCK_PORT_KEY]:JSON.stringify({id:'old-id',name:'Bitwig Clock Out'})});
 const api=mountClockPortPref(w.$,{storage:w.storage,doc:w.doc,active:()=>true});
 api.setPorts([{id:'new-id',name:'Bitwig Clock Out'}]);
 assert.deepEqual(w.select.options.map(o=>o.value),['auto','new-id']);
 assert.equal(w.select.value,'new-id');
});

test('Clock port states',()=>{
 assert.equal(clockPortState(null),'off');
 assert.equal(clockPortState({mode:'auto',source:null,others:[]}),'auto-waiting');
 assert.equal(clockPortState({mode:'auto',source:'X',others:[]}),'auto-locked');
 assert.equal(clockPortState({mode:'port',source:null,others:[]}),'port-waiting');
 assert.equal(clockPortState({mode:'port',source:'X',others:[]}),'port-receiving');
 assert.equal(clockPortState({mode:'auto',source:'X',others:[]},{active:false}),'off');
});
