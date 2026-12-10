import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createMidiKnobControl} from '../src/midi-knob-control.js';
import {STATUS_EVENT} from '../src/status-messages.js';

function slider(value){return {min:'0',max:'100',step:'1',value:String(value),disabled:false,dataset:{},
 getAttribute:n=>n==='aria-label'?'SID 1 Resonance':n==='aria-valuetext'?String(this?.value):null,dispatchEvent(){return true}}}

test('a knob that has not reached its slider reports the way to turn it, once per wait',()=>{
 const input=slider(50);
 const waits=[];
 const knobs=createMidiKnobControl({findInput:()=>input,schedule:fn=>fn(),onWaiting:(key,_i,dir)=>waits.push([key,dir])});
 knobs.knob('resonance',10);knobs.knob('resonance',12);knobs.knob('resonance',14);
 assert.deepEqual(waits,[['0:resonance','up']],'one message while it waits');
 knobs.knob('resonance',80);// crosses 50: picked up
 input.value='90';// a patch load or a drag
 knobs.knob('resonance',20);
 assert.deepEqual(waits.at(-1),['0:resonance','up'],'a new wait is reported again');
 input.value='5';
 knobs.knob('resonance',100);
 assert.deepEqual(waits.at(-1),['0:resonance','down']);
 assert.equal(waits.length,3);
});

test('MIDI events go to the status footer',()=>{
 const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
 const studio=read('src/sid-studio.js'),input=read('src/midi-input.js'),map=read('src/midi-map-mode.js');
 assert.equal(STATUS_EVENT,'ss-status');
 assert.match(input,/announceStatus\('MIDI: '\+\(input\.name\|\|input\.id\)\+' connected \('\+profile\.name\+' profile\)'\)/);
 assert.match(input,/announceStatus\('MIDI: '\+\(before\.name\|\|'controller'\)\+' disconnected'\)/);
 assert.match(studio,/announceStatus\('Knobs 1–8 → '\+focus\.label\)/);
 assert.match(studio,/\['transport-play','Playing: pattern and drums'\],\['transport-stop','Stopped'\]/);
 assert.match(studio,/announceStatus\('Latch '\+\(performanceArp\.latchOn\?'on':'off'\)\)/);
 assert.match(studio,/announceStatus\(state\.active\?'Launchkey DAW mode on: pad lights':'Launchkey DAW mode off'\)/);
 assert.match(map,/announceStatus\('Mapped: '\+selected\.label\+' ← '\+ccName\(channel,cc,\{msg\}\)\)/);
});
