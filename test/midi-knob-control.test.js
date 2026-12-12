import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createMidiKnobControl,knobReaches,handleMidiControl,modWheelCents,paintMidiFocus,findKnobSlider,
 knobStatusText,KNOB_SLIDERS,PICKUP_TOLERANCE} from '../src/midi-knob-control.js';
import {KNOB_PARAMS} from '../src/midi-controller-profiles.js';

// A range input as the SID cards make it: string value, min/max/step, events recorded.
function slider({min=0,max=100,step=1,value=50}={}){
 return {min:String(min),max:String(max),step:String(step),value:String(value),disabled:false,events:[],
  dispatchEvent(event){this.events.push(event.type);return true}};
}
// SID 1–3 sliders for every knob parameter, at the engine defaults' scale.
function studio(){
 const inputs=[0,1,2].map(()=>({
  cutoff:slider({min:50,max:10000,value:7000}),resonance:slider({value:10}),pulse:slider({min:5,max:95,value:50}),
  attack:slider({min:0,max:2,step:0.01,value:0}),decay:slider({min:0,max:3,step:0.01,value:0.12}),
  sustain:slider({min:0,max:1,step:0.01,value:0.8}),release:slider({min:0.01,max:4,step:0.01,value:0.12}),
  volume:slider({value:55})
 }));
 const frames=[];const focus=[];
 const knobs=createMidiKnobControl({findInput:(chip,param)=>inputs[chip]?.[param]??null,schedule:fn=>frames.push(fn),onFocus:f=>focus.push(f)});
 const run=(max=50)=>{for(let i=0;i<max&&frames.length;i++)frames.shift()()};
 return {inputs,knobs,frames,run,focus};
}

test('every knob parameter has a per-SID slider',()=>{
 assert.deepEqual(Object.keys(KNOB_SLIDERS),KNOB_PARAMS);
});

test('pickup: a knob waits until it reaches or crosses the slider, then moves it',()=>{
 const {inputs,knobs,run}=studio();
 const res=inputs[0].resonance;// 10 of 100: position 0.1
 assert.deepEqual(knobs.knob('resonance',60),[{chip:0,result:'waiting'}]);
 knobs.knob('resonance',40);run();
 assert.equal(res.value,'10');assert.deepEqual(res.events,[],'no write before pickup');
 knobs.knob('resonance',5);// 40 → 5 crosses 12.7
 run();
 assert.equal(res.value,'4');// 5/127 of 0–100
 assert.equal(res.events.at(-1),'change','change once the glide settles');
 assert.equal(res.events.filter(type=>type==='change').length,1);
 assert.ok(res.events.filter(type=>type==='input').length>=1);
});

test('pickup within 1.5 steps needs no crossing; the first message alone never fakes one',()=>{
 assert.equal(knobReaches(null,0.5,0.5+PICKUP_TOLERANCE*0.9),true);
 assert.equal(knobReaches(null,0.5,0.6),false);
 assert.equal(knobReaches(0.7,0.5,0.6),true);
 const {inputs,knobs,run}=studio();
 inputs[0].volume.value='55';
 knobs.knob('volume',70);run();// 70/127 = 55.1%
 assert.equal(inputs[0].volume.value,'55');
 knobs.knob('volume',80);run();
 assert.equal(inputs[0].volume.value,'63');
});

test('a drag or patch load drops the knob until it is picked up again',()=>{
 const {inputs,knobs,run}=studio();
 const vol=inputs[0].volume;
 knobs.knob('volume',70);knobs.knob('volume',90);run();
 assert.equal(vol.value,'71');
 vol.value='20';// the fader was dragged, or a patch loaded
 knobs.knob('volume',100);run();
 assert.equal(vol.value,'20','waits: the knob is far from the new value');
 knobs.knob('volume',20);run();// 100 → 20 crosses 25.4
 assert.equal(vol.value,'16');
});

test('smoothing: the slider glides to the knob over several frames instead of jumping',()=>{
 const {inputs,knobs,frames}=studio();
 const pw=inputs[0].pulse;// 50 of 5–95: position 0.5
 knobs.knob('pulse',64);// pick up at the slider
 while(frames.length)frames.shift()();
 knobs.knob('pulse',127);
 frames.shift()();
 const first=Number(pw.value);
 assert.ok(first>50&&first<95,'first frame is part way: '+first);
 while(frames.length)frames.shift()();
 assert.equal(pw.value,'95');
});

test('cutoff follows the fader\'s log travel, as dragging it does',()=>{
 const {inputs,knobs,run}=studio();
 const cutoff=inputs[0].cutoff;// 7000 Hz sits at about 0.93 of the log travel
 knobs.knob('cutoff',127);knobs.knob('cutoff',64);run();
 const hz=Number(cutoff.value);
 // Halfway on a 50 Hz–10 kHz log scale is about 720 Hz, not the linear 5 kHz.
 assert.ok(hz>650&&hz<800,String(hz));
});

test('Track ◀ ▶ steps SID 1 → 2 → 3 → All and stops at either end; All moves every SID',()=>{
 const {inputs,knobs,run,focus}=studio();
 assert.equal(knobs.focusLabel,'SID 1');
 assert.equal(knobs.stepFocus(-1),false);
 knobs.stepFocus(1);knobs.stepFocus(1);knobs.stepFocus(1);
 assert.equal(knobs.stepFocus(1),false);
 assert.deepEqual(focus.map(f=>f.label),['SID 2','SID 3','All']);
 assert.deepEqual(knobs.focusChips,[0,1,2]);
 for(const chip of [0,1,2])inputs[chip].resonance.value=String(chip*10+10);// 10, 20, 30
 knobs.knob('resonance',0);knobs.knob('resonance',127);run();
 assert.deepEqual(inputs.map(i=>i.resonance.value),['100','100','100'],'each SID picks up as the knob passes it');
});

test('after a focus change each SID is picked up again, so a moved knob never jumps it',()=>{
 const {inputs,knobs,run}=studio();
 knobs.knob('volume',70);knobs.knob('volume',38);run();// SID 1 picked up, now at 30
 assert.equal(inputs[0].volume.value,'30');
 knobs.stepFocus(1);
 knobs.knob('volume',120);run();// turned while SID 2 had focus
 knobs.stepFocus(-1);
 knobs.knob('volume',121);run();
 assert.equal(inputs[0].volume.value,'30','SID 1 waits for the knob to come back to 30');
});

test('buttons act on press only; the mod wheel gives 0–100 cents of vibrato',()=>{
 const calls=[];
 const knobs={knob:(p,v)=>calls.push(['knob',p,v]),stepFocus:d=>calls.push(['focus',d])};
 const wheel=[];
 const handle=(action,value,param)=>handleMidiControl({action,param},value,{knobs,setModWheel:c=>wheel.push(c)});
 handle('focus-next',127);handle('focus-next',0);handle('focus-prev',127);handle('focus-prev',0);
 handle('knob',33,'decay');handle('mod-wheel',127);handle('mod-wheel',0);handle('mod-wheel',64);
 assert.deepEqual(calls,[['focus',1],['focus',-1],['knob','decay',33]]);
 assert.deepEqual(wheel,[100,0,50]);
 assert.equal(modWheelCents(200),100);assert.equal(modWheelCents(-3),0);
 assert.equal(handleMidiControl({action:'transport-play'},127,{knobs}),false);
});

test('the focused SID\'s Synth groups are outlined, and the Prefs line says which SID the knobs move',()=>{
 const groups=[0,1,2,0,1,2].map(chip=>{
  const set=new Set();
  return {dataset:{engine:String(chip)},classList:{toggle:(name,on)=>on?set.add(name):set.delete(name),has:name=>set.has(name)}};
 });
 const doc={querySelectorAll:selector=>selector.split(',').includes('.ss-synth-group[data-engine]')?groups:[]};
 paintMidiFocus(doc,[1]);
 assert.deepEqual(groups.map(g=>g.classList.has('is-midi-focus')),[false,true,false,false,true,false]);
 paintMidiFocus(doc,[]);
 assert.equal(groups.some(g=>g.classList.has('is-midi-focus')),false);
 assert.match(knobStatusText(true,'SID 2'),/SID 2/);
 assert.doesNotMatch(knobStatusText(false,'SID 1'),/SID 1/);
 const queries=[];
 findKnobSlider({querySelector:q=>{queries.push(q);return null}},2,'cutoff');
 assert.deepEqual(queries,['input[data-filter="cutoff"][data-engine="2"]']);
});

test('the SID cards tag sliders with their SID; Prefs and the studio wire the knobs and mod wheel',()=>{
 const panels=readFileSync(new URL('../src/sid-engine-panels-ui.js',import.meta.url),'utf8');
 const studioSource=readFileSync(new URL('../src/sid-studio.js',import.meta.url),'utf8');
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const css=readFileSync(new URL('../src/ui2/pages.css',import.meta.url),'utf8');
 assert.match(panels,/input\.dataset\.engine=String\(index\);/);
 assert.match(html,/<p id="midiKnobStatus"[^>]*role="status">/);
 assert.match(studioSource,/onControl:\(control,value\)=>handleMidiControl\(control,value,\{knobs:midiKnobs,setModWheel:setMidiModWheel,/);
 assert.match(studioSource,/pitchLfo:\(\(modWheelArmed\|\|pressureArmed\)&&!isDrumChip\(chip\)\)\|\|/);
 assert.match(css,/\.ss-synth-group\.is-midi-focus\{box-shadow:inset/);
});

test('on the DRUMS page Track ◀ ▶ steps SID 4 → 5 → 6 → All drums; each page keeps its own focus',()=>{
 let page='synth';
 const inputs=[0,1,2,3,4,5].map(()=>({volume:slider({value:50})}));
 const frames=[],focus=[];
 const knobs=createMidiKnobControl({findInput:(chip,param)=>inputs[chip]?.[param]??null,schedule:fn=>frames.push(fn),
  getFocusSet:()=>page,onFocus:f=>focus.push(f)});
 const run=()=>{while(frames.length)frames.shift()()};
 knobs.stepFocus(1);// SID 2
 page='drums';
 assert.deepEqual([knobs.focusLabel,knobs.focusChips],['SID 4',[3]]);
 knobs.stepFocus(1);knobs.stepFocus(1);knobs.stepFocus(1);
 assert.equal(knobs.stepFocus(1),false);
 assert.deepEqual(focus.slice(1).map(f=>[f.set,f.chips]),[['drums',[4]],['drums',[5]],['drums',[3,4,5]]]);
 knobs.knob('volume',64);knobs.knob('volume',127);run();
 assert.deepEqual(inputs.map(i=>i.volume.value),['50','50','50','100','100','100'],'only the drum SIDs move');
 page='synth';
 assert.deepEqual(knobs.focusChips,[1],'back on another page, SID 2 still has the knobs');
});

test('switching pages drops the knobs, so a knob turned on one page never jumps the other',()=>{
 let page='synth';
 const inputs=[0,1,2,3,4,5].map(()=>({volume:slider({value:30})}));
 const frames=[];
 const knobs=createMidiKnobControl({findInput:(chip,param)=>inputs[chip]?.[param]??null,schedule:fn=>frames.push(fn),getFocusSet:()=>page});
 const run=()=>{while(frames.length)frames.shift()()};
 knobs.knob('volume',38);run();
 assert.equal(inputs[0].volume.value,'30');
 page='drums';knobs.knob('volume',120);run();
 page='synth';knobs.knob('volume',121);run();
 assert.equal(inputs[0].volume.value,'30','SID 1 waits for the knob to come back');
});

test('drum SIDs: cutoff, resonance and volume by data-engine; envelope and pulse width by bus (card or page column)',()=>{
 const queries=[];
 const doc={querySelector:q=>{queries.push(q);return null}};
 findKnobSlider(doc,3,'cutoff');
 findKnobSlider(doc,5,'attack');
 findKnobSlider(doc,4,'pulse');
 assert.deepEqual(queries,['input[data-filter="cutoff"][data-engine="3"]',
  '[data-drum-bus="2"] input[data-drum-prop="attack"]',
  '[data-drum-bus="1"] input[data-drum-prop="pulse"]']);
 // The DRUMS page column (drum-sid-column.js) carries data-drum-bus, so adopted faders are still found.
 assert.match(readFileSync(new URL('../src/ui2/drum-sid-column.js',import.meta.url),'utf8'),/column\.dataset\.drumBus=String\(spec\.bus\)/);
});

test('pickup off (Prefs): a knob takes over a slider at once, still with the glide',()=>{
 let pickup=false;
 const input=slider({value:30});
 const frames=[];
 const knobs=createMidiKnobControl({findInput:()=>input,schedule:fn=>frames.push(fn),pickup:()=>pickup});
 const run=()=>{while(frames.length)frames.shift()()};
 assert.equal(knobs.knob('volume',127)[0].result,'moving');
 run();
 assert.equal(input.value,'100');
 pickup=true;
 input.value='20';// a drag: the knob must reach it again
 assert.equal(knobs.knob('volume',127)[0].result,'waiting');
});
