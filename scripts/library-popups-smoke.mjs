#!/usr/bin/env node
/**
 * Browser smoke test for the look of the library pop-ups (presets, kits, sequences, grooves) and the
 * two small forms (Save as, Send to support): the real app, with saved sounds and drafts.
 *
 * For each pop-up, in the light and the dark theme and at several window sizes: it stays in the window,
 * nothing sticks out sideways, Clear drafts stands clear of the drafts, every row shows all of its text, every button is at least 44 px high,
 * and axe finds nothing (contrast included). Category headings stay at the top while the list scrolls.
 *
 * Needs dist/residfp.wasm, a server (node scripts/serve-isolated.mjs 8765), playwright and axe-core in node_modules.
 *   node scripts/library-popups-smoke.mjs [chromium|webkit]     CHROME_PATH=… for an installed Chrome
 *   SHOTS=<folder> also writes a picture of each pop-up.
 */
import {createRequire} from 'node:module';
import * as playwright from 'playwright';

const engine=process.argv[2]??'chromium';
const URL_=(process.env.SMOKE_URL??'http://127.0.0.1:8765/')+'?testHooks=1';
const SHOTS=process.env.SHOTS;
const LONG=120000;
const MIN_TARGET=44;
const ROUNDING=0.6;
// Each pop-up and the button that opens it.
const POPUPS=[['presetDialog','presetOpen'],['drumKitDialog','drumKitsOpen'],['gameSequenceDialog','gameSequencesOpen'],['drumGrooveDialog','drumGroovesOpen'],
 ['presetSaveDialog','presetSaveAs'],['diagnosticsSendDialog','diagnosticsSend']];
const SIZES=[[1366,1024],[1180,820],[1024,768],[820,1180],[390,844]];
const axePath=createRequire(import.meta.url).resolve('axe-core/axe.min.js');
let failed=0;
const errors=[];
function check(name,ok,detail=''){
 if(!ok)failed++;
 console.log((ok?'PASS':'FAIL')+'  '+name+(detail?'  ('+detail+')':''));
}
const browser=await playwright[engine].launch(process.env.CHROME_PATH&&engine==='chromium'?{executablePath:process.env.CHROME_PATH}:{});
const page=await browser.newPage({viewport:{width:SIZES[0][0],height:SIZES[0][1]}});
page.on('pageerror',error=>errors.push(String(error)));
const ready=()=>page.waitForFunction(()=>document.querySelectorAll('#keyboard .key').length>=12&&document.querySelectorAll('#factoryPresetList .preset-item').length>0,null,{timeout:LONG});
await page.goto(URL_,{waitUntil:'domcontentloaded'});
await ready();
await page.evaluate(async()=>{
 const {FACTORY_PRESETS,writeUserPresets}=await import('./src/preset-library.js');
 const {FACTORY_DRUM_KITS}=await import('./src/drum-kits.js');
 const {writeUserKits}=await import('./src/drum-kit-library.js');
 const {FACTORY_GROOVES}=await import('./src/drum-grooves-factory.js');
 const {writeUserGrooves}=await import('./src/drum-groove-library.js');
 const {FACTORY_SEQUENCES,writeUserSequences}=await import('./src/game-sequence-library.js');
 const {keepDraft}=await import('./src/drafts.js');
 const names=['Smoke lead','A much longer name that has to wrap onto a second line'];
 const rows=list=>names.map((name,i)=>({...structuredClone(list[i]),id:'smoke-'+i,name}));
 writeUserPresets(localStorage,rows(FACTORY_PRESETS).map(({id,name,settings})=>({id,name,settings})));
 writeUserKits(localStorage,rows(FACTORY_DRUM_KITS));
 writeUserGrooves(localStorage,rows(FACTORY_GROOVES));
 writeUserSequences(localStorage,rows(FACTORY_SEQUENCES));
 names.forEach((name,i)=>keepDraft(localStorage,{kind:'preset',name,data:{settings:FACTORY_PRESETS[i].settings}}));
});
await page.reload({waitUntil:'domcontentloaded'});
await ready();
await page.waitForFunction(()=>!document.getElementById('loadingSheet')?.open,null,{timeout:LONG});
await page.addScriptTag({path:axePath});

/** What is wrong with the open pop-up's layout, as short lines. */
const layoutProblems=id=>page.evaluate(({id,MIN_TARGET,ROUNDING})=>{
 const dialog=document.getElementById(id);
 const problems=[];
 const box=dialog.getBoundingClientRect();
 if(box.left<0||box.top<0||box.right>window.innerWidth+ROUNDING||box.bottom>window.innerHeight+ROUNDING)problems.push('outside the window');
 if(dialog.scrollWidth>dialog.clientWidth+1)problems.push('scrolls sideways');
 for(const list of dialog.querySelectorAll('.preset-list'))if(list.scrollWidth>list.clientWidth+1)problems.push(list.id+' scrolls sideways');
 for(const button of dialog.querySelectorAll('button:not(.help-trigger)')){
  const name=button.id||button.dataset.id||button.textContent.slice(0,20);
  if(button.getBoundingClientRect().height<MIN_TARGET-ROUNDING)problems.push(name+' is '+button.getBoundingClientRect().height.toFixed(1)+' px high');
  if(button.scrollHeight>button.clientHeight+1||button.scrollWidth>button.clientWidth+1)problems.push(name+' cuts its text off');
 }
 const clear=dialog.querySelector('.draft-group-header button'),drafts=dialog.querySelector('.draft-list');
 if(clear&&clear.getBoundingClientRect().bottom>drafts.getBoundingClientRect().top)problems.push('Clear drafts covers the drafts');
 return problems;
},{id,MIN_TARGET,ROUNDING});

for(const theme of ['light','dark']){
 await page.evaluate(theme=>{
  if(theme==='dark')document.documentElement.dataset.uiTheme='dark';else delete document.documentElement.dataset.uiTheme;
 },theme);
 for(const [id,opener] of POPUPS){
  await page.evaluate(id=>document.getElementById(id).click(),opener);
  await page.waitForFunction(id=>document.getElementById(id).open,id,{timeout:LONG});
  for(const [width,height] of SIZES){
   await page.setViewportSize({width,height});
   const problems=await layoutProblems(id);
   check(`${id} ${theme} ${width}x${height}: fits, whole rows, big enough buttons`,!problems.length,[...new Set(problems)].slice(0,4).join('; '));
   if(SHOTS)await page.screenshot({path:`${SHOTS}/${id}-${theme}-${width}.png`});
  }
  await page.setViewportSize({width:SIZES[0][0],height:SIZES[0][1]});
  const violations=await page.evaluate(async id=>(await globalThis.axe.run('#'+id)).violations.map(v=>v.id+': '+v.nodes.slice(0,2).map(n=>n.target+' '+(n.any[0]?.message??'')).join(' | ')),id);
  check(`${id} ${theme}: axe`,!violations.length,violations.join('; '));
  await page.evaluate(id=>document.getElementById(id).close(),id);
 }
}
await page.evaluate(()=>document.getElementById('presetOpen').click());
const offset=await page.evaluate(()=>{
 const list=document.getElementById('factoryPresetList');
 list.scrollTop=list.scrollHeight/2;
 const top=list.getBoundingClientRect().top;
 return Math.min(...[...list.querySelectorAll('.preset-category-heading')].map(h=>Math.abs(h.getBoundingClientRect().top-top)));
});
check('a category heading stays at the top of the scrolled list',offset<=1,offset+' px');
check('no page errors',!errors.length,errors.join('; '));
await browser.close();
if(failed){console.error(failed+' failed');process.exitCode=1}
