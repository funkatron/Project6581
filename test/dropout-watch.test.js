// Dropout watch (src/dropout-watch.js): the audio clock against real time while playing.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createDropoutWatch} from '../src/dropout-watch.js';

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
 assert.deepEqual(d,{seconds:2,lostMs:300,worstRatio:0.8,chips:6});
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
