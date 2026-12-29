import test from 'node:test';
import assert from 'node:assert/strict';
import {startRecordingSaveLog} from '../src/recording-save-log.js';

/** A clock with timers and 60 Hz frames; drawing can be held while the code goes on. */
function clock(){
 let at=0;const jobs=[];
 const add=(fn,ms)=>jobs.push({fn,at:at+ms});
 const api={heldUntil:0,now:()=>at,later:add,frame:fn=>add(function draw(){at<api.heldUntil?add(draw,16):fn()},16),
  block(ms){at+=ms},
  run(ms){const end=at+ms;for(;;){jobs.sort((a,b)=>a.at-b.at);if(!jobs.length||jobs[0].at>end)break;const job=jobs.shift();at=Math.max(at,job.at);job.fn()}at=Math.max(at,end)}};
 return api;
}
function save(during){
 const time=clock(),logged=[];
 const log=startRecordingSaveLog({trace:(type,details)=>logged.push({type,...details}),now:time.now,later:time.later,frame:time.frame});
 time.run(30);log.step('fileMs');
 during(time);
 log.finish({format:'wav'});
 time.run(10000);
 assert.equal(logged.length,1);
 return logged[0];
}

test('a prompt that only stops the drawing shows as a frame gap, not as a code gap',()=>{
 const entry=save(time=>{time.heldUntil=time.now()+2000});
 assert.equal(entry.type,'recording-saved');assert.equal(entry.format,'wav');
 assert.ok(entry.frameGapMaxMs>=1900,String(entry.frameGapMaxMs));
 assert.ok(entry.codeGapMaxMs<50,String(entry.codeGapMaxMs));
 assert.equal(entry.steps.fileMs,30);
});
test('blocked code shows as both',()=>{
 const entry=save(time=>time.block(2000));
 assert.ok(entry.frameGapMaxMs>=2000&&entry.codeGapMaxMs>=2000);
});
test('drawing that is still held at the end counts',()=>{
 const entry=save(time=>{time.heldUntil=Infinity});
 assert.ok(entry.frameGapMaxMs>=5000);
});
