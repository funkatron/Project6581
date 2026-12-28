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
 *  5. D3, preset drafts: a load after a change asks nothing and keeps a draft; loading the
 *     draft brings the change back as unsaved; Save… on a draft saves it as a preset without
 *     touching the current sound; at most 20 drafts; when a draft can't be stored, the load
 *     asks first and Cancel keeps the sound; axe and keyboard checks on the library.
 *  6. D4, kit drafts: a lane edit then another kit from the readout keeps one kit draft; loading
 *     it brings the edit back with the readout at "<name> *"; Save… makes it a user kit without
 *     changing the current drums; the pattern keeps running throughout.
 *  7. D5, Groove library: Save as… keeps the pattern and kit; after a reload, loading it brings
 *     the grid back; Export writes a .6581drum.json that imports back; a pattern-and-kit-only
 *     groove file (as older versions wrote) imports; Escape returns focus to Grooves…; axe; the
 *     Kit readout and status keep their width in the Pattern row at 1024 and 1366 px.
 *  8. No page errors.
 *
 * Needs dist/residfp.wasm (npm run build:wasm, or copy the deployed one) and Chrome;
 * playwright-core and axe-core in node_modules (npm i --no-save playwright-core axe-core).
 *   node scripts/drafts-smoke.mjs [--port 8781]
 */
import {createServer} from 'node:http';
import {createReadStream,existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {chromium} from 'playwright-core';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2);
const port=Number(args[args.indexOf('--port')+1])||8781;
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.wasm':'application/wasm','.json':'application/json','.svg':'image/svg+xml'};
const PRESET_KEY='project6581.user-presets.v9';
const WITH_DRUMS_ID='drafts-with-drums';
// From Init: this load needs silence (more voices), this one doesn't (as preset-drums-smoke.mjs).
const FACTORY_SILENCING='deep-bass';
const FACTORY_QUIET='showcase-follin-ghouls';
const WORKLET_GAME_ARP_KEY='project6581.worklet-game-arp-timing';
const DRAFTS_KEY='project6581.drafts.v1';
const MAX_DRAFTS=20;
const axePath=createRequire(import.meta.url).resolve('axe-core/axe.min.js');
// window.confirm / prompt: every dialog is recorded, and accepted unless acceptDialogs is false.
// A prompt is answered with the next of promptAnswers, or its default.
const dialogs=[];
const promptAnswers=[];
let acceptDialogs=true;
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
 try{await page.waitForFunction(()=>document.getElementById('presetDialog')?.open===false,null,{timeout:25000})}
 catch(error){
  console.log('loading '+id+': the library says '+await page.locator('#presetStatus').textContent());
  throw error;
 }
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
  localStorage.setItem(key,JSON.stringify({version:9,presets:[{id,name:'Drafts with drums',settings}]}));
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


/** A sound edit (Detune) that marks the preset changed. */
async function setDetune(page,value){
 await page.evaluate(value=>{
  const detune=document.getElementById('detune');
  detune.value=String(value);
  detune.dispatchEvent(new Event('input',{bubbles:true}));
 },value);
}
const detune=page=>page.evaluate(()=>Number(document.getElementById('detune').value));
const draftRows=page=>page.locator('#presetDraftList button[data-draft-id]').count();
const storedDrafts=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)??'{"drafts":[]}').drafts,DRAFTS_KEY);
async function openLibrary(page){
 await page.locator('#presetOpen').click();
 await page.waitForFunction(()=>document.getElementById('presetDialog').open);
}
const libraryClosed=page=>page.waitForFunction(()=>!document.getElementById('presetDialog').open,null,{timeout:25000});

async function presetDrafts(page){
 await page.evaluate(key=>localStorage.removeItem(key),DRAFTS_KEY);
 await loadPreset(page,'factory','init');
 const original=await detune(page);
 const edited=original===40?41:40;
 await setDetune(page,edited);
 dialogs.length=0;
 await loadPreset(page,'factory',FACTORY_SILENCING);
 check('drafts: a load after a change asks nothing',dialogs.length===0,dialogs.join(','));
 await openLibrary(page);
 check('drafts: the change is kept as one draft',await draftRows(page)===1);

 await page.locator('#presetDraftList button[data-draft-id]').first().click();
 await libraryClosed(page);
 check('drafts: loading the draft brings the change back',await detune(page)===edited);
 check('drafts: the loaded draft is marked unsaved',(await presetName(page)).includes(UNSAVED));
 check('drafts: the loaded draft leaves the list',(await storedDrafts(page)).length===0);

 await loadPreset(page,'factory','init');
 const kept=await storedDrafts(page);
 check('drafts: loading another sound keeps the draft again',kept.length===1);

 const currentBefore=[await detune(page),await presetName(page)];
 await openLibrary(page);
 await page.locator('#presetDraftList button[data-save-draft-id]').first().click();
 await page.waitForFunction(()=>document.getElementById('presetSaveDialog').open);
 const prefilled=await page.locator('#presetSaveName').inputValue();
 check('drafts: Save… prefills the draft\'s name',prefilled===kept[0].name);
 check('drafts: Save… includes drums as the draft does',
  await page.locator('#presetSaveKit').isChecked()===kept[0].data.settings.parts.includes('kit'));
 const savedName='Draft '+Date.now();
 await page.locator('#presetSaveName').fill(savedName);
 await page.locator('#presetSaveConfirm').click();
 await page.waitForFunction(()=>!document.getElementById('presetSaveDialog').open);
 check('drafts: the draft is saved in My presets',
  await page.locator('#userPresetList button.preset-item',{hasText:savedName}).count()===1);
 check('drafts: the saved draft leaves the list',await draftRows(page)===0);
 check('drafts: saving a draft leaves the current sound as it was',
  JSON.stringify([await detune(page),await presetName(page)])===JSON.stringify(currentBefore));
 await page.locator('#presetClose').click();

 for(let i=0;i<=MAX_DRAFTS;i++){
  await setDetune(page,10+i);
  await loadPreset(page,'factory',i%2?'init':FACTORY_SILENCING);
 }
 await openLibrary(page);
 check(`drafts: at most ${MAX_DRAFTS} are kept`,await draftRows(page)===MAX_DRAFTS);

 await page.addScriptTag({path:axePath});
 const audit=await page.evaluate(async()=>(await globalThis.axe.run('#presetDialog')).violations
  .filter(v=>v.impact==='serious'||v.impact==='critical').map(v=>v.id+' '+v.nodes.slice(0,3).map(n=>n.target.join(' ')+': '+n.failureSummary.replace(/\s+/g,' ').slice(0,160)).join(' ; ')));
 check('drafts: axe has no serious or critical issues',audit.length===0,audit.join(', '));
 await page.focus('#presetDraftsClear');
 await page.keyboard.press('Tab');
 check('drafts: Tab from Clear drafts reaches a draft row',await page.evaluate(()=>
  Boolean(document.activeElement?.dataset.draftId)));
 await page.keyboard.press('Tab');
 check('drafts: the next Tab reaches its Save… button',await page.evaluate(()=>
  Boolean(document.activeElement?.dataset.saveDraftId)));
 await page.locator('#presetClose').click();

 // Storage full: the load asks first, and Cancel keeps the changed sound.
 await page.evaluate(key=>{
  const storage=globalThis.Storage.prototype,setItem=storage.setItem;
  globalThis.__restoreSetItem=()=>{storage.setItem=setItem};
  storage.setItem=function(name,value){
   if(name===key)throw new globalThis.DOMException('full','QuotaExceededError');
   return setItem.call(this,name,value);
  };
 },DRAFTS_KEY);
 await setDetune(page,7);
 dialogs.length=0;acceptDialogs=false;
 await openLibrary(page);
 await page.locator('#factoryPresetList button[data-id="init"]').click();
 for(let tries=0;tries<50&&!dialogs.length;tries++)await page.waitForTimeout(100);
 acceptDialogs=true;
 check('drafts: when a draft can\'t be stored, the load asks first',dialogs.length===1&&dialogs[0]==='confirm');
 check('drafts: Cancel keeps the changed sound',await detune(page)===7&&(await presetName(page)).includes(UNSAVED));
 await page.evaluate(()=>globalThis.__restoreSetItem());
 await page.locator('#presetClose').click();
}

const KIT_LEVEL='#drumGrid .ss-drums-lanename .ss-fader--h input[type="range"]';
const kitDrafts=async page=>(await storedDrafts(page)).filter(draft=>draft.kind==='kit');
const laneLevel=page=>page.locator(KIT_LEVEL).first().inputValue();
const hook=(page,method)=>page.evaluate(method=>globalThis.__project6581Test[method](),method);
async function chooseKit(page,name){
 await page.locator('.ss-drums-kit').click();
 await page.getByRole('listbox',{name:'Drum kit'}).getByRole('option',{name,exact:true}).click();
}

async function kitDraftChecks(page){
 // The last section left a changed sound: loading Init keeps it as a preset draft. Start clean.
 await loadPreset(page,'factory','init');
 await page.evaluate(key=>localStorage.removeItem(key),DRAFTS_KEY);
 await page.getByRole('tab',{name:/drums/i}).click();
 await press(page,'drumSeqRun');
 await waitForSteps(page,'drumStep',3);
 await chooseKit(page,'Factory 6581');
 const level=page.locator(KIT_LEVEL).first();
 await level.focus();
 await page.keyboard.press('ArrowDown');
 await page.keyboard.press('ArrowDown');
 const edited=await laneLevel(page);
 dialogs.length=0;
 await chooseKit(page,'Electro');
 const kept=await kitDrafts(page);
 check('kit drafts: another kit after a lane edit keeps one kit draft',kept.length===1&&dialogs.length===0);
 check('kit drafts: a kit load keeps no preset draft',(await storedDrafts(page)).every(draft=>draft.kind==='kit'));

 await page.click('#drumKitsOpen');
 await page.locator('#kitDraftList button[data-draft-id]').first().click();
 check('kit drafts: loading the draft brings the lane edit back',await laneLevel(page)===edited);
 check('kit drafts: the readout shows the draft as changed',(await hook(page,'drumKitMatch'))?.edited!==false
  &&await page.evaluate(()=>document.getElementById('drumKit').value)==='__current');
 check('kit drafts: the loaded draft leaves the list',(await kitDrafts(page)).length===0);
 await page.click('#drumKitClose');

 await chooseKit(page,'Electro');
 check('kit drafts: the loaded draft is kept again when replaced',(await kitDrafts(page)).length===1);
 const before=await hook(page,'drumKitMatch');
 await page.click('#drumKitsOpen');
 const kitAudit=await page.evaluate(async()=>(await globalThis.axe.run('#drumKitDialog')).violations
  .filter(v=>v.impact==='serious'||v.impact==='critical').map(v=>v.id));
 check('kit drafts: axe has no serious or critical issues',kitAudit.length===0,kitAudit.join(', '));
 const savedName='My draft kit '+Date.now();
 promptAnswers.push(savedName);
 await page.locator('#kitDraftList button[data-save-draft-id]').first().click();
 await page.waitForFunction(()=>!document.querySelector('#kitDraftList button[data-draft-id]'));
 check('kit drafts: Save… puts the draft in My kits',(await hook(page,'userKits')).some(kit=>kit.name===savedName));
 check('kit drafts: Save… leaves the current drums as they were',JSON.stringify(await hook(page,'drumKitMatch'))===JSON.stringify(before));
 await page.click('#drumKitClose');
 const {drumStep}=await playback(page);
 await page.waitForFunction(step=>globalThis.__project6581Test.playback().drumStep!==step,drumStep,{timeout:5000});
 check('kit drafts: the pattern kept running',(await playback(page)).drumRunning);
 await press(page,'drumSeqStop');
}

// Widths on main before the Groove library (v0.123.0, rounded): the row must not squeeze them.
const KIT_READOUT_MIN_PX=102,DRUM_STATUS_MIN_PX=37;
const drumGrid=page=>page.evaluate(()=>JSON.stringify(globalThis.__project6581Test.getDrumSequence().grid));
const toggleCell=(page,step)=>page.locator(`#drumGrid [data-lane="kick"][data-step="${step}"]`).click();
const grooveRow=(page,name)=>page.locator('#userGrooveList button.preset-item',{hasText:name});
async function openGrooves(page){
 await page.click('#drumGroovesOpen');
 await page.waitForFunction(()=>document.getElementById('drumGrooveDialog').open);
}
async function rowWidths(page){
 return page.evaluate(()=>({kit:document.querySelector('.ss-drums-kit').getBoundingClientRect().width,
  status:document.getElementById('drumStatus').getBoundingClientRect().width}));
}

async function grooveLibraryChecks(page){
 await page.getByRole('tab',{name:/drums/i}).click();
 await toggleCell(page,5);
 const savedGrid=await drumGrid(page);
 const name='Smoke groove '+Date.now();
 await openGrooves(page);
 promptAnswers.push(name);
 await page.click('#drumGrooveSaveAs');
 await grooveRow(page,name).waitFor();
 check('grooves: Save as… adds the groove to My grooves',await grooveRow(page,name).count()===1);
 check('grooves: Save is off until the groove changes',await page.locator('#drumGrooveSave').isDisabled()
  &&await page.locator('#drumGrooveRename').isEnabled());
 await page.keyboard.press('Escape');
 check('grooves: Escape returns focus to Grooves…',await page.evaluate(()=>document.activeElement?.id)==='drumGroovesOpen');
 await toggleCell(page,6);
 await openGrooves(page);
 check('grooves: a change turns Save on',await page.locator('#drumGrooveSave').isEnabled());
 await page.click('#drumGrooveClose');

 await page.reload({waitUntil:'domcontentloaded'});
 await ready(page);
 await page.getByRole('tab',{name:/drums/i}).click();
 await openGrooves(page);
 await grooveRow(page,name).click();
 check('grooves: after a reload, loading the groove brings its grid back',await drumGrid(page)===savedGrid);

 const [download]=await Promise.all([page.waitForEvent('download'),page.click('#drumGrooveExport')]);
 const exported=await (await download.createReadStream()).toArray().then(chunks=>Buffer.concat(chunks).toString());
 check('grooves: Export writes a .6581drum.json file',/\.6581drum\.json$/.test(download.suggestedFilename())
  &&JSON.parse(exported).format==='6581drum');
 await page.click('#drumGrooveClose');
 await toggleCell(page,7);
 await page.setInputFiles('#drumGrooveFile',{name:'export.6581drum.json',mimeType:'application/json',buffer:Buffer.from(exported)});
 await page.waitForFunction(grid=>JSON.stringify(globalThis.__project6581Test.getDrumSequence().grid)===grid,savedGrid,{timeout:5000})
  .then(()=>true,()=>false).then(ok=>check('grooves: the exported file imports back (grid as exported)',ok));

 // As older versions wrote it: the pattern and the four lanes, no SID 4–6 rows or drum LFOs.
 const oldSequence=JSON.parse(savedGrid);
 oldSequence[0][9]=!oldSequence[0][9];
 const old=await page.evaluate(async grid=>{
  const {defaultDrumKit,defaultDrumSequence}=await import('./src/drum-step-sequencer.js');
  return JSON.stringify({format:'6581drum',version:1,name:'Older groove file',
   drumSequence:{...defaultDrumSequence(),grid},drumKit:defaultDrumKit()});
 },oldSequence);
 await page.setInputFiles('#drumGrooveFile',{name:'old.6581drum.json',mimeType:'application/json',buffer:Buffer.from(old)});
 await openGrooves(page);
 check('grooves: a groove file with only a pattern and kit imports',await grooveRow(page,'Older groove file').count()===1
  &&await drumGrid(page)===JSON.stringify(oldSequence));

 await page.addScriptTag({path:axePath});
 const audit=await page.evaluate(async()=>(await globalThis.axe.run('#drumGrooveDialog')).violations
  .filter(v=>v.impact==='serious'||v.impact==='critical').map(v=>v.id));
 check('grooves: axe has no serious or critical issues',audit.length===0,audit.join(', '));
 await page.click('#drumGrooveClose');

 for(const width of [1366,1024]){
  await page.setViewportSize({width,height:1024});
  const widths=await rowWidths(page);
  check(`grooves: at ${width} px the Kit readout and status keep their width`,
   Math.round(widths.kit)>=KIT_READOUT_MIN_PX&&Math.round(widths.status)>=DRUM_STATUS_MIN_PX,JSON.stringify(widths));
 }
 await page.setViewportSize({width:1366,height:1024});
}

// ▲ ▼ for kits and grooves: step to audition while the pattern plays.
async function stepChecks(page){
 await page.getByRole('tab',{name:/drums/i}).click();
 await chooseKit(page,'Factory 6581');
 await press(page,'drumSeqRun');
 await waitForSteps(page,'drumStep',3);
 const first=(await hook(page,'drumKitMatch'))?.id;
 await drumsCarryOn(page,'kit ▼',()=>page.click('#drumKitNext'));
 const stepped=(await hook(page,'drumKitMatch'))?.id;
 check('kit ▼ loads another kit',Boolean(stepped)&&stepped!==first,first+' → '+stepped);
 await page.click('#drumKitPrev');
 check('kit ▲ goes back',(await hook(page,'drumKitMatch'))?.id===first);

 const grids=await page.evaluate(async()=>{
  const {FACTORY_GROOVES}=await import('./src/drum-grooves-factory.js');
  const stored=JSON.parse(localStorage.getItem('project6581.user-grooves.v1')||'{}');
  return [...FACTORY_GROOVES,...(stored.grooves??[])].map(groove=>JSON.stringify(groove.drumSequence.grid));
 });
 check('groove ▲ ▼ are on',grids.length>1&&await page.locator('#drumGrooveNext').isEnabled());
 await drumsCarryOn(page,'groove ▼',()=>page.click('#drumGrooveNext'));
 const next=await drumGrid(page);
 check('groove ▼ loads a factory or saved groove',grids.includes(next),String(grids.length)+' grooves');
 await page.click('#drumGrooveNext');
 await page.click('#drumGroovePrev');
 check('groove ▲ goes back',await drumGrid(page)===next);
 check('the pattern kept running',(await playback(page)).drumRunning);
 await press(page,'drumSeqStop');
 const audit=await page.evaluate(async()=>(await globalThis.axe.run({include:[['.ss-drums-step']]})).violations
  .filter(v=>v.impact==='serious'||v.impact==='critical').map(v=>v.id));
 check('steps: axe on the ▲ ▼ buttons has no serious or critical issues',audit.length===0,audit.join(', '));
}

// Groove drafts (D6): a changed pattern is kept when another groove loads.
async function grooveDraftChecks(page){
 await page.evaluate(key=>localStorage.removeItem(key),DRAFTS_KEY);
 await page.getByRole('tab',{name:/drums/i}).click();
 await press(page,'drumSeqRun');
 await waitForSteps(page,'drumStep',3);
 await openGrooves(page);
 await page.locator('#userGrooveList button.preset-item').first().click();
 await page.click('#drumGrooveClose');
 await toggleCell(page,2);
 await toggleCell(page,11);
 const edited=await drumGrid(page);
 dialogs.length=0;
 await drumsCarryOn(page,'groove load after an edit',()=>page.click('#drumGrooveNext'));
 const kept=await storedDrafts(page);
 check('groove drafts: another groove after an edit keeps one groove draft',
  kept.filter(draft=>draft.kind==='groove').length===1&&dialogs.length===0,JSON.stringify(kept.map(draft=>draft.kind)));
 check('groove drafts: the groove draft holds the kit (no kit draft)',kept.every(draft=>draft.kind==='groove'));

 await openGrooves(page);
 await page.locator('#grooveDraftList button[data-draft-id]').first().click();
 check('groove drafts: loading the draft brings the cells back',await drumGrid(page)===edited);
 check('groove drafts: the loaded draft leaves the list',(await storedDrafts(page)).length===0);
 await page.click('#drumGrooveClose');
 await page.click('#drumGrooveNext');
 check('groove drafts: the loaded draft is kept again when replaced',(await storedDrafts(page)).filter(draft=>draft.kind==='groove').length===1);

 await openGrooves(page);
 const audit=await page.evaluate(async()=>(await globalThis.axe.run('#drumGrooveDialog')).violations
  .filter(v=>v.impact==='serious'||v.impact==='critical').map(v=>v.id));
 check('groove drafts: axe has no serious or critical issues',audit.length===0,audit.join(', '));
 const current=await drumGrid(page);
 const savedName='Draft groove '+Date.now();
 promptAnswers.push(savedName);
 await page.locator('#grooveDraftList button[data-save-draft-id]').first().click();
 await page.waitForFunction(()=>!document.querySelector('#grooveDraftList button[data-draft-id]'));
 check('groove drafts: Save… puts the draft in My grooves',await grooveRow(page,savedName).count()===1);
 check('groove drafts: Save… leaves the current pattern as it was',await drumGrid(page)===current);
 await page.click('#drumGrooveClose');
 check('groove drafts: the pattern kept running',(await playback(page)).drumRunning);
 await press(page,'drumSeqStop');
}

// Factory grooves (G1): read-only, each with its kit; ▲ ▼ step through them on a first visit.
async function factoryGrooveChecks(page){
 await page.evaluate(()=>localStorage.removeItem('project6581.user-grooves.v1'));
 await page.reload({waitUntil:'domcontentloaded'});
 await ready(page);
 await page.addScriptTag({path:axePath});
 await page.getByRole('tab',{name:/drums/i}).click();
 check('factory grooves: ▲ ▼ are on with no grooves of your own',await page.locator('#drumGrooveNext').isEnabled());
 await press(page,'drumSeqRun');
 await waitForSteps(page,'drumStep',3);
 await openGrooves(page);
 const rows=await page.locator('#factoryGrooveList button.preset-item').count();
 check('factory grooves: the library lists them',rows>=8,rows+' rows');
 const want=await page.evaluate(async()=>{
  const {FACTORY_GROOVES,FACTORY_GROOVE_DEFS}=await import('./src/drum-grooves-factory.js');
  const def=FACTORY_GROOVE_DEFS.find(row=>row.kit==='electro');
  return {name:def.name,kit:def.kit,grid:JSON.stringify(FACTORY_GROOVES.find(row=>row.id===def.id).drumSequence.grid)};
 });
 await drumsCarryOn(page,'factory groove',()=>page.locator('#factoryGrooveList button.preset-item',{hasText:want.name}).first().click());
 check('factory grooves: loading one sets its pattern',await drumGrid(page)===want.grid);
 const match=await hook(page,'drumKitMatch');
 check('factory grooves: loading one sets its kit',match?.id===want.kit&&match?.edited===false,JSON.stringify(match));
 check('factory grooves: Save, Rename and Delete stay off',await page.locator('#drumGrooveSave').isDisabled()
  &&await page.locator('#drumGrooveRename').isDisabled()&&await page.locator('#drumGrooveDelete').isDisabled());
 promptAnswers.push(undefined);
 await page.click('#drumGrooveSaveAs');
 await page.locator('#userGrooveList button.preset-item').first().waitFor();
 const saved=await page.locator('#userGrooveList button.preset-item').allTextContents();
 check('factory grooves: Save as… keeps your copy under a free name',saved.length===1&&saved[0]!==want.name&&saved[0].startsWith(want.name),saved.join(','));
 const audit=await page.evaluate(async()=>(await globalThis.axe.run('#drumGrooveDialog')).violations
  .filter(v=>v.impact==='serious'||v.impact==='critical').map(v=>v.id));
 check('factory grooves: axe has no serious or critical issues',audit.length===0,audit.join(', '));
 await page.click('#drumGrooveClose');
 await press(page,'drumSeqStop');
}

async function main(){
 const server=await serve();
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH??'/usr/bin/google-chrome',
  args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
 const context=await browser.newContext({viewport:{width:1366,height:1024}});
 // The page timer first; section 2's second run turns the audio-thread clock (the default) on.
 await context.addInitScript(key=>{if(localStorage.getItem(key)===null)localStorage.setItem(key,'off')},WORKLET_GAME_ARP_KEY);
 const page=await context.newPage();
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('dialog',dialog=>{
  dialogs.push(dialog.type());
  const answer=dialog.type()==='prompt'?promptAnswers.shift()??dialog.defaultValue():undefined;
  void(acceptDialogs?dialog.accept(answer):dialog.dismiss());
 });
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

  // 2 again with Preferences → Audio-thread Game Arp clock on: the worklet plays the phrase, and a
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

  // 5. Preset drafts (D3).
  await presetDrafts(page);

  // 6. Kit drafts (D4).
  await kitDraftChecks(page);

  // 7. Groove library (D5).
  await grooveLibraryChecks(page);

  // 8. Kit and groove ▲ ▼.
  await stepChecks(page);

  // 9. Groove drafts (D6).
  await grooveDraftChecks(page);

  // 10. Factory grooves (G1).
  await factoryGrooveChecks(page);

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
