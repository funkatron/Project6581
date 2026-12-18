// Page stalls (src/page-stalls.js): frame gaps and long tasks, for dropout entries.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createPageStalls} from '../src/page-stalls.js';

function rig(options={}){
 const s={t:0,visible:true};
 const stalls=createPageStalls({now:()=>s.t,visible:()=>s.visible,frame:()=>{},observer:undefined,...options});
 const frameAt=t=>{s.t=t;stalls.noteFrame()};
 return {s,stalls,frameAt};
}

test('gaps over 50 ms that overlap the window are counted, the longest kept',()=>{
 const {stalls,frameAt}=rig();
 for(let t=0;t<=1000;t+=16)frameAt(t);// steady
 frameAt(1080);// 88 ms gap ending at 1080
 frameAt(1096);
 frameAt(1160);// 64 ms
 frameAt(3000);// 1840 ms
 assert.deepEqual(stalls.between(1000,2000),{frameGapMaxMs:1840,framesOver50ms:3,longTasks:null});
 assert.deepEqual(stalls.between(1100,1150),{frameGapMaxMs:64,framesOver50ms:1,longTasks:null},'a gap counts where it overlaps');
 assert.deepEqual(stalls.between(0,900),{frameGapMaxMs:null,framesOver50ms:0,longTasks:null});
});

test('a hidden page and very long pauses are not stalls',()=>{
 const {s,stalls,frameAt}=rig();
 frameAt(0);
 s.visible=false;frameAt(500);
 s.visible=true;frameAt(900);frameAt(916);
 frameAt(7000);// 6 s: paused, not a stall
 assert.equal(stalls.between(0,8000).framesOver50ms,0);
});

test('long tasks are reported where the browser supports them',()=>{
 class Observer{static supportedEntryTypes=['longtask'];constructor(cb){Observer.cb=cb}observe(o){Observer.o=o}}
 const {stalls}=rig({observer:Observer});
 stalls.start();
 assert.deepEqual(Observer.o,{type:'longtask'});
 Observer.cb({getEntries:()=>[{startTime:100,duration:70},{startTime:900,duration:120},{startTime:5000,duration:60}]});
 assert.deepEqual(stalls.between(150,1000).longTasks,{count:2,maxMs:120,totalMs:190});
 assert.deepEqual(stalls.between(2000,3000).longTasks,{count:0,maxMs:0,totalMs:0});
});

test('start asks for frames once and keeps asking',()=>{
 const asked=[];
 const stalls=createPageStalls({now:()=>0,visible:()=>true,observer:undefined,frame:fn=>asked.push(fn)});
 stalls.start();stalls.start();
 assert.equal(asked.length,1);
 asked[0]();
 assert.equal(asked.length,2);
});
