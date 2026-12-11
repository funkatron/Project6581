import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {profileForPort,rankInputPort,pickDefaultInput,performanceInputFor,GENERIC_PROFILE,normalizePitchBendRange,drumLaneForNote,normalizeDrumChannel,controlForCc,profileHasKnobs,KNOB_PARAMS} from '../src/midi-controller-profiles.js';
import {createMidiSettings,readMidiSettings,MIDI_SETTINGS_KEY} from '../src/midi-settings.js';
import {mountMidiInput} from '../src/midi-input.js';

const storage=initial=>{const map=new Map(initial);return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),map}};
// Port names as Chrome on Linux (Raiden) lists them, sorted.
const RAIDEN=[
 {id:'daw',name:'Launchkey MK3 37 LKMK3 DAW In'},
 {id:'midi',name:'Launchkey MK3 37 LKMK3 MIDI In'},
 {id:'thru',name:'Midi Through Port-0'}
];

test('the Launchkey MK3 is recognised from either port; other controllers are generic',()=>{
 assert.equal(profileForPort('Launchkey MK3 37 LKMK3 MIDI In').id,'launchkey-mk3');
 assert.equal(profileForPort('Launchkey MK3 49 LKMK3 DAW In').id,'launchkey-mk3');
 assert.equal(profileForPort('Arturia KeyStep 37'),GENERIC_PROFILE);
 assert.equal(profileForPort(''),GENERIC_PROFILE);
});

test('default port is the Launchkey MIDI port, never its DAW port or the Linux loopback',()=>{
 assert.equal(pickDefaultInput(RAIDEN),'midi');
 assert.ok(rankInputPort('Launchkey MK3 37 LKMK3 DAW In')<rankInputPort('Arturia KeyStep 37'));
 assert.equal(rankInputPort('Midi Through Port-0'),0);
 assert.equal(pickDefaultInput([{id:'thru',name:'Midi Through Port-0'}]),'','loopback alone is not chosen');
 assert.equal(pickDefaultInput([{id:'a',name:'Some DAW In'},{id:'b',name:'KeyStep'}]),'b');
 assert.equal(pickDefaultInput([{id:'a',name:'Some DAW In'}]),'a','a DAW-named port is used when it is the only one');
});

test('a remembered port wins, by id or by name',()=>{
 assert.equal(pickDefaultInput(RAIDEN,{rememberedId:'thru'}),'thru');
 assert.equal(pickDefaultInput(RAIDEN,{rememberedId:'gone',rememberedName:'Midi Through Port-0'}),'thru');
 assert.equal(pickDefaultInput(RAIDEN,{rememberedId:'gone',rememberedName:'gone'}),'midi');
});

test('a Launchkey DAW port resolves to the same device\'s MIDI port, when that port is present',()=>{
 const [daw,midi,thru]=RAIDEN;
 assert.equal(performanceInputFor(RAIDEN,daw),midi);
 assert.equal(performanceInputFor(RAIDEN,midi),midi);
 assert.equal(performanceInputFor(RAIDEN,thru),thru);
 assert.equal(performanceInputFor([daw,thru],daw),daw,'the DAW port alone stays as chosen');
 const other={id:'m49',name:'Launchkey MK3 49 LKMK3 MIDI In'};
 assert.equal(performanceInputFor([daw,other],daw),daw,'another Launchkey\'s MIDI port is not a substitute');
 const generic={id:'g',name:'Some DAW In'};
 assert.equal(performanceInputFor([generic,{id:'k',name:'Some MIDI In'}],generic),generic,'unknown controllers are left alone');
 assert.equal(pickDefaultInput(RAIDEN,{rememberedId:'daw'}),'midi','a remembered DAW port is not restored');
 assert.equal(pickDefaultInput(RAIDEN,{rememberedId:'gone',rememberedName:'Launchkey MK3 37 LKMK3 DAW In'}),'midi');
});

test('settings persist on the device, with pitch-bend range per controller profile (default ±12)',()=>{
 const store=storage([]);
 const settings=createMidiSettings({storage:store});
 const launchkey=profileForPort('Launchkey MK3 37 LKMK3 MIDI In');
 assert.equal(settings.profileSettings(launchkey).pitchBendRange,12);
 assert.equal(settings.profileSettings(GENERIC_PROFILE).pitchBendRange,12);
 settings.setProfileSettings(GENERIC_PROFILE,{pitchBendRange:2});
 settings.set({enabled:true,portId:'midi',portName:'Launchkey MK3 37 LKMK3 MIDI In',channel:1});
 const reloaded=createMidiSettings({storage:store});
 assert.equal(reloaded.profileSettings(GENERIC_PROFILE).pitchBendRange,2);
 assert.equal(reloaded.profileSettings(launchkey).pitchBendRange,12,'each controller keeps its own');
 assert.deepEqual({...reloaded.state,profiles:undefined},{enabled:true,portId:'midi',portName:'Launchkey MK3 37 LKMK3 MIDI In',channel:1,knobPickup:true,profiles:undefined});
});

test('bad saved settings fall back safely',()=>{
 assert.deepEqual(readMidiSettings(storage([[MIDI_SETTINGS_KEY,'{oops']])),{enabled:false,portId:'',portName:'',channel:0,knobPickup:true,profiles:{}});
 const odd=readMidiSettings(storage([[MIDI_SETTINGS_KEY,JSON.stringify({enabled:'yes',channel:40,profiles:{'Bad Id':{pitchBendRange:12},generic:{pitchBendRange:5}}})]]));
 assert.deepEqual(odd,{enabled:false,portId:'',portName:'',channel:0,knobPickup:true,profiles:{}});
 assert.equal(normalizePitchBendRange(24),24);assert.equal(normalizePitchBendRange(3),12);
});

// A small DOM and Web MIDI fake for mountMidiInput.
function fakeEnvironment({saved=null,permission='granted',inputs=RAIDEN}={}){
 const listeners=new Map();
 const el=(id,extra={})=>({id,value:'',checked:false,textContent:'',options:[],children:[],
  addEventListener(type,fn){listeners.set(id+':'+type,fn)},
  replaceChildren(){this.options=[];this.children=[]},
  append(option){this.options.push(option)},...extra});
 const select=id=>{
  const node=el(id);let value='';
  Object.defineProperty(node,'value',{get:()=>value,set:v=>{value=node.options.length&&!node.options.some(o=>o.value===String(v))?'':String(v)}});
  return node;
 };
 const channel=select('midiChannel');channel.options=Array.from({length:17},(_,i)=>({value:String(i)}));channel.value='0';
 const bend=select('midiPitchBendRange');bend.options=[2,7,12,24].map(v=>({value:String(v)}));bend.value='12';
 const drumChannel=select('midiDrumChannel');drumChannel.options=Array.from({length:17},(_,i)=>({value:String(i)}));drumChannel.value='10';
 const elements={midiEnable:el('midiEnable'),midiPort:select('midiPort'),midiChannel:channel,midiStatus:el('midiStatus'),midiPitchBendRange:bend,midiDrumChannel:drumChannel};
 const ports=new Map(inputs.map(input=>[input.id,{...input,onmidimessage:null}]));
 const access={inputs:ports,onstatechange:null};
 const store=storage(saved?[[MIDI_SETTINGS_KEY,JSON.stringify(saved)]]:[]);
 globalThis.document={createElement:()=>({value:'',textContent:''})};
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{requestMIDIAccess:async()=>access}});
 const permissions={query:async()=>({state:permission})};
 const bends=[],keys=[],hits=[],controls=[],profiles=[];
 const mount=()=>mountMidiInput({$:id=>elements[id],traceInput:(_n,_s,_d,run)=>run(),keyDown:n=>keys.push(n),keyUp(){},
  onPitchBend:s=>bends.push(s),onDrumHit:lane=>hits.push(lane),
  onControl:(control,value)=>controls.push([control.action,control.param??null,value]),onProfile:profile=>profiles.push(profile?.id??null),
  settings:createMidiSettings({storage:store}),permissions});
 const fire=(id,type='change')=>listeners.get(id+':'+type)?.();
 return {elements,ports,store,mount,fire,bends,keys,hits,controls,profiles};
}
const settle=async()=>{for(let i=0;i<20;i++)await Promise.resolve()};

test('enabling MIDI on Raiden picks the Launchkey MIDI port and names the profile',async()=>{
 const env=fakeEnvironment();
 env.mount();
 env.elements.midiEnable.checked=true;env.fire('midiEnable');
 await settle();
 assert.equal(env.elements.midiPort.value,'midi');
 assert.ok(env.ports.get('midi').onmidimessage,'listening on the MIDI port');
 assert.equal(env.ports.get('daw').onmidimessage,null);
 assert.match(env.elements.midiStatus.textContent,/Launchkey MK3 37 LKMK3 MIDI In[^]*Novation Launchkey MK3/,'names the port and the profile');
 const saved=JSON.parse(env.store.map.get(MIDI_SETTINGS_KEY));
 assert.equal(saved.enabled,true);assert.equal(saved.portName,'Launchkey MK3 37 LKMK3 MIDI In');
});

test('a saved Launchkey DAW port is replaced by its MIDI port: keys play, and the MIDI port is saved',async()=>{
 const env=fakeEnvironment({saved:{enabled:true,portId:'daw',portName:'Launchkey MK3 37 LKMK3 DAW In',channel:0}});
 env.mount();await settle();
 assert.equal(env.elements.midiPort.value,'midi');
 assert.deepEqual(env.elements.midiPort.options.map(o=>o.value),['','midi','thru'],'the DAW port is not offered');
 env.ports.get('midi').onmidimessage({data:[0x90,60,100]});
 assert.deepEqual(env.keys,[60],'a key on the MIDI port plays');
 const saved=JSON.parse(env.store.map.get(MIDI_SETTINGS_KEY));
 assert.equal(saved.portId,'midi');assert.equal(saved.portName,'Launchkey MK3 37 LKMK3 MIDI In');
 // Even if the DAW port's id reaches the picker (an old page, a script), the MIDI port is bound.
 env.elements.midiPort.options.push({value:'daw'});
 env.elements.midiPort.value='daw';env.fire('midiPort');await settle();
 assert.equal(env.elements.midiPort.value,'midi');
 assert.ok(env.ports.get('midi').onmidimessage,'still listening on the MIDI port');
});

test('after a reload, saved MIDI turns back on without a click only when the browser already allows it',async()=>{
 const saved={enabled:true,portId:'midi',portName:'Launchkey MK3 37 LKMK3 MIDI In',channel:1};
 const granted=fakeEnvironment({saved});
 granted.mount();await settle();
 assert.equal(granted.elements.midiEnable.checked,true);
 assert.equal(granted.elements.midiChannel.value,'1');
 assert.ok(granted.ports.get('midi').onmidimessage);
 const prompt=fakeEnvironment({saved,permission:'prompt'});
 prompt.mount();await settle();
 assert.equal(prompt.elements.midiEnable.checked,false,'never prompts on page load');
});

test('the wheel bends by the profile range, and the range is saved for that controller',async()=>{
 const env=fakeEnvironment();
 env.mount();
 env.elements.midiEnable.checked=true;env.fire('midiEnable');await settle();
 env.ports.get('midi').onmidimessage({data:[0xe0,0x7f,0x7f]});
 assert.equal(env.bends.at(-1),12);
 env.elements.midiPitchBendRange.value='2';env.fire('midiPitchBendRange');
 env.ports.get('midi').onmidimessage({data:[0xe0,0x00,0x00]});
 assert.equal(env.bends.at(-1),-2);
 assert.deepEqual(JSON.parse(env.store.map.get(MIDI_SETTINGS_KEY)).profiles,{'launchkey-mk3':{pitchBendRange:2,drumChannel:10}});
});

test('Prefs has the pitch-bend range control, ±12 selected',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(html,/<select id="midiPitchBendRange">.*<option value="12" selected>±12 semitones<\/option>/);
});

test('the Launchkey profile maps exactly four pads; other controllers use General MIDI',()=>{
 const launchkey=profileForPort('Launchkey MK3 37 LKMK3 MIDI In');
 assert.deepEqual([40,41,42,43].map(n=>drumLaneForNote(n,launchkey)),['kick','sn','ch','oh']);
 assert.equal([36,37,38,39,44,45,46,47,48,49,50,51].filter(n=>drumLaneForNote(n,launchkey)!==null).length,0);
 assert.equal(drumLaneForNote(36,GENERIC_PROFILE),'kick');
});

test('General MIDI drum notes map to kick, snare and hats; toms and cymbals have no lane',()=>{
 assert.equal(drumLaneForNote(36),'kick');assert.equal(drumLaneForNote(38),'sn');assert.equal(drumLaneForNote(39),'sn');
 assert.equal(drumLaneForNote(42),'ch');assert.equal(drumLaneForNote(44),'ch');assert.equal(drumLaneForNote(46),'oh');
 assert.equal(drumLaneForNote(45),null);assert.equal(drumLaneForNote(49),null);assert.equal(drumLaneForNote(60),null);
 assert.equal(normalizeDrumChannel(0),0);assert.equal(normalizeDrumChannel(17),10);
});

test('Launchkey pads on channel 10 play drums and never keys, even with the channel filter on All',async()=>{
 const env=fakeEnvironment();
 env.mount();
 env.elements.midiEnable.checked=true;env.fire('midiEnable');await settle();
 const send=bytes=>env.ports.get('midi').onmidimessage({data:bytes});
 // Edward's four pads (notes 40–43); every other pad, including GM kick 36, is silent.
 send([0x99,40,100]);send([0x89,40,0]);send([0x99,41,90]);send([0x99,42,90]);send([0x99,43,90]);
 send([0x99,36,90]);send([0x99,46,90]);send([0x99,51,90]);
 send([0xa9,40,40]);// pad pressure
 assert.deepEqual(env.hits,['kick','sn','ch','oh']);
 assert.deepEqual(env.keys,[]);
 send([0x90,60,100]);
 assert.deepEqual(env.keys,[60],'keys on channel 1 still play');
});

test('drum pads channel Off sends channel 10 notes to the keyboard, and the choice is saved per controller',async()=>{
 const env=fakeEnvironment();
 env.mount();
 env.elements.midiEnable.checked=true;env.fire('midiEnable');await settle();
 env.elements.midiDrumChannel.value='0';env.fire('midiDrumChannel');
 env.ports.get('midi').onmidimessage({data:[0x99,40,100]});
 assert.deepEqual(env.hits,[]);assert.deepEqual(env.keys,[40]);
 assert.equal(JSON.parse(env.store.map.get(MIDI_SETTINGS_KEY)).profiles['launchkey-mk3'].drumChannel,0);
});

test('Prefs has the drum pads channel control, 10 selected, and the studio plays lanes like the on-screen pads',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const studio=readFileSync(new URL('../src/sid-studio.js',import.meta.url),'utf8');
 assert.match(html,/<select id="midiDrumChannel"><option value="0">Off<\/option>.*<option value="10" selected>10<\/option>/);
 assert.match(studio,/onDrumHit:\(lane,velocity\)=>\{if\(!sidMusicalInputBlocked\(\)\)auditionDrumLane\(lane,\{velocity\}\)\}/);
});

test('the Launchkey profile maps knobs 1–8, the mod wheel and Track ◀ ▶; generic maps only the GM mod wheel',()=>{
 const launchkey=profileForPort('Launchkey MK3 37 LKMK3 MIDI In');
 assert.deepEqual([21,22,23,24,25,26,27,28].map(cc=>controlForCc(launchkey,1,cc)?.param),KNOB_PARAMS);
 assert.deepEqual(KNOB_PARAMS,['cutoff','resonance','pulse','attack','decay','sustain','release','volume']);
 assert.equal(controlForCc(launchkey,1,1).action,'mod-wheel');
 assert.equal(controlForCc(launchkey,16,102).action,'focus-prev');
 assert.equal(controlForCc(launchkey,16,103).action,'focus-next');
 assert.equal(controlForCc(launchkey,2,21),null,'knobs are fixed to channel 1');
 assert.equal(controlForCc(launchkey,1,102),null,'Track buttons are fixed to channel 16');
 assert.equal(controlForCc(GENERIC_PROFILE,5,1).action,'mod-wheel');
 assert.equal(controlForCc(GENERIC_PROFILE,1,21),null);
 assert.equal(profileHasKnobs(launchkey),true);assert.equal(profileHasKnobs(GENERIC_PROFILE),false);assert.equal(profileHasKnobs(null),false);
});

test('Launchkey knobs and Track buttons reach the studio whatever the channel filter; sustain and keys are unchanged',async()=>{
 const env=fakeEnvironment();
 env.mount();
 env.elements.midiEnable.checked=true;env.fire('midiEnable');await settle();
 assert.equal(env.profiles.at(-1),'launchkey-mk3');
 env.elements.midiChannel.value='5';env.fire('midiChannel');
 const send=bytes=>env.ports.get('midi').onmidimessage({data:bytes});
 send([0xb0,21,64]);send([0xb0,28,10]);send([0xbf,103,127]);send([0xbf,103,0]);send([0xb0,1,90]);
 assert.deepEqual(env.controls,[['knob','cutoff',64],['knob','volume',10],['focus-next',null,127],['focus-next',null,0],['mod-wheel',null,90]]);
 send([0xb0,64,127]);send([0xb0,74,127]);// sustain and an unmapped CC
 assert.equal(env.controls.length,5);
 send([0x90,60,100]);
 assert.deepEqual(env.keys,[],'the channel filter still applies to keys');
});

test('a generic controller\'s mod wheel obeys the channel filter, and changing port returns the wheel to zero',async()=>{
 const env=fakeEnvironment({inputs:[{id:'ks',name:'Arturia KeyStep 37'},{id:'other',name:'Other Keys'}]});
 env.mount();
 env.elements.midiEnable.checked=true;env.fire('midiEnable');await settle();
 assert.equal(env.profiles.at(-1),'generic');
 env.elements.midiChannel.value='2';env.fire('midiChannel');
 const port=env.ports.get(env.elements.midiPort.value);
 port.onmidimessage({data:[0xb0,1,100]});
 assert.deepEqual(env.controls,[],'channel 1 is filtered out');
 port.onmidimessage({data:[0xb1,1,100]});
 assert.deepEqual(env.controls,[['mod-wheel',null,100]]);
 env.elements.midiPort.value=env.elements.midiPort.value==='ks'?'other':'ks';env.fire('midiPort');await settle();
 assert.deepEqual(env.controls.at(-1),['mod-wheel',null,0]);
 env.elements.midiEnable.checked=false;env.fire('midiEnable');await settle();
 assert.equal(env.profiles.at(-1),null,'MIDI off: no profile, so no SID is highlighted');
 assert.equal(env.controls.length,2,'already at zero: no extra message');
});

test('knob pickup is saved on the device: on by default, off only when turned off',()=>{
 const map=new Map();
 const storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
 const settings=createMidiSettings({storage});
 assert.equal(settings.state.knobPickup,true);
 settings.set({knobPickup:false});
 assert.equal(createMidiSettings({storage}).state.knobPickup,false);
 map.set('project6581.midi','{"knobPickup":"no"}');
 assert.equal(createMidiSettings({storage}).state.knobPickup,true,'anything but false keeps pickup on');
});
