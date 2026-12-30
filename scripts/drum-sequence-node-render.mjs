#!/usr/bin/env node
/**
 * Render drum fixture grooves to WAV in Node, without a browser: the real
 * AudioWorklet processor (src/residfp-worklet.js) runs in a vm context with the
 * reSIDfp WASM, the worklet sequencer modules and the page's mirror messages.
 * Worklet drums play the fixture; the worklet's own WAV capture (the same mono
 * PCM the app's WAV recorder saves) is written out.
 *
 * Tests the worklet + engine, not the page: no main-thread drum timer and no
 * master FX (the app's WAV recording is taken before the FX too).
 *
 *   node scripts/drum-sequence-node-render.mjs --out artifacts/drum-audio --bars 2 --bpm 120
 *
 * Writes <fixture>.wav and manifest.json in the format drum-sequence-audition-analyze.mjs reads.
 */
import vm from 'node:vm';
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import sequencerApi from '../src/sequencer-worklet-modules.js';
import {createTransportState} from '../src/transport-state.js';
import {createMirrorSender} from '../src/sequencer-mirror.js';
import {createDefaultEngines} from '../src/sid-engines.js';
import {drumLaneTimbre} from '../src/drum-lane-trigger.js';
import {defaultDrumKit,validateDrumKit,validateDrumSequence} from '../src/drum-step-sequencer.js';
import {FACTORY_PRESETS} from '../src/preset-library.js';
import {kitPatch} from '../src/drum-kits.js';
import {DEFAULT_DRUMS_TRIM_DB} from '../src/fx-chains.js';
import {stepMilliseconds} from '../src/arp-composition.js';
import {encodeWav} from '../src/wav-encoder.js';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const fixtureDir=path.join(root,'test/fixtures/drum-audio');
export const SAMPLE_RATE=48000;
/** Rates the app offers (Prefs → Audio engine → Sample rate); the engine accepts 8–96 kHz. */
export const SAMPLE_RATES=Object.freeze([44100,48000,96000]);
const BLOCK=128;
/** Same length as the browser recorder: the bars plus 500 ms of tail. */
const TAIL_MS=500;
/** Audio before the first step, as the page's drum start leaves a short lead (about 10.7 ms, in whole blocks). */
export const leadFramesFor=sampleRate=>Math.max(1,Math.round(BLOCK*4*sampleRate/SAMPLE_RATE/BLOCK))*BLOCK;

/** Loads the real processor class into a vm context; `scope.currentFrame` is the audio clock. */
export function loadWorklet({source=readFileSync(path.join(root,'src/residfp-worklet.js'),'utf8'),WebAssemblyImpl=WebAssembly,sampleRate=SAMPLE_RATE}={}){
 let Processor=null;
 const sent=[];
 const scope={
  sampleRate,currentFrame:0,console,WebAssembly:WebAssemblyImpl,
  project6581Sequencer:sequencerApi,
  AudioWorkletProcessor:class{constructor(){this.port={postMessage:message=>sent.push(message)}}},
  registerProcessor:(_name,cls)=>{Processor=cls}
 };
 vm.createContext(scope);
 vm.runInContext(source,scope,{filename:'residfp-worklet.js'});
 if(!Processor)throw new Error('residfp-worklet.js registered no processor');
 const node=new Processor();
 const post=data=>node.port.onmessage({data});
 return {node,scope,sent,post};
}

/**
 * The mirror messages the page sends (syncWorkletMirror): transport, drum kit lanes, drum buses.
 * `kit`: a drum kit (src/drum-kits.js) whose lanes and SID 4–6 model and filter replace the defaults.
 * `trim` is the kit's Drums trim (the default without a kit).
 */
export function pageMirrorMessages({sequence,bpm,kit=null}){
 const seq=validateDrumSequence({enabled:true,steps:16,sync:true,localBpm:bpm,rate:4,...sequence});
 const transport=createTransportState();
 transport.set({masterBpm:bpm,drum:{rate:seq.rate,sync:seq.sync,localBpm:seq.localBpm,grid:seq.grid}});
 const engines=createDefaultEngines(6581);
 const patch=kit?kitPatch(kit):null;
 patch?.engines.forEach((sid,i)=>{
  const engine=engines[3+i];
  engine.model=sid.model;engine.filter={...sid.filter};
 });
 const sent=[];
 const sender=createMirrorSender(message=>sent.push(structuredClone(message)));
 sender.reset();
 sender.syncTransport(transport.getState());
 for(const [laneId,lane] of Object.entries(validateDrumKit(patch?.drumKit??defaultDrumKit()).lanes)){
  const factory=FACTORY_PRESETS.find(preset=>preset.id===lane.presetId);
  if(!factory)throw new Error('No factory preset '+lane.presetId+' for drum lane '+laneId);
  const {voice,filter}=drumLaneTimbre(factory.settings,lane);
  sender.syncDrumLane(laneId,{note:Math.max(0,Math.min(127,lane.midiNote+(lane.pitchOffsetSemitones??0))),level:lane.level,voice,filter});
 }
 for(let bus=0;bus<3;bus++)sender.syncDrumBus(bus,{filter:{...engines[3+bus].filter},enabled:Boolean(engines[3+bus].voice.enabled)});
 return {messages:sent,engines,state:transport.getState(),trim:patch?.trim??DEFAULT_DRUMS_TRIM_DB};
}

async function waitFor(check,label,{tries=200}={}){
 for(let i=0;i<tries;i++){
  const value=check();
  if(value)return value;
  await new Promise(resolve=>setTimeout(resolve,5));
 }
 throw new Error('Timed out waiting for '+label);
}

/**
 * Renders one fixture: loads the engine, mirrors the groove, runs worklet drums
 * for `bars` bars plus a tail, and returns {wav (ArrayBuffer), frames, errors}.
 */
export async function renderDrumFixture({wasmBytes,fixture,bpm=120,bars=2,WebAssemblyImpl,sampleRate=SAMPLE_RATE,kit=null}){
 const {node,scope,sent,post}=loadWorklet({WebAssemblyImpl,sampleRate});
 const LEAD_FRAMES=leadFramesFor(sampleRate);
 post({type:'load',bytes:wasmBytes,model:6581});
 await waitFor(()=>node.exports||sent.find(m=>m?.type==='error'),'the SID engine');
 const loadError=sent.find(m=>m?.type==='error');
 if(loadError)throw new Error('SID engine: '+loadError.message);
 const {messages,engines,trim}=pageMirrorMessages({sequence:fixture.sequence??{},bpm,kit});
 // The page's engine setup (sid-studio.js syncEngineChipModels / syncEnginePans). The page's Drums
 // trim is a gain on the Drums chain input, which this render has no Web Audio graph for: the same
 // gain on each drum chip stands in for it (the stem sum is linear).
 for(let chip=0;chip<engines.length;chip++){
  post({type:'set-chip-model',chip,model:engines[chip].model});
  post({type:'set-pan',chip,pan:Math.round(engines[chip].pan??0)});
  post({type:'set-chip-gain',chip,gainDb:chip>=3?trim:0});
 }
 for(const message of messages)post({type:'sequencer-mirror',...message});
 const rate=fixture.sequence?.rate??4;
 const totalFrames=LEAD_FRAMES+Math.ceil((stepMilliseconds(bpm,rate)*16*bars+TAIL_MS)*sampleRate/1000);
 const outputs=[[new Float32Array(BLOCK),new Float32Array(BLOCK)],[new Float32Array(BLOCK),new Float32Array(BLOCK)],[new Float32Array(BLOCK),new Float32Array(BLOCK)]];
 const chunks=[];
 const collect=()=>{for(const m of sent.splice(0))if(m?.type==='record-chunk')chunks.push(new Int16Array(m.samples))};// copy: the vm context has its own Int16Array
 post({type:'record-start',maxSeconds:600});
 // Worklet drums from step 0, first step one lead after the recording starts.
 post({type:'sequencer-shadow',source:'drum',action:'run',play:true,run:1,step:0,firstAt:LEAD_FRAMES/sampleRate});
 for(let frame=0;frame<totalFrames;frame+=BLOCK){
  scope.currentFrame=frame;
  node.process([],outputs);
  collect();
 }
 scope.currentFrame=totalFrames;
 post({type:'sequencer-shadow',source:'drum',action:'stop'});
 post({type:'record-stop'});
 collect();
 const errors=sent.filter(m=>m?.type==='error'||(m?.type==='sequencer-shadow-status'&&m.error)).map(m=>m.message??m.error);
 const frames=chunks.reduce((sum,chunk)=>sum+chunk.length,0);
 return {wav:encodeWav(chunks,sampleRate),frames,errors,sampleRate};
}

function parseArgs(argv){
 const opts={out:path.join(root,'artifacts/drum-audio'),bars:2,bpm:120,ids:null,sampleRate:SAMPLE_RATE};
 for(let i=2;i<argv.length;i++){
  const a=argv[i];
  if(a==='--out'&&argv[i+1])opts.out=path.resolve(argv[++i]);
  else if(a==='--bars'&&argv[i+1])opts.bars=Number(argv[++i]);
  else if(a==='--bpm'&&argv[i+1])opts.bpm=Number(argv[++i]);
  else if(a==='--sample-rate'&&argv[i+1])opts.sampleRate=Number(argv[++i]);
  else if(a==='--ids'&&argv[i+1])opts.ids=new Set(argv[++i].split(','));
  else if(a==='--help'){
   console.log('Usage: node scripts/drum-sequence-node-render.mjs [--out DIR] [--bars N] [--bpm N] [--sample-rate HZ] [--ids id,id]');
   process.exit(0);
  }
 }
 if(!Number.isInteger(opts.sampleRate)||opts.sampleRate<8000||opts.sampleRate>96000)throw new Error('--sample-rate must be a whole number from 8000 to 96000');
 return opts;
}

export function listFixtures(ids=null){
 return readdirSync(fixtureDir)
  .filter(name=>name.endsWith('.json'))
  .map(name=>name.replace(/\.json$/,''))
  .filter(id=>!ids||ids.has(id))
  .sort()
  .map(id=>({id,data:JSON.parse(readFileSync(path.join(fixtureDir,id+'.json'),'utf8'))}));
}

async function main(){
 const opts=parseArgs(process.argv);
 const wasmPath=path.join(root,'dist/residfp.wasm');
 if(!existsSync(wasmPath))throw new Error('Missing '+wasmPath+' — npm run build:wasm');
 const wasmBytes=readFileSync(wasmPath);
 const fixtures=listFixtures(opts.ids);
 if(!fixtures.length)throw new Error('No fixtures in '+fixtureDir);
 await mkdir(opts.out,{recursive:true});
 const manifest={generatedAt:new Date().toISOString(),format:'wav',renderer:'node-worklet',sampleRate:opts.sampleRate,bpm:opts.bpm,bars:opts.bars,fixtures:[]};
 for(const {id,data} of fixtures){
  const started=performance.now();
  const {wav,frames,errors}=await renderDrumFixture({wasmBytes,fixture:data,bpm:opts.bpm,bars:opts.bars,sampleRate:opts.sampleRate});
  if(errors.length)throw new Error(id+': '+errors.join('; '));
  const filename=id+'.wav';
  await writeFile(path.join(opts.out,filename),Buffer.from(wav));
  manifest.fixtures.push({fixtureId:id,filename,bytes:wav.byteLength,frames,bpm:opts.bpm,rate:data.sequence?.rate??4,bars:opts.bars});
  console.log('Rendered',id,'('+(frames/opts.sampleRate).toFixed(2)+' s of audio at '+opts.sampleRate+' Hz in '+Math.round(performance.now()-started)+' ms)');
 }
 await writeFile(path.join(opts.out,'manifest.json'),JSON.stringify(manifest,null,2));
 console.log('Wrote',manifest.fixtures.length,'WAV(s) to',opts.out);
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 main().catch(err=>{console.error(err);process.exit(1)});
}
