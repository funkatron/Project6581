import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createThreadedExports,applyThreadOps,mixBusAccumulators,threadLatencyMs,OP,THREAD_LAYOUTS} from '../src/sid-thread-mix.js';
import {createSharedRing,ringForWorklet,ringForWorker} from '../src/sid-shared-ring.js';

function fakeLocal(){
 const memory={buffer:new ArrayBuffer(4096)};
 const calls=[];
 return {memory,calls,
  sid_init:(m,r)=>{calls.push(['init',m,r]);return 1},sid_set_chip_model:()=>1,
  sid_set_pan:()=>{},sid_set_chip_gain:()=>{},sid_set_chip_mute:()=>{},sid_reset:()=>{},
  sid_write:()=>{throw Error('local instance must not be written in threaded mode')},
  sid_render:()=>{throw Error('local instance must not render in threaded mode')},
  sid_pcm_ptr:()=>0,sid_keys_pcm_ptr:()=>512,sid_drums_pcm_ptr:()=>1536,sid_chip_peaks_ptr:()=>2560};
}
function recordingPorts(n){
 return Array.from({length:n},()=>({sent:[],onmessage:null,postMessage(m){this.sent.push(m)},close(){}}));
}
const block=(b,value,peaks)=>({data:{b,acc:new Int32Array(512).fill(value),peaks:new Float32Array(peaks)}});

test('ops written during block n are requested for block n+lead, after primed empty blocks',()=>{
 const ports=recordingPorts(3);
 const shim=createThreadedExports({local:fakeLocal(),ports,lead:2});
 assert.deepEqual(ports[0].sent.map(m=>m.b),[0,1]);
 shim.sid_write(0x04,0x21);shim.sid_set_pan(1,40);
 shim.sid_render(128);
 for(const port of ports)assert.deepEqual(port.sent.at(-1),{b:2,ops:[OP.write,0x04,0x21,OP.pan,1,40]});
 shim.sid_render(128);
 assert.deepEqual(ports[2].sent.at(-1),{b:3,ops:[]});
});

test('block n mixes every worker result for n; a missing range is silent and counted',()=>{
 const local=fakeLocal(),ports=recordingPorts(3);
 const shim=createThreadedExports({local,ports,lead:1});
 ports[0].onmessage(block(0,600,[0.5,0.25]));
 ports[1].onmessage(block(0,600,[0.1,0.2]));
 ports[2].onmessage(block(0,600,[0.3,0.4]));
 assert.equal(shim.sid_render(128),128);
 const pcm=new Int16Array(local.memory.buffer,0,256);
 // Keys and drums buses each sum to 1800; (1800+1800)/6.
 assert.equal(pcm[0],600);assert.equal(pcm[255],600);
 assert.deepEqual(Array.from(new Float32Array(local.memory.buffer,2560,6)),[0.5,0.25,0.1,0.2,0.3,0.4].map(Math.fround));
 ports[0].onmessage(block(1,600,[0,0]));
 assert.equal(shim.sid_render(128),128);
 assert.equal(pcm[0],200);
 assert.deepEqual([shim.threadStats().missingBlocks,shim.threadStats().silentBlocks],[1,0]);
 ports[1].onmessage(block(1,600,[0,0]));
 assert.equal(shim.threadStats().lateResults,1);
 shim.sid_render(128);
 assert.deepEqual([shim.threadStats().missingBlocks,shim.threadStats().silentBlocks],[2,1],'no chip at all: a silent block');
});

// Shared memory with one stand-in worker for all six chips; its audio is the number of the block it rendered.
function sharedShim(lead){
 const shared=createSharedRing([[0,6]]),local=fakeLocal(),worker=ringForWorker(shared,0),applied=[];
 const shim=createThreadedExports({local,ring:ringForWorklet(shared),ranges:shared.ranges,lead});
 return {shim,worker,applied,
  work(blocks=1){
   for(let i=0;i<blocks;i++){
    const {b,ops}=worker.next();
    if(ops.length)applied.push([b,...ops]);
    // Keys and drums are 3 x b each, so the mix (their sum over 6) is b.
    worker.finish(b,new Int32Array(512).fill(3*b),new Float32Array(6));
   }
  },
  play(){assert.equal(shim.sid_render(128),128);return new Int16Array(local.memory.buffer,0,1)[0]}};
}

test('shared memory: a block is mixed when its turn comes, and a late one is silent and counted',()=>{
 const {shim,work,play}=sharedShim(2);
 work(2);
 assert.deepEqual([play(),play()],[0,1]);
 assert.equal(shim.threadStats().missingBlocks,0);
 assert.equal(play(),0,'block 2 is not rendered yet');
 assert.deepEqual([shim.threadStats().missingBlocks,shim.threadStats().silentBlocks],[1,1]);
 work(3);
 assert.equal(play(),3,'the late block is dropped, not played later');
});

test('shared memory: a worker a whole ring behind pauses the engine in silence, keeps the ops, and playback carries on in step',()=>{
 const lead=4,{shim,applied,work,play}=sharedShim(lead);
 // The worker stands still until the ring is full: 64 blocks, less the ones asked for ahead.
 for(let b=0;b<64-lead;b++)assert.equal(play(),0);
 const before=shim.threadStats();
 shim.sid_write(0x04,0x21);
 for(let i=0;i<10;i++)assert.equal(play(),0);
 const paused=shim.threadStats();
 assert.deepEqual([paused.blocks-before.blocks,paused.missingBlocks-before.missingBlocks,paused.silentBlocks-before.silentBlocks],[10,10,10]);
 work(64);
 assert.equal(play(),60,'the pause did not use up block numbers');
 work();
 assert.deepEqual(applied,[[64,OP.write,0x04,0x21]],'the write reaches the first block asked for after the pause');
 assert.deepEqual([play(),play(),play(),play()],[61,62,63,64]);
});

test('shared memory: a failed worker shows in the statistics and the engine goes on',()=>{
 const {shim,worker,play}=sharedShim(2);
 worker.fail();
 for(let i=0;i<200;i++)play();
 assert.deepEqual([shim.threadStats().workerErrors,shim.threadStats().blocks],[1,200]);
});

test('mixing reproduces native truncation, clamping and float32 stem scale',()=>{
 const frames=2,sums=new Int32Array(8);
 sums.set([-7,400000],0);sums.set([13,-400000],2);sums.set([-5,0],4);sums.set([1,0],6);
 const pcm=new Int16Array(4),keys=new Float32Array(4),drums=new Float32Array(4);
 mixBusAccumulators(sums,frames,pcm,keys,drums);
 assert.deepEqual(Array.from(pcm),[-2,2,32767,-32768]);
 const scale=Math.fround(1/196608);
 assert.equal(keys[0],Math.fround(Math.fround(-7)*scale));
 assert.equal(drums[0],Math.fround(Math.fround(-5)*scale));assert.equal(drums[1],Math.fround(Math.fround(1)*scale));
});

test('chip ranges must cover all six chips exactly once',()=>{
 assert.throws(()=>createThreadedExports({local:fakeLocal(),ports:recordingPorts(2),ranges:[[0,3],[2,3]]}),/once/);
 assert.throws(()=>createThreadedExports({local:fakeLocal(),ports:recordingPorts(2),ranges:[[0,2],[2,2]]}),/all six/);
 assert.throws(()=>createThreadedExports({local:fakeLocal(),ports:recordingPorts(1),ranges:[[0,6]],lead:0}),/lead/);
});

test('reduced-chip diagnostics are refused in threaded mode; reinit is forwarded',()=>{
 const ports=recordingPorts(3),local=fakeLocal();
 const shim=createThreadedExports({local,ports,lead:1});
 assert.equal(shim.sid_set_diagnostic_chip_count(1),0);
 assert.equal(shim.sid_set_diagnostic_chip_count(6),6);
 assert.equal(shim.sid_init(8580,48000),1);
 shim.sid_render(128);
 assert.deepEqual(ports[0].sent.at(-1).ops,[OP.init,8580,48000]);
});

test('worker op stream rejects malformed input instead of desynchronizing',()=>{
 const seen=[];
 const e={sid_write:(a,b)=>seen.push([a,b]),sid_reset:()=>seen.push(['reset'])};
 assert.equal(applyThreadOps(e,[OP.write,1,2,OP.reset]),2);
 assert.deepEqual(seen,[[1,2],['reset']]);
 assert.throws(()=>applyThreadOps(e,[OP.write,1]),/Malformed/);
 assert.throws(()=>applyThreadOps(e,[99]),/Malformed/);
});

test('latency at the default lead is about 21 ms at 48 kHz',()=>{
 assert.equal(threadLatencyMs(8,48000).toFixed(1),'21.3');
});

test('threaded render is opt-in: off by default and wired through an engine restart',()=>{
 const studio=readFileSync(new URL('../src/sid-studio.js',import.meta.url),'utf8');
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const audio=readFileSync(new URL('../src/create-residfp-audio.js',import.meta.url),'utf8');
 // Starting values come from the device preference (off unless saved on).
 assert.match(studio,/let \{enabled:threadedRenderRequested,leadBlocks:threadLeadBlocks,workers:threadWorkerCount\}=threadedRenderPref\.state;/);
 assert.match(studio,/setControlChecked\(outputDiagnosticThreaded,state\.enabled,\{emitChange:false\}\);/);
 assert.doesNotMatch(studio,/outputDiagnosticThreaded\.checked=/,'Diagnostics toggle is a view of the pref');
 assert.match(studio,/threadedRender:threadedRenderRequested/);
 assert.match(html,/id="outputDiagnosticThreaded"(?![^>]*checked)/);
 assert.match(audio,/threadedRender=false[,}]/);
 // The threaded module is only loaded when requested.
 assert.match(audio,/if\(threadedRender\)await deadline\(context\.audioWorklet\.addModule\('\.\/src\/sid-thread-mix\.js/);
});

test('render-ahead is 21 ms by default, 11 ms by choice, and validated at engine creation',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const audio=readFileSync(new URL('../src/create-residfp-audio.js',import.meta.url),'utf8');
 assert.match(html,/<option value="8" selected>21 ms · safer<\/option><option value="4">11 ms · lower latency<\/option>/);
 assert.match(audio,/THREAD_LEAD_CHOICES\.includes\(threadLeadBlocks\)\?threadLeadBlocks:DEFAULT_THREAD_LEAD_BLOCKS/);
 assert.equal(threadLatencyMs(4,48000).toFixed(1),'10.7');
});

test('worker layouts cover all six chips once: 3 x 2 by default, 6 x 1 by choice',()=>{
 for(const [workers,ranges] of Object.entries(THREAD_LAYOUTS)){
  const ports=Array.from({length:Number(workers)},()=>({postMessage(){},close(){}}));
  assert.doesNotThrow(()=>createThreadedExports({local:{memory:{buffer:new ArrayBuffer(64)}},ports,ranges,lead:8}));
 }
 assert.equal(THREAD_LAYOUTS[6].length,6);
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(html,/<option value="3" selected>3 × 2 chips<\/option><option value="6">6 × 1 chip<\/option>/);
});

test('a chip output level (drum hit velocity) reaches every render worker',()=>{
 const calls=[];
 const e={sid_set_chip_level:(chip,permille)=>calls.push([chip,permille])};
 assert.equal(applyThreadOps(e,[OP.level,4,250]),1);
 assert.deepEqual(calls,[[4,250]]);
});
