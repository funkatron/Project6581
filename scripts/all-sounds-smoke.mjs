#!/usr/bin/env node
/**
 * Browser smoke test for Export all and Import all (System preferences, Saved sounds): the real app,
 * a browser with saved sounds and a second, empty one.
 *
 * Needs dist/residfp.wasm, a server (node scripts/serve-isolated.mjs 8765) and playwright in node_modules.
 *   node scripts/all-sounds-smoke.mjs [chromium|webkit]     CHROME_PATH=… for an installed Chrome
 */
import {readFile} from 'node:fs/promises';
import * as playwright from 'playwright';

const engine=process.argv[2]??'chromium';
const URL_=(process.env.SMOKE_URL??'http://127.0.0.1:8765/')+'?testHooks=1';
const SOUND_KEYS=/^project6581\.(user-(presets|drum-kits|grooves|sequences)|drafts)\./;
const LONG=120000;
let failed=0;
const errors=[];
function check(name,ok,detail=''){
 if(!ok)failed++;
 console.log((ok?'PASS':'FAIL')+'  '+name+(detail?'  ('+detail+')':''));
}
const browser=await playwright[engine].launch(process.env.CHROME_PATH&&engine==='chromium'?{executablePath:process.env.CHROME_PATH}:{});

async function openStudio(context){
 const page=await context.newPage();
 page.on('pageerror',error=>errors.push(String(error)));
 await page.goto(URL_,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.querySelectorAll('#keyboard .key').length>=12,null,{timeout:LONG});
 return page;
}
/** The stored sounds without the ids an import gives anew. */
const stored=page=>page.evaluate(source=>{
 const strip=value=>Array.isArray(value)?value.map(strip):value;
 return Object.fromEntries(Object.keys(localStorage).filter(key=>new RegExp(source).test(key)).sort().map(key=>{
  const bank=JSON.parse(localStorage.getItem(key));
  const list=bank.presets??bank.kits??bank.grooves??bank.sequences??bank.drafts;
  return [key,strip(list).map(row=>key.includes('drafts')?row:{...row,id:null})];
 }));
},SOUND_KEYS.source);
const press=(page,id)=>page.evaluate(id=>document.getElementById(id).click(),id);
const statusOf=page=>page.locator('#allSoundsStatus').textContent();
async function importFile(page,file){
 const before=await statusOf(page);
 await page.setInputFiles('#allSoundsFile',file);
 await page.waitForFunction(before=>document.getElementById('allSoundsStatus').textContent!==before,before,{timeout:LONG});
}

const oldContext=await browser.newContext({acceptDownloads:true,viewport:{width:1366,height:1024}});
let old=await openStudio(oldContext);
await old.evaluate(async()=>{
 const {FACTORY_PRESETS,writeUserPresets}=await import('./src/preset-library.js');
 const {FACTORY_DRUM_KITS}=await import('./src/drum-kits.js');
 const {writeUserKits}=await import('./src/drum-kit-library.js');
 const {FACTORY_GROOVES}=await import('./src/drum-grooves-factory.js');
 const {writeUserGrooves}=await import('./src/drum-groove-library.js');
 const {FACTORY_SEQUENCES,writeUserSequences}=await import('./src/game-sequence-library.js');
 const {keepDraft}=await import('./src/drafts.js');
 const named=(row,name)=>({...structuredClone(row),id:'smoke-'+name.toLowerCase().replaceAll(' ','-'),name});
 const strip=({id,name,settings})=>({id,name,settings});
 writeUserPresets(localStorage,[strip(named(FACTORY_PRESETS[0],'Smoke lead')),strip(named(FACTORY_PRESETS[5],'Smoke bass'))]);
 writeUserKits(localStorage,[named(FACTORY_DRUM_KITS[1],'Smoke kit')]);
 writeUserGrooves(localStorage,[named(FACTORY_GROOVES[0],'Smoke groove')]);
 writeUserSequences(localStorage,[named(FACTORY_SEQUENCES[0],'Smoke sequence')]);
 keepDraft(localStorage,{kind:'preset',name:'Smoke draft',data:{settings:FACTORY_PRESETS[7].settings}});
});
await old.close();
old=await openStudio(oldContext);
const before=await stored(old);
check('five kinds of sounds are stored',Object.keys(before).length===5,Object.keys(before).join(' '));
await press(old,'preferencesOpen');
await old.locator('#allSoundsExport').scrollIntoViewIfNeeded();
const box=await old.locator('#allSoundsExport').boundingBox();
check('Export all is at least 44 px high',box.height>=43.5,box.height.toFixed(1));
if(process.env.SHOT)await old.screenshot({path:process.env.SHOT});
const [download]=await Promise.all([old.waitForEvent('download',{timeout:LONG}),old.locator('#allSoundsExport').click()]);
const buffer=await readFile(await download.path());
const file={name:download.suggestedFilename(),mimeType:'application/json',buffer};
check('one JSON file is downloaded',file.name.endsWith('.json')&&buffer.length>1000,file.name+', '+buffer.length+' bytes');

const fresh=await browser.newContext({viewport:{width:1366,height:1024}});
let page=await openStudio(fresh);
const dialogs=[];
page.on('dialog',dialog=>{dialogs.push(dialog.message());dialog.dismiss()});
await press(page,'preferencesOpen');
await importFile(page,file);
check('every sound and draft arrives, and nothing is asked',JSON.stringify(await stored(page))===JSON.stringify(before)&&!dialogs.length,await statusOf(page));
await press(page,'preferencesClose');
await press(page,'presetOpen');
check('My presets lists them without a reload',await page.locator('#userPresetList button.preset-item').count()===2);
check('the preset draft is listed',await page.locator('#presetDraftList button[data-draft-id], #presetDraftList .draft-row').count()>0);
await press(page,'presetClose');
await press(page,'drumKitsOpen');
check('My kits lists the kit',await page.locator('#userKitList button.preset-item').count()===1);
await press(page,'drumKitClose');

await page.evaluate(async()=>{
 const key=Object.keys(localStorage).find(key=>key.startsWith('project6581.user-presets.'));
 const bank=JSON.parse(localStorage.getItem(key));
 bank.presets[0].settings.sound.engines[0].filter.cutoff=777;
 localStorage.setItem(key,JSON.stringify(bank));
});
await page.close();
page=await openStudio(fresh);
let accept=false;
page.on('dialog',dialog=>{dialogs.push(dialog.message());accept?dialog.accept():dialog.dismiss()});
const changed=await stored(page);
await press(page,'preferencesOpen');
await importFile(page,file);
check('a changed sound with the same name asks first; Cancel changes nothing',dialogs.length===1&&JSON.stringify(await stored(page))===JSON.stringify(changed));
accept=true;
await importFile(page,file);
check('OK replaces it',dialogs.length===2&&JSON.stringify(await stored(page))===JSON.stringify(before),await statusOf(page));
await importFile(page,{...file,buffer:Buffer.from('{"format":"something-else"}')});
check('another file changes nothing',JSON.stringify(await stored(page))===JSON.stringify(before),await statusOf(page));
await page.close();
page=await openStudio(fresh);
check('the sounds are there after a reload',JSON.stringify(await stored(page))===JSON.stringify(before));
check('no page errors',!errors.length,errors.join(' | '));
await browser.close();
console.log(failed?failed+' failed':'All passed');
process.exitCode=failed?1:0;
