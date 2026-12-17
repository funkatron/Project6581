#!/usr/bin/env node
/**
 * Browser smoke test for user drum kits in the studio (drum kits plan, K9): the real app in
 * headless Chrome with ?testHooks=1&ui=2. The drum pattern runs throughout.
 *
 * Checks (each prints PASS/FAIL):
 *  1. Save the current drums as "Test kit": the Kit readout shows it and the match is that
 *     user kit, unedited.
 *  2. A lane level edit marks the kit edited (the readout's current option is "<name> *").
 *  3. The Kit readout pop-up has the Factory kits and My kits headers; choosing Factory 6581
 *     and then Test kit from it brings the saved lane level back.
 *  4. After a reload, Test kit is still in the list and applies.
 *  5. Deleting it leaves the drums as they are; the readout shows the current option.
 *  6. With localStorage.setItem failing, Save as throws and the stored list is unchanged.
 *  K10, the Kit library dialog (opened with Kits…; prompts and confirms answered in order):
 *  7. Save as "Smoke kit", Rename to "Smoke kit 2", Export (a .6581kit.json download), Delete,
 *     then Import that file back.
 *  8. A failing setItem shows a message in the dialog and leaves the list unchanged.
 *  9. Escape closes it and focus returns to Kits…; Tab from Close reaches the kit lists.
 * 10. Axe on the open dialog: no serious or critical issues. The drum transport row does not
 *     overflow at 1024 and 1366 px wide.
 *
 * Needs dist/residfp.wasm (npm run build:wasm, or copy the deployed one) and Chrome;
 * playwright-core and axe-core in node_modules (npm i --no-save playwright-core axe-core).
 *   node scripts/drum-kits-smoke.mjs [--port 8781]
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
const KIT_NAME='Test kit';
const FACTORY_ID='factory-6581';
const CURRENT_OPTION='__current';
const LEVEL='#drumGrid .ss-drums-lanename .ss-fader--h input[type="range"]';
const KIT_FIELD='.ss-drums-kit';
const axePath=createRequire(import.meta.url).resolve('axe-core/axe.min.js');
// Answers for window.prompt / window.confirm, in order; anything else is accepted as is.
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
 await page.getByRole('tab',{name:/drums/i}).click();
}

const hooks=(page,method,...a)=>page.evaluate(({method,a})=>globalThis.__project6581Test[method](...a),{method,a});
const kitValue=page=>page.evaluate(()=>document.getElementById('drumKit').value);
const levelValue=page=>page.locator(LEVEL).first().inputValue();

/** Opens the Kit readout and clicks the option with this text. */
async function chooseKit(page,name){
 await page.locator(KIT_FIELD).click();
 const list=page.getByRole('listbox',{name:'Drum kit'});
 await list.getByRole('option',{name,exact:true}).click();
}

const userKitNames=async page=>(await hooks(page,'userKits')).map(kit=>kit.name);
const dialogOpen=page=>page.evaluate(()=>document.getElementById('drumKitDialog').open);
const focusedId=page=>page.evaluate(()=>document.activeElement?.id??'');

async function kitLibraryChecks(page){
 await page.click('#drumKitsOpen');
 check('Kits…: the Kit library opens',await dialogOpen(page));
 const dialog=page.getByRole('dialog',{name:'Kit library'});

 dialogAnswers.push('Smoke kit');
 await page.click('#drumKitSaveAs');
 check('library: Save as adds the kit',(await userKitNames(page)).includes('Smoke kit'));
 check('library: Rename and Delete enabled for it',
  !await page.isDisabled('#drumKitRename')&&!await page.isDisabled('#drumKitDelete'));

 dialogAnswers.push('Smoke kit 2');
 await page.click('#drumKitRename');
 check('library: Rename',JSON.stringify(await userKitNames(page))==='["Smoke kit 2"]');

 const [download]=await Promise.all([page.waitForEvent('download'),page.click('#drumKitExport')]);
 const filePath=await download.path();
 check('library: Export downloads a .6581kit.json file',download.suggestedFilename().endsWith('.6581kit.json'),download.suggestedFilename());

 dialogAnswers.push(true);
 await page.click('#drumKitDelete');
 check('library: Delete',(await userKitNames(page)).length===0);

 await page.setInputFiles('#drumKitFile',filePath);
 await page.waitForFunction(()=>globalThis.__project6581Test.userKits().length===1);
 check('library: Import brings the kit back',JSON.stringify(await userKitNames(page))==='["Smoke kit 2"]');
 check('library: imported kit listed in the dialog',await dialog.getByRole('button',{name:'Smoke kit 2',exact:true}).count()===1);

 const before=await userKitNames(page);
 const statusBefore=await page.textContent('#drumKitStatus');
 await page.evaluate(()=>{
  globalThis.__smokeSetItem=globalThis.Storage.prototype.setItem;
  globalThis.Storage.prototype.setItem=()=>{throw new globalThis.DOMException('Quota exceeded','QuotaExceededError')};
 });
 dialogAnswers.push('Blocked kit');
 await page.click('#drumKitSaveAs');
 await page.evaluate(()=>{globalThis.Storage.prototype.setItem=globalThis.__smokeSetItem});
 check('library: storage failure shows a message, list unchanged',
  await page.textContent('#drumKitStatus')!==statusBefore&&JSON.stringify(await userKitNames(page))===JSON.stringify(before));

 await page.addScriptTag({path:axePath});
 const audit=await page.evaluate(async()=>(await globalThis.axe.run('#drumKitDialog')).violations
  .filter(v=>v.impact==='serious'||v.impact==='critical').map(v=>v.id));
 check('library: axe has no serious or critical issues',audit.length===0,audit.join(', '));

 await page.focus('#drumKitClose');
 await page.keyboard.press('Tab');
 check('library: Tab from Close reaches the factory kit list',await page.evaluate(()=>
  document.getElementById('factoryKitList').contains(document.activeElement)));
 await page.keyboard.press('Escape');
 check('library: Escape closes it',!await dialogOpen(page));
 check('library: focus back on Kits…',await focusedId(page)==='drumKitsOpen');

 for(const width of [1024,1366]){
  await page.setViewportSize({width,height:1024});
  const overflow=await page.evaluate(()=>{
   const row=document.querySelector('.ss-drums-transport');
   return row.scrollWidth-row.clientWidth;
  });
  check('transport row fits at '+width+' px',overflow<=0,'overflow '+overflow+' px');
 }
 await page.setViewportSize({width:1366,height:1024});
 await hooks(page,'deleteUserKit',(await hooks(page,'userKits'))[0].id);
}

async function main(){
 if(!existsSync(path.join(root,'dist/residfp.wasm')))throw new Error('Missing dist/residfp.wasm — npm run build:wasm');
 const server=await serve();
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH??'/usr/bin/google-chrome',
  args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
 try{
  const context=await browser.newContext({viewport:{width:1366,height:1024}});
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
  await hooks(page,'drumPreview',true);

  const saved=await hooks(page,'saveKitAs',KIT_NAME);
  const savedLevel=await levelValue(page);
  let match=await hooks(page,'drumKitMatch');
  check('save as: match is the new user kit, unedited',match?.id===saved.id&&saved.id.startsWith('user-')&&match.edited===false,JSON.stringify(match));
  check('save as: readout selects it',await kitValue(page)===saved.id);
  check('save as: kept in the list',(await hooks(page,'userKits')).some(kit=>kit.id===saved.id));

  const level=page.locator(LEVEL).first();
  await level.focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  match=await hooks(page,'drumKitMatch');
  check('lane level edit: kit edited',match?.id===saved.id&&match.edited===true,JSON.stringify(match));
  check('lane level edit: readout shows the current option',await kitValue(page)===CURRENT_OPTION);

  await page.locator(KIT_FIELD).click();
  const headers=await page.locator('.ss-popover .ss-popover__group').count();
  check('readout pop-up: two group headers',headers===2,String(headers));
  await page.keyboard.press('Escape');
  await chooseKit(page,'Factory 6581');
  check('choose Factory 6581 from the readout',(await hooks(page,'drumKitMatch'))?.id===FACTORY_ID);
  await chooseKit(page,KIT_NAME);
  match=await hooks(page,'drumKitMatch');
  check('choose Test kit: saved lane level back',await levelValue(page)===savedLevel&&match?.edited===false,await levelValue(page)+' vs '+savedLevel);
  check('drum pattern still running',await hooks(page,'drumRunning')===true);

  await page.reload({waitUntil:'domcontentloaded'});
  await ready(page);
  await hooks(page,'drumPreview',true);
  const afterReload=await hooks(page,'userKits');
  check('reload: Test kit still stored',afterReload.some(kit=>kit.id===saved.id&&kit.name===KIT_NAME));
  check('reload: Test kit in the readout list',await page.evaluate(id=>Boolean(document.querySelector('#drumKit option[value="'+id+'"]')),saved.id));
  await chooseKit(page,KIT_NAME);
  check('reload: Test kit applies with its lane level',await levelValue(page)===savedLevel);

  await hooks(page,'deleteUserKit',saved.id);
  check('delete: gone from the list',(await hooks(page,'userKits')).length===0);
  check('delete: no kit matches, readout shows the current option',
   await hooks(page,'drumKitMatch')===null&&await kitValue(page)===CURRENT_OPTION);
  check('delete: lane level kept',await levelValue(page)===savedLevel);
  check('drum pattern still running after reload and delete',await hooks(page,'drumRunning')===true);

  const failure=await page.evaluate(name=>{
   const original=globalThis.Storage.prototype.setItem;
   globalThis.Storage.prototype.setItem=()=>{throw new globalThis.DOMException('Quota exceeded','QuotaExceededError')};
   try{globalThis.__project6581Test.saveKitAs(name);return null}
   catch(error){return {name:error.name,message:error.message}}
   finally{globalThis.Storage.prototype.setItem=original}
  },'Blocked kit');
  // The studio's own Error, not the browser's QuotaExceededError (no wording checked).
  check('storage failure: Save as throws the studio error',failure?.name==='Error',JSON.stringify(failure));
  check('storage failure: list unchanged',(await hooks(page,'userKits')).length===0);

  // The Drums effect chain belongs to the kit (fx-chains plan X1b).
  const drumsDelay=on=>page.evaluate(on=>{
   const box=document.getElementById('fxDrumsDelayEnabled');
   if(on!==null&&box.checked!==on){box.checked=on;box.dispatchEvent(new Event('change',{bubbles:true}))}
   return box.checked;
  },on??null);
  await drumsDelay(true);
  const fxKit=await hooks(page,'saveKitAs','Fx kit');
  check('kit with effects: stored with its Drums chain',(await hooks(page,'userKits')).find(kit=>kit.id===fxKit.id)?.fx?.delay?.enabled===true);
  await drumsDelay(false);
  match=await hooks(page,'drumKitMatch');
  check('drum effects edit: kit edited, readout shows the current option',match?.id===fxKit.id&&match.edited===true&&await kitValue(page)===CURRENT_OPTION,JSON.stringify(match));
  await hooks(page,'applyDrumKit',fxKit.id);
  match=await hooks(page,'drumKitMatch');
  check('load the kit: its drum effects are back, not edited',await drumsDelay()===true&&match?.edited===false,JSON.stringify(match));
  await hooks(page,'applyDrumKit',FACTORY_ID);
  check('factory kit (no effects in it): Drums chain left as it is',await drumsDelay()===true&&(await hooks(page,'drumKitMatch'))?.id===FACTORY_ID);
  await drumsDelay(false);
  await hooks(page,'deleteUserKit',fxKit.id);
  check('drum pattern still running after kit effects',await hooks(page,'drumRunning')===true);

  await kitLibraryChecks(page);
  check('drum pattern still running after the library',await hooks(page,'drumRunning')===true);
  await hooks(page,'drumPreview',false);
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

main().catch(error=>{console.error(error);process.exitCode=1});
