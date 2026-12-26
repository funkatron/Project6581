// Dropout watch (src/dropout-watch.js): the audio clock against real time while playing.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createDropoutWatch,dropoutRecentEvents} from '../src/dropout-watch.js';

function rig(){
 const s={wall:0,audio:0,running:true,visible:true,logged:[]};
 const watch=createDropoutWatch({now:()=>s.wall,read:()=>({audioSeconds:s.audio,running:s.running,visible:s.visible}),
  trace:(type,d)=>s.logged.push([type,d]),details:()=>({chips:6})});
 const step=(wallMs,audioMs)=>{s.wall+=wallMs;s.audio+=audioMs/1000;watch.sample()};
 return {s,watch,step};
}

test('start samples once a second, once only',()=>{
 const calls=[];
 const watch=createDropoutWatch({read:()=>null});
 const setTimer=(fn,ms)=>{calls.push(ms);return 1};
 watch.start(setTimer);watch.start(setTimer);
 assert.deepEqual(calls,[1000]);
});

test('steady audio logs nothing',()=>{
 const {s,watch,step}=rig();
 watch.sample();
 for(let i=0;i<10;i++)step(1000,1000);
 assert.equal(s.logged.length,0);
 assert.equal(watch.stats().windows,10);
 assert.equal(watch.stats().worstRatio,1);
});

test('a run of short windows is logged once, when the audio keeps up again',()=>{
 const {s,watch,step}=rig();
 watch.sample();
 step(1000,1000);
 step(1000,800);step(1000,900);
 assert.equal(s.logged.length,0,'still in the run');
 assert.deepEqual(watch.stats().open,{seconds:2,worstRatio:0.8});
 step(1000,1000);
 assert.equal(s.logged.length,1);
 const [type,d]=s.logged[0];
 assert.equal(type,'audio-dropout');
 assert.deepEqual(d,{seconds:2,lostMs:300,worstRatio:0.8,pageLateMs:0,stalls:null,controlEdits:null,chips:6,before:[]});
 assert.equal(watch.stats().dropouts,1);
 assert.equal(watch.stats().lostMs,300);
});

test('hidden page, stopped audio, held-up timers and a new context are not dropouts',()=>{
 const {s,watch,step}=rig();
 watch.sample();
 s.visible=false;step(1000,100);
 s.visible=true;watch.sample();
 step(5000,1000);// timer held up for 5 s: skipped
 s.running=false;step(1000,0);
 s.running=true;watch.sample();step(1000,1000);
 assert.equal(s.logged.length,0);
 step(1000,500);
 watch.reset();
 assert.equal(s.logged.length,1,'an open run is logged on reset');
});

test('the studio samples once a second, resets on a new context and puts the totals in the bundle',()=>{
 const studio=readFileSync(new URL('../src/sid-studio.js',import.meta.url),'utf8');
 assert.match(studio,/dropoutWatch\.start\(\);/);
 assert.match(studio,/if\(sidContext!==dropoutContext\)\{dropoutContext=sidContext;dropoutWatch\.reset\(\)\}/);
 assert.match(studio,/dropouts:dropoutWatch\.stats\(\)/);
});

test('recent dropouts are kept with their context, newest last, up to the limit',()=>{
 let t=0,audio=0,slow=true,n=0;
 const watch=createDropoutWatch({now:()=>t,keep:2,read:()=>({audioSeconds:audio,running:true,visible:true}),details:()=>({threaded:3,tag:++n})});
 watch.sample();
 for(let run=0;run<3;run++){
  for(const ok of [false,true]){slow=!ok;t+=1000;audio+=slow?0.5:1;watch.sample()}
 }
 const {recent,dropouts}=watch.stats();
 assert.equal(dropouts,3);
 assert.equal(recent.length,2);
 assert.deepEqual(recent.map(entry=>entry.tag),[2,3]);
 assert.equal(recent[0].threaded,3);
 assert.ok(Number.isFinite(Date.parse(recent[0].at)));
});

test('bundle carries the last Effects cost result and dropout effects context',()=>{
 const studio=readFileSync(new URL('../src/sid-studio.js',import.meta.url),'utf8');
 assert.match(studio,/effectsCost:fxProbeUi\?\.last\?\.\(\)\?\?null/);
 assert.match(studio,/fx:dropoutFxContext\(\)/);
});

test('a dropout keeps what the studio did just before it and how late the page ran',()=>{
 const s={wall:0,audio:0,logged:[],asked:[]};
 const watch=createDropoutWatch({now:()=>s.wall,read:()=>({audioSeconds:s.audio,running:true,visible:true}),
  trace:(type,d)=>s.logged.push(d),details:()=>({page:'fx'}),
  recent:since=>{s.asked.push(since);return [{type:'preset-apply',secondsBefore:2}]}});
 const step=(wallMs,audioMs)=>{s.wall+=wallMs;s.audio+=audioMs/1000;watch.sample()};
 watch.sample();
 step(1000,1000);
 step(1400,1000);step(1000,900);
 step(1000,1000);
 assert.deepEqual(s.asked,[1000-5000],'asked once, from 5 s before the window that fell short');
 const [entry]=s.logged;
 assert.deepEqual(entry.before,[{type:'preset-apply',secondsBefore:2}]);
 assert.equal(entry.pageLateMs,400);
 assert.equal(entry.page,'fx');
 assert.equal(watch.stats().recent[0].pageLateMs,400);
});

test('recent events leave out notes and count back from now',()=>{
 const entries=[{type:'note-on',atMs:9000,note:60},{type:'preset-apply',atMs:8000,id:'x'},{type:'page',atMs:2000,tab:'fx'},{type:'drum-kit',atMs:9500,id:'k'}];
 assert.deepEqual(dropoutRecentEvents(entries,5000,10000),[
  {type:'preset-apply',secondsBefore:2,id:'x'},{type:'drum-kit',secondsBefore:0.5,id:'k'}]);
 assert.deepEqual(dropoutRecentEvents(undefined,0,0),[]);
});

test('the studio traces page changes and gives each dropout its page, playback and recent events',()=>{
 const studio=readFileSync(new URL('../src/sid-studio.js',import.meta.url),'utf8');
 assert.match(studio,/studioTrace\.add\('page',\{tab:workspace\.dataset\.tab\}\)/);
 assert.match(studio,/recent:sinceMs=>dropoutRecentEvents\(studioTrace\.snapshot\(\)\.entries,sinceMs,performance\.now\(\)\)/);
 assert.match(studio,/page:\$\('workspace'\)\?\.dataset\.tab\?\?null,playing:dropoutPlaying\(\),measuringEffects:fxProbeUi\?\.measuring\?\.\(\)===true/);
 assert.match(studio,/mountFxProbe\(\{\$,getContext:\(\)=>sidContext,trace:\(type,details\)=>studioTrace\.add\(type,details\)/);
});

test('a dropout asks for page stalls over the seconds that fell short',()=>{
 const s={wall:0,audio:0,logged:[],asked:[]};
 const watch=createDropoutWatch({now:()=>s.wall,read:()=>({audioSeconds:s.audio,running:true,visible:true}),
  trace:(type,d)=>s.logged.push(d),stalls:(from,to)=>{s.asked.push([from,to]);return {frameGapMaxMs:60}}});
 const step=(wallMs,audioMs)=>{s.wall+=wallMs;s.audio+=audioMs/1000;watch.sample()};
 watch.sample();
 step(1000,1000);
 step(1000,900);step(1000,900);
 step(1000,1000);
 assert.deepEqual(s.asked,[[1000,3000]]);
 assert.deepEqual(s.logged[0].stalls,{frameGapMaxMs:60});
});

test('a failing stalls reader leaves stalls null',()=>{
 let wall=0,audio=0;const logged=[];
 const watch=createDropoutWatch({now:()=>wall,read:()=>({audioSeconds:audio,running:true,visible:true}),
  trace:(type,d)=>logged.push(d),stalls:()=>{throw new Error('x')}});
 watch.sample();
 wall+=1000;audio+=0.5;watch.sample();
 wall+=1000;audio+=1;watch.sample();
 assert.equal(logged[0].stalls,null);
});

test('a dropout keeps the control edits over the seconds that fell short, and a failing reader leaves null',()=>{
 for(const [edits,expected] of [[(from,to)=>({count:to-from,controls:{}}),{count:1000,controls:{}}],[()=>{throw new Error('x')},null]]){
  let wall=0,audio=0;
  const logged=[],watch=createDropoutWatch({now:()=>wall,read:()=>({audioSeconds:audio,running:true,visible:true}),trace:(type,d)=>logged.push(d),edits});
  const step=audioMs=>{wall+=1000;audio+=audioMs/1000;watch.sample()};
  watch.sample();step(1000);step(700);step(1000);
  assert.deepEqual(logged[0].controlEdits,expected);
 }
});

test('an earlier dropout in `before` does not bring its own `before` with it',()=>{
 const [earlier]=dropoutRecentEvents([{type:'audio-dropout',atMs:1000,lostMs:50,before:[{type:'panic'}]}],0,2000);
 assert.deepEqual(earlier,{type:'audio-dropout',secondsBefore:1,lostMs:50});
});

test('the studio gives the dropout watch its page stalls',()=>{
 const studio=readFileSync(new URL('../src/sid-studio.js',import.meta.url),'utf8');
 assert.match(studio,/const pageStalls=createPageStalls\(\);\npageStalls\.start\(\);/);
 assert.match(studio,/stalls:\(fromMs,toMs\)=>pageStalls\.between\(fromMs,toMs\)/);
});
