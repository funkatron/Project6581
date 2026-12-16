#!/usr/bin/env node
/**
 * Browser smoke test for patch save parts (agents/patch-save-parts-plan.md, P2): the real app
 * in headless Chrome with ?testHooks=1&ui=2.
 *
 * Five user presets are seeded, each leaving out one part (effects, kit, pattern, phrase,
 * tempo) and holding changed values for every part. For each one, after a fresh start:
 *  1. Loading it leaves the part it does not hold as it was and sets the other four.
 *  2. It is not marked as changed after the load.
 *  3. Editing the part it does not hold does not mark it as changed.
 * Then a preset holding everything sets all five.
 *
 * Needs dist/residfp.wasm and Chrome (CHROME_PATH); playwright-core in node_modules.
 *   node scripts/preset-parts-smoke.mjs [--port 8793]
 */
import {createServer} from 'node:http';
import {createReadStream,existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2);
const port=Number(args[args.indexOf('--port')+1])||8793;
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.wasm':'application/wasm','.json':'application/json','.svg':'image/svg+xml'};
const PRESET_KEY='project6581.user-presets.v8';
const LEFT_OUT=['effects','kit','pattern','phrase','tempo'];
const KICK=0,TEST_STEP=6;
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

const presetName=page=>page.locator('#presetCurrent').textContent();

async function loadPreset(page,kind,id){
 await page.locator('#presetOpen').click();
 await page.locator(`#${kind==='factory'?'factoryPresetList':'userPresetList'} button[data-id="${id}"]`).click();
 await page.waitForFunction(()=>document.getElementById('presetDialog')?.open===false,null,{timeout:25000});
}

/** What each part looks like on the page: one value per part. */
const readParts=page=>page.evaluate(({lane,step})=>({
 effects:document.getElementById('fxDelayEnabled').checked,
 kit:document.getElementById('fxDrumsDelayEnabled').checked,
 pattern:globalThis.__project6581Test.getDrumSequence().grid[lane][step],
 phrase:document.getElementById('arpPattern').value,
 tempo:Number(document.getElementById('masterBpm').value)
}),{lane:KICK,step:TEST_STEP});

/** An edit to one part, made the way the page makes it. */
const editPart=(page,part)=>page.evaluate(({part,lane,step})=>{
 const fire=(id,type,set)=>{const node=document.getElementById(id);set(node);node.dispatchEvent(new Event(type,{bubbles:true}))};
 if(part==='effects')fire('fxPhaserEnabled','change',node=>{node.checked=!node.checked});
 if(part==='kit')fire('fxDrumsPhaserEnabled','change',node=>{node.checked=!node.checked});
 if(part==='pattern')globalThis.__project6581Test.setDrumCell('kick',step+1,!globalThis.__project6581Test.getDrumSequence().grid[lane][step+1]);
 if(part==='phrase')fire('arpPattern','change',node=>{node.value=node.value==='updown'?'random':'updown'});
 if(part==='tempo')fire('masterBpm','input',node=>{node.value=String(Number(node.value)+3)});
},{part,lane:KICK,step:TEST_STEP});

/** Library open or closed: Save as with this name, with drums. Leaves the library closed. */
async function saveAs(page,name){
 if(!await page.locator('#presetDialog').evaluate(dialog=>dialog.open))await page.locator('#presetOpen').click();
 await page.locator('#presetSaveAs').click();
 await page.locator('#presetSaveName').fill(name);
 await page.locator('#presetSaveDrums').setChecked(true);
 await page.locator('#presetSaveConfirm').click();
 await page.locator('#presetClose').click();
}

/** Seeds one preset per left-out part and one holding everything, from the saved base; `start` is the page at boot. */
async function seed(page,start){
 await page.evaluate(async ({key,lane,step,leftOut,start})=>{
  const {validatePresetSettings,stripPresetParts,withPresetParts,PRESET_PARTS}=await import('./src/preset-library.js');
  // Start from a preset the app saved: it holds exactly what a load applies.
  const changed=validatePresetSettings(JSON.parse(localStorage.getItem(key)).presets[0].settings);
  changed.sound.fx.synth.delay.enabled=!start.effects;
  changed.sound.fx.drums.delay.enabled=!start.kit;
  changed.performance.drumSequence.grid[lane][step]=!start.pattern;
  changed.performance.arp.pattern=start.phrase==='down'?'up':'down';
  changed.performance.masterBpm=start.tempo===97?98:97;
  const presets=leftOut.map(part=>({id:'parts-no-'+part,name:'Parts no '+part,
   settings:stripPresetParts(withPresetParts(changed,PRESET_PARTS.filter(name=>name!==part)))}));
  presets.push({id:'parts-all',name:'Parts all',settings:changed});
  localStorage.setItem(key,JSON.stringify({version:8,presets}));
 },{key:PRESET_KEY,lane:KICK,step:TEST_STEP,leftOut:LEFT_OUT,start});
}

async function main(){
 if(!existsSync(path.join(root,'dist/residfp.wasm')))throw new Error('Missing dist/residfp.wasm — npm run build:wasm');
 const server=await serve();
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH??'/usr/bin/google-chrome',
  args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
 try{
  const {context,page,errors}=await openPage(browser);
  const url=`http://127.0.0.1:${port}/index.html?testHooks=1&ui=2`;
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await ready(page);
  const start=await readParts(page);
  await saveAs(page,'Parts base');
  await seed(page,start);
  const differs=(now,part)=>JSON.stringify(now[part])!==JSON.stringify(start[part]);
  for(const left of LEFT_OUT){
   await page.reload({waitUntil:'domcontentloaded'});
   await ready(page);
   await loadPreset(page,'user','parts-no-'+left);
   const now=await readParts(page);
   check('no '+left+': '+left+' is left as it was',!differs(now,left),JSON.stringify(now));
   const others=LEFT_OUT.filter(part=>part!==left);
   check('no '+left+': the other parts are set',others.every(part=>differs(now,part)),others.filter(part=>!differs(now,part)).join()||'all set');
   const loaded=await presetName(page);
   check('no '+left+': not marked as changed after the load',!loaded.endsWith('•'),loaded);
   await editPart(page,left);
   await page.waitForTimeout(150);
   const edited=await presetName(page);
   check('no '+left+': an edit to '+left+' does not mark it',!edited.endsWith('•'),edited);
   const held=others[0];
   await editPart(page,held);
   await page.waitForTimeout(150);
   const marked=await presetName(page);
   check('no '+left+': an edit to '+held+' marks it',marked.endsWith('•'),marked);
  }
  await page.reload({waitUntil:'domcontentloaded'});
  await ready(page);
  await loadPreset(page,'user','parts-all');
  const all=await readParts(page);
  check('all parts: every part is set',LEFT_OUT.every(part=>differs(all,part)),JSON.stringify(all));
  check('all parts: not marked as changed',!(await presetName(page)).endsWith('•'));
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
