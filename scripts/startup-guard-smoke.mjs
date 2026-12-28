#!/usr/bin/env node
/**
 * Browser smoke for the startup safety net (agents/startup-errors-plan.md, S2): the real app in
 * headless Chrome with ?testHooks=1&failStartupPart=<part>, once per optional part.
 *
 * Checks (each prints PASS/FAIL):
 *  1. With nothing broken: no part failed, the Prefs button is not lit, no page errors.
 *  2. For each optional part broken on purpose: the engine still gets ready, a drum audition
 *     still plays, only that part is listed as failed, the status line in Prefs names it and
 *     the Prefs button is lit (except with the UI v2 shell broken, since the shell lights it).
 *  3. With the studio itself broken (S3): the loading sheet is gone, the status says it failed, Prefs is lit, and Copy
 *     diagnostics in Prefs copies a studio trace report that holds the failure.
 *
 * Needs dist/residfp.wasm and Chrome (CHROME_PATH), with playwright-core in node_modules.
 *   node scripts/startup-guard-smoke.mjs [--port 8793]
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
// Every optional part, as the guard names it (src/sid-studio.js and src/studio-bootstrap.js).
const PARTS=['Diagnostics','Master meter','Editor tabs','Help','Help buttons','Chord panel',
 'Drum kit library','Drum sound panels','Drum pattern','Drum meters','Generator buttons',
 'Groove library','Prefs dialog','MIDI','Preset library',
 'UI v2 shell','SYNTH page','SEQ page','DRUMS page','Drum pads','FX page'];
const slug=name=>name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');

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
const hooks=(page,method,...a)=>page.evaluate(({method,a})=>globalThis.__project6581Test[method](...a),{method,a});

async function load(context,part){
 const page=await context.newPage();
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 const query=part?'&failStartupPart='+slug(part):'';
 await page.goto(`http://127.0.0.1:${port}/index.html?testHooks=1${query}`,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.querySelectorAll('#keyboard .key').length>=12,null,{timeout:60000});
 await page.click('#keyboard .key');
 const ready=await page.waitForFunction(()=>globalThis.__project6581Test?.ready?.(),null,{timeout:60000}).then(()=>true,()=>false);
 // The UI v2 pages mount after the studio; give them a moment to report.
 await page.waitForTimeout(500);
 const state=await page.evaluate(()=>({
  failed:globalThis.__project6581Test?.startupFailures?.().map(f=>f.part)??null,
  status:document.getElementById('startupPartsStatus'),
  // Preferences and, under UI v2, the Studio menu (☰) that holds it.
  lit:(document.getElementById('preferencesOpen')?.classList.contains('is-alert')??false)&&
   (document.getElementById('ui2StudioMenu')?.classList.contains('is-alert')??true),
 }));
 state.statusShown=await page.evaluate(()=>document.getElementById('startupPartsStatus')?.hidden===false);
 state.statusText=await page.evaluate(()=>document.getElementById('startupPartsStatus')?.textContent??'');
 let plays=false;
 if(ready){
  const before=JSON.stringify(await hooks(page,'listDrumNoteOns'));
  // Input is blocked while the startup preset loads, so audition again until a hit shows in
  // the trace (at most 5 s).
  for(let tries=0;tries<10&&!plays;tries++){
   await hooks(page,'auditionDrumLane','kick');
   await page.waitForTimeout(500);
   plays=JSON.stringify(await hooks(page,'listDrumNoteOns'))!==before;
  }
 }
 return {page,errors,ready,plays,...state};
}

async function coreBrokenChecks(context){
 await context.grantPermissions(['clipboard-read','clipboard-write'],{origin:`http://127.0.0.1:${port}`});
 const page=await context.newPage();
 await page.route(/src\/sid-studio\.js/,route=>route.fulfill({contentType:'text/javascript',
  body:"export function startSidStudio(){throw new Error('core broken on purpose')}"}));
 await page.goto(`http://127.0.0.1:${port}/index.html?testHooks=1`,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.getElementById('preferencesOpen')?.classList.contains('is-alert'),null,{timeout:30000})
  .catch(()=>{});
 const status=await page.textContent('#sidEngineStatus');
 const lit=await page.evaluate(()=>document.getElementById('preferencesOpen')?.classList.contains('is-alert'));
 check('studio broken: status names the failure and Prefs is lit',status.includes('core broken on purpose')&&lit,status);
 // It must not cover Preferences, where the failure is named.
 check('studio broken: the loading sheet is gone',await page.evaluate(()=>!document.getElementById('loadingSheet').open));
 // Under UI v2 Preferences is in the Studio menu (☰).
 if(await page.isVisible('#ui2StudioMenu'))await page.click('#ui2StudioMenu');
 await page.click('#preferencesOpen');
 await page.click('#startupCopyDiagnostics');
 await page.waitForTimeout(300);
 const copied=await page.evaluate(()=>navigator.clipboard.readText());
 let report=null;
 try{report=JSON.parse(copied)}catch{/* checked below */}
 const entries=report?.trace?.entries??[];
 check('studio broken: Copy diagnostics copies a trace report with the failure',
  entries.some(entry=>String(entry.message).includes('core broken on purpose')),copied.slice(0,80));
 await page.close();
}

async function main(){
 if(!existsSync(path.join(root,'dist/residfp.wasm')))throw new Error('Missing dist/residfp.wasm — npm run build:wasm');
 const server=await serve();
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH??'/usr/bin/google-chrome',
  args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
 try{
  const context=await browser.newContext({viewport:{width:1366,height:1024}});
  const normal=await load(context,null);
  check('nothing broken: engine ready and a drum plays',normal.ready&&normal.plays);
  check('nothing broken: no part failed, Prefs not lit, status line hidden',
   JSON.stringify(normal.failed)==='[]'&&!normal.lit&&!normal.statusShown,JSON.stringify(normal.failed));
  check('nothing broken: no page errors',normal.errors.length===0,normal.errors.join(' | '));
  await normal.page.close();
  await coreBrokenChecks(context);
  for(const part of PARTS){
   const run=await load(context,part);
   check(part+' broken: engine ready and a drum plays',run.ready&&run.plays,`ready=${run.ready} plays=${run.plays}`);
   // The UI v2 shell is what lights the Prefs button, so without it only the status line shows.
   const lit=part==='UI v2 shell'||run.lit;
   check(part+' broken: only it is listed, named in Prefs, Prefs lit',
    JSON.stringify(run.failed)===JSON.stringify([part])&&run.statusShown&&run.statusText.includes(part)&&lit,
    `failed=${JSON.stringify(run.failed)} shown=${run.statusShown} lit=${run.lit}`);
   check(part+' broken: no page errors',run.errors.length===0,run.errors.join(' | '));
   await run.page.close();
  }
 }finally{
  await browser.close();
  server.close();
 }
 const failed=results.filter(result=>!result.ok);
 console.log(`${results.length-failed.length}/${results.length} checks passed`);
 if(failed.length)process.exitCode=1;
}

main().catch(error=>{console.error(error);process.exitCode=1});
