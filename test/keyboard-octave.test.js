// Changing the keyboard's octave or scale (src/keyboard-input.js): nothing stops, and a held key ends its own note.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createFakeDocument,fire} from './fixtures/ui2-fake-dom.mjs';
import {mountKeyboard} from '../src/keyboard-input.js';
import {createTransportState} from '../src/transport-state.js';

const NAMES=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];

function keyboard({latch=false,game=false,inScale=()=>true}={}){
 const doc=createFakeDocument(),win=new globalThis.EventTarget();
 win.matchMedia=()=>({matches:false});
 for(const [tag,id] of [['div','keyboard'],['div','keyboardPanel'],['button','keyboardToggle'],['output','octaveLabel'],['button','octaveDown'],['button','octaveUp'],['output','arpStatus']]){
  const node=doc.createElement(tag);node.id=id;doc.body.append(node);
 }
 const $=id=>doc.getElementById(id);
 const transport=createTransportState();
 transport.set({arp:{latch}});
 const s={panics:0,plays:[],stops:[],restarts:0,generatorStops:0,octaveChanges:0,refreshes:0};
 const keys=new Map(),keyboardState={octave:3};
 const api=mountKeyboard({$,keys,names:NAMES,keyboardState,transport,doc,win,
  audioTiming:{},sidEventLog:{enabled:false,add(){}},getSidContext:()=>null,sidMusicalInputBlocked:()=>false,armSidResume(){},
  hasController:()=>true,countKeyPress(){},activeNotes:()=>transport.activeNotes(),arp:{timer:null,root:null},game:{timer:game?1:null},
  gameEnabled:()=>game,arpEnabled:()=>false,latchOn:()=>latch,directOwned:new Map(),
  play:note=>s.plays.push(note),stop:note=>s.stops.push(note),
  restartGenerators(){s.restarts++},stopGenerators(){s.generatorStops++},gameRestart(){},arpStopVoice(){},arpNotes:()=>[],
  isSeqPreview:()=>false,performanceNote:note=>note,pitchInScale:note=>inScale(note),traceInput:(note,source,action,run)=>run(),
  panic(){s.panics++},octaveChanged(){s.octaveChanges++},getArpKeyVisual:()=>({refresh(){s.refreshes++}})});
 // Mounting draws the keyboard once, which clears everything: count from here.
 s.panics=0;s.refreshes=0;
 const typing=(type,key)=>{const event=new Event(type);Object.assign(event,{key,repeat:false});Object.defineProperty(event,'target',{value:{matches:()=>false}});win.dispatchEvent(event)};
 return {$,s,api,keys,keyboardState,transport,typing,noteOf:key=>Number(key.dataset.note)};
}

test('octave up and down name the same keys again, and stop nothing',()=>{
 const {$,s,keys,keyboardState}=keyboard();
 const before=[...$('keyboard').children];
 assert.deepEqual([before.length,Number(before[0].dataset.note)],[25,48]);
 fire($('octaveUp'),'click');
 assert.equal(keyboardState.octave,4);
 assert.deepEqual([...$('keyboard').children],before,'the keys themselves stay: a finger keeps its key');
 assert.deepEqual([Number(before[0].dataset.note),keys.get(60),keys.has(48)],[60,before[0],false]);
 assert.equal(before[1].classList.contains('black'),true);
 fire($('octaveDown'),'click');
 assert.equal(keys.get(48),before[0]);
 assert.deepEqual([s.panics,s.stops.length,s.generatorStops,s.restarts],[0,0,0,0]);
 assert.deepEqual([s.octaveChanges,s.refreshes],[2,2],'the studio and the arp marks are told each time');
});

test('a key under a finger keeps sounding through an octave change, and letting go ends the note it started',()=>{
 const {$,s,keys,transport}=keyboard();
 const key=keys.get(52);
 fire(key,'pointerdown',{pointerId:1});
 assert.deepEqual(s.plays,[52]);
 fire($('octaveUp'),'click');
 assert.deepEqual([s.stops,transport.held,key.classList.contains('down')],[[],[52],true]);
 assert.equal(Number(key.dataset.note),64,'the key has its new name');
 fire(key,'pointerup',{pointerId:1});
 assert.deepEqual([s.stops,transport.held,key.classList.contains('down')],[[52],[],false]);
 fire(key,'pointerdown',{pointerId:2});
 assert.deepEqual(s.plays,[52,64],'pressed again, it plays its new note');
});

test('a held computer key ends the note it started, and the same key then plays in the new octave',()=>{
 const {$,s,keys,typing}=keyboard();
 typing('keydown','a');
 assert.deepEqual(s.plays,[48]);
 fire($('octaveUp'),'click');
 assert.equal(keys.get(60).classList.contains('down'),false,'the key now named C4 is not the one held');
 typing('keyup','a');
 assert.deepEqual(s.stops,[48]);
 typing('keydown','a');typing('keyup','a');
 assert.deepEqual([s.plays,s.stops],[[48,60],[48,60]]);
});

test('latched notes and a running Game Arp are left as they are',()=>{
 const {$,s,keys,transport}=keyboard({latch:true,game:true});
 fire(keys.get(50),'pointerdown',{pointerId:1});fire(keys.get(50),'pointerup',{pointerId:1});
 const latched=[...transport.latched],restarts=s.restarts;
 assert.deepEqual(latched,[50]);
 fire($('octaveUp'),'click');fire($('octaveUp'),'click');
 assert.deepEqual(transport.latched,latched);
 assert.deepEqual([s.panics,s.generatorStops,s.restarts],[0,0,restarts]);
});

test('the ends of the range: the button is off, and a press there changes nothing',()=>{
 const {$,s,keyboardState}=keyboard();
 for(let i=0;i<10;i++)fire($('octaveUp'),'click');
 assert.deepEqual([keyboardState.octave,$('octaveUp').disabled,$('octaveDown').disabled,s.octaveChanges],[7,true,false,4]);
});

test('another scale marks the same keys again, and stops nothing',()=>{
 let tonicOnly=false;
 const {$,s,api,keys,transport}=keyboard({latch:true,game:true,inScale:note=>!tonicOnly||note%12===0});
 fire(keys.get(50),'pointerdown',{pointerId:1});
 const before=[...$('keyboard').children],restarts=s.restarts,latched=[...transport.latched];
 tonicOnly=true;api.showScale();
 assert.deepEqual([...$('keyboard').children],before);
 assert.deepEqual([keys.get(48),keys.get(50)].map(key=>[key.classList.contains('scale-in'),key.classList.contains('scale-out')]),[[true,false],[false,true]]);
 assert.equal(keys.get(50).classList.contains('down'),true,'the finger keeps its key');
 assert.deepEqual([s.panics,s.stops.length,s.generatorStops,s.restarts,transport.held,transport.latched],[0,0,0,restarts,[50],latched]);
});
