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
 *
 * Needs dist/residfp.wasm (npm run build:wasm, or copy the deployed one) and Chrome;
 * playwright-core in node_modules (npm i --no-save playwright-core).
 *   node scripts/drum-kits-smoke.mjs [--port 8781]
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
const KIT_NAME='Test kit';
const FACTORY_ID='factory-6581';
const CURRENT_OPTION='__current';
const LEVEL='#drumGrid .ss-drums-lanename .ss-fader--h input[type="range"]';
const KIT_FIELD='.ss-drums-kit';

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
