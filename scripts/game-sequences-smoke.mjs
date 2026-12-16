#!/usr/bin/env node
/**
 * Browser smoke test for the Game Arp sequence library (agents/game-sequences-plan.md, G2 and
 * G3): the real app in headless Chrome with ?testHooks=1&ui=2.
 *
 * Checks (each prints PASS/FAIL; prompts and confirms are answered in order):
 *  1. Sequences… on the SEQ page opens the dialog; it lists the factory sequences.
 *  2. With edited steps, length and rate, Save as adds a sequence.
 *  3. Loading a factory sequence changes the steps; loading the saved one brings back its
 *     steps, length and rate.
 *  4. After a reload the saved sequence is still listed and loads.
 *  5. Rename, Export (a .6581seq.json download), Delete, then Import of that file.
 *  6. A failing localStorage.setItem leaves the list unchanged and shows a message.
 *  7. Escape closes the dialog and focus returns to Sequences….
 *  G4, drafts: an untouched built-in phrase leaves no draft; hand-changed steps replaced by a
 *     library load are kept as a draft, which can be loaded back, saved as a sequence, or cleared.
 *  8. Axe on the open dialog: no serious or critical issues. No page errors.
 *
 * Needs dist/residfp.wasm and Chrome; playwright-core and axe-core in node_modules.
 *   node scripts/game-sequences-smoke.mjs [--port 8793]
 */
import {createServer} from 'node:http';
import {createReadStream,existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {chromium} from 'playwright-core';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2);
const port=Number(args[args.indexOf('--port')+1])||8793;
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.wasm':'application/wasm','.json':'application/json','.svg':'image/svg+xml'};
const axePath=createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const dialogAnswers=[];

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
 await page.getByRole('tab',{name:/seq/i}).click();
}

const hooks=(page,method,...a)=>page.evaluate(({method,a})=>globalThis.__project6581Test[method](...a),{method,a});
const userNames=async page=>(await hooks(page,'userSequences')).map(sequence=>sequence.name);
const dialogOpen=page=>page.evaluate(()=>document.getElementById('gameSequenceDialog').open);
/** The sequence as the transport holds it, with the Rate control's value. */
const current=page=>page.evaluate(()=>{
 const {sequence}=globalThis.__project6581Test.playback();
 return JSON.stringify({length:sequence.length,steps:sequence.steps,rate:document.getElementById('gameRate').value});
});
async function setSelect(page,id,value){
 await page.evaluate(({id,value})=>{
  const select=document.getElementById(id);
  select.value=value;select.dispatchEvent(new Event('change',{bubbles:true}));
 },{id,value});
}
const userItem=(page,name)=>page.locator('#userSequenceList button.preset-item',{hasText:name});

async function main(){
 if(!existsSync(path.join(root,'dist/residfp.wasm')))throw new Error('Missing dist/residfp.wasm — npm run build:wasm');
 const server=await serve();
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH??'/usr/bin/google-chrome',
  args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
 try{
  const context=await browser.newContext({viewport:{width:1366,height:1024},acceptDownloads:true});
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('dialog',dialog=>{
   const answer=dialogAnswers.shift();
   if(answer===false)void dialog.dismiss();
   else void dialog.accept(typeof answer==='string'?answer:undefined);
  });
  const url=`http://127.0.0.1:${port}/index.html?testHooks=1&ui=2`;
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await ready(page);

  // Edit the sequence: 8 steps at 1/8, first step rests.
  await setSelect(page,'seqLength','8');
  await setSelect(page,'gameRate','2');
  await page.evaluate(()=>document.querySelector('#seqSteps .seq-gate, .seq-gate').click());
  const edited=await current(page);

  await page.click('#gameSequencesOpen');
  check('Sequences…: the dialog opens',await dialogOpen(page));
  const factoryCount=await page.locator('#factorySequenceList button.preset-item').count();
  check('factory sequences listed',factoryCount===3,String(factoryCount));

  dialogAnswers.push('Smoke seq');
  await page.click('#gameSequenceSaveAs');
  check('Save as adds the sequence',(await userNames(page)).includes('Smoke seq'));
  check('Rename and Delete enabled for it',
   !await page.isDisabled('#gameSequenceRename')&&!await page.isDisabled('#gameSequenceDelete'));

  await page.locator('#factorySequenceList button.preset-item').nth(1).click();
  const factory=await current(page);
  check('loading a factory sequence changes the steps',factory!==edited);
  await userItem(page,'Smoke seq').click();
  check('loading the saved sequence restores steps, length and rate',await current(page)===edited);

  await page.reload({waitUntil:'domcontentloaded'});
  await ready(page);
  check('after reload: still listed',(await userNames(page)).includes('Smoke seq'));
  await page.click('#gameSequencesOpen');
  await userItem(page,'Smoke seq').click();
  check('after reload: loads the same sequence',await current(page)===edited);

  dialogAnswers.push('Smoke seq 2');
  await page.click('#gameSequenceRename');
  check('Rename',JSON.stringify(await userNames(page))===JSON.stringify(['Smoke seq 2']),JSON.stringify(await userNames(page)));

  const [download]=await Promise.all([page.waitForEvent('download'),page.click('#gameSequenceExport')]);
  const exportedPath=await download.path();
  const exported=JSON.parse(await readFile(exportedPath,'utf8'));
  check('Export downloads a sequence file',/\.6581seq\.json$/.test(download.suggestedFilename())&&typeof exported==='object',download.suggestedFilename());

  dialogAnswers.push(true);
  await page.click('#gameSequenceDelete');
  check('Delete removes it',(await userNames(page)).length===0);
  check('Delete leaves the steps as they are',await current(page)===edited);

  await page.setInputFiles('#gameSequenceFile',exportedPath);
  await page.waitForFunction(()=>globalThis.__project6581Test.userSequences().length===1,null,{timeout:5000}).catch(()=>{});
  check('Import brings it back',(await userNames(page)).includes('Smoke seq 2'),JSON.stringify(await userNames(page)));

  // Drafts (G4). Earlier loads above replaced hand-changed steps, so drafts may exist: clear first.
  const draftCount=()=>page.locator('#sequenceDraftList button.preset-item').count();
  if(await draftCount()){dialogAnswers.push(true);await page.click('#sequenceDraftsClear')}
  check('drafts: Clear drafts empties the list',await draftCount()===0&&await page.isDisabled('#sequenceDraftsClear'));
  await page.locator('#factorySequenceList button.preset-item').nth(0).click();
  await page.locator('#factorySequenceList button.preset-item').nth(2).click();
  check('drafts: an untouched built-in phrase leaves no draft',await draftCount()===0,String(await draftCount()));
  await page.keyboard.press('Escape');
  await page.evaluate(()=>document.querySelector('.seq-gate').click());
  const handEdited=await current(page);
  await page.click('#gameSequencesOpen');
  await page.locator('#factorySequenceList button.preset-item').nth(0).click();
  check('drafts: changed steps are kept when a load replaces them',await draftCount()===1,String(await draftCount()));
  await page.locator('#sequenceDraftList button.preset-item').first().click();
  check('drafts: loading the draft brings the steps back',await current(page)===handEdited);
  check('drafts: a loaded draft leaves the list',await draftCount()===0);
  await page.locator('#factorySequenceList button.preset-item').nth(1).click();
  check('drafts: an unsaved loaded draft is kept again',await draftCount()===1);
  dialogAnswers.push('From draft');
  await page.locator('#sequenceDraftList button.draft-save').first().click();
  check('drafts: Save… adds it to My sequences',(await userNames(page)).includes('From draft')&&await draftCount()===0,JSON.stringify(await userNames(page)));
  await userItem(page,'From draft').click();
  check('drafts: the saved draft loads with the same steps',await current(page)===handEdited);

  await page.evaluate(()=>{globalThis.Storage.prototype.setItem=()=>{throw new Error('quota')}});
  dialogAnswers.push('Will not save');
  await page.click('#gameSequenceSaveAs');
  check('failing storage: list unchanged',(await userNames(page)).length===2,JSON.stringify(await userNames(page)));
  check('failing storage: a message is shown',(await page.textContent('#gameSequenceStatus')).trim().length>0);

  await page.addScriptTag({path:axePath});
  const audit=await page.evaluate(async()=>(await globalThis.axe.run('#gameSequenceDialog')).violations
   .filter(v=>v.impact==='serious'||v.impact==='critical').map(v=>v.id));
  check('axe has no serious or critical issues',audit.length===0,audit.join(', '));

  await page.keyboard.press('Escape');
  check('Escape closes the dialog',!await dialogOpen(page));
  check('focus returns to Sequences…',await page.evaluate(()=>document.activeElement?.id)==='gameSequencesOpen');
  check('no page errors',errors.length===0,errors.join(' | '));
 }finally{
  await browser.close();
  server.close();
 }
 const failed=results.filter(result=>!result.ok);
 console.log('\n'+(results.length-failed.length)+'/'+results.length+' checks passed');
 if(failed.length)process.exitCode=1;
}

main().catch(error=>{console.error(error);process.exitCode=1});
