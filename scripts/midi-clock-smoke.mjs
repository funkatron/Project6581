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
 *  6. Prefs → Tempo source switched to MIDI clock while the drums run: they move to the
 *     clock's tempo at once, the choice is saved, and the status line says following.
 *  Step A3c1, in the same runs: the header's master BPM shows the clock's tempo and is
 *  disabled while following (the slider keeps the patch's 100); LFOs and the delay read the
 *  clock's tempo; the drum status line shows it; Clock offset is saved and applied; with
 *  Follow start and stop off, MIDI stop and start leave the drums alone.
 *  Step A3c2, a fourth run ("clock port"): a second input sending clock; Auto takes the first
 *  sender and ignores the other; choosing the other input in Prefs moves to it; start from the
 *  input not chosen is ignored; with Tempo source Internal the choice is disabled.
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
// the fallback (the worklet plays the drums by default); it gets wider tolerances. They still
// tell the clock's 500 ms from the master BPM's 600 ms.
const GAP_EACH_MS={worklet:15,page:60}; // every gap between neighbouring kicks
const GAP_MEAN_MS={worklet:4,page:8};    // the mean gap at 120 BPM (500 ms)
const GAP_MEAN_AFTER_CHANGE_MS={worklet:5.5,page:10}; // at 90 BPM (666.7 ms)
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

async function scenario(browser,{label,tempoSource,workletDrums,clockPort=false}){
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
 // The header's master BPM, the tempo LFOs and the delay use, and the drum status line.
 const tempoView=()=>page.evaluate(()=>{
  const slider=document.getElementById('masterBpm'),out=document.getElementById('masterBpmValue');
  const status=document.getElementById('drumStatus'),bar=document.getElementById('ui2BpmReadout');
  return {disabled:slider.disabled,slider:Number(slider.value),shown:Number(out.dataset.bpm),
   bar:bar?Number(bar.querySelector('b')?.textContent):null,barSource:bar?.dataset.tempoSource??null,
   chip:slider.dataset.tempoSource,...globalThis.__project6581Test.masterTempo(),
   drumBpm:Number(status.dataset.bpm),drumSource:status.dataset.tempoSource};
 });
 // The ui2 top bar's BPM readout (the default shell) shows the same as the classic readout.
 const barShows=(view,source)=>view.bar===null||(view.bar===view.shown&&view.barSource===source);
 const showsClock=(view,bpm)=>view.disabled&&view.chip==='midi-clock'&&view.slider===100&&barShows(view,'midi-clock')
  &&[view.shown,view.bpm,view.fxBpm,view.drumBpm].every(value=>Math.abs(value-bpm)<=0.5)&&view.drumSource==='midi-clock';
 const showsMaster=view=>!view.disabled&&view.chip==='internal'&&view.shown===100&&view.bpm===100&&view.fxBpm===100&&barShows(view,'internal');
 const describe=view=>JSON.stringify(view);
 const tag=label+': ',gapEach=GAP_EACH_MS[workletDrums?'worklet':'page'];
 const path_=workletDrums?'worklet':'page',gapMean=GAP_MEAN_MS[path_],gapMeanSlow=GAP_MEAN_AFTER_CHANGE_MS[path_];

 if(clockPort){
  await clockPortChecks({page,hooks,lk,tag:label+': '});
  check(label+': no page errors',errors.length===0,errors.join(' | '));
  await context.close();
  return;
 }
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
  check(tag+'drums keep the master BPM (100 = 600 ms per kick)',gaps.length>=3&&Math.abs(mean(gaps)-600)<=5,
   'gaps '+gaps.join(', '));
  clock=await hooks('midiClock');
  check(tag+'diagnostics say internal, nothing following',clock.source==='internal'&&clock.following.length===0&&clock.reanchors>0,
   'source '+clock.source+', re-anchors '+clock.reanchors);
  let view=await tempoView();
  check(tag+'header master BPM 100, enabled; LFOs, delay and drum status on it',showsMaster(view)&&view.drumBpm===100&&view.drumSource==='internal',describe(view));
  // 6. Switch in Prefs while the drums run.
  const choose=value=>page.evaluate(value=>{
   const select=document.getElementById('tempoSource');
   select.value=value;select.dispatchEvent(new Event('change',{bubbles:true}));
   return {saved:localStorage.getItem('project6581.tempo-source'),state:document.getElementById('tempoSourceStatus').dataset.state};
  },value);
  const chosen=await choose('midi-clock');
  await delay(2500);
  const switched=await capture(3800);
  const switchedGaps=gapsOf(onsets(switched.samples,switched.sampleRate));
  clock=await hooks('midiClock');
  const state=await page.evaluate(()=>document.getElementById('tempoSourceStatus').dataset.state);
  check(tag+'Prefs → Tempo source → MIDI clock: saved, status following, drum grid following',
   chosen.saved==='midi-clock'&&state==='following'&&clock.source==='midi-clock'&&clock.following.includes('drum'),
   'saved '+chosen.saved+', status '+chosen.state+' → '+state+', following '+clock.following.join('+'));
  view=await tempoView();
  check(tag+'switched: header shows the clock tempo (120), disabled; slider still 100',showsClock(view,120),describe(view));
  check(tag+'running drums move to the clock tempo (500 ms per kick)',
   switchedGaps.length>=3&&switchedGaps.every(gap=>Math.abs(gap-500)<=gapEach)&&Math.abs(mean(switchedGaps)-500)<=gapMean,
   'gaps '+switchedGaps.join(', '));
  const back=await choose('internal');
  await delay(2500);
  const internalAgain=await capture(3800);
  const backGaps=gapsOf(onsets(internalAgain.samples,internalAgain.sampleRate));
  check(tag+'back to Internal: saved, drums on the master BPM again (600 ms)',
   back.saved==='internal'&&back.state==='internal'&&backGaps.length>=3&&Math.abs(mean(backGaps)-600)<=5,
   'gaps '+backGaps.join(', '));
  view=await tempoView();
  check(tag+'back to Internal: header 100 and enabled again',showsMaster(view)&&view.drumSource==='internal',describe(view));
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
  check(tag+'kicks are 500 ms apart at 120 BPM (each ± '+gapEach+', mean ± '+gapMean+')',
   gaps.length>=5&&gaps.every(gap=>Math.abs(gap-500)<=gapEach)&&Math.abs(mean(gaps)-500)<=gapMean,
   gaps.length+' gaps: '+gaps.join(', ')+'; mean '+(gaps.length?mean(gaps).toFixed(2):'–'));
  clock=await hooks('midiClock');
  check(tag+'diagnostics: source MIDI clock, running, drum grid following',
   clock.source==='midi-clock'&&clock.transport==='running'&&clock.following.includes('drum')&&clock.lostCount===0,
   'following '+clock.following.join('+')+', re-anchors '+clock.reanchors+', jitter '+clock.jitterMs?.toFixed(2)+' ms');
  let view=await tempoView();
  check(tag+'header shows the clock tempo (120), disabled; slider still 100; LFOs, delay, drum status at 120',showsClock(view,120),describe(view));

  // 3. Tempo change, measured once the one-bar tempo window has turned over (2 bars at 90 = 5.3 s).
  await lk('clock',{bpm:90});
  await delay(5500);
  const slower=await capture(4200);
  const slowGaps=gapsOf(onsets(slower.samples,slower.sampleRate));
  check(tag+'kicks follow the clock to 90 BPM (666.7 ms, mean ± '+gapMeanSlow+')',
   slowGaps.length>=4&&slowGaps.every(gap=>Math.abs(gap-666.67)<=gapEach)&&Math.abs(mean(slowGaps)-666.67)<=gapMeanSlow,
   slowGaps.length+' gaps: '+slowGaps.join(', ')+'; mean '+(slowGaps.length?mean(slowGaps).toFixed(2):'–'));
  check(tag+'drums still running after the tempo change',await hooks('drumRunning')===true);
  view=await tempoView();
  check(tag+'header, LFOs, delay and drum status follow to 90',showsClock(view,90),describe(view));

  // Clock offset: saved and applied without a reload.
  const offset=await page.evaluate(()=>{
   const input=document.getElementById('clockOffset');
   input.value='20';input.dispatchEvent(new Event('input',{bubbles:true}));
   return {saved:localStorage.getItem('project6581.midi-clock-offset-ms'),shown:document.getElementById('clockOffsetValue').dataset.ms};
  });
  clock=await hooks('midiClock');
  check(tag+'Clock offset 20 ms: saved, shown and used',offset.saved==='20'&&offset.shown==='20'&&clock.offsetMs===20,
   JSON.stringify(offset)+', follower '+clock.offsetMs);
  await page.evaluate(()=>{const input=document.getElementById('clockOffset');input.value='0';input.dispatchEvent(new Event('input',{bubbles:true}))});

  // Follow start and stop off: stop and start leave the drums alone; the tempo is still followed.
  const transport=on=>page.evaluate(on=>{
   const box=document.getElementById('clockTransport');
   box.checked=on;box.dispatchEvent(new Event('change',{bubbles:true}));
   return localStorage.getItem('project6581.midi-clock-transport');
  },on);
  const savedOff=await transport(false);
  await lk('realtime',[0xfc]);
  await delay(300);
  const runningAfterStop=await hooks('drumRunning');
  await lk('realtime',[0xfa]);
  await delay(600);
  view=await tempoView();
  check(tag+'Follow start and stop off: stop and start ignored, tempo still followed',
   savedOff==='off'&&runningAfterStop===true&&await hooks('drumRunning')===true&&showsClock(view,90),
   'saved '+savedOff+', running after stop '+runningAfterStop+', '+describe(view));
  await transport(true);

  // 4. Stop.
  const stopAt=Date.now();
  await lk('clockStop',{stop:true});
  await page.waitForFunction(()=>!globalThis.__project6581Test.drumRunning(),null,{timeout:2000}).catch(()=>{});
  check(tag+'MIDI stop stops the drums',await hooks('drumRunning')===false&&Date.now()-stopAt<=TRANSPORT_MS,(Date.now()-stopAt)+' ms');
 }
 check(tag+'no page errors',errors.length===0,errors.join(' | '));
 await context.close();
}

async function clockPortChecks({page,hooks,lk,tag}){
 const portStatus=()=>page.evaluate(()=>{
  const status=document.getElementById('clockPortStatus'),select=document.getElementById('clockPort');
  return {state:status.dataset.state,port:status.dataset.port,others:status.dataset.others,disabled:select.disabled,
   options:[...select.options].map(option=>option.textContent),saved:localStorage.getItem('project6581.midi-clock-port')};
 });
 await lk('addClockPort');
 await delay(300);
 let status=await portStatus();
 check(tag+'the new input is listed; Auto by default',status.options.includes('Clock Source')&&status.options[0]==='Auto'&&!status.disabled,
  JSON.stringify(status));
 await lk('clock',{bpm:120,port:'aux'});
 await delay(2000);
 let clock=await hooks('midiClock');
 status=await portStatus();
 check(tag+'Auto locks to the input sending clock',status.state==='auto-locked'&&status.port==='Clock Source'
  &&Math.abs(clock.bpm-120)<=0.5&&clock.port==='Clock Source',JSON.stringify(status)+', bpm '+clock.bpm?.toFixed(2)+', port '+clock.port);
 await lk('clock',{bpm:90});
 await delay(1500);
 clock=await hooks('midiClock');
 status=await portStatus();
 check(tag+'a second clock (Launchkey MIDI In, 90) is ignored and named',Math.abs(clock.bpm-120)<=0.5&&status.others==='1',
  'bpm '+clock.bpm?.toFixed(2)+', '+JSON.stringify(status));
 await page.evaluate(()=>{
  const select=document.getElementById('clockPort');
  select.value=[...select.options].find(option=>/MIDI In/.test(option.textContent)).value;
  select.dispatchEvent(new Event('change',{bubbles:true}));
 });
 await delay(3500);
 clock=await hooks('midiClock');
 status=await portStatus();
 check(tag+'choosing the Launchkey MIDI In follows it (90) and is saved',Math.abs(clock.bpm-90)<=0.5&&status.state==='port-receiving'
  &&/MIDI In/.test(status.port)&&/MIDI In/.test(JSON.parse(status.saved??'{}').name??''),'bpm '+clock.bpm?.toFixed(2)+', '+JSON.stringify(status));
 await lk('realtime',[0xfa],'aux');
 await delay(500);
 check(tag+'start from the input not chosen is ignored',await hooks('drumRunning')===false);
 await lk('realtime',[0xfa]);
 await page.waitForFunction(()=>globalThis.__project6581Test.drumRunning(),null,{timeout:2000}).catch(()=>{});
 check(tag+'start from the chosen input starts the drums',await hooks('drumRunning')===true);
 await lk('clockStop',{stop:true});
 await lk('clockStop',{port:'aux'});
 await page.evaluate(()=>{
  const select=document.getElementById('tempoSource');
  select.value='internal';select.dispatchEvent(new Event('change',{bubbles:true}));
 });
 status=await portStatus();
 check(tag+'Tempo source Internal: Clock port disabled, status off',status.disabled&&status.state==='off',JSON.stringify(status));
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
  await scenario(browser,{label:'clock port',tempoSource:'midi-clock',workletDrums:true,clockPort:true});
 }finally{
  await browser.close();
  server.close();
 }
 const failed=results.filter(result=>!result.ok);
 console.log('\n'+(results.length-failed.length)+'/'+results.length+' checks passed');
 process.exitCode=failed.length?1:0;
}
main().catch(error=>{console.error(error);process.exitCode=1});
