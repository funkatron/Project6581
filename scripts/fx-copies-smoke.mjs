#!/usr/bin/env node
/**
 * Browser smoke test for a chain that holds two of an effect (agents/fx-slot-picker-plan.md, P2): the real app.
 *
 * 1. A preset file with two delays (250 and 375 ms) in the Synth chain, and one with two distortions in the
 *    Drums chain, imports and loads: the controls hold it, and it is not marked as changed.
 * 2. The Synth chain, as the controls hold it, plays a click again at 250, 375 and 625 ms.
 * 3. The engine runs with it, and an edit to the second delay marks the preset and leaves the first alone.
 * 4. After a reload the preset loads the same. A factory preset then resets the second copies.
 *
 * Needs dist/residfp.wasm, a server (node scripts/serve-isolated.mjs 8765) and playwright in node_modules.
 *   node scripts/fx-copies-smoke.mjs [chromium|webkit]     CHROME_PATH=… for an installed Chrome
 */
import * as playwright from 'playwright';

const engine=process.argv[2]??'chromium';
const URL_=(process.env.SMOKE_URL??'http://127.0.0.1:8765/')+'?testHooks=1';
const LONG=120000;
const SYNTH_ORDER='distortion,delay2,delay,eq,compressor,limiter',DRUMS_ORDER='distortion,distortion2,delay,eq,compressor,limiter';
let failed=0;
const errors=[];
function check(name,ok,detail=''){
 if(!ok)failed++;
 console.log((ok?'PASS':'FAIL')+'  '+name+(detail===''?'':'  ('+detail+')'));
}
const browser=await playwright[engine].launch(process.env.CHROME_PATH&&engine==='chromium'?{executablePath:process.env.CHROME_PATH}:{});
try{
 const page=await browser.newPage({viewport:{width:1366,height:1024}});
 page.on('pageerror',error=>errors.push(String(error)));
 const open=async()=>{
  await page.goto(URL_,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelectorAll('#keyboard .key').length>=12&&document.querySelectorAll('#factoryPresetList .preset-item').length>0,null,{timeout:LONG});
  await page.click('#keyboard .key');
  await page.waitForFunction(()=>globalThis.__project6581Test?.ready?.(),null,{timeout:LONG});
 };
 const load=async item=>{
  if(!await page.locator('#presetDialog').evaluate(dialog=>dialog.open))await page.click('#presetOpen');
  await item.click();
  await page.waitForFunction(()=>!document.getElementById('presetDialog').open,null,{timeout:LONG});
 };
 const chains=()=>page.evaluate(async()=>{
  const {readFxChainsDom}=await import('./src/fx-chains-dom.js');
  return readFxChainsDom(id=>document.getElementById(id));
 });
 const marked=async()=>(await page.locator('#presetCurrent').textContent()).endsWith('•');
 await open();
 const start=await chains();
 check('at the start no chain holds a second copy',!/"\w+2"/.test(JSON.stringify(start)));
 const file=await page.evaluate(async([synthOrder,drumsOrder])=>{
  const {defaultPresetSettings,exportPreset,validatePresetSettings}=await import('./src/preset-library.js');
  const settings=defaultPresetSettings(),fx=settings.sound.fx,delay={enabled:true,sync:false,feedback:0,mix:1};
  fx.synth={...fx.synth,order:synthOrder.split(','),delay2:{...delay,timeMs:250},delay:{...delay,timeMs:375}};
  fx.drums={...fx.drums,order:drumsOrder.split(','),distortion:{enabled:true,drive:6},distortion2:{enabled:true,drive:3,gate:-50}};
  return exportPreset({id:'two-of-an-effect',name:'Two of an effect',settings:validatePresetSettings(settings)});
 },[SYNTH_ORDER,DRUMS_ORDER]);
 await page.click('#presetOpen');
 await page.setInputFiles('#presetFile',{name:'two.json',mimeType:'application/json',buffer:Buffer.from(file)});
 const item=page.locator('#userPresetList .preset-item').first();
 await item.waitFor();
 await load(item);
 const loaded=await chains();
 check('the Synth chain holds both delays',loaded.synth.order.join()===SYNTH_ORDER&&loaded.synth.delay2?.timeMs===250&&loaded.synth.delay.timeMs===375,JSON.stringify(loaded.synth.delay2));
 check('the Drums chain holds both distortions',loaded.drums.order.join()===DRUMS_ORDER&&loaded.drums.distortion2?.drive===3&&loaded.drums.distortion.drive===6);
 check('not marked as changed after the load',!await marked());

 const clicksMs=await page.evaluate(async synth=>{
  const {createMasterFxBus}=await import('./src/master-fx-bus.js');
  const RATE=48000,AT=4800,QUIET_MS=20;
  const context=new OfflineAudioContext(2,RATE*2,RATE),buffer=context.createBuffer(2,RATE*2,RATE);
  for(const channel of [0,1])buffer.getChannelData(channel)[AT]=0.5;
  const source=context.createBufferSource();
  source.buffer=buffer;
  const bus=createMasterFxBus(context,source);
  bus.apply(synth,120);
  // The new order is wired from a timer (16 ms); this later one ends after it.
  await new Promise(resolve=>setTimeout(resolve,100));
  bus.output.connect(context.destination);
  source.start(0);
  const samples=(await context.startRendering()).getChannelData(0),found=[];
  samples.forEach((value,i)=>{
   const ms=(i-AT)*1000/RATE;
   if(Math.abs(value)>0.05&&!(ms-found.at(-1)<QUIET_MS))found.push(ms);
  });
  return found.map(ms=>Math.round(ms));
 },loaded.synth);
 check('a click comes again at 250, 375 and 625 ms',clicksMs.filter(ms=>ms>0).join()==='250,375,625',clicksMs.join());
 check('the audio runs',await page.evaluate(()=>globalThis.__project6581Test.playback()!==null&&globalThis.__project6581Test.ready()));

 await page.evaluate(()=>{const time=document.getElementById('fxDelay2Time');time.value='500';time.dispatchEvent(new Event('input',{bubbles:true}))});
 await page.waitForFunction(()=>document.getElementById('presetCurrent').textContent.endsWith('•'),null,{timeout:5000}).catch(()=>{});
 const edited=await chains();
 check('an edit to Delay 2 marks the preset and leaves the first delay alone',await marked()&&edited.synth.delay2.timeMs===500&&edited.synth.delay.timeMs===375);

 await open();
 await load(page.locator('#userPresetList .preset-item').first());
 check('after a reload it loads the same',JSON.stringify(await chains())===JSON.stringify(loaded));
 await load(page.locator('#factoryPresetList .preset-item').first());
 const reset=await chains();
 check('a factory preset resets the second copies',!/"\w+2"/.test(JSON.stringify(reset.synth))&&!reset.synth.order.includes('delay2'),reset.synth.order.join());
 check('and is not marked as changed',!await marked());
 check('no page errors',errors.length===0,errors.join(' | '));
}finally{
 await browser.close();
}
console.log(failed?failed+' failed':'All passed');
process.exitCode=failed?1:0;
