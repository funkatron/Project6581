#!/usr/bin/env node
/**
 * Browser smoke test for the theme setting (System preferences, Appearance, Theme): the real app.
 *
 * The theme before the first paint, following the device, a choice that is saved, the EQ curve drawn again in
 * the new colours, and axe's contrast rule in both themes on every page, dialog and pop-up it opens.
 *
 * Needs dist/residfp.wasm, a server (node scripts/serve-isolated.mjs 8765), playwright and axe-core in node_modules.
 *   node scripts/theme-smoke.mjs [chromium|webkit]     CHROME_PATH=… for an installed Chrome
 *   SHOTS=<folder> also writes pictures.
 */
import {createRequire} from 'node:module';
import * as playwright from 'playwright';

const engine=process.argv[2]??'chromium';
const URL_=(process.env.SMOKE_URL??'http://127.0.0.1:8765/')+'?testHooks=1';
const SHOTS=process.env.SHOTS;
const LONG=120000;
const axePath=createRequire(import.meta.url).resolve('axe-core/axe.min.js');
let failed=0;
const errors=[];
function check(name,ok,detail=''){
 if(!ok)failed++;
 console.log((ok?'PASS':'FAIL')+'  '+name+(detail===''?'':'  ('+detail+')'));
}
const browser=await playwright[engine].launch(process.env.CHROME_PATH&&engine==='chromium'?{executablePath:process.env.CHROME_PATH}:{});
try{
 const context=await browser.newContext({viewport:{width:1366,height:1024},colorScheme:'dark'});
 const page=await context.newPage();
 page.on('pageerror',error=>errors.push(String(error)));
 const shot=name=>SHOTS?page.screenshot({path:SHOTS+'/theme-'+engine+'-'+name+'.png'}):null;
 const theme=()=>page.evaluate(()=>document.documentElement.dataset.uiTheme);
 const shows=wanted=>page.waitForFunction(wanted=>document.documentElement.dataset.uiTheme===wanted,wanted,{timeout:5000}).then(()=>true,()=>false);
 const ready=async()=>{
  await page.waitForFunction(()=>document.querySelectorAll('#keyboard .key').length>=12&&document.querySelectorAll('#factoryPresetList .preset-item').length>0,null,{timeout:LONG});
  await page.click('#keyboard .key');
  await page.waitForFunction(()=>globalThis.__project6581Test?.ready?.(),null,{timeout:LONG});
 };
 const choose=value=>page.selectOption('#uiTheme',value);
 const openPrefs=()=>page.evaluate(()=>document.getElementById('preferencesDialog').showModal());
 const closeDialogs=()=>page.evaluate(()=>{for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close()});

 // 1. The page's own scripts held back: only the script in <head> has run.
 await page.route('**/src/studio-bootstrap.js*',route=>route.abort());
 await page.goto(URL_,{waitUntil:'load'});
 check('a dark device gets the dark theme before the app starts',await theme()==='dark');
 await shot('loading');
 await page.unroute('**/src/studio-bootstrap.js*');
 errors.length=0;

 // 2. Follow the device.
 await page.goto(URL_,{waitUntil:'domcontentloaded'});
 await ready();
 check('the setting starts at Follow system',await page.inputValue('#uiTheme')==='system'&&await theme()==='dark');
 await page.emulateMedia({colorScheme:'light'});
 check('the device goes light and the app follows',await shows('light'));

 // 3. A choice, at once and after a reload.
 await page.click('#tabFx');
 const curve=()=>page.evaluate(()=>document.querySelector('.ss-fx-band--synth .ss-eq__curve--mini').toDataURL());
 const lightCurve=await curve();
 await openPrefs();
 check('Appearance is the first section',await page.locator('#preferencesDialog .preferences-section').first().locator('#uiTheme').count()===1);
 await choose('dark');
 check('Dark shows at once on a light device',await theme()==='dark');
 check('the EQ curve is drawn again in the dark theme\'s colours',await curve()!==lightCurve);
 check('the sound engine keeps running',await page.evaluate(()=>globalThis.__project6581Test.ready()));
 await page.reload({waitUntil:'domcontentloaded'});
 check('it is there after a reload, before the app starts',await theme()==='dark');
 await ready();
 check('and the list shows it',await page.inputValue('#uiTheme')==='dark'&&await theme()==='dark');

 // 4. Contrast in both themes.
 await page.addScriptTag({path:axePath});
 let look;
 const contrast=async name=>{
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await shot(look+'-'+name);
  const found=await page.evaluate(async()=>(await globalThis.axe.run(document,{runOnly:['color-contrast']}))
   .violations.flatMap(violation=>violation.nodes.map(node=>node.any[0].data.contrastRatio+' '+node.target.join(' '))));
  check('contrast in '+look+': '+name,found.length===0,found.length?found.length+': '+found.slice(0,4).join(' | '):'');
 };
 for(look of ['dark','light']){
  await openPrefs();
  await choose(look);
  await closeDialogs();
  for(const [name,tab] of [['SYNTH','#tabVoice'],['SEQ','#tabPlay'],['DRUMS','[role=tab][aria-controls=drumPanel]'],['FX','#tabFx']]){
   await page.locator(tab).first().click();
   await contrast(name);
  }
  for(const id of ['preferencesDialog','presetDialog','presetSaveDialog','diagnosticsSendDialog','drumKitDialog','gameSequenceDialog','drumGrooveDialog']){
   await page.evaluate(id=>document.getElementById(id).showModal(),id);
   await contrast(id);
   if(id==='preferencesDialog'){
    await page.evaluate(()=>{for(const more of document.querySelectorAll('#preferencesDialog details'))more.open=true;const dialog=document.getElementById('preferencesDialog');dialog.scrollTop=dialog.scrollHeight});
    await contrast('preferencesDialog, the end');
   }
   await closeDialogs();
  }
  await page.locator('.ss-shell-bar button',{hasText:'KEY'}).click();
  await contrast('Key pop-up');
  await page.keyboard.press('Escape');
  await page.locator('#tabVoice').click();
  await page.locator('#voicePanel button[aria-haspopup=dialog]',{hasText:'PWM'}).last().click();
  await contrast('LFO target');
  await page.keyboard.press('Escape');
  for(const sid of ['SID 1','SID 2','SID 3']){
   await page.locator('#voicePanel').getByRole('button',{name:new RegExp('^'+sid+' pitch: ')}).click();
   await contrast('Pitch designer, '+sid);
   await page.keyboard.press('Escape');
  }
  await page.locator('#tabFx').click();
  await page.getByRole('button',{name:/^Synth EQ Adv/}).click();
  await contrast('EQ pop-up');
  await page.keyboard.press('Escape');
  await page.locator('.ss-fx-sec .ss-module__help').first().click();
  await contrast('Help');
  await page.keyboard.press('Escape');
  await page.locator('#ui2StudioBtn, .ss-shell-bar button').first().click();
  await contrast('Studio menu');
  await page.keyboard.press('Escape');
 }
 check('no page errors',errors.length===0,errors.join(' | '));
}finally{
 await browser.close();
}
console.log(failed?failed+' failed':'All passed');
process.exitCode=failed?1:0;
