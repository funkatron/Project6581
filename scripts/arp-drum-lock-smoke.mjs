#!/usr/bin/env node
/**
 * Do the arps and the drums stay together, and is an arp alone even? The real app in headless
 * Chrome, measured in audio frames from the studio trace (agents/arp-page-timers-removal-plan.md).
 *
 *  - Game Arp (Preview) and drums at 1/16, at the internal tempo and on a MIDI clock that goes
 *    from 120 to 131 BPM, each also with the page blocked for 200 ms every 700 ms: the distance
 *    from each of the last arp notes to the nearest drum hit.
 *  - Game Arp latched, the drums started 4 s later: the same distance.
 *  - Game Arp alone, latched, also with the blocked page: steps off the beat.
 *
 * A computer that cannot render the SID in real time drops audio all the time, so the figures vary
 * from run to run: compare versions over several rounds, alternating, with --root for the other one.
 *
 * Needs dist/residfp.wasm (npm run build:wasm) and Chrome; playwright-core in node_modules
 * (npm i --no-save playwright-core).
 *   node scripts/arp-drum-lock-smoke.mjs [--port 8781] [--rounds 1] [--root OTHER_CHECKOUT]
 */
import {createServer} from 'node:http';
import {createReadStream,existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const args=process.argv.slice(2);
const option=(name,fallback)=>args.includes(name)?args[args.indexOf(name)+1]:fallback;
const here=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const root=path.resolve(option('--root',here));
const port=Number(option('--port',8781)),rounds=Number(option('--rounds',1));
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.wasm':'application/wasm','.json':'application/json','.svg':'image/svg+xml'};

// Loose on purpose: a slow computer measured 26 ms once where the clocks were right.
const MAX_DRUM_DISTANCE_MS=20;
const MAX_OFF_BEAT_MS=3;
const MEASURED_STEPS=40,MIN_STEPS=20;
const BEFORE_MS=4000,AFTER_MS=8000;

const SCENARIOS=[
 {label:'with drums',drums:'start'},
 {label:'with drums, busy page',drums:'start',busy:true},
 {label:'with drums, MIDI clock 120 to 131',drums:'start',midi:true},
 {label:'with drums, MIDI clock, busy page',drums:'start',midi:true,busy:true},
 {label:'drums 4 s later',drums:'later'},
 {label:'arp alone'},
 {label:'arp alone, busy page',busy:true}
];

function serve(){
 return new Promise(resolve=>{
  const server=createServer((req,res)=>{
   const url=(req.url??'/').split('?')[0];
   const file=path.join(root,decodeURIComponent(url==='/'?'/index.html':url));
   if(!file.startsWith(root)||!existsSync(file)){res.writeHead(404);res.end();return}
   res.writeHead(200,{'Content-Type':types[path.extname(file)]??'application/octet-stream',
    'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp'});
   createReadStream(file).pipe(res);
  });
  server.listen(port,()=>resolve(server));
 });
}
const median=values=>[...values].sort((a,b)=>a-b)[values.length>>1];

/** Plays one scenario; returns the arp's and the drums' note-on frames, in ms. */
async function play(browser,{drums,midi,busy}){
 const context=await browser.newContext({viewport:{width:1366,height:1024}});
 const page=await context.newPage();
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript({path:path.join(here,'test/fixtures/launchkey-mock.js')});
 if(midi)await page.addInitScript(()=>localStorage.setItem('project6581.tempo-source','midi-clock'));
 await page.goto(`http://127.0.0.1:${port}/index.html?testHooks=1`,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>globalThis.__project6581Test?.ready?.()&&!document.getElementById('loadingSheet')?.open,null,{timeout:120000});
 await page.click('#keyboard .key');
 await page.waitForFunction(()=>globalThis.__project6581Test.audioTiming().noteController?.active,null,{timeout:30000});
 if(midi){
  await page.evaluate(()=>{const box=document.getElementById('midiEnable');box.checked=true;box.dispatchEvent(new Event('change'))});
  await page.waitForFunction(()=>/Launchkey/.test(document.getElementById('midiPort')?.selectedOptions?.[0]?.textContent??''),null,{timeout:10000});
  await page.evaluate(()=>globalThis.__launchkey.clock({bpm:120}));
  await page.waitForFunction(()=>Number.isFinite(globalThis.__project6581Test.midiClock()?.bpm),null,{timeout:10000});
 }
 if(drums==='start')await page.evaluate(()=>{document.getElementById('seqRun').click();document.getElementById('drumSeqRun').click()});
 else{
  await page.evaluate(()=>{for(const id of ['gameArpOn','arpLatch']){const box=document.getElementById(id);if(!box.checked)box.click()}});
  await page.locator('#keyboard .key').nth(3).click();
 }
 if(busy)await page.evaluate(()=>{setInterval(()=>{const start=performance.now();while(performance.now()-start<200);},700)});
 await page.waitForTimeout(BEFORE_MS);
 if(midi)await page.evaluate(()=>globalThis.__launchkey.clock({bpm:131}));
 if(drums==='later')await page.evaluate(()=>document.getElementById('drumSeqRun').click());
 await page.waitForTimeout(AFTER_MS);
 const result=await page.evaluate(()=>{
  const hooks=globalThis.__project6581Test;
  const ons=hooks.exportStudioTrace().entries.filter(entry=>entry.type==='note-on'&&Number.isFinite(entry.frame));
  const framesOf=pattern=>ons.filter(entry=>pattern.test(entry.source)).map(entry=>entry.frame);
  const {syncs=0,shiftMaxMs=0,error=null}=hooks.audioTiming().workletGameArp??{};
  return {arp:framesOf(/^game(@|$)/),drums:framesOf(/^drum/),syncs,shiftMaxMs,error};
 });
 const sampleRate=await page.evaluate(()=>new AudioContext().sampleRate);
 await context.close();
 const inMs=frames=>[...new Set(frames)].sort((a,b)=>a-b).map(frame=>frame*1000/sampleRate);
 return {...result,arp:inMs(result.arp),drums:inMs(result.drums),errors};
}

/** The figures of one run, and whether it passes. */
function judge({drums},run){
 const notes=run.arp.slice(-MEASURED_STEPS);
 const enough=notes.length>=MIN_STEPS&&!run.error&&run.errors.length===0;
 const figures={steps:notes.length,syncs:run.syncs,error:run.error??run.errors[0]};
 if(drums){
  const distance=run.drums.length?median(notes.map(note=>Math.min(...run.drums.map(hit=>Math.abs(hit-note))))):Infinity;
  return {ok:enough&&distance<=MAX_DRUM_DISTANCE_MS,figures:{'to drums, median ms':Number(distance.toFixed(2)),...figures}};
 }
 // A rest makes a gap of several steps; it is on the beat all the same.
 const gaps=notes.slice(1).map((note,i)=>note-notes[i]),step=median(gaps);
 const offBeat=gaps.filter(gap=>Math.abs(gap-step*Math.max(1,Math.round(gap/step)))>MAX_OFF_BEAT_MS).length;
 return {ok:enough&&offBeat===0,figures:{'off the beat':offBeat+' of '+gaps.length,...figures}};
}

if(!existsSync(path.join(root,'dist/residfp.wasm')))throw new Error('Missing dist/residfp.wasm — npm run build:wasm');
const server=await serve();
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH??'/usr/bin/google-chrome',
 args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
let failed=0;
try{
 for(let round=1;round<=rounds;round++)for(const scenario of SCENARIOS){
  const {ok,figures}=judge(scenario,await play(browser,scenario));
  if(!ok)failed++;
  console.log((ok?'PASS':'FAIL')+'  '+scenario.label+'  '+JSON.stringify(figures));
 }
}finally{
 await browser.close();
 server.close();
}
console.log('\n'+(failed?failed+' failed':'All passed'));
process.exitCode=failed?1:0;
