import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assignMapping,mappingTags,UNLEARNABLE_CCS} from '../src/midi-map-mode.js';
import {controlKey,controlLabel,findControl,applyMapping,MAPPABLE_BUTTON_IDS} from '../src/midi-map-targets.js';
import {normalizeMidiMappings,createMidiSettings,MIDI_SETTINGS_KEY} from '../src/midi-settings.js';
import {ccName,drumPadForNote,profileForPort,GENERIC_PROFILE} from '../src/midi-controller-profiles.js';
import {bindHelpGesture} from '../src/ui-help-gesture.js';

const LAUNCHKEY=profileForPort('Launchkey MK3 37 LKMK3 MIDI In');
const el=({id='',type='',dataset={},label=''}={})=>({id,type,dataset,getAttribute:name=>name==='aria-label'?label||null:null});

test('controls get stable keys: id, then SID and parameter, then accessible name',()=>{
 assert.equal(controlKey(el({id:'masterBpm',type:'range'})),'#masterBpm');
 assert.equal(controlKey(el({type:'range',dataset:{engine:'1',filter:'cutoff'}})),'sid2.filter.cutoff');
 assert.equal(controlKey(el({type:'range',dataset:{engine:'0',prop:'attack'}})),'sid1.attack');
 assert.equal(controlKey(el({type:'range',label:'LFO 1 Depth'})),'@LFO 1 Depth');
 assert.equal(controlKey(el({})),'');
 assert.equal(controlLabel({getAttribute:()=>'Latch, off. Tap to toggle.'}),'Latch');
 assert.ok(!MAPPABLE_BUTTON_IDS.includes('tabVoice'),'page tabs stay usable in map mode');
});

test('drum pads are mappable buttons keyed by lane',()=>{
 const pad={dataset:{lane:'kick'},classList:{contains:c=>c==='ss-pad'},getAttribute:()=>null,querySelector:()=>({textContent:'KICK'})};
 assert.equal(controlKey(pad),'pad:kick');
 assert.match(controlLabel(pad),/KICK/);
 const queries=[];
 findControl({querySelector:q=>{queries.push(q);return null}},'pad:sn');
 assert.deepEqual(queries,['.ss-pad[data-lane="sn"]']);
});

test('a key finds its control again after a re-render',()=>{
 const queries=[];
 const doc={getElementById:id=>({id}),querySelector:q=>{queries.push(q);return null}};
 assert.deepEqual(findControl(doc,'#panic'),{id:'panic'});
 findControl(doc,'sid3.filter.resonance');findControl(doc,'sid1.pulse');findControl(doc,'@Mute "SID" 2');
 assert.deepEqual(queries,[
  'input[type="range"][data-filter="resonance"][data-engine="2"]',
  'input[type="range"][data-prop="pulse"][data-engine="0"]',
  'input[type="range"][aria-label="Mute \\"SID\\" 2"]',
  'button[aria-label="Mute \\"SID\\" 2"]'
 ]);
});

test('learning keeps one mapping per control change and per control',()=>{
 let list=[];
 list=assignMapping(list,{channel:1,cc:74,key:'@LFO 1 Depth',kind:'slider',label:'LFO 1 Depth'});
 list=assignMapping(list,{channel:1,cc:74,key:'sid1.filter.cutoff',kind:'slider',label:'SID 1 Cutoff'});
 assert.deepEqual(list.map(m=>m.key),['sid1.filter.cutoff'],'the CC moved to the new control');
 list=assignMapping(list,{channel:2,cc:10,key:'sid1.filter.cutoff',kind:'slider',label:'SID 1 Cutoff'});
 assert.deepEqual(list.map(m=>m.channel+'/'+m.cc),['2/10'],'the control took the new CC');
 assert.deepEqual(UNLEARNABLE_CCS,[64]);
});

test('tags: mapped controls show the controller control; profile defaults show unless overridden',()=>{
 const name=(channel,cc,opts)=>ccName(LAUNCHKEY,channel,cc,opts);
 const profileTags=[
  {key:'sid1.filter.cutoff',channel:1,cc:21,label:'Knob 1',short:'K1'},
  {key:'#genLedLatch',channel:16,cc:118,label:'Loop',short:'Loop'}
 ];
 const tags=mappingTags({mappings:[{channel:16,cc:118,key:'@Mute SID 2'},{channel:1,cc:74,key:'@LFO 1 Depth'}],profileTags,ccName:name});
 assert.deepEqual(tags.get('sid1.filter.cutoff'),{text:'K1',title:'Knob 1 (controller default)',profile:true});
 assert.equal(tags.has('#genLedLatch'),false,'Loop now drives Mute SID 2');
 assert.deepEqual(tags.get('@Mute SID 2'),{text:'Loop',title:'Loop',profile:false});
 assert.deepEqual(tags.get('@LFO 1 Depth'),{text:'1/74',title:'ch 1 CC 74',profile:false});
 // A control reassigned in Novation Components sends another CC: it shows as channel/CC.
 assert.equal(ccName(LAUNCHKEY,1,30,{short:true}),'1/30');
 assert.equal(ccName(GENERIC_PROFILE,3,1),'Mod wheel');
});

test('a mapped slider follows with pickup; a mapped button clicks once per press',()=>{
 const slider={type:'range',value:'50',dataset:{}};
 let clicks=0;
 const button={type:'button',disabled:false,click(){clicks++}};
 const doc={getElementById:()=>button,querySelector:q=>q.startsWith('input')?slider:null};
 const moves=[];
 const knobs={moveSlider:(key,input,value)=>{moves.push([key,input===slider,value]);return 'moving'}};
 const last=new Map();
 assert.equal(applyMapping({channel:1,cc:74,key:'@LFO 1 Depth',kind:'slider'},90,{doc,knobs,last}),'moving');
 assert.deepEqual(moves,[['map:@LFO 1 Depth',true,90]]);
 const press=value=>applyMapping({channel:16,cc:118,key:'#panic',kind:'button'},value,{doc,knobs,last});
 assert.equal(press(127),'pressed');assert.equal(press(127),'ignored');assert.equal(press(0),'ignored');assert.equal(press(127),'pressed');
 assert.equal(clicks,2);
 // A knob mapped to a button presses once as it passes the middle, not on every step.
 for(const v of [10,40,63,64,90,127,100,64])applyMapping({channel:1,cc:30,key:'#panic',kind:'button'},v,{doc,knobs,last});
 assert.equal(clicks,3);
});

test('a control mapped to an effect that is out of the chain does nothing until the effect is back',()=>{
 let parked=true;
 const slider={id:'fxDelay2Time',type:'range',closest:selector=>selector==='#fxParked'&&parked?{}:null};
 const doc={getElementById:id=>id===slider.id?slider:null},moves=[],last=new Map();
 const turn=value=>applyMapping({channel:1,cc:20,key:'#fxDelay2Time',kind:'slider'},value,{doc,last,knobs:{moveSlider(key,control,to){moves.push(to);return 'moving'}}});
 assert.equal(turn(40),'missing');
 assert.deepEqual(moves,[]);
 parked=false;
 assert.equal(turn(50),'moving');
 assert.deepEqual(moves,[50]);
});

test('mappings are saved per controller and bad entries are dropped',()=>{
 assert.deepEqual(normalizeMidiMappings([
  {channel:1,cc:74,key:'@A',kind:'slider',label:'A'},
  {channel:0,cc:1,key:'@B'},{channel:1,cc:200,key:'@C'},{channel:1,cc:5,key:''},
  {channel:1,cc:74,key:'@D',kind:'weird'}
 ]),[{channel:1,cc:74,key:'@D',kind:'slider',label:'',msg:'cc'}]);
 const map=new Map();
 const storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
 const settings=createMidiSettings({storage});
 settings.setProfileSettings(LAUNCHKEY,{mappings:[{channel:1,cc:74,key:'@LFO 1 Depth',kind:'slider',label:'LFO 1 Depth'}]});
 const reloaded=createMidiSettings({storage});
 assert.equal(reloaded.profileSettings(LAUNCHKEY).mappings.length,1);
 assert.deepEqual(reloaded.profileSettings(GENERIC_PROFILE).mappings,[],'each controller keeps its own');
 assert.equal(JSON.parse(map.get(MIDI_SETTINGS_KEY)).profiles['launchkey-mk3'].pitchBendRange,12);
});

test('gen LED pills run their tap on keyboard activation and programmatic clicks (MIDI), not twice on a tap',()=>{
 const listeners={};
 const element={addEventListener:(type,fn)=>{(listeners[type]??=[]).push(fn)},getAttribute:()=>null};
 let taps=0;
 bindHelpGesture(element,{helpId:'x',onTap:()=>taps++});
 const fire=(type,event)=>{for(const fn of listeners[type]??[])fn({preventDefault(){},stopImmediatePropagation(){},button:0,clientX:0,clientY:0,...event})};
 fire('pointerdown',{});fire('pointerup',{});fire('click',{detail:1});
 assert.equal(taps,1,'a pointer tap runs once');
 fire('click',{detail:0});
 assert.equal(taps,2,'Enter or element.click()');
});

test('MAP is in the top bar only with Web MIDI; Prefs can clear all mappings; styles use tokens',()=>{
 const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
 assert.match(read('index.html'),/<button id="midiMapToggle" type="button" class="header-icon-btn" aria-pressed="false" aria-label="MIDI map mode" hidden><\/button>/);
 assert.match(read('index.html'),/<button id="midiMapClearAll" type="button" disabled>/);
 assert.match(read('src/ui2/shell.js'),/mapToggle\.hidden=!win\?\.navigator\?\.requestMIDIAccess;/);
 assert.match(read('src/ui2/shell.css'),/\.ss-map-box\{position:fixed;/);
 assert.match(read('src/ui2/components-local.css'),/--midi-map:#2f7bf5/);
});

test('notes can be mapped: learned on press, named as notes (no pad map), one mapping per note and channel',()=>{
 const learned=assignMapping([{channel:10,cc:40,key:'#panic',kind:'button',label:'Stop all',msg:'cc'}],
  {channel:10,cc:40,key:'#genLedLatch',kind:'button',label:'Latch',msg:'note'});
 assert.deepEqual(learned.map(m=>m.key),['#panic','#genLedLatch'],'CC 40 and note 40 are different sources');
 const again=assignMapping(learned,{channel:10,cc:40,key:'#seqRun',kind:'button',label:'Run',msg:'note'});
 assert.deepEqual(again.map(m=>m.key),['#panic','#seqRun']);
 assert.equal(ccName(GENERIC_PROFILE,10,40,{msg:'note'}),'ch 10 note E2');
 assert.equal(ccName(LAUNCHKEY,1,60,{msg:'note',short:true}),'1/C4');
 const tags=mappingTags({mappings:[{channel:10,cc:40,key:'#seqRun',msg:'note'}],ccName:(c,n,o)=>ccName(GENERIC_PROFILE,c,n,o)});
 assert.deepEqual(tags.get('#seqRun'),{text:'10/E2',title:'ch 10 note E2',profile:false});
 assert.deepEqual(normalizeMidiMappings([{channel:10,cc:40,key:'#a',msg:'note'},{channel:10,cc:40,key:'#b',msg:'cc'}]).map(m=>m.msg),['note','cc']);
});

test('a mapped note presses its button on note-on only, and its velocity moves a slider',()=>{
 let clicks=0;
 const button={type:'button',disabled:false,click(){clicks++}};
 const slider={type:'range',value:'0',dataset:{}};
 const doc={getElementById:()=>button,querySelector:()=>slider};
 const moves=[];const knobs={moveSlider:(k,i,v)=>{moves.push(v);return 'moving'}};
 const last=new Map();
 const note=(v,key='#panic',kind='button')=>applyMapping({channel:10,cc:40,key,kind,msg:'note'},v,{doc,knobs,last});
 assert.equal(note(100),'pressed');assert.equal(note(0),'ignored');assert.equal(note(90),'pressed');
 assert.equal(clicks,2);
 // A CC with the same number is a separate source: its press state is its own.
 assert.equal(applyMapping({channel:10,cc:40,key:'#panic',kind:'button',msg:'cc'},127,{doc,knobs,last}),'pressed');
 note(70,'@Level','slider');
 assert.deepEqual(moves,[70]);
});

test('the studio and MIDI input route notes through map mode before the keyboard',()=>{
 const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
 const input=read('src/midi-input.js'),studio=read('src/sid-studio.js');
 assert.ok(input.indexOf("onNote(msg,profile))return;")<input.indexOf('const drums=drumChannel();'),'before the drum channel and keys');
 assert.match(studio,/if\(midiMap\?\.learn\(msg\.channel,msg\.note,\{msg:'note',pressed\}\)\)return true;/);
 assert.match(studio,/onNote:handleMappedNote,/);
});

test('Launchkey drum pads are named by pad number and lane, not raw notes',()=>{
 const LK=profileForPort('Launchkey MK3 37 LKMK3 MIDI In');
 assert.deepEqual(drumPadForNote(LK,10,40),{pad:1,lane:'kick'},'top-left pad');
 assert.deepEqual(drumPadForNote(LK,10,43),{pad:4,lane:'oh'});
 assert.deepEqual(drumPadForNote(LK,10,51),{pad:8,lane:null});
 assert.deepEqual(drumPadForNote(LK,10,36),{pad:9,lane:null},'bottom-left pad');
 assert.deepEqual(drumPadForNote(LK,10,47),{pad:16,lane:null});
 assert.equal(drumPadForNote(LK,1,40),null,'a key on channel 1 is not a pad');
 assert.equal(drumPadForNote(LK,10,60),null);
 assert.equal(drumPadForNote(GENERIC_PROFILE,10,40),null,'no pad map: raw notes');
 const raw=ccName(GENERIC_PROFILE,10,40,{msg:'note'});
 assert.notEqual(ccName(LK,10,40,{msg:'note'}),raw);
 assert.notEqual(ccName(LK,10,40,{msg:'note',short:true}),ccName(GENERIC_PROFILE,10,40,{msg:'note',short:true}));
 assert.equal(ccName(LK,1,40,{msg:'note'}),ccName(GENERIC_PROFILE,1,40,{msg:'note'}));
});
