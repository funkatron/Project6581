import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Raiden 2026-12-11: turning knob 1 (cutoff) zippered. The worklet now glides the base
// cutoff over ~15 ms per SID, so a knob or slider step becomes many small register steps.
function harness(){
 let Processor;const writes=[];
 const scope=vm.createContext({AudioWorkletProcessor:class{port={postMessage(){}}},
  sampleRate:48000,currentFrame:0,registerProcessor(_name,constructor){Processor=constructor}});
 vm.runInContext(readFileSync(new URL('../src/residfp-worklet.js',import.meta.url),'utf8'),scope);
 const processor=new Processor();
 processor.exports={sid_write:(reg,value)=>writes.push([reg,value]),sid_render:n=>n,sid_pcm_ptr:()=>0,sid_reset(){},memory:{buffer:new ArrayBuffer(4096)}};
 const config=cutoff=>{
  const engine={filter:{cutoff,resonance:0,volume:100,mode:'lowpass'},voice:{wave:'square'}};
  return {type:'modulation-config',bpm:120,engines:[engine,engine,engine,engine,engine,engine],lfos:[]};
 };
 const fc=()=>{const lo=writes.filter(([r])=>r===0x15).at(-1)?.[1]??0,hi=writes.filter(([r])=>r===0x16).at(-1)?.[1]??0;return (hi<<3)|lo};
 return {send:data=>processor.port.onmessage({data}),render:()=>processor.process([],[[new Float32Array(128)]]),config,fc};
}

test('a cutoff jump glides over ~15 ms in small per-block steps',()=>{
 const h=harness();
 h.send(h.config(1000));h.render();
 const start=h.fc();
 h.send(h.config(9000));
 const steps=[];
 for(let i=0;i<60;i++){h.render();steps.push(h.fc())}
 const target=Math.round((9000-50)/9950*2047);
 const firstStep=steps[0]-start;
 assert.ok(firstStep>0&&firstStep<(target-start)*0.3,'first block moves under 30 % of the way: '+firstStep+' of '+(target-start));
 for(let i=1;i<steps.length;i++)assert.ok(steps[i]>=steps[i-1],'never overshoots back');
 const blocks15ms=Math.round(0.015*48000/128);
 const at15=(steps[blocks15ms-1]-start)/(target-start);
 assert.ok(at15>0.55&&at15<0.75,'about 63 % after 15 ms: '+at15.toFixed(2));
 assert.equal(steps.at(-1),target,'settles on the setting');
});

test('the first configuration is written as set, with no glide from nothing',()=>{
 const h=harness();
 h.send(h.config(5000));h.render();
 assert.equal(h.fc(),Math.round((5000-50)/9950*2047));
});
