#!/usr/bin/env node
/**
 * Synth note timing: how long after its step each arp note, or live note, starts, in the Node
 * render (the real AudioWorklet processor, note controller, generators and reSIDfp WASM; see
 * drum-sequence-node-render.mjs). Exits 1 when a note starts outside the drums' limits.
 *
 *   node scripts/synth-note-timing.mjs [--sample-rate HZ] [--model 6581|8580] [--report]
 *
<<<<<<< HEAD
 * Until 2026-12-31 most notes started about 33 ms late (the SID's envelope delay). The worklet now gets
 * an arp's voices ready before each step, and rests the others (synthVoices in src/residfp-worklet.js).
=======
 * Live notes on a rested voice start on time (synthVoices in src/residfp-worklet.js). Most arp notes
 * start about 33 ms late (the SID's envelope delay) until step S3 of
 * agents/synth-notes-on-time-plan.md is built. It is not in CI before then.
>>>>>>> origin/main
 */
import {readFileSync,existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadWorklet,SAMPLE_RATE} from './drum-sequence-node-render.mjs';
import {EARLIEST_MS,LATEST_MS,hitOnTime} from './drum-hit-timing.mjs';
import {createMirrorSender} from '../src/sequencer-mirror.js';
import {createTransportState} from '../src/transport-state.js';
import {createNoteControllerProxy} from '../src/worklet-note-controller.js';
import {GENERATORS_MESSAGE} from '../src/worklet-generators.js';
import {MELODIC_CHIP_COUNT,defaultEngineSettings,routeMask} from '../src/sid-engines.js';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const BLOCK=128;
const MODELS=Object.freeze([6581,8580]);
/** High notes, so that a 1 ms window holds two cycles and its peak-to-peak is the note's level. */
const NOTE=96,NOTE_STEP=2;
const NOTES=40;
/** Silence before the first step: the engine's start-up settles. */
const SETTLE_MS=700;
/** Where a note's start is looked for, from its step. Past the envelope delay (33 ms). */
const SEARCH_FROM_MS=-4,SEARCH_TO_MS=45;
/** A note has started when it has made this much of its rise … */
const STARTED=0.3;
/** … and a rise smaller than this part of its peak is not a new note. */
const LEAST_RISE=0.2;

/** Envelopes (seconds, sustain 0–1): the shapes of the plan's section 2. */
const SHAPES=Object.freeze({
 pluck:{attack:0.002,decay:0.25,sustain:0,release:0.1},
 bass:{attack:0.002,decay:0.1,sustain:0.5,release:0.08},
 'slow-decay':{attack:0.002,decay:0.8,sustain:0.3,release:0.1},
 'long-release':{attack:0.002,decay:0.1,sustain:0.5,release:0.8}
});
/** Step lengths by name: 125, 62.5 and 46.9 ms. */
const STEP_16TH={bpm:120,rate:4},STEP_32ND={bpm:120,rate:8},STEP_32ND_FAST={bpm:160,rate:8};
const phrase=(id,shape,duration,step=STEP_16TH,rest={})=>({id,shape,duration,...step,...rest});
/** Every melodic SID by itself: a late one would hide behind the two that are on time. */
const eachChip=options=>[0,1,2].map(chip=>({...options,id:options.id+'-sid'+(chip+1),hear:chip}));
/** Live notes with a pause between them in which the voice's release ends and its counter comes to rest. */
export const LIVE_TIMING_CASES=Object.freeze(Object.keys(SHAPES).filter(shape=>shape!=='long-release').map(shape=>
 ({id:'live-rested-'+shape,shape,arp:'live',duration:25,bpm:60,rate:1,notes:20})));
/** What is checked. See renderSynthNotes for the fields. */
export const SYNTH_TIMING_CASES=Object.freeze([
 ...Object.keys(SHAPES).flatMap(shape=>[100,75,50].map(duration=>phrase(shape+'-'+duration,shape,duration))),
 ...[100,75,50].flatMap(duration=>[phrase('bass-'+duration+'-62ms','bass',duration,STEP_32ND),phrase('bass-'+duration+'-47ms','bass',duration,STEP_32ND_FAST)]),
 phrase('rests','bass',75,STEP_16TH,{rests:[3,4,7,12]}),
 // Heard together: this shows when the first of the three voices starts, not the last.
 phrase('unison-3','bass',75,STEP_16TH,{voices:3,unison:3}),
 phrase('route-sid2','bass',75,STEP_16TH,{route:'sid2',hear:1}),
 ...eachChip(phrase('route-all','bass',75,STEP_16TH,{route:'all'})),
 ...eachChip(phrase('route-layer','bass',75,STEP_16TH,{route:'layer',voices:3,unison:3})),
 {id:'root-arp',shape:'bass',arp:'root',...STEP_16TH},
 {id:'root-arp-chord',shape:'bass',arp:'root',chord:true,...STEP_16TH},
 ...LIVE_TIMING_CASES
]);

/**
 * Renders one arp phrase through the messages the page sends.
 *   shape          a key of SHAPES
 *   duration       Game Arp step length in percent (the Root Arp's is always the whole step)
 *   bpm, rate      tempo and steps per beat
 *   rests          Game Arp steps (1-based, of 16) without a note
 *   arp            'game'; 'root' for the Root Arp alone (chord: it plays a major chord); 'live' for
 *                  notes from the page, each sent in the block of its step
 *   route          sid1, sid2, sid3, all or layer
 *   voices, unison the patch's Voices and Unison
 *   hear           the one melodic SID that is not muted (0–2); null hears all
 *   source         worklet source to play instead of src/residfp-worklet.js (to compare versions)
 * Returns {pcm (Int16Array, mono), steps (those that sound, counted from 0), frameOfStep(n), stepMs}.
 */
export async function renderSynthNotes({wasmBytes,shape,duration=100,bpm=120,rate=4,rests=[],arp='game',chord=false,route='sid1',
 voices=1,unison=1,hear=null,model=6581,notes=NOTES,sampleRate=SAMPLE_RATE,source}){
 const {node,scope,sent,post}=loadWorklet({sampleRate,source});
 post({type:'load',bytes:wasmBytes,model});
 for(let i=0;i<400&&!node.exports;i++)await new Promise(resolve=>setTimeout(resolve,5));
 if(!node.exports)throw new Error('The SID engine did not load');
 post({type:'release-silence',enabled:true});
 for(let chip=0;chip<MELODIC_CHIP_COUNT;chip++){
  post({type:'set-chip-model',chip,model});
  post({type:'set-chip-mute',chip,muted:hear!==null&&hear!==chip});
 }
 const live=arp==='live',voice={...defaultEngineSettings(model).voice,wave:'sawtooth',...SHAPES[shape]};
 const liveGetter=()=>voice;
 // Note ops travel in the page's write queue.
 const controller=createNoteControllerProxy(op=>post({type:'writes',writes:[op]}),{voiceCount:voices,unisonCount:unison,liveGetter});
 controller.syncLive();
 for(let chip=0;chip<MELODIC_CHIP_COUNT;chip++)controller.setFilter({cutoff:2047,resonance:0,routing:0,mode:'lowpass',volume:15},chip);

 const rootArp=arp==='root';
 const transport=createTransportState();
 transport.set({masterBpm:bpm,arp:{rate,pattern:'up'},notes:{held:rootArp&&!chord?[NOTE,NOTE+NOTE_STEP]:[NOTE]},
  game:{rate,sequence:{length:16,steps:Array.from({length:16},(_,i)=>({offset:i%2*NOTE_STEP,gate:!rests.includes(i+1),duration}))}}});
 const mirror=createMirrorSender(post);
 mirror.reset();mirror.syncTransport(transport.getState());

 const stepFrames=60/bpm/rate*sampleRate,lead=Math.round(SETTLE_MS*sampleRate/1000/BLOCK)*BLOCK;
 post({type:'record-start',maxSeconds:600});
 if(!live)post({type:GENERATORS_MESSAGE,action:'run',run:1,firstAt:lead/sampleRate,rootOn:rootArp,gameOn:!rootArp,seqPreview:false,previewRootMidi:NOTE,
  route,arpRoute:route,chord:{enabled:chord,shape:'major',inversion:0},voiceEnabled:[true,true,true]});
 const outputs=[0,1,2].map(()=>[new Float32Array(BLOCK),new Float32Array(BLOCK)]);
 const chunks=[],errors=[];
 const collect=()=>{for(const message of sent.splice(0)){
  if(message?.type==='record-chunk')chunks.push(new Int16Array(message.samples));
  else if(message?.type==='error'||message?.error)errors.push(message.message??message.error);
 }};
 const total=lead+Math.ceil(stepFrames*notes),frameOfStep=n=>Math.round(lead+n*stepFrames);
 let step=0,held=null;
 /** The page's note-off and note-on that fall in the block at `frame`. */
 const playLive=frame=>{
  if(held&&frameOfStep(held.step+duration/100)<frame+BLOCK){controller.noteOff(held.note,held.token);held=null}
  if(step<notes&&frameOfStep(step)<frame+BLOCK){
   const note=NOTE+step%2*NOTE_STEP;
   held={note,step,token:controller.noteOn(note,liveGetter,{chipMask:routeMask(route)})};step++;
  }
 };
 for(let frame=0;frame<total;frame+=BLOCK){
  scope.currentFrame=frame;
  if(live)playLive(frame);
  node.process([],outputs);collect();
 }
 post({type:'record-stop'});collect();
 const failure=errors[0]??node.noteController?.takeStats().lastError;
 if(failure)throw new Error('The worklet reported: '+failure);
 const pcm=new Int16Array(chunks.reduce((sum,chunk)=>sum+chunk.length,0));
 let offset=0;for(const chunk of chunks){pcm.set(chunk,offset);offset+=chunk.length}
 const steps=Array.from({length:notes},(_,n)=>n).filter(n=>arp!=='game'||!rests.includes(n%16+1));
 return {pcm,steps,frameOfStep,stepMs:stepFrames*1000/sampleRate};
}

/**
 * Milliseconds from a step to the start of its note: the end of the first 1 ms window that has made
 * 30 % of the rise from the lowest level before the note's peak to that peak. The note before may
 * still sound. null when nothing rises. stepMs keeps the next note out of a short step's search.
 */
export function noteOnsetMs(pcm,stepFrame,sampleRate=SAMPLE_RATE,stepMs=Infinity){
 const window=Math.round(sampleRate/1000),hop=Math.max(1,Math.round(window/4));
 const from=Math.max(0,stepFrame+SEARCH_FROM_MS*window);
 const to=Math.min(pcm.length-window,stepFrame+Math.round(Math.min(SEARCH_TO_MS,stepMs+SEARCH_FROM_MS-1)*window));
 const levels=[];
 for(let start=from;start<=to;start+=hop){
  let low=Infinity,high=-Infinity;
  for(let i=start;i<start+window;i++){if(pcm[i]<low)low=pcm[i];if(pcm[i]>high)high=pcm[i]}
  levels.push(high-low);
 }
 if(!levels.length)return null;
 const peak=Math.max(...levels),peakAt=levels.indexOf(peak);
 const before=levels.slice(0,peakAt+1),lowest=Math.min(...before);
 if(!(peak-lowest>peak*LEAST_RISE))return null;
 const started=lowest+(peak-lowest)*STARTED;
 const index=levels.findIndex((level,i)=>i>=before.lastIndexOf(lowest)&&level>=started);
 return (from+index*hop+window-stepFrame)*1000/sampleRate;
}

/** Onsets (ms after the step) of every note of a case, in order. Options as renderSynthNotes. */
export async function measureNoteTiming(options){
 const {pcm,steps,frameOfStep,stepMs}=await renderSynthNotes(options);
 return steps.map(n=>noteOnsetMs(pcm,frameOfStep(n),options.sampleRate??SAMPLE_RATE,stepMs));
}

const middle=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];

async function main(){
 let sampleRate=SAMPLE_RATE,model=MODELS[0],report=false;
 for(let i=2;i<process.argv.length;i++){
  if(process.argv[i]==='--sample-rate'&&process.argv[i+1])sampleRate=Number(process.argv[++i]);
  else if(process.argv[i]==='--model'&&process.argv[i+1])model=Number(process.argv[++i]);
  else if(process.argv[i]==='--report')report=true;
  else if(process.argv[i]==='--help'){console.log('Usage: node scripts/synth-note-timing.mjs [--sample-rate HZ] [--model 6581|8580] [--report]');return}
 }
 if(!Number.isInteger(sampleRate)||sampleRate<8000||sampleRate>96000)throw new Error('--sample-rate must be a whole number from 8000 to 96000');
 if(!MODELS.includes(model))throw new Error('--model must be 6581 or 8580');
 const wasmPath=path.join(root,'dist/residfp.wasm');
 if(!existsSync(wasmPath))throw new Error('Missing '+wasmPath+' — npm run build:wasm');
 const wasmBytes=readFileSync(wasmPath);
 let failed=0,total=0;
 for(const {id,...options} of SYNTH_TIMING_CASES){
  const onsets=await measureNoteTiming({wasmBytes,...options,model,sampleRate});
  const off=onsets.filter(onset=>!hitOnTime(onset)),heard=onsets.filter(onset=>onset!==null);
  failed+=off.length;total+=onsets.length;
  console.log((off.length?'FAIL ':'PASS ')+id+': '+onsets.length+' notes, '+off.length+' outside '+EARLIEST_MS+'…'+LATEST_MS+' ms, '+
   (onsets.length-heard.length)+' without a clear start'+(heard.length?', middle '+middle(heard).toFixed(1)+' ms, range '+Math.min(...heard).toFixed(1)+'…'+Math.max(...heard).toFixed(1)+' ms':''));
 }
 const where=' at '+sampleRate+' Hz on the '+model+'.';
 if(failed){console.error(failed+' of '+total+' synth notes off time'+where);if(!report)process.exit(1);return}
 console.log('All '+total+' synth notes on time'+where);
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 main().catch(error=>{console.error(error);process.exit(1)});
}
