#!/usr/bin/env node
/**
 * Browser smoke test for MIDI clock as the tempo source (audio output plan, step A3b):
 * the real app, real reSIDfp WASM and real audio worklet in headless Chrome, with the
 * mock Launchkey (test/fixtures/launchkey-mock.js) sending MIDI clock on its MIDI In.
 *
 * Runs three times: tempo source MIDI clock with the worklet playing the drums (the
 * default), MIDI clock with the page timer playing them, and tempo source internal.
 * Kick on steps 1, 5, 9 and 13, so a kick lands on every quarter note.
 *
 * Checks (each prints PASS/FAIL with its numbers):
 *  1. A clock with no start: the tempo is measured, drums stay stopped.
 *  2. Start: drums run; recorded kicks are one quarter note of the CLOCK apart
 *     (120 BPM = 500 ms), not of the master BPM (set to 100 = 600 ms).
 *  3. Clock to 90 BPM: kicks move to 666.7 ms apart.
 *  4. Stop: drums stop.
 *  5. Tempo source internal: same clock and start, nothing follows it.
 *
 * Needs dist/residfp.wasm (npm run build:wasm, or copy the deployed one) and Chrome;
 * playwright-core in node_modules (npm i --no-save playwright-core).
 *   node scripts/midi-clock-smoke.mjs [--port 8778]
 */
import {createServer} from 'node:http';
import {createReadStream,existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {decodeWavMonoPcm} from '../src/drum-audio-analysis.js';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2);
const port=Number(args[args.indexOf('--port')+1])||8778;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.wasm':'application/wasm','.json':'application/json','.svg':'image/svg+xml'};

// Tolerances (milliseconds).
// The gaps are measured in the recording (the audio clock) while the MIDI clock runs on the
// page clock. In headless Chrome the two differ by about 0.25 % (the internal-tempo run
// shows the same: 601.5 ms for 600), so the mean tolerance is 0.8 %, not a fraction of a ms.
// With the page timer playing the drums, a step waits for the page whenever it is busy (here:
// the recorder, the mock's clock timers), so single kicks land tens of ms late. That path is
// the fallback (the worklet plays the drums by default); there the middle gap is checked
// instead of the mean, and single gaps get a wide tolerance.
const GAP_EACH_MS={worklet:15,page:60}; // every gap between neighbouring kicks
const GAP_MEAN_MS=4;    // the mean gap at 120 BPM (500 ms)
const GAP_MEAN_AFTER_CHANGE_MS=5.5; // at 90 BPM (666.7 ms)
const TRANSPORT_MS=250; // start/stop seen by the app (includes Playwright round trips)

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

const results=[];
function check(name,ok,detail){
 results.push({name,ok});
 console.log((ok?'PASS':'FAIL')+'  '+name+(detail?'  ('+detail+')':''));
}

/** Kick onsets in ms: the level (peak per millisecond) crossing 10 % of the loudest, at most one per 300 ms. */
function onsets(samples,sampleRate){
 const bin=Math.round(sampleRate/1000),levels=[];
 for(let i=0;i+bin<=samples.length;i+=bin){
  let peak=0;
  for(let j=i;j<i+bin;j++)peak=Math.max(peak,Math.abs(samples[j]));
  levels.push(peak);
 }
 const threshold=0.1*levels.reduce((a,b)=>Math.max(a,b),0);
 const out=[];
 if(!(threshold>0))return out;
 for(let ms=1;ms<levels.length;ms++){
  if(levels[ms]>=threshold&&levels[ms-1]<threshold&&(out.length===0||ms-out.at(-1)>=300))out.push(ms);
 }
 return out;
}
// Gaps between kicks, without the first (a recording can begin inside a kick).
const gapsOf=times=>times.slice(1).map((at,i)=>at-times[i]).slice(1);
const mean=values=>values.reduce((a,b)=>a+b,0)/values.length;
const median=values=>{const sorted=[...values].sort((a,b)=>a-b),mid=sorted.length>>1;return sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2};

async function scenario(browser,{label,tempoSource,workletDrums}){
 const context=await browser.newContext({viewport:{width:1366,height:1024}});
 const page=await context.newPage();
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript({path:path.join(root,'test/fixtures/launchkey-mock.js')});
 await page.addInitScript(({tempoSource,workletDrums})=>{
  localStorage.setItem('project6581.tempo-source',tempoSource);
  localStorage.setItem('project6581.worklet-drum-timing',workletDrums?'on':'off');
 },{tempoSource,workletDrums});
 await page.goto(`http://127.0.0.1:${port}/index.html?testHooks=1`,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.querySelectorAll('#keyboard .key').length>=12,null,{timeout:60000});
 await page.click('#keyboard .key');
 await page.waitForFunction(()=>globalThis.__project6581Test?.ready?.(),null,{timeout:120000});
 const hooks=(method,...a)=>page.evaluate(({method,a})=>globalThis.__project6581Test[method](...a),{method,a});
 const lk=(method,...a)=>page.evaluate(({method,a})=>globalThis.__launchkey[method](...a),{method,a});
 await hooks('panic');
 await page.evaluate(()=>{const box=document.getElementById('midiEnable');box.checked=true;box.dispatchEvent(new Event('change'))});
 await page.waitForFunction(()=>/Launchkey/.test(document.getElementById('midiPort')?.selectedOptions?.[0]?.textContent??''),null,{timeout:10000});
 // Kick on every quarter note only; master BPM 100, so following it would show as 600 ms gaps.
 await page.evaluate(()=>{
  const api=globalThis.__project6581Test;
  const sequence=api.getDrumSequence();
  sequence.grid=sequence.grid.map((row,lane)=>row.map((_,step)=>lane===0&&step%4===0));
  api.loadDrumSequence(sequence);
  api.setMasterBpm(100);
 });
 const capture=async(ms,script)=>{
  const recording=page.evaluate(ms=>globalThis.__project6581Test.capturePcmWav(ms).then(r=>Array.from(r.bytes)),ms);
  await delay(60);
  await script?.();
  return decodeWavMonoPcm(Buffer.from(await recording));
 };
 const tag=label+': ',gapEach=GAP_EACH_MS[workletDrums?'worklet':'page'];
 const centre=workletDrums?mean:median,centreName=workletDrums?'mean':'middle';

 // 1. Clock without start.
 await lk('clock',{bpm:120});
 await delay(2000);
 let clock=await hooks('midiClock');
 check(tag+'clock is read: 120 BPM measured',Math.abs(clock.bpm-120)<=0.5&&clock.tempoOnly===true&&clock.rejected===0,
  'bpm '+clock.bpm?.toFixed(3)+', jitter '+clock.jitterMs?.toFixed(2)+' ms, source '+clock.source);
 check(tag+'a clock without start does not start the drums',await hooks('drumRunning')===false);

 if(tempoSource==='internal'){
  // 5. Nothing follows the clock.
  await lk('realtime',[0xfa]);
  await delay(400);
  check(tag+'MIDI start is ignored',await hooks('drumRunning')===false);
  await hooks('drumPreview',true);
  await delay(2500);
  const audio=await capture(3800);
  const gaps=gapsOf(onsets(audio.samples,audio.sampleRate));
  check(tag+'drums keep the master BPM (100 = 600 ms per kick)',gaps.length>=3&&Math.abs(mean(gaps)-600)<=GAP_MEAN_MS+1,
   'gaps '+gaps.join(', '));
  clock=await hooks('midiClock');
  check(tag+'diagnostics say internal, nothing following',clock.source==='internal'&&clock.following.length===0&&clock.reanchors>0,
   'source '+clock.source+', re-anchors '+clock.reanchors);
  await hooks('drumPreview',false);
  await lk('clockStop');
 }else{
  // 2. Start (clock keeps running): drums run on the clock's tempo.
  const before=Date.now();
  await lk('realtime',[0xfa]);
  await page.waitForFunction(()=>globalThis.__project6581Test.drumRunning(),null,{timeout:2000});
  check(tag+'MIDI start starts the drums',Date.now()-before<=TRANSPORT_MS,(Date.now()-before)+' ms');
  // The first kicks after any start are uneven in a recording (on main too); measure after them.
  await delay(2500);
  const steady=await capture(4300);
  const kicks=onsets(steady.samples,steady.sampleRate),gaps=gapsOf(kicks);
  check(tag+'kicks are 500 ms apart at 120 BPM (each ± '+gapEach+', '+centreName+' ± '+GAP_MEAN_MS+')',
   gaps.length>=5&&gaps.every(gap=>Math.abs(gap-500)<=gapEach)&&Math.abs(centre(gaps)-500)<=GAP_MEAN_MS,
   gaps.length+' gaps: '+gaps.join(', ')+'; '+centreName+' '+(gaps.length?centre(gaps).toFixed(2):'–'));
  clock=await hooks('midiClock');
  check(tag+'diagnostics: source MIDI clock, running, drum grid following',
   clock.source==='midi-clock'&&clock.transport==='running'&&clock.following.includes('drum')&&clock.lostCount===0,
   'following '+clock.following.join('+')+', re-anchors '+clock.reanchors+', jitter '+clock.jitterMs?.toFixed(2)+' ms');

  // 3. Tempo change, measured once the one-bar tempo window has turned over (2 bars at 90 = 5.3 s).
  await lk('clock',{bpm:90});
  await delay(5500);
  const slower=await capture(4200);
  const slowGaps=gapsOf(onsets(slower.samples,slower.sampleRate));
  check(tag+'kicks follow the clock to 90 BPM (666.7 ms, '+centreName+' ± '+GAP_MEAN_AFTER_CHANGE_MS+')',
   slowGaps.length>=4&&slowGaps.every(gap=>Math.abs(gap-666.67)<=gapEach)&&Math.abs(centre(slowGaps)-666.67)<=GAP_MEAN_AFTER_CHANGE_MS,
   slowGaps.length+' gaps: '+slowGaps.join(', ')+'; '+centreName+' '+(slowGaps.length?centre(slowGaps).toFixed(2):'–'));
  check(tag+'drums still running after the tempo change',await hooks('drumRunning')===true);

  // 4. Stop.
  const stopAt=Date.now();
  await lk('clockStop',{stop:true});
  await page.waitForFunction(()=>!globalThis.__project6581Test.drumRunning(),null,{timeout:2000}).catch(()=>{});
  check(tag+'MIDI stop stops the drums',await hooks('drumRunning')===false&&Date.now()-stopAt<=TRANSPORT_MS,(Date.now()-stopAt)+' ms');
 }
 check(tag+'no page errors',errors.length===0,errors.join(' | '));
 await context.close();
}

async function main(){
 if(!existsSync(path.join(root,'dist/residfp.wasm')))throw new Error('Missing dist/residfp.wasm — npm run build:wasm');
 const server=await serve();
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH??'/usr/bin/google-chrome',
  args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
 try{
  await scenario(browser,{label:'worklet drums',tempoSource:'midi-clock',workletDrums:true});
  await scenario(browser,{label:'page-timer drums',tempoSource:'midi-clock',workletDrums:false});
  await scenario(browser,{label:'internal',tempoSource:'internal',workletDrums:true});
 }finally{
  await browser.close();
  server.close();
 }
 const failed=results.filter(result=>!result.ok);
 console.log('\n'+(results.length-failed.length)+'/'+results.length+' checks passed');
 process.exitCode=failed.length?1:0;
}
main().catch(error=>{console.error(error);process.exitCode=1});
