import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lcdLabel,lcdKnobLabel,lcdText,lcdModelByte,paramNameMessage,paramValueMessage,defaultRowMessage,clearMessage,createLaunchkeyLcd} from '../src/launchkey-lcd.js';
import {mountMidiInput} from '../src/midi-input.js';
import {createMidiSettings} from '../src/midi-settings.js';
import {profileForPort} from '../src/midi-controller-profiles.js';

const ascii=text=>[...text].map(c=>c.charCodeAt(0));

test('screen text is printable ASCII, at most 16 characters',()=>{
 assert.equal(lcdText('SID 2 Cutoff'),'SID 2 Cutoff');
 assert.equal(lcdText('Détune ±12 st – LFO ▶'),'Detune +-12 st -');
 assert.equal(lcdText('µs\u0007°'),'usdeg');
 assert.equal(lcdText('A very long parameter name'),'A very long para');
 assert.equal(lcdLabel('SID 1 filter cutoff'),'SID1 cutoff');
 assert.equal(lcdLabel('SID 3 Attack'),'SID3 Attack');
 assert.equal(lcdLabel('LFO 1 Depth'),'LFO 1 Depth');
 assert.equal(lcdModelByte('Launchkey MK3 88 LKMK3 DAW Out'),0x12);
 assert.equal(lcdModelByte('Launchkey MK3 37 LKMK3 DAW Out'),0x0f);
});

test('messages follow the programmer\'s reference',()=>{
 assert.deepEqual(paramNameMessage(0x0f,0,'Cut'),[0xf0,0,0x20,0x29,2,0x0f,0x07,0x38,...ascii('Cut'),0xf7]);
 assert.deepEqual(paramValueMessage(0x0f,7,'9'),[0xf0,0,0x20,0x29,2,0x0f,0x08,0x3f,...ascii('9'),0xf7]);
 assert.deepEqual(defaultRowMessage(0x12,1,'x'),[0xf0,0,0x20,0x29,2,0x12,0x04,1,...ascii('x'),0xf7]);
 assert.deepEqual(clearMessage(0x0f),[0xf0,0,0x20,0x29,2,0x0f,0x06,0xf7]);
});

test('knobs 1–8 use their pot index; other controls the default rows; one update per frame, no repeats',()=>{
 const sent=[],frames=[];
 const lcd=createLaunchkeyLcd({send:b=>sent.push(b),schedule:fn=>frames.push(fn)});
 lcd.show({name:'SID 1 Cutoff',value:'600 Hz',pot:0});
 lcd.show({name:'SID 1 Cutoff',value:'620 Hz',pot:0});
 assert.equal(frames.length,1);frames.shift()();
 assert.deepEqual(sent.map(m=>[m[6],m[7]]),[[0x07,0x38],[0x08,0x38]]);
 assert.equal(String.fromCharCode(...sent[1].slice(8,-1)),'620 Hz','the latest value wins');
 lcd.show({name:'SID 1 Cutoff',value:'640 Hz',pot:0});frames.shift()();
 assert.deepEqual(sent.slice(2).map(m=>m[6]),[0x08],'the name is not resent');
 lcd.show({name:'LFO 1 Depth',value:'40%',pot:null});frames.shift()();
 assert.deepEqual(sent.slice(3).map(m=>[m[6],m[7]]),[[0x04,0],[0x04,1]]);
 lcd.clear();
 assert.deepEqual(sent.at(-1),clearMessage(0x0f));
});

function env({savedLcd=false,grant=true}={}){
 const listeners=new Map();
 const el=(id)=>({id,value:'',checked:false,disabled:false,textContent:'',options:[],
  addEventListener(type,fn){listeners.set(id+':'+type,fn)},replaceChildren(){this.options=[]},append(o){this.options.push(o)}});
 const select=id=>{const node=el(id);let value='';Object.defineProperty(node,'value',{get:()=>value,set:v=>{value=String(v)}});return node};
 const elements={midiEnable:el('midiEnable'),midiPort:select('midiPort'),midiChannel:select('midiChannel'),midiStatus:el('midiStatus'),
  midiDawMode:el('midiDawMode'),midiLcd:el('midiLcd')};
 elements.midiChannel.value='0';
 const requests=[];
 const makeAccess=()=>{
  const outputs=new Map([['od',{id:'od',name:'Launchkey MK3 37 LKMK3 DAW Out',sent:[],send(b){this.sent.push([...b])}}]]);
  return {inputs:new Map([['midi',{id:'midi',name:'Launchkey MK3 37 LKMK3 MIDI In',onmidimessage:null}],['daw',{id:'daw',name:'Launchkey MK3 37 LKMK3 DAW In',onmidimessage:null}]]),outputs,onstatechange:null};
 };
 const accesses=[];
 globalThis.document={createElement:()=>({value:'',textContent:''})};
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{requestMIDIAccess:async opts=>{
  requests.push(opts.sysex);
  if(opts.sysex&&!grant)throw new Error('denied');
  const a=makeAccess();accesses.push(a);return a;
 }}});
 const map=new Map();
 const settings=createMidiSettings({storage:{getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)}});
 const launchkey=profileForPort('Launchkey MK3 37 LKMK3 MIDI In');
 settings.setProfileSettings(launchkey,{dawMode:true,lcd:savedLcd});
 const states=[];
 const api=mountMidiInput({$:id=>elements[id],traceInput:(_n,_s,_d,run)=>run(),keyDown(){},keyUp(){},onDawState:s=>states.push(s),
  settings,permissions:{query:async()=>({state:'prompt'})}});
 return {api,elements,requests,accesses,states,settings,launchkey,fire:id=>listeners.get(id+':change')?.()};
}
const settle=async()=>{for(let i=0;i<30;i++)await Promise.resolve()};

test('turning the screen on asks for SysEx once, rebinds the ports and enters DAW mode on the new access',async()=>{
 const e=env();
 e.elements.midiEnable.checked=true;e.fire('midiEnable');await settle();
 assert.deepEqual(e.requests,[false],'no SysEx prompt until asked');
 assert.equal(e.elements.midiLcd.disabled,false,'DAW mode is on, so the option is available');
 assert.equal(e.api.lcd,null);
 e.elements.midiLcd.checked=true;e.fire('midiLcd');await settle();
 assert.deepEqual(e.requests,[false,true]);
 assert.deepEqual(e.accesses[0].outputs.get('od').sent.at(-1),[0x9f,0x0c,0x00],'left DAW mode on the old access');
 assert.deepEqual(e.accesses[1].outputs.get('od').sent[0],[0x9f,0x0c,0x7f],'entered on the new one');
 assert.ok(e.api.lcd);
 e.elements.midiDawMode.checked=false;e.fire('midiDawMode');
 assert.deepEqual(e.accesses[1].outputs.get('od').sent.slice(-2).map(m=>m[6]??m[1]),[0x06,0x0c],'clear the screen, then exit DAW mode');
 assert.equal(e.elements.midiLcd.disabled,true,'needs DAW mode');
});

test('a saved screen choice asks for SysEx with MIDI; a refusal turns the option off',async()=>{
 const saved=env({savedLcd:true});
 saved.elements.midiEnable.checked=true;saved.fire('midiEnable');await settle();
 assert.deepEqual(saved.requests,[true]);
 assert.ok(saved.api.lcd);
 const refused=env({grant:false});
 refused.elements.midiEnable.checked=true;refused.fire('midiEnable');await settle();
 refused.elements.midiLcd.checked=true;refused.fire('midiLcd');await settle();
 assert.equal(refused.elements.midiLcd.checked,false);
 assert.equal(refused.settings.profileSettings(refused.launchkey).lcd,false);
 assert.match(refused.states.at(-1).message,/SysEx permission/);
 assert.ok(refused.api.daw,'DAW mode stays on');
});

test('a knob move on several SIDs names the SID range, within 16 characters',()=>{
 assert.equal(lcdKnobLabel('SID 2 Cutoff',[1]),lcdLabel('SID 2 Cutoff'));
 assert.match(lcdKnobLabel('SID 3 Cutoff',[0,1,2]),/^SID1-3\b/);
 assert.match(lcdKnobLabel('SID 6 cutoff',[3,4,5]),/^SID4-6\b/);
 for(const name of ['SID 4 pulse width','SID 1 Resonance','SID 3 Release'])
  assert.ok(lcdKnobLabel(name,[0,1,2]).length<=16,name);
});

test('the studio shows knob writes on the screen; Prefs has the option',()=>{
 const studio=readFileSync(new URL('../src/sid-studio.js',import.meta.url),'utf8');
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(studio,/lcd\.show\(\{name:lcdKnobLabel\(input\.getAttribute\('aria-label'\)\|\|'',midiKnobs\.focusChips\),value:input\.getAttribute\('aria-valuetext'\)\|\|input\.value,/);
 assert.match(html,/<input id="midiLcd" type="checkbox" disabled>/);
});
