#!/usr/bin/env node
/**
 * Browser smoke test for the drafts plan (agents/drafts-plan.md): the real app in headless
 * Chrome with ?testHooks=1&ui=2. D1, loading keeps playback running.
 *
 * Checks (each prints PASS/FAIL). While a load runs, the page samples the drum and Game Arp
 * steps every few milliseconds; "carries on" means the pattern was running at the end and no
 * step jumped back or ahead by more than two steps.
 *  1. Drums running: a stored preset with drums, a factory preset that needs silence, and a
 *     groove file each leave the drum pattern carrying on.
 *  2. Seq preview running: a factory preset, then one that needs silence, leave the phrase
 *     carrying on, with the Game Arp sequence and Game Arp switch unchanged (Q1: the playing
 *     phrase is kept).
 *     The kept phrase isn't part of the loaded preset: no unsaved marker for it, a sound edit
 *     still marks it, and Save over a user preset keeps that preset's own phrase.
 *  3. Nothing running: a preset load starts nothing, and it brings its own sequence (Deep Bass,
 *     whose phrase differs from the one kept in 2).
 *  4. Section 2 again with Prefs → Worklet Game Arp timing on (the worklet plays the phrase).
 *  5. No page errors.
 *
 * Needs dist/residfp.wasm (npm run build:wasm, or copy the deployed one) and Chrome;
 * playwright-core in node_modules (npm i --no-save playwright-core).
 *   node scripts/drafts-smoke.mjs [--port 8781]
 */
import {createServer} from 'node:http';
import {createReadStream,existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2);
const port=Number(args[args.indexOf('--port')+1])||8781;
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.wasm':'application/wasm','.json':'application/json','.svg':'image/svg+xml'};
const PRESET_KEY='project6581.user-presets.v6';
const WITH_DRUMS_ID='drafts-with-drums';
// From Init: this load needs silence (more voices), this one doesn't (as preset-drums-smoke.mjs).
const FACTORY_SILENCING='deep-bass';
const FACTORY_QUIET='showcase-follin-ghouls';
const WORKLET_GAME_ARP_KEY='project6581.worklet-game-arp-timing';
const DRUM_STEPS=16;
// A load may cost at most this many steps of jump (one sampling gap plus one restart).
const MAX_STEP_JUMP=2;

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

async function ready(page){
 await page.waitForFunction(()=>document.querySelectorAll('#keyboard .key').length>=12,null,{timeout:60000});
 await page.click('#keyboard .key');
 await page.waitForFunction(()=>globalThis.__project6581Test?.ready?.(),null,{timeout:120000});
}

const playback=page=>page.evaluate(()=>globalThis.__project6581Test.playback());
/** Clicks a control whether or not its UI v2 page is showing. */
const press=(page,id)=>page.evaluate(id=>document.getElementById(id).click(),id);

async function loadPreset(page,kind,id){
 await page.locator('#presetOpen').click();
 await page.locator(`#${kind==='factory'?'factoryPresetList':'userPresetList'} button[data-id="${id}"]`).click();
 await page.waitForFunction(()=>document.getElementById('presetDialog')?.open===false,null,{timeout:25000});
}

/** A stored user preset with drums (a changed pattern and the Electro kit), then a reload. */
async function seedWithDrumsPreset(page){
 await page.evaluate(async ({key,id})=>{
  const {defaultPresetSettings}=await import('./src/preset-library.js');
  const {factoryDrumKit,kitPatch}=await import('./src/drum-kits.js');
  const settings=defaultPresetSettings();
  const patch=kitPatch(factoryDrumKit('electro'));
  settings.performance.drumKit=patch.drumKit;
  settings.performance.drumSequence.grid[1][3]=!settings.performance.drumSequence.grid[1][3];
  settings.includesDrums=true;
  localStorage.setItem(key,JSON.stringify({version:6,presets:[{id,name:'Drafts with drums',settings}]}));
 },{key:PRESET_KEY,id:WITH_DRUMS_ID});
 await page.reload({waitUntil:'domcontentloaded'});
 await ready(page);
}

const UNSAVED='•';
const presetName=page=>page.locator('#presetCurrent').textContent();
/** The stored user preset's Game Arp settings (style, rate, sequence). */
const storedGame=(page,id)=>page.evaluate(({key,id})=>
 JSON.parse(localStorage.getItem(key)).presets.find(preset=>preset.id===id).settings.performance.game,{key:PRESET_KEY,id});

/** Samples drum and Game Arp steps every 4 ms until stopSampling(). */
async function startSampling(page){
 await page.evaluate(()=>{
  const samples=[];
  globalThis.__draftsSamples=samples;
  globalThis.__draftsTimer=setInterval(()=>samples.push(globalThis.__project6581Test.playback()),4);
 });
}
async function stopSampling(page){
 return page.evaluate(()=>{clearInterval(globalThis.__draftsTimer);return globalThis.__draftsSamples});
}

/**
 * Largest forward jump between successive distinct steps, in steps (wrapping at `wrap` when
 * given); a step back counts as a jump of `wrap` (or Infinity).
 */
function largestJump(steps,wrap=null){
 let largest=0;
 for(let i=1;i<steps.length;i++){
  const a=steps[i-1],b=steps[i];
  if(a===b)continue;
  const forward=wrap?((b-a)%wrap+wrap)%wrap:b-a;
  largest=Math.max(largest,forward<=0?(wrap??Infinity):forward);
 }
 return largest;
}

async function waitForSteps(page,field,count){
 await page.waitForFunction(({field,count})=>{
  const state=globalThis.__project6581Test.playback();
  return state[field]>=count;
 },{field,count},{timeout:20000});
}

/** Runs a load while the drums play; checks they carry on. */
async function drumsCarryOn(page,name,load){
 await startSampling(page);
 await load();
 await page.waitForTimeout(400);
 const samples=await stopSampling(page);
 const steps=samples.filter(sample=>sample.drumRunning).map(sample=>sample.drumStep%DRUM_STEPS);
 const end=samples.at(-1);
 const jump=largestJump(steps,DRUM_STEPS);
 check(name+': drums carry on',end.drumRunning&&jump<=MAX_STEP_JUMP,'largest jump '+jump+' steps, '+samples.length+' samples');
}

/** Runs a load while Seq preview plays; checks the phrase carries on unchanged. */
async function phraseCarriesOn(page,name,load){
 const before=await playback(page);
 await startSampling(page);
 await load();
 await page.waitForTimeout(400);
 const samples=await stopSampling(page);
 const end=samples.at(-1);
 const jump=largestJump(samples.map(sample=>sample.gameStep));
 check(name+': phrase carries on',end.seqPreview&&end.phrase&&end.gameOn&&jump<=MAX_STEP_JUMP,
  'largest jump '+jump+' steps');
 check(name+': same Game Arp sequence',JSON.stringify(end.sequence)===JSON.stringify(before.sequence));
}

async function grooveFile(page){
 return page.evaluate(async()=>{
  const {buildDrumGroove,serializeDrumGroove}=await import('./src/drum-groove.js');
  const {defaultDrumKit,defaultDrumSequence}=await import('./src/drum-step-sequencer.js');
  const drumSequence=defaultDrumSequence();
  drumSequence.grid[0][5]=!drumSequence.grid[0][5];
  return serializeDrumGroove(buildDrumGroove({name:'Drafts groove',drumSequence,drumKit:defaultDrumKit()}));
 });
}

async function main(){
 const server=await serve();
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH??'/usr/bin/google-chrome',
  args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
 const context=await browser.newContext({viewport:{width:1366,height:1024}});
 const page=await context.newPage();
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('dialog',dialog=>dialog.accept());
 try{
  await page.goto(`http://localhost:${port}/?testHooks=1&ui=2`,{waitUntil:'domcontentloaded'});
  await ready(page);
  await seedWithDrumsPreset(page);

  // 1. Drums running through loads.
  await press(page,'drumSeqRun');
  await waitForSteps(page,'drumStep',5);
  await drumsCarryOn(page,'preset with drums',()=>loadPreset(page,'user',WITH_DRUMS_ID));
  await drumsCarryOn(page,'factory preset that needs silence',()=>loadPreset(page,'factory',FACTORY_SILENCING));
  const groove=await grooveFile(page);
  await drumsCarryOn(page,'groove file',()=>page.setInputFiles('#drumGrooveFile',
   {name:'drafts.6581drum.json',mimeType:'application/json',buffer:Buffer.from(groove)}));
  await press(page,'drumSeqStop');
  check('drums stop when asked',!(await playback(page)).drumRunning);

  // 2. Seq preview through loads: the playing phrase is kept.
  await loadPreset(page,'factory','init');
  await press(page,'seqRun');
  await waitForSteps(page,'gameStep',3);
  await phraseCarriesOn(page,'factory preset',()=>loadPreset(page,'factory',FACTORY_QUIET));
  await phraseCarriesOn(page,'factory preset that needs silence',()=>loadPreset(page,'factory',FACTORY_SILENCING));
  // The kept phrase isn't part of the loaded preset: no unsaved marker for it, and Save keeps
  // the preset's own phrase. A sound edit still counts.
  check('kept phrase: the preset is not marked changed',!(await presetName(page)).includes(UNSAVED));
  await loadPreset(page,'user',WITH_DRUMS_ID);
  const storedBefore=await storedGame(page,WITH_DRUMS_ID);
  await page.evaluate(()=>{
   const detune=document.getElementById('detune');
   detune.value=String(Number(detune.value)===40?41:40);
   detune.dispatchEvent(new Event('input',{bubbles:true}));
  });
  check('kept phrase: a sound edit marks the preset changed',(await presetName(page)).includes(UNSAVED));
  await page.locator('#presetOpen').click();
  await page.locator('#presetSave').click();
  await page.locator('#presetClose').click();
  const storedAfter=await storedGame(page,WITH_DRUMS_ID);
  check('kept phrase: Save keeps the preset\'s own phrase',JSON.stringify(storedAfter)===JSON.stringify(storedBefore)
   &&JSON.stringify(storedAfter.sequence)!==JSON.stringify((await playback(page)).sequence));
  const keptSequence=(await playback(page)).sequence;
  await press(page,'seqStop');

  // 3. Nothing running: a load starts nothing and brings its own sequence. Deep Bass has a
  // different phrase from Init's, which section 2 kept playing through its load.
  await loadPreset(page,'factory',FACTORY_SILENCING);
  await page.waitForTimeout(300);
  const idle=await playback(page);
  check('nothing running: a load starts nothing',!idle.drumRunning&&!idle.seqPreview&&!idle.phrase);
  check('nothing running: the preset brings its own sequence',JSON.stringify(idle.sequence)!==JSON.stringify(keptSequence));

  // 2 again with Prefs → Worklet Game Arp timing on: the worklet plays the phrase, and a
  // restart passes it the step to carry on from.
  await page.evaluate(key=>localStorage.setItem(key,'on'),WORKLET_GAME_ARP_KEY);
  await page.reload({waitUntil:'domcontentloaded'});
  await ready(page);
  await press(page,'seqRun');
  await waitForSteps(page,'gameStep',3);
  const worklet=await page.evaluate(()=>globalThis.__project6581Test.playback().worklet);
  check('worklet timing: the worklet plays the phrase',worklet===true);
  await phraseCarriesOn(page,'worklet timing, factory preset',()=>loadPreset(page,'factory',FACTORY_QUIET));
  await phraseCarriesOn(page,'worklet timing, preset that needs silence',()=>loadPreset(page,'factory',FACTORY_SILENCING));
  await press(page,'seqStop');

  check('no page errors',errors.length===0,errors.join(' | '));
 }finally{
  await browser.close();
  server.close();
 }
 const failed=results.filter(result=>!result.ok).length;
 console.log(`\n${results.length-failed}/${results.length} passed`);
 process.exit(failed?1:0);
}

main().catch(error=>{console.error(error);process.exit(1)});
