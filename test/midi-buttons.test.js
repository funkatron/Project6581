import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createMidiButtonActions,nextEditorTab,TAB_CYCLE} from '../src/midi-buttons.js';
import {handleMidiControl} from '../src/midi-knob-control.js';
import {profileForPort,controlForCc,GENERIC_PROFILE} from '../src/midi-controller-profiles.js';

function studio({previewing=false,drumsRunning=false,tab='voice',recDisabled=false}={}){
 const clicks=[];const tabs=[];let latch=0;
 const state={previewing,drumsRunning};
 const button=(id,extra={})=>({id,disabled:false,click(){clicks.push(id);extra.onClick?.()},...extra});
 const elements={
  seqRun:button('seqRun',{onClick:()=>{state.previewing=true}}),
  seqStop:button('seqStop',{onClick:()=>{state.previewing=false}}),
  recordToggle:button('recordToggle',{disabled:recDisabled}),
  presetPrev:button('presetPrev'),presetNext:button('presetNext'),
  workspace:{dataset:{tab}}
 };
 const actions=createMidiButtonActions({
  $:id=>elements[id]??null,
  drums:{running:()=>state.drumsRunning,toggle:()=>{clicks.push('drums');state.drumsRunning=!state.drumsRunning}},
  seqPreview:()=>state.previewing,
  toggleLatch:()=>{latch++},
  activateTab:name=>{tabs.push(name);elements.workspace.dataset.tab=name}
 });
 return {actions,clicks,tabs,state,elements,latch:()=>latch};
}

test('the Launchkey buttons map to studio actions on channel 16; a generic controller has none',()=>{
 const launchkey=profileForPort('Launchkey MK3 37 LKMK3 MIDI In');
 const at=cc=>controlForCc(launchkey,16,cc)?.action;
 assert.deepEqual([115,116,117,118,106,107,104].map(at),
  ['transport-play','transport-stop','record','latch','lane-prev','lane-next','next-tab']);
 assert.equal(launchkey.controls.some(c=>c.action==='patch-prev'||c.action==='patch-next'),false,'the Launchkey never changes the patch');
 assert.equal(controlForCc(launchkey,1,115),null);
 assert.equal(controlForCc(GENERIC_PROFILE,16,115),null);
});

test('Play starts the SEQ pattern and the drums; pressing again changes nothing; Stop stops both',()=>{
 const s=studio();
 s.actions['transport-play']();
 assert.deepEqual(s.clicks,['seqRun','drums']);
 s.actions['transport-play']();
 assert.deepEqual(s.clicks,['seqRun','drums'],'already running');
 s.actions['transport-stop']();
 assert.deepEqual(s.clicks.slice(2),['seqStop','drums']);
 assert.equal(s.state.previewing,false);assert.equal(s.state.drumsRunning,false);
 s.actions['transport-stop']();
 assert.equal(s.clicks.length,4,'already stopped: Stop does not turn off a Game Arp played from the keys');
});

test('Play joins whatever is already running',()=>{
 const drumsOnly=studio({drumsRunning:true});
 drumsOnly.actions['transport-play']();
 assert.deepEqual(drumsOnly.clicks,['seqRun']);
 const seqOnly=studio({previewing:true});
 seqOnly.actions['transport-stop']();
 assert.deepEqual(seqOnly.clicks,['seqStop']);
});

test('Record presses REC unless it is disabled; Loop toggles Latch; pads ▲ ▼ step patches',()=>{
 const s=studio();
 s.actions.record();s.actions.latch();s.actions['patch-prev']();s.actions['patch-next']();
 assert.deepEqual(s.clicks,['recordToggle','presetPrev','presetNext']);
 assert.equal(s.latch(),1);
 const off=studio({recDisabled:true});
 off.actions.record();
 assert.deepEqual(off.clicks,[],'no engine yet: REC is disabled, so the press does nothing');
});

test('pads ▶ cycles SYNTH → SEQ → DRUMS → FX → SYNTH; another page goes to SYNTH',()=>{
 assert.deepEqual(TAB_CYCLE,['voice','play','drum','fx']);
 const s=studio();
 for(let i=0;i<5;i++)s.actions['next-tab']();
 assert.deepEqual(s.tabs,['play','drum','fx','voice','play']);
 assert.equal(nextEditorTab('lab'),'voice');assert.equal(nextEditorTab(undefined),'voice');
});

test('buttons act on press (127) and never on release (0)',()=>{
 const pressed=[];
 const buttons={record:()=>pressed.push('record'),'next-tab':()=>pressed.push('tab')};
 const knobs={knob(){},stepFocus(){}};
 const handle=(action,value)=>handleMidiControl({action},value,{knobs,buttons});
 assert.equal(handle('record',127),true);assert.equal(handle('record',0),true);
 handle('next-tab',0);handle('next-tab',127);
 assert.deepEqual(pressed,['record','tab']);
 assert.equal(handle('unknown',127),false);
});

test('the studio wires the buttons to the on-screen controls\' paths',()=>{
 const studioSource=readFileSync(new URL('../src/sid-studio.js',import.meta.url),'utf8');
 assert.match(studioSource,/drums:\{running:\(\)=>drum\.running,toggle:toggleDrumTransport\}/);
 assert.match(studioSource,/toggleLatch:\(\)=>\{\n  if\(performanceArp\.set\(\{latchOn:!performanceArp\.latchOn\}\)\)refreshPresetDirty\(\);/);
 assert.match(studioSource,/buttons:midiButtons\}\)/);
});
