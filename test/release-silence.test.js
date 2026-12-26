import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import vm from 'node:vm';
import {mountReleaseSilencePref,RELEASE_SILENCE_KEY,releaseSilenceStatus} from '../src/studio-preferences-ui.js';

const source=readFileSync(new URL('../src/residfp-worklet.js',import.meta.url),'utf8');
const plain=value=>JSON.parse(JSON.stringify(value));

// Loads the real processor class; `scope.currentFrame` is the audio clock.
function loadProcessor(extra={}){
 let Processor=null;
 const scope={sampleRate:48000,currentFrame:0,console,...extra,
  AudioWorkletProcessor:class{constructor(){this.port={postMessage:m=>this.sent.push(m)};this.sent=[]}},
  registerProcessor:(_name,cls)=>{Processor=cls},globalThis:{}};
 vm.runInNewContext(source,scope);
 return {node:new Processor(),scope};
}
function fakeEngine(){
 const writes=[];
 return {writes,engine:{sid_write:(r,v)=>writes.push([r,v]),sid_init:()=>1,sid_reset:()=>{},memory:{}}};
}
// Release nibble 0 is 6 ms: (6 * 1.25 + 30) ms = 1,800 frames at 48 kHz.
const RELEASE0=1800;

test('the worklet writes nothing until the page enables silencing',()=>{
 const {node,scope}=loadProcessor();const {writes,engine}=fakeEngine();
 const e=node.trackReleases(engine);
 e.sid_write(0x06,0x00);e.sid_write(0x04,0x21);e.sid_write(0x04,0x20);
 writes.length=0;scope.currentFrame=10*48000;node.releaseSilencer.due(scope.currentFrame);
 assert.deepEqual(writes,[]);
});

test('clears the waveform once the release has run out, keeping test/ring/sync bits',()=>{
 const {node,scope}=loadProcessor();const {writes,engine}=fakeEngine();
 node.port.onmessage({data:{type:'release-silence',enabled:true}});
 const e=node.trackReleases(engine);
 e.sid_write(0x06,0xf0);e.sid_write(0x04,0x25);   // saw + ring + gate
 scope.currentFrame=4800;e.sid_write(0x04,0x24);  // gate off
 writes.length=0;
 node.releaseSilencer.due(4800+RELEASE0-1);assert.deepEqual(writes,[],'not before the release ends');
 node.releaseSilencer.due(4800+RELEASE0);assert.deepEqual(writes,[[0x04,0x04]]);
 node.releaseSilencer.due(10*48000);assert.equal(writes.length,1,'silenced once');
});

test('a new note before the deadline cancels it; a release-rate change extends it',()=>{
 const {node,scope}=loadProcessor();const {writes,engine}=fakeEngine();
 node.port.onmessage({data:{type:'release-silence',enabled:true}});
 const e=node.trackReleases(engine);
 e.sid_write(0x0d,0x00);e.sid_write(0x0b,0x41);e.sid_write(0x0b,0x40);   // voice 2
 scope.currentFrame=1000;e.sid_write(0x0b,0x41);                         // retrigger
 writes.length=0;node.releaseSilencer.due(48000);assert.deepEqual(writes,[]);
 scope.currentFrame=2000;e.sid_write(0x0b,0x40);
 e.sid_write(0x0d,0x09);                                                 // release 750 ms
 writes.length=0;
 node.releaseSilencer.due(2000+RELEASE0);assert.deepEqual(writes,[],'extended by the new release rate');
 const deadline=2000+Math.ceil((750*1.25+30)*48);
 node.releaseSilencer.due(deadline);assert.deepEqual(writes,[[0x0b,0x00]]);
});

// Drum clicks (2026-12-11): a noise drum's note-off only closes the gate; the worklet parks it
// (test bit, no waveform) once the release has ended, with the setting on or off.
// Release nibble 1 is 24 ms: (24 * 1.25 + 70) ms = 4,800 frames at 48 kHz on a drum SID.
test('a noise drum on SID 4–6 is parked after its release, also with silencing off',()=>{
 const {node,scope}=loadProcessor();const {writes,engine}=fakeEngine();
 const e=node.trackReleases(engine);
 const SN=4*0x20;
 e.sid_write(SN+6,0x01);e.sid_write(SN+4,0x80);e.sid_write(SN+4,0x81);
 scope.currentFrame=2400;e.sid_write(SN+4,0x80);                          // note-off: gate only
 writes.length=0;
 node.releaseSilencer.due(2400+4799);assert.deepEqual(writes,[],'not while the release runs');
 node.releaseSilencer.due(2400+4800);assert.deepEqual(writes,[[SN+4,0x08]],'parked: test bit, no waveform');
 node.releaseSilencer.due(10*48000);assert.equal(writes.length,1,'once');
 // A hit before the deadline cancels the park.
 scope.currentFrame=20000;e.sid_write(SN+4,0x80);e.sid_write(SN+4,0x81);
 scope.currentFrame=21000;e.sid_write(SN+4,0x80);
 scope.currentFrame=22000;e.sid_write(SN+4,0x80);e.sid_write(SN+4,0x81);
 writes.length=0;node.releaseSilencer.due(48000);assert.deepEqual(writes,[]);
});

test('with silencing off, a tone and a melodic noise voice are left alone',()=>{
 const {node,scope}=loadProcessor();const {writes,engine}=fakeEngine();
 const e=node.trackReleases(engine);
 const KICK=3*0x20;
 e.sid_write(KICK+6,0x01);e.sid_write(KICK+4,0x11);e.sid_write(KICK+4,0x10);   // triangle
 e.sid_write(0x06,0x01);e.sid_write(0x04,0x81);e.sid_write(0x04,0x80);         // SID 1 noise
 writes.length=0;scope.currentFrame=10*48000;node.releaseSilencer.due(scope.currentFrame);
 assert.deepEqual(writes,[]);
 node.port.onmessage({data:{type:'release-silence',enabled:true}});
 node.releaseSilencer.due(scope.currentFrame);
 assert.deepEqual(writes,[[0x04,0x00],[KICK+4,0x00]],'on: both waveforms cleared, as before');
});

// Noise mixed with another wave empties the voice's noise generator for good: only holding the
// test bit refills it. Release nibble 1 with the drum pad is 4,800 frames, as above.
const PARK_FRAMES=4800;
for(const [name,base] of [['SID 1',0],['SID 4',3*0x20]])for(const enabled of [false,true])
 test(`${name}: a voice that mixed noise with a tone is parked after its release, silencing ${enabled?'on':'off'}`,()=>{
  const {node,scope}=loadProcessor();const {writes,engine}=fakeEngine();
  node.port.onmessage({data:{type:'release-silence',enabled}});
  const e=node.trackReleases(engine);
  e.sid_write(base+6,0x01);e.sid_write(base+4,0x91);
  scope.currentFrame=2400;e.sid_write(base+4,0x90);writes.length=0;
  node.releaseSilencer.due(2400+PARK_FRAMES-1);assert.deepEqual(writes,[],'not while the release runs');
  node.releaseSilencer.due(2400+PARK_FRAMES);assert.deepEqual(writes,[[base+4,0x08]]);
  node.releaseSilencer.due(10*48000);assert.equal(writes.length,1,'once');
 });

test('a mixed voice cleared by the page (a patch load) is parked at once',()=>{
 const {node,scope}=loadProcessor();const {writes,engine}=fakeEngine();
 const e=node.trackReleases(engine);
 e.sid_write(0x04,0x91);scope.currentFrame=2400;e.sid_write(0x04,0x00);writes.length=0;
 node.releaseSilencer.due(2400);assert.deepEqual(writes,[[0x04,0x08]]);
});

test('plain noise after a mixed note: parked until the test bit was held long enough, then left alone',()=>{
 const {node,scope}=loadProcessor();const {writes,engine}=fakeEngine();
 const e=node.trackReleases(engine);
 const play=(wave,at)=>{scope.currentFrame=at;e.sid_write(0x04,wave);e.sid_write(0x04,wave|1);scope.currentFrame=at+100;e.sid_write(0x04,wave);writes.length=0};
 e.sid_write(0x06,0x01);
 play(0x90,0);
 play(0x80,1000);                                     // straight after: no time to refill
 node.releaseSilencer.due(1100+PARK_FRAMES);assert.deepEqual(writes,[[0x04,0x08]],'the plain note is parked too');
 play(0x80,1100+PARK_FRAMES+48000);                   // held for a second: refilled
 node.releaseSilencer.due(20*48000);assert.deepEqual(writes,[],'a refilled voice is an ordinary one again');
});

test('enabling later silences voices that are already droning; reset clears tracking',()=>{
 const {node,scope}=loadProcessor();const {writes,engine}=fakeEngine();
 const e=node.trackReleases(engine);
 // SID 6, voice 3: register 5*0x20 + 14 + 4.
 e.sid_write(0xb4,0x00);e.sid_write(0xb2,0x11);e.sid_write(0xb2,0x10);
 scope.currentFrame=96000;node.releaseSilencer.due(scope.currentFrame);assert.deepEqual(writes.slice(3),[]);
 node.port.onmessage({data:{type:'release-silence',enabled:true}});
 node.releaseSilencer.due(scope.currentFrame);assert.deepEqual(writes.slice(3),[[0xb2,0x00]]);
 e.sid_write(0x04,0x21);e.sid_write(0x04,0x20);e.sid_reset();writes.length=0;
 node.releaseSilencer.due(10*96000);assert.deepEqual(writes,[],'reset forgets pending releases');
});

test('process checks release deadlines before rendering each block',()=>{
 assert.match(source,/this\.releaseSilencer\?\.due\(currentFrame\);\n\s*if\(e\.sid_render\(frames\)!==frames\)return true;/);
 // Release tracking wraps the engine (inside the velocity volume scaler).
 assert.match(source,/this\.exports=this\.scaleVolume\(this\.drumVolume\(this\.drumIdleGate\(this\.drumVoices\(this\.trackReleases\((e|active)\)\)\)\)\);/);
});

test('pref is on by default, persists per device, and reports its state',()=>{
 const elements={releaseSilence:{checked:false,listeners:[],addEventListener(_t,fn){this.listeners.push(fn)}},releaseSilenceStatus:{textContent:''}};
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)},changes=[];
 const pref=mountReleaseSilencePref(id=>elements[id],{storage,onChange:v=>changes.push(v)});
 assert.equal(pref.enabled,true);assert.equal(elements.releaseSilence.checked,true);assert.equal(elements.releaseSilenceStatus.textContent,releaseSilenceStatus(true));
 elements.releaseSilence.checked=false;elements.releaseSilence.listeners.forEach(fn=>fn());
 assert.equal(pref.enabled,false);assert.deepEqual(changes,[false]);assert.equal(map.get(RELEASE_SILENCE_KEY),'off');
 assert.equal(mountReleaseSilencePref(()=>null,{storage}).enabled,false,'the off choice is remembered');
 const studio=readFileSync(new URL('../src/sid-studio.js',import.meta.url),'utf8');
 assert.match(studio,/audio\.setReleaseSilence\?\.\(releaseSilence\.enabled\);/);
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(html,/<input id="releaseSilence" type="checkbox" checked>/);
});

const wasmPath=new URL('../dist/residfp.wasm',import.meta.url);
for(const model of [6581,8580]){
 test(`real engine: the post-release drone drops when the pref is on (${model})`,async t=>{
  if(!existsSync(wasmPath)){t.skip('dist/residfp.wasm not built');return}
  const bytes=readFileSync(wasmPath);
  async function droneDb(enabled){
   const {node,scope}=loadProcessor({WebAssembly});
   node.port.onmessage({data:{type:'release-silence',enabled}});
   await node.load(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),model);
   const e=node.exports;
   const render=blocks=>{const out=[];for(let i=0;i<blocks;i++){node.releaseSilencer.due(scope.currentFrame);e.sid_render(128);scope.currentFrame+=128;
    const pcm=new Int16Array(e.memory.buffer,e.sid_pcm_ptr(),256);for(let j=0;j<256;j+=2)out.push(pcm[j])}return out};
   e.sid_write(0x18,0x0f);render(375);
   e.sid_write(0x00,0x5e);e.sid_write(0x01,0x08);e.sid_write(0x05,0x00);e.sid_write(0x06,0xf2);e.sid_write(0x04,0x21);render(100);
   e.sid_write(0x04,0x20);render(375);
   const tail=render(375);const mean=tail.reduce((a,b)=>a+b,0)/tail.length;
   const rms=Math.sqrt(tail.reduce((a,b)=>a+(b-mean)**2,0)/tail.length);
   return {db:20*Math.log10(rms/32768+1e-12),silenced:node.releaseSilencer.silenced,sent:plain(node.sent.filter(m=>m.type==='error'))};
  }
  const off=await droneDb(false),on=await droneDb(true);
  assert.deepEqual(off.sent,[]);assert.deepEqual(on.sent,[]);
  assert.equal(off.silenced,0);assert.equal(on.silenced,1);
  t.diagnostic(`drone ${off.db.toFixed(1)} dBFS off, ${on.db.toFixed(1)} dBFS on`);
  assert.ok(on.db<off.db-3,`drone ${off.db.toFixed(1)} dBFS off vs ${on.db.toFixed(1)} dBFS on`);
 });
}

test('real engine, threaded render: silencing writes reach the render workers',async t=>{
 if(!existsSync(wasmPath)){t.skip('dist/residfp.wasm not built');return}
 const mix=await import('../src/sid-thread-mix.js');
 const bytes=readFileSync(wasmPath);
 const imports={wasi_snapshot_preview1:{fd_write:()=>0,fd_close:()=>0,fd_seek:()=>0,proc_exit:()=>0},env:{}};
 const instance=async()=>{const {instance:i}=await WebAssembly.instantiate(bytes,imports);const e=i.exports;e._initialize?.();assert.equal(e.sid_init(6581,48000),1);return e};
 if(typeof (await instance()).sid_render_range!=='function'){t.skip('dist/residfp.wasm predates threaded render');return}
 const workerPort=(e,first,count)=>{const port={onmessage:null,postMessage(request){mix.applyThreadOps(e,request.ops);e.sid_render_range(first,count,128);
  const acc=mix.readBusAccumulators(e,128);const peaks=new Float32Array(new Float32Array(e.memory.buffer,e.sid_chip_peaks_ptr(),6).subarray(first,first+count));
  port.onmessage?.({data:{b:request.b,acc,peaks}})},close(){}};return port};
 async function droneDb(enabled){
  const {node,scope}=loadProcessor();
  node.port.onmessage({data:{type:'release-silence',enabled}});
  const local=await instance();const ports=[];
  for(const [first,count] of mix.DEFAULT_THREAD_RANGES)ports.push(workerPort(await instance(),first,count));
  const e=node.trackReleases(mix.createThreadedExports({local,ports,lead:8}));
  const render=blocks=>{const out=[];for(let i=0;i<blocks;i++){node.releaseSilencer.due(scope.currentFrame);e.sid_render(128);scope.currentFrame+=128;
   const pcm=new Int16Array(local.memory.buffer,local.sid_pcm_ptr(),256);for(let j=0;j<256;j+=2)out.push(pcm[j])}return out};
  e.sid_write(0x18,0x0f);render(375);
  e.sid_write(0x00,0x5e);e.sid_write(0x01,0x08);e.sid_write(0x05,0x00);e.sid_write(0x06,0xf2);e.sid_write(0x04,0x21);render(100);
  e.sid_write(0x04,0x20);render(375);
  const tail=render(375);const mean=tail.reduce((a,b)=>a+b,0)/tail.length;
  return 20*Math.log10(Math.sqrt(tail.reduce((a,b)=>a+(b-mean)**2,0)/tail.length)/32768+1e-12);
 }
 const off=await droneDb(false),on=await droneDb(true);
 t.diagnostic(`threaded drone ${off.toFixed(1)} dBFS off, ${on.toFixed(1)} dBFS on`);
 assert.ok(on<off-3,`threaded drone ${off.toFixed(1)} off vs ${on.toFixed(1)} on`);
});
