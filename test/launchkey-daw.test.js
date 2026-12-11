import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {findDawPorts,createLaunchkeyDaw,padModeName,isPadNote,DAW_ENTER,DAW_EXIT} from '../src/launchkey-daw.js';
import {mountMidiInput} from '../src/midi-input.js';
import {createMidiSettings} from '../src/midi-settings.js';
import {profileForPort,controlForCc} from '../src/midi-controller-profiles.js';

const output=(id,name)=>({id,name,sent:[],send(bytes){this.sent.push([...bytes])}});
const input=(id,name)=>({id,name,onmidimessage:null});
// Raiden (Linux) names, as measured for the inputs; outputs follow the same pattern (verify on hardware).
function raidenAccess(){
 const inputs=new Map([
  ['daw',input('daw','Launchkey MK3 37 LKMK3 DAW In')],
  ['midi',input('midi','Launchkey MK3 37 LKMK3 MIDI In')],
  ['thru',input('thru','Midi Through Port-0')]
 ]);
 const outputs=new Map([
  ['o-daw',output('o-daw','Launchkey MK3 37 LKMK3 DAW Out')],
  ['o-midi',output('o-midi','Launchkey MK3 37 LKMK3 MIDI Out')],
  ['o-thru',output('o-thru','Midi Through Port-0')]
 ]);
 return {inputs,outputs,onstatechange:null};
}

test('the DAW ports are found next to the MIDI port, on Linux and Windows names',()=>{
 const access=raidenAccess();
 const ports=findDawPorts(access,'Launchkey MK3 37 LKMK3 MIDI In');
 assert.equal(ports.input.id,'daw');assert.equal(ports.output.id,'o-daw');
 const win={inputs:new Map([['a',input('a','LKMK3 MIDI')],['b',input('b','MIDIIN2 (LKMK3 MIDI)')]]),
  outputs:new Map([['c',output('c','LKMK3 MIDI')],['d',output('d','MIDIOUT2 (LKMK3 MIDI)')]])};
 assert.equal(findDawPorts(win,'LKMK3 MIDI').output.id,'d');
 assert.equal(findDawPorts(access,'Arturia KeyStep 37'),null);
 assert.equal(findDawPorts({inputs:access.inputs,outputs:new Map()},'Launchkey MK3 37 LKMK3 MIDI In'),null,'needs both');
});

test('entering DAW mode keeps knobs on CC 21–28 and pads in Drum; leaving sends the exit',()=>{
 const access=raidenAccess();
 const {input:dawIn,output:dawOut}=findDawPorts(access,'Launchkey MK3 37 LKMK3 MIDI In');
 const controls=[],pads=[],modes=[];
 const daw=createLaunchkeyDaw({input:dawIn,output:dawOut,onControl:e=>controls.push([...e.data]),
  onPad:(...a)=>pads.push(a),onPadMode:m=>modes.push(m)});
 daw.enter();
 assert.deepEqual(dawOut.sent,[[...DAW_ENTER],[0xbf,0x09,0x00],[0xbf,0x03,0x01]]);
 dawIn.onmidimessage({data:[0xbf,0x03,0x02]});// user picked Session on the device
 dawIn.onmidimessage({data:[0xbf,0x73,0x7f]});// Play on DAW In
 dawIn.onmidimessage({data:[0x90,0x60,0x64]});dawIn.onmidimessage({data:[0x80,0x60,0x40]});
 assert.equal(daw.padMode,'session');
 assert.deepEqual(modes,['drum','session']);
 assert.deepEqual(controls,[[0xbf,0x73,0x7f]]);
 assert.deepEqual(pads,[[96,100,1],[96,0,1]]);
 daw.send([0x90,0x70,0x05]);
 daw.exit();daw.exit();
 assert.deepEqual(dawOut.sent.slice(3),[[0x90,0x70,0x05],[...DAW_EXIT]],'exit once');
 daw.send([0x90,0x70,0x05]);
 assert.equal(dawOut.sent.length,5,'nothing is sent after leaving');
 assert.equal(dawIn.onmidimessage,null);
 assert.equal(padModeName(9),'device-select');
});

test('Raiden measurements: DAW-mode drum pads go to onDrum, ▲ ▼ echoes on CC 104/105 ch16 are dropped',()=>{
 const access=raidenAccess();
 const {input:dawIn,output:dawOut}=findDawPorts(access,'Launchkey MK3 37 LKMK3 MIDI In');
 const controls=[],drums=[],pads=[];
 const daw=createLaunchkeyDaw({input:dawIn,output:dawOut,onControl:e=>controls.push([...e.data]),
  onDrum:e=>drums.push([...e.data]),onPad:(...a)=>pads.push(a)});
 daw.enter();
 dawIn.onmidimessage({data:[0x99,0x28,0x78]});dawIn.onmidimessage({data:[0x99,0x28,0x00]});// Drum pad 40 on ch10
 dawIn.onmidimessage({data:[0xbf,0x6a,0x7f]});dawIn.onmidimessage({data:[0xbf,0x68,0x7f]});// ▲: 106 + echo 104
 dawIn.onmidimessage({data:[0xbf,0x6b,0x7f]});dawIn.onmidimessage({data:[0xbf,0x69,0x7f]});// ▼: 107 + echo 105
 dawIn.onmidimessage({data:[0xb0,0x68,0x7f]});// > on ch1
 dawIn.onmidimessage({data:[0xbf,0x15,0x40]});// knob 1 on ch16
 assert.deepEqual(drums,[[0x99,0x28,0x78],[0x99,0x28,0x00]]);
 assert.deepEqual(pads,[],'drum pads are not sequencer steps');
 assert.deepEqual(controls,[[0xbf,0x6a,0x7f],[0xbf,0x6b,0x7f],[0xb0,0x68,0x7f],[0xbf,0x15,0x40]]);
});

test('the Launchkey profile maps DAW-mode knobs (ch16 CC 21–28) and pads ▶ (ch1 CC 104)',()=>{
 const profile=profileForPort('Launchkey MK3 37 LKMK3 MIDI In');
 const find=(ch,cc)=>profile.controls.find(c=>c.channel===ch&&c.cc===cc);
 for(let i=0;i<8;i++){
  assert.equal(find(16,21+i)?.action,'knob');
  assert.equal(find(16,21+i).param,find(1,21+i).param,'same parameter as in Standalone');
 }
 assert.equal(find(1,104)?.action,'next-tab');
 assert.equal(find(16,104)?.action,'next-tab','Standalone pads ▶ still works');
});

function mountWith({dawMode=false,drums=[],pressures=[],realtime=null}={}){
 const listeners=new Map();
 const el=(id,extra={})=>({id,value:'',checked:false,disabled:false,textContent:'',options:[],
  addEventListener(type,fn){listeners.set(id+':'+type,fn)},replaceChildren(){this.options=[]},append(o){this.options.push(o)},...extra});
 const select=id=>{const node=el(id);let value='';Object.defineProperty(node,'value',{get:()=>value,set:v=>{value=String(v)}});return node};
 const elements={midiEnable:el('midiEnable'),midiPort:select('midiPort'),midiChannel:select('midiChannel'),midiStatus:el('midiStatus'),
  midiDawMode:el('midiDawMode'),midiAftertouch:el('midiAftertouch'),midiAftertouchThreshold:select('midiAftertouchThreshold')};
 elements.midiChannel.value='0';
 const access=raidenAccess();
 globalThis.document={createElement:()=>({value:'',textContent:''})};
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{requestMIDIAccess:async()=>access}});
 const map=new Map();
 const settings=createMidiSettings({storage:{getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)}});
 if(dawMode)settings.setProfileSettings(profileForPort('Launchkey MK3 37 LKMK3 MIDI In'),{dawMode:true});
 const states=[],controls=[];
 const api=mountMidiInput({$:id=>elements[id],traceInput:(_n,_s,_d,run)=>run(),keyDown(){},keyUp(){},
  onControl:(c,v)=>controls.push([c.action,v]),onDrumHit:(lane,v)=>drums.push([lane,v]),onDawState:s=>states.push(s),settings,
  onRealtime:realtime?(bytes,at)=>realtime.push([[...bytes],at]):null,
  onPressure:p=>pressures.push(Math.round(p*100)/100),permissions:{query:async()=>({state:'prompt'})}});
 const fire=(id)=>listeners.get(id+':change')?.();
 return {api,elements,access,states,controls,fire,settings};
}
const settle=async()=>{for(let i=0;i<20;i++)await Promise.resolve()};

test('Prefs turns Launchkey DAW mode on and off; buttons then arrive from DAW In',async()=>{
 const env=mountWith();
 env.elements.midiEnable.checked=true;env.fire('midiEnable');await settle();
 const dawOut=env.access.outputs.get('o-daw');
 assert.equal(env.elements.midiDawMode.disabled,false,'Launchkey: the switch is available');
 assert.deepEqual(dawOut.sent,[],'off until asked');
 env.elements.midiDawMode.checked=true;env.fire('midiDawMode');
 assert.deepEqual(dawOut.sent[0],[...DAW_ENTER]);
 assert.equal(env.api.daw.padMode,'drum');
 assert.match(env.states.at(-1).message,/Launchkey MK3 37 LKMK3 DAW Out/,'names the DAW port');
 env.access.inputs.get('daw').onmidimessage({data:[0xbf,0x76,0x7f]});// Loop, on DAW In
 assert.deepEqual(env.controls,[['latch',127]]);
 env.elements.midiDawMode.checked=false;env.fire('midiDawMode');
 assert.deepEqual(dawOut.sent.at(-1),[...DAW_EXIT]);
 assert.equal(env.api.daw,null);
 assert.equal(env.settings.profileSettings(profileForPort('Launchkey MK3')).dawMode,false);
});

test('a saved DAW-mode choice reconnects with MIDI, and MIDI off or a port change leaves DAW mode',async()=>{
 const env=mountWith({dawMode:true});
 env.elements.midiEnable.checked=true;env.fire('midiEnable');await settle();
 const dawOut=env.access.outputs.get('o-daw');
 assert.equal(env.elements.midiDawMode.checked,true);
 assert.deepEqual(dawOut.sent[0],[...DAW_ENTER]);
 // A port state change rebinds the same input: no exit/enter churn.
 env.access.onstatechange();await settle();
 assert.equal(dawOut.sent.filter(m=>m[1]===0x0c).length,1);
 env.elements.midiPort.value='thru';env.fire('midiPort');await settle();
 assert.deepEqual(dawOut.sent.at(-1),[...DAW_EXIT]);
 assert.equal(env.elements.midiDawMode.disabled,true,'a generic port has no DAW mode');
 env.elements.midiPort.value='midi';env.fire('midiPort');await settle();
 assert.deepEqual(dawOut.sent.at(-1),[0xbf,0x03,0x01]);
 env.elements.midiEnable.checked=false;env.fire('midiEnable');await settle();
 assert.deepEqual(dawOut.sent.at(-1),[...DAW_EXIT]);
});

test('Prefs has the switch and its status line; the page leaves DAW mode on pagehide',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const source=readFileSync(new URL('../src/midi-input.js',import.meta.url),'utf8');
 assert.match(html,/<input id="midiDawMode" type="checkbox" disabled>/);
 assert.match(html,/<p id="midiDawStatus"[^>]*role="status">/);
 assert.match(source,/addEventListener\?\.\('pagehide',\(\)=>\{if\(daw\)leaveDaw\(\)\}\)/);
});

test('in DAW mode, knobs (ch16) and Drum pads (ch10) from DAW In reach the knobs and the drums',async()=>{
 const drums=[];
 const env=mountWith({dawMode:true,drums});
 env.elements.midiEnable.checked=true;env.fire('midiEnable');await settle();
 const dawIn=env.access.inputs.get('daw');
 dawIn.onmidimessage({data:[0xbf,0x15,0x40]});// knob 1, ch16
 dawIn.onmidimessage({data:[0x99,0x28,0x78]});// Drum pad 40 (kick), ch10
 dawIn.onmidimessage({data:[0xbf,0x6a,0x7f]});dawIn.onmidimessage({data:[0xbf,0x68,0x7f]});// ▲ + echo
 assert.deepEqual(drums,[['kick',120]]);
 assert.deepEqual(env.controls.filter(([a])=>a!=='mod-wheel'),[['knob',64],['lane-prev',127]]);
});

test('DAW mode: keys on DAW In take the usual path; only pad-grid notes of the layout reach the sequencer',()=>{
 const access=raidenAccess();
 const {input:dawIn,output:dawOut}=findDawPorts(access,'Launchkey MK3 37 LKMK3 MIDI In');
 const usual=[],pads=[];
 const daw=createLaunchkeyDaw({input:dawIn,output:dawOut,onControl:()=>{},onDrum:e=>usual.push([...e.data]),onPad:(...a)=>pads.push(a)});
 daw.enter('drum');
 dawIn.onmidimessage({data:[0x90,60,100]});// a key in Drum layout
 daw.setPadMode('session');
 dawIn.onmidimessage({data:[0x90,64,90]});// a key in Session layout
 dawIn.onmidimessage({data:[0x90,96,127]});// top-left Session pad
 dawIn.onmidimessage({data:[0x80,119,0]});// bottom-right Session pad, released
 dawIn.onmidimessage({data:[0x90,104,80]});// between the pad rows: a key
 assert.deepEqual(usual,[[0x90,60,100],[0x90,64,90],[0x90,104,80]]);
 assert.deepEqual(pads,[[96,127,1],[119,0,1]]);
 assert.equal(isPadNote(64,'device-select'),true);
 assert.equal(isPadNote(64,'session'),false);
 assert.equal(isPadNote(100,'drum'),false);
});

test('DAW mode: Track ◀ (CC 103) and ▶ (CC 102) from DAW In; the MIDI port keeps 102 = ◀, 103 = ▶',()=>{
 const profile=profileForPort('Launchkey MK3 37 LKMK3 MIDI In');
 assert.equal(controlForCc(profile,16,103,{daw:true})?.action,'focus-prev');
 assert.equal(controlForCc(profile,16,102,{daw:true})?.action,'focus-next');
 assert.equal(controlForCc(profile,16,102)?.action,'focus-prev');
 assert.equal(controlForCc(profile,16,103)?.action,'focus-next');
 assert.equal(controlForCc(profile,16,115,{daw:true})?.action,'transport-play','other buttons are the same on both ports');
});

test('Launchkey pad pressure (drum channel, poly) reaches onPressure after the threshold; Prefs off stops it',async()=>{
 const pressures=[];
 const env=mountWith({pressures});
 env.elements.midiEnable.checked=true;env.fire('midiEnable');await settle();
 assert.equal(env.elements.midiAftertouch.checked,true,'on by default');
 assert.equal(env.elements.midiAftertouchThreshold.value,'10');
 const midiIn=env.access.inputs.get('midi');
 midiIn.onmidimessage({data:[0xa9,40,127]});// pad 1 pressed hard
 midiIn.onmidimessage({data:[0xa9,40,6]});// below the 10 % threshold
 midiIn.onmidimessage({data:[0x89,40,0]});// released
 assert.deepEqual(pressures,[1,0]);
 env.elements.midiAftertouch.checked=false;env.fire('midiAftertouch');
 pressures.length=0;
 midiIn.onmidimessage({data:[0xa9,40,127]});
 assert.deepEqual(pressures,[],'Prefs off: pressure stays 0');
 assert.equal(env.settings.profileSettings(profileForPort('Launchkey MK3')).aftertouch,false);
});

test('DAW mode: pad pressure on DAW In (poly and channel aftertouch) takes the usual path',()=>{
 const access=raidenAccess();
 const {input:dawIn,output:dawOut}=findDawPorts(access,'Launchkey MK3 37 LKMK3 MIDI In');
 const usual=[];
 const daw=createLaunchkeyDaw({input:dawIn,output:dawOut,onControl:()=>{},onDrum:e=>usual.push([...e.data]),onPad:()=>{}});
 daw.enter('drum');
 dawIn.onmidimessage({data:[0xa9,40,90]});// Drum-layout pad pressure, channel 10
 dawIn.onmidimessage({data:[0xd0,64]});// channel pressure: two bytes
 dawIn.onmidimessage({data:[0xa0,96,50]});// Session pad pressure, channel 1
 assert.deepEqual(usual,[[0xa9,40,90],[0xd0,64],[0xa0,96,50]]);
});

test('MIDI clock, transport and song position from the notes port go to onRealtime with their timestamp',async()=>{
 const realtime=[],drums=[];
 const env=mountWith({realtime,drums,dawMode:true});
 const midiIn=env.access.inputs.get('midi'),dawIn=env.access.inputs.get('daw');
 midiIn.onmidimessage?.({data:[0xf8],timeStamp:1});
 assert.deepEqual(realtime,[],'MIDI input off: nothing is passed on');
 env.elements.midiEnable.checked=true;env.fire('midiEnable');await settle();
 midiIn.onmidimessage({data:[0xfa],timeStamp:10});
 midiIn.onmidimessage({data:[0xf8],timeStamp:10.5});
 midiIn.onmidimessage({data:[0xfb],timeStamp:11});
 midiIn.onmidimessage({data:[0xfc],timeStamp:12});
 midiIn.onmidimessage({data:[0xf2,8,0],timeStamp:13});
 midiIn.onmidimessage({data:[0xfe],timeStamp:14});// active sensing: passed on, the clock ignores it
 midiIn.onmidimessage({data:[0x99,0x28,0x64],timeStamp:15});// a drum pad is not real-time
 assert.deepEqual(realtime,[[[0xfa],10],[[0xf8],10.5],[[0xfb],11],[[0xfc],12],[[0xf2,8,0],13],[[0xfe],14]]);
 assert.equal(drums.length,1);
 dawIn.onmidimessage({data:[0xf8],timeStamp:16});
 assert.equal(realtime.length,6,'the DAW port is not a clock source');
 // Without the option, clock bytes are dropped as before.
 const plain=mountWith();
 plain.elements.midiEnable.checked=true;plain.fire('midiEnable');await settle();
 plain.access.inputs.get('midi').onmidimessage({data:[0xf8],timeStamp:1});
 assert.deepEqual(plain.controls,[]);
});

test('the DAW-mode echo and other channel 16 notes never play (Raiden 2026-12-11: stuck low C)',()=>{
 const access=raidenAccess();
 const {input:dawIn,output:dawOut}=findDawPorts(access,'Launchkey MK3 37 LKMK3 MIDI In');
 const usual=[],pads=[];
 const daw=createLaunchkeyDaw({input:dawIn,output:dawOut,onControl:()=>{},onDrum:e=>usual.push([...e.data]),onPad:(...a)=>pads.push(a)});
 daw.enter('drum');
 dawIn.onmidimessage({data:[0x9f,0x0c,0x7f]});// DAW mode on, echoed
 dawIn.onmidimessage({data:[0x9f,0x0b,0x7f]});// touch events option
 dawIn.onmidimessage({data:[0x8f,0x0c,0x00]});
 assert.deepEqual(usual,[]);
 assert.deepEqual(pads,[]);
});

test('a saved DAW In port: DAW mode still opens DAW In, and notes are read from MIDI In',async()=>{
 const env=mountWith({dawMode:true});
 env.settings.set({portId:'daw',portName:'Launchkey MK3 37 LKMK3 DAW In'});
 env.elements.midiEnable.checked=true;env.fire('midiEnable');await settle();
 const midiIn=env.access.inputs.get('midi'),dawIn=env.access.inputs.get('daw');
 assert.equal(env.elements.midiPort.value,'midi');
 assert.ok(midiIn.onmidimessage,'keys port has a listener');
 assert.ok(dawIn.onmidimessage,'DAW port has a listener');
 assert.notEqual(midiIn.onmidimessage,dawIn.onmidimessage,'each port has its own handler');
 assert.deepEqual(env.access.outputs.get('o-daw').sent[0],[...DAW_ENTER]);
 assert.equal(env.api.daw.active,true);
 // DAW mode off again: the keys port keeps its listener.
 env.elements.midiDawMode.checked=false;env.fire('midiDawMode');
 assert.ok(midiIn.onmidimessage,'keys port still has a listener');
});
