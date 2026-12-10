import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assignMapping,mappingTags,UNLEARNABLE_CCS} from '../src/midi-map-mode.js';
import {controlKey,controlLabel,findControl,applyMapping,MAPPABLE_BUTTON_IDS} from '../src/midi-map-targets.js';
import {normalizeMidiMappings,createMidiSettings,MIDI_SETTINGS_KEY} from '../src/midi-settings.js';
import {ccName,profileForPort,GENERIC_PROFILE} from '../src/midi-controller-profiles.js';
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

test('mappings are saved per controller and bad entries are dropped',()=>{
 assert.deepEqual(normalizeMidiMappings([
  {channel:1,cc:74,key:'@A',kind:'slider',label:'A'},
  {channel:0,cc:1,key:'@B'},{channel:1,cc:200,key:'@C'},{channel:1,cc:5,key:''},
  {channel:1,cc:74,key:'@D',kind:'weird'}
 ]),[{channel:1,cc:74,key:'@D',kind:'slider',label:''}]);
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
 assert.match(read('index.html'),/<button id="midiMapClearAll" type="button" disabled>Clear all mappings<\/button>/);
 assert.match(read('src/ui2/shell.js'),/mapToggle\.hidden=!win\?\.navigator\?\.requestMIDIAccess;/);
 assert.match(read('src/ui2/shell.css'),/\.ss-map-box\{position:fixed;/);
 assert.match(read('src/ui2/components-local.css'),/--midi-map:#2f7bf5/);
});
