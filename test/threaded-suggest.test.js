import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {shouldSuggestThreaded,mountThreadedSuggest,SUGGEST_MIN_SECONDS,SUGGEST_MAX_CLOCK} from '../src/threaded-suggest.js';
import {createDropoutWatch} from '../src/dropout-watch.js';
import {threadedLeadMs} from '../src/threaded-render-pref.js';

const slow={seconds:SUGGEST_MIN_SECONDS,clockRatio:SUGGEST_MAX_CLOCK-0.2};

test('suggests only for a long run of a slow clock, with threaded off and nothing busy',()=>{
 assert.equal(shouldSuggestThreaded({run:slow}),true);
 assert.equal(shouldSuggestThreaded({run:{...slow,seconds:SUGGEST_MIN_SECONDS-1}}),false);
 assert.equal(shouldSuggestThreaded({run:{...slow,clockRatio:0.95}}),false);
 assert.equal(shouldSuggestThreaded({run:slow,threaded:true}),false);
 assert.equal(shouldSuggestThreaded({run:slow,busy:true}),false);
 assert.equal(shouldSuggestThreaded({run:slow,done:true}),false);
 assert.equal(shouldSuggestThreaded({run:null}),false);
});

test('lead ms follows render-ahead',()=>{
 assert.equal(threadedLeadMs({leadBlocks:8}),21);
 assert.equal(threadedLeadMs({leadBlocks:4}),11);
});

test('dropout watch reports the run so far after each short window',()=>{
 let t=0,audio=0;const runs=[];
 const watch=createDropoutWatch({now:()=>t,read:()=>({audioSeconds:audio,running:true,visible:true}),onShort:run=>runs.push(run)});
 watch.sample();
 for(let i=0;i<5;i++){t+=1000;audio+=0.5;watch.sample()}
 assert.equal(runs.length,5);
 assert.equal(runs.at(-1).seconds,5);
 assert.ok(Math.abs(runs.at(-1).clockRatio-0.5)<1e-9);
});

function fakeDoc(){
 const make=tag=>{const listeners={};return {tag,hidden:false,children:[],attrs:{},className:'',textContent:'',
  setAttribute(k,v){this.attrs[k]=v},append(...c){this.children.push(...c)},
  addEventListener(t,f){(listeners[t]??=[]).push(f)},click(){for(const f of listeners.click??[])f()}}};
 const body=make('body');
 return {body,createElement:make};
}

test('notice: shown once, Turn on asks for threaded render, Not now only hides',()=>{
 for(const pick of [0,1]){
  const doc=fakeDoc();let accepted=0,threaded=false;const traced=[];
  const ui=mountThreadedSuggest({doc,isThreaded:()=>threaded,isBusy:()=>false,leadMs:()=>21,accept:()=>{accepted++},trace:(t,d)=>traced.push(d.choice)});
  const note=doc.body.children[0];
  assert.equal(note.hidden,true);
  assert.equal(ui.offer({...slow,seconds:1}),false);
  assert.equal(note.hidden,true);
  assert.equal(ui.offer(slow),true);
  assert.equal(note.hidden,false);
  const [,yes,no]=note.children;
  (pick?yes:no).click();
  assert.equal(note.hidden,true);
  assert.equal(accepted,pick);
  assert.equal(ui.offer(slow),false,'once per session');
  assert.deepEqual(traced,['shown',pick?'turn-on':'not-now']);
 }
});

test('studio wires the suggestion to the dropout watch and the threaded render request',()=>{
 const studio=readFileSync(new URL('../src/sid-studio.js',import.meta.url),'utf8');
 assert.match(studio,/onShort:run=>threadedSuggest\?\.offer\(run\)/);
 assert.match(studio,/accept:\(\)=>requestThreadedRender\(\{enabled:true\}\)/);
});
