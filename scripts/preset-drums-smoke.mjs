#!/usr/bin/env node
/**
 * Browser smoke test for drums in synth presets (drum kits plan, K6): the real app in
 * headless Chrome with ?testHooks=1&ui=2.
 *
 * Checks (each prints PASS/FAIL):
 *  1. At load (the startup preset Init has no drums) the kit is Factory 6581, unedited, and the
 *     drum controls are set up (local BPM inert while Sync is on).
 *  2. A drum cell set by hand survives loading factory sounds (one load that needs silence,
 *     one that doesn't, then Init), and a running drum pattern keeps running.
 *  3. A stored with-drums user preset (seeded before the page loads) loads its pattern and kit.
 *  4. After loading a stored no-drums user preset, a drum lane level edit doesn't mark it
 *     unsaved; a master BPM edit does.
 *  K7, the Save preset dialog (Save as):
 *  5. Box off: the stored preset has no drum kit; opening Save as again, the box is still off.
 *  6. Box on: the stored preset has its kit and the kit part; the box is then on.
 *  7. A duplicate name shows an error and the dialog stays open.
 *  8. Tab goes name, checkbox, Save, Cancel; Escape closes and returns focus to Save as.
 *  9. Axe on the open dialog: no serious or critical issues. At 1024 × 768 it fits the
 *     window and the checkbox row is at least 44 px high.
 *
 * Needs dist/residfp.wasm (npm run build:wasm, or copy the deployed one) and Chrome;
 * playwright-core and axe-core in node_modules (npm i --no-save playwright-core axe-core).
 *   node scripts/preset-drums-smoke.mjs [--port 8779]
 */
import {createServer} from 'node:http';
import {createReadStream,existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {chromium} from 'playwright-core';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2);
const port=Number(args[args.indexOf('--port')+1])||8779;
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.wasm':'application/wasm','.json':'application/json','.svg':'image/svg+xml'};
const PRESET_KEY='project6581.user-presets.v9';
// From Init: this load needs silence (more voices), this one doesn't.
const FACTORY_SILENCING='deep-bass';
const FACTORY_QUIET='showcase-follin-ghouls';
const KICK=0,TEST_STEP=6;
const SAVED_NAME='Smoke saved';
const axePath=createRequire(import.meta.url).resolve('axe-core/axe.min.js');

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

async function openPage(browser){
 const context=await browser.newContext({viewport:{width:1366,height:1024}});
 const page=await context.newPage();
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('dialog',dialog=>dialog.accept());
 return {context,page,errors};
}

async function ready(page){
 await page.waitForFunction(()=>document.querySelectorAll('#keyboard .key').length>=12,null,{timeout:60000});
 await page.click('#keyboard .key');
 await page.waitForFunction(()=>globalThis.__project6581Test?.ready?.(),null,{timeout:120000});
}

const hooks=(page,method,...a)=>page.evaluate(({method,a})=>globalThis.__project6581Test[method](...a),{method,a});
const kickCell=page=>page.evaluate(({lane,step})=>globalThis.__project6581Test.getDrumSequence().grid[lane][step],{lane:KICK,step:TEST_STEP});
const presetName=page=>page.locator('#presetCurrent').textContent();

async function loadPreset(page,kind,id){
 await page.locator('#presetOpen').click();
 await page.locator(`#${kind==='factory'?'factoryPresetList':'userPresetList'} button[data-id="${id}"]`).click();
 await page.waitForFunction(()=>document.getElementById('presetDialog')?.open===false,null,{timeout:25000});
}

/**
 * Seeds the user bank, then reloads. The no-drums preset starts from one saved by the app
 * (Save as), so it holds what a load applies (a load replaces the Game Arp sequence with the
 * built-in phrase, which defaultPresetSettings() doesn't have).
 */
async function seedUserPresets(page){
 await saveAs(page,SAVED_NAME,false);
 await page.locator('#presetClose').click();
 await page.evaluate(async ({key,lane,step,saved})=>{
  const {defaultPresetSettings,stripPresetParts,withPresetParts,presetPartsFor}=await import('./src/preset-library.js');
  const {factoryDrumKit,kitPatch}=await import('./src/drum-kits.js');
  const withDrums=defaultPresetSettings();
  const patch=kitPatch(factoryDrumKit('electro'));
  withDrums.performance.drumKit=patch.drumKit;
  patch.engines.forEach((engine,i)=>Object.assign(withDrums.sound.engines[3+i],engine,{filter:{...engine.filter}}));
  withDrums.sound.drumBuses=patch.engines.map(engine=>({filter:{...engine.filter}}));
  withDrums.sound.drumLfos=patch.drumLfos;
  withDrums.sound.fx.drums.trim=patch.trim; // part of the kit: at another trim it counts as edited
  withDrums.performance.drumSequence.grid[lane][step]=!withDrums.performance.drumSequence.grid[lane][step];
  delete withDrums.parts; // as saved before K6
  const base=JSON.parse(localStorage.getItem(key)).presets.find(preset=>preset.name===saved).settings;
  const noDrums=stripPresetParts(withPresetParts(base,presetPartsFor({includeDrums:false})));
  localStorage.setItem(key,JSON.stringify({version:9,presets:[
   {id:'smoke-with-drums',name:'Smoke with drums',settings:withDrums},
   {id:'smoke-no-drums',name:'Smoke no drums',settings:noDrums}
  ]}));
 },{key:PRESET_KEY,lane:KICK,step:TEST_STEP,saved:SAVED_NAME});
 await page.reload({waitUntil:'domcontentloaded'});
 await ready(page);
}

/** Library open: Save as with this name and box, Save. Leaves the library open. */
async function saveAs(page,name,includeDrums){
 if(!await page.locator('#presetDialog').evaluate(dialog=>dialog.open))await page.locator('#presetOpen').click();
 await page.locator('#presetSaveAs').click();
 await page.locator('#presetSaveName').fill(name);
 for(const id of ['#presetSaveKit','#presetSavePattern'])await page.locator(id).setChecked(includeDrums);
 await page.locator('#presetSaveConfirm').click();
}
const storedPreset=(page,name)=>page.evaluate(({key,name})=>
 JSON.parse(localStorage.getItem(key)).presets.find(preset=>preset.name===name)?.settings??null,{key:PRESET_KEY,name});
const saveDialogOpen=page=>page.locator('#presetSaveDialog').evaluate(dialog=>dialog.open);

async function saveDialogChecks(page){
 await saveAs(page,'Smoke K7 no drums',false);
 const noDrums=await storedPreset(page,'Smoke K7 no drums');
 check('save, box off: closed, stored without drum kit',!await saveDialogOpen(page)&&noDrums&&!('drumKit' in noDrums.performance)&&!noDrums.parts.includes('kit'));
 await page.locator('#presetSaveAs').click();
 check('save as again: box still off',!await page.locator('#presetSaveKit').isChecked()&&!await page.locator('#presetSavePattern').isChecked());
 await page.locator('#presetSaveCancel').click();

 await saveAs(page,'Smoke K7 with drums',true);
 const withDrums=await storedPreset(page,'Smoke K7 with drums');
 check('save, box on: stored with drum kit and includesDrums',Boolean(withDrums?.performance?.drumKit)&&withDrums.parts.includes('kit'));
 await page.locator('#presetSaveAs').click();
 check('save as again: box on',await page.locator('#presetSaveKit').isChecked()&&await page.locator('#presetSavePattern').isChecked());

 await page.locator('#presetSaveName').fill('smoke k7 WITH drums');
 await page.locator('#presetSaveConfirm').click();
 const error=(await page.locator('#presetSaveError').textContent()).trim();
 check('duplicate name: error shown, dialog stays open',error.length>0&&await saveDialogOpen(page),error);

 await page.locator('#presetSaveName').focus();
 const order=[];
 for(let i=0;i<9;i++){await page.keyboard.press('Tab');order.push(await page.evaluate(()=>document.activeElement?.id))}
 check('tab order: quick picks, the five parts, Save, Cancel',order.join()==='presetSaveAll,presetSaveSoundOnly,presetSaveEffects,presetSaveKit,presetSavePattern,presetSavePhrase,presetSaveTempo,presetSaveConfirm,presetSaveCancel',order.join());
 const ticked=()=>page.evaluate(()=>[...document.querySelectorAll('#presetSaveParts input[data-part]')].filter(box=>box.checked).map(box=>box.dataset.part).join());
 await page.locator('#presetSaveSoundOnly').click();
 const none=await ticked();
 await page.locator('#presetSaveAll').click();
 check('quick picks: Sound only clears the five, All ticks them',none===''&&await ticked()==='effects,kit,pattern,phrase,tempo',none+' / '+await ticked());
 await page.locator('#presetSavePhrase').focus();
 await page.keyboard.press('Space');
 check('keyboard: Space unticks a part',!await page.locator('#presetSavePhrase').isChecked());

 await page.addScriptTag({path:axePath});
 const axe=await page.evaluate(async()=>{
  const result=await globalThis.axe.run('#presetSaveDialog',{resultTypes:['violations']});
  return result.violations.filter(v=>v.impact==='serious'||v.impact==='critical').map(v=>v.id);
 });
 check('axe: no serious or critical issues',axe.length===0,axe.join());

 await page.setViewportSize({width:1024,height:768});
 const fit=await page.evaluate(()=>{
  const box=document.getElementById('presetSaveDialog').getBoundingClientRect();
  const row=document.getElementById('presetSaveKit').closest('label').getBoundingClientRect();
  return {inside:box.left>=0&&box.top>=0&&box.right<=window.innerWidth&&box.bottom<=window.innerHeight,row:row.height};
 });
 check('1024 x 768: dialog fits, part button >= 44 px',fit.inside&&fit.row>=44,JSON.stringify(fit));
 await page.setViewportSize({width:1366,height:1024});

 await page.keyboard.press('Escape');
 const focus=await page.evaluate(()=>document.activeElement?.id);
 check('Escape: closed, focus on Save as',!await saveDialogOpen(page)&&focus==='presetSaveAs',focus);
 check('library still open under it',await page.locator('#presetDialog').evaluate(dialog=>dialog.open));
 await page.locator('#presetClose').click();
}

async function main(){
 if(!existsSync(path.join(root,'dist/residfp.wasm')))throw new Error('Missing dist/residfp.wasm — npm run build:wasm');
 const server=await serve();
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH??'/usr/bin/google-chrome',
  args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
 try{
  const {context,page,errors}=await openPage(browser);
  await page.goto(`http://127.0.0.1:${port}/index.html?testHooks=1&ui=2`,{waitUntil:'domcontentloaded'});
  await ready(page);

  const bootKit=await hooks(page,'drumKitMatch');
  check('boot: kit is Factory 6581, unedited',bootKit?.id==='factory-6581'&&bootKit.edited===false,JSON.stringify(bootKit));
  // Sync is on by default, so the DRUMS page hides the drum local BPM.
  check('boot: drum local BPM hidden while Sync is on',await page.evaluate(()=>
   document.getElementById('drumSync').checked&&document.getElementById('drumBpm').closest('.ss-drums-tempo__bpm')?.hidden===true));

  const before=await kickCell(page);
  await hooks(page,'setDrumCell','kick',TEST_STEP,!before);
  await hooks(page,'drumPreview',true);
  for(const id of [FACTORY_SILENCING,FACTORY_QUIET,'init']){
   await loadPreset(page,'factory',id);
   check('factory '+id+': drum cell kept',await kickCell(page)===!before);
   check('factory '+id+': drum pattern still running',await hooks(page,'drumRunning')===true);
  }
  await hooks(page,'drumPreview',false);

  await seedUserPresets(page);
  const seededBefore=await kickCell(page);
  await loadPreset(page,'user','smoke-with-drums');
  const withKit=await hooks(page,'drumKitMatch');
  check('with-drums preset: its kit loads',withKit?.id==='electro'&&withKit.edited===false,JSON.stringify(withKit));
  check('with-drums preset: its pattern loads',await kickCell(page)===!seededBefore);

  await loadPreset(page,'user','smoke-no-drums');
  check('no-drums preset: kit left as it was',(await hooks(page,'drumKitMatch'))?.id==='electro');
  await page.getByRole('tab',{name:/drums/i}).click();
  const level=page.locator('#drumGrid .ss-drums-lanename .ss-fader--h input[type="range"]').first();
  await level.focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  const afterLevel=await presetName(page);
  check('no-drums preset: lane level edit is not an unsaved change',!afterLevel.endsWith('•'),afterLevel);
  await page.evaluate(()=>{
   const bpm=document.getElementById('masterBpm');
   bpm.value=String(Number(bpm.value)===120?121:120);
   bpm.dispatchEvent(new Event('input',{bubbles:true}));
  });
  const afterBpm=await presetName(page);
  check('no-drums preset: master BPM edit is an unsaved change',afterBpm.endsWith('•'),afterBpm);

  await saveDialogChecks(page);

  check('no page errors',errors.length===0,errors.join('; '));
  await context.close();
 }finally{
  await browser.close();
  server.close();
 }
 const failed=results.filter(result=>!result.ok);
 console.log('\n'+(results.length-failed.length)+'/'+results.length+' checks passed');
 if(failed.length)process.exitCode=1;
}

await main();
