#!/usr/bin/env node
/**
 * Drum hit timing: how long after its step each drum hit starts, in the Node render
 * (the real AudioWorklet processor and reSIDfp WASM, worklet drums; see
 * drum-sequence-node-render.mjs). Exits 1 when a hit starts outside the tolerance.
 *
 *   node scripts/drum-hit-timing.mjs [--sample-rate HZ]
 *
 * Until 2026-12-11 most hits started about 33 ms late (the SID's envelope delay); the
 * worklet now rotates each drum SID's three voices (drumVoices in src/residfp-worklet.js).
 */
import {readFileSync,existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadWorklet,pageMirrorMessages,SAMPLE_RATE} from './drum-sequence-node-render.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const BLOCK=128;
/** A hit may start up to one block early (writes apply at the block's first frame) … */
export const EARLIEST_MS=-4;
/** … and no later than this after its step. The envelope delay this guards against is 33 ms. */
export const LATEST_MS=5;
const ALL_STEPS=Array.from({length:16},(_,i)=>i+1),ODD_STEPS=ALL_STEPS.filter(step=>step%2===1);
/** Patterns checked: lane → steps (1-based). */
export const TIMING_CASES=Object.freeze([
 {id:'kick-quarters',rows:{kick:[1,5,9,13]}},
 {id:'kick-every-step',rows:{kick:ALL_STEPS}},
 {id:'snare-odd-steps',rows:{sn:ODD_STEPS}},
 {id:'closed-hat-every-step',rows:{ch:ALL_STEPS}},
 {id:'open-hat-quarters',rows:{oh:[3,7,11,15]}},
 {id:'hats-alternating',rows:{ch:[1,5,9,13],oh:[3,7,11,15]}}
]);

/**
 * Renders a drum pattern with the default kit. rows: lane id → 1-based steps.
 * Returns {pcm (Int16Array, mono), frameOfStep(n) (n counts from 0 across bars), sampleRate}.
 */
export async function renderDrumPattern({wasmBytes,rows,bpm=120,rate=4,bars=2,settleMs=1500,tailMs=700,sampleRate=SAMPLE_RATE,levels=null}){
 const row=lane=>Array.from({length:16},(_,i)=>(rows[lane]??[]).includes(i+1));
 const sequence={enabled:true,rate,sync:true,localBpm:bpm,steps:16,grid:[row('kick'),row('sn'),row('ch'),row('oh')]};
 const {node,scope,sent,post}=loadWorklet({sampleRate});
 post({type:'load',bytes:wasmBytes,model:6581});
 for(let i=0;i<400&&!node.exports;i++)await new Promise(resolve=>setTimeout(resolve,5));
 if(!node.exports)throw new Error('The SID engine did not load');
 post({type:'release-silence',enabled:true});
 const {messages,engines,trim}=pageMirrorMessages({sequence,bpm});
 for(let chip=0;chip<engines.length;chip++){
  post({type:'set-chip-model',chip,model:engines[chip].model});
  post({type:'set-pan',chip,pan:0});
  post({type:'set-chip-gain',chip,gainDb:chip>=3?trim:0}); // the Drums trim, as drum-sequence-node-render does
 }
 for(const message of messages){
  const lane=message.part==='drum-lane'?message.value.lane:null;
  post({type:'sequencer-mirror',...(lane&&levels?.[lane]!==undefined?{...message,value:{...message.value,level:levels[lane]}}:message)});
 }
 // The settle time lets each drum SID's filter priming finish (650 ms) before the first step.
 const lead=Math.round(settleMs*sampleRate/1000/BLOCK)*BLOCK,stepFrames=60/bpm/rate*sampleRate;
 const total=lead+Math.ceil(stepFrames*16*bars+tailMs*sampleRate/1000);
 const outputs=[0,1,2].map(()=>[new Float32Array(BLOCK),new Float32Array(BLOCK)]);
 const chunks=[];
 const collect=()=>{for(const message of sent.splice(0))if(message?.type==='record-chunk')chunks.push(new Int16Array(message.samples))};
 post({type:'record-start',maxSeconds:600});
 post({type:'sequencer-shadow',source:'drum',action:'run',play:true,run:1,step:0,firstAt:lead/sampleRate});
 for(let frame=0;frame<total;frame+=BLOCK){scope.currentFrame=frame;node.process([],outputs);collect()}
 post({type:'record-stop'});collect();
 const pcm=new Int16Array(chunks.reduce((sum,chunk)=>sum+chunk.length,0));
 let offset=0;for(const chunk of chunks){pcm.set(chunk,offset);offset+=chunk.length}
 return {pcm,frameOfStep:n=>Math.round(lead+n*stepFrames),sampleRate};
}

/**
 * Milliseconds from a step to the start of its hit: the end of the first 1 ms window, looked
 * for from 4 ms before the step to 60 ms after, whose peak-to-peak passes the level just
 * before the step plus a fifth of the hit's rise. null when nothing rises.
 */
export function hitOnsetMs(pcm,stepFrame,sampleRate=SAMPLE_RATE){
 const window=Math.round(sampleRate/1000),hop=Math.max(1,Math.round(window/4));
 const range=from=>{let low=Infinity,high=-Infinity;for(let i=from;i<from+window;i++){if(pcm[i]<low)low=pcm[i];if(pcm[i]>high)high=pcm[i]}return high-low};
 const from=stepFrame-4*window,to=Math.min(pcm.length-window,stepFrame+60*window);
 let before=0;for(let i=from-2*window;i<from;i+=hop)before=Math.max(before,range(i));
 let peak=0;for(let i=from;i<to;i+=hop)peak=Math.max(peak,range(i));
 if(!(peak>before))return null;
 const threshold=before+(peak-before)/5;
 for(let i=from;i<to;i+=hop)if(range(i)>threshold)return (i+window-stepFrame)*1000/sampleRate;
 return null;
}

/** Onsets (ms after the step) of every hit of a pattern, in step order across the bars. */
export async function measureHitTiming({wasmBytes,rows,bars=2,sampleRate=SAMPLE_RATE,bpm=120}){
 const {pcm,frameOfStep}=await renderDrumPattern({wasmBytes,rows,bars,sampleRate,bpm});
 const steps=[...new Set(Object.values(rows).flat())].sort((a,b)=>a-b);
 const onsets=[];
 for(let bar=0;bar<bars;bar++)for(const step of steps)onsets.push(hitOnsetMs(pcm,frameOfStep(bar*16+step-1),sampleRate));
 return onsets;
}
export const hitOnTime=onset=>onset!==null&&onset>=EARLIEST_MS&&onset<=LATEST_MS;

async function main(){
 let sampleRate=SAMPLE_RATE;
 for(let i=2;i<process.argv.length;i++){
  if(process.argv[i]==='--sample-rate'&&process.argv[i+1])sampleRate=Number(process.argv[++i]);
  else if(process.argv[i]==='--help'){console.log('Usage: node scripts/drum-hit-timing.mjs [--sample-rate HZ]');return}
 }
 if(!Number.isInteger(sampleRate)||sampleRate<8000||sampleRate>96000)throw new Error('--sample-rate must be a whole number from 8000 to 96000');
 const wasmPath=path.join(root,'dist/residfp.wasm');
 if(!existsSync(wasmPath))throw new Error('Missing '+wasmPath+' — npm run build:wasm');
 const wasmBytes=readFileSync(wasmPath);
 let failed=0;
 for(const {id,rows} of TIMING_CASES){
  const onsets=await measureHitTiming({wasmBytes,rows,sampleRate});
  const off=onsets.filter(onset=>!hitOnTime(onset));
  const heard=onsets.filter(onset=>onset!==null);
  failed+=off.length;
  console.log((off.length?'FAIL ':'PASS ')+id+': '+onsets.length+' hits, '+off.length+' outside '+EARLIEST_MS+'…'+LATEST_MS+' ms, range '+
   Math.min(...heard).toFixed(1)+'…'+Math.max(...heard).toFixed(1)+' ms'+(off.length?' ['+onsets.map(onset=>onset===null?'none':onset.toFixed(1)).join(' ')+']':''));
 }
 if(failed){console.error(failed+' drum hit(s) off time at '+sampleRate+' Hz.');process.exit(1)}
 console.log('All drum hits on time at '+sampleRate+' Hz.');
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 main().catch(error=>{console.error(error);process.exit(1)});
}
