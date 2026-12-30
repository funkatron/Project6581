#!/usr/bin/env node
/**
 * Browser smoke test for picking the effect in a slot on FX (agents/fx-slot-picker-plan.md, P3): the real app.
 *
 * The list by chevron and by tap and hold, what a choice does to the chain, that a replaced effect keeps its
 * settings and a MIDI map leaves them alone, saving and loading, EQ 2's own tools, the widest chain at two sizes,
 * and axe on the whole page in both themes, with the list open and closed.
 *
 * Needs dist/residfp.wasm, a server (node scripts/serve-isolated.mjs 8765), playwright and axe-core in node_modules.
 *   node scripts/fx-slot-picker-smoke.mjs [chromium|webkit]     CHROME_PATH=… for an installed Chrome
 *   SHOTS=<folder> also writes pictures.
 */
import {createRequire} from 'node:module';
import * as playwright from 'playwright';

const engine=process.argv[2]??'chromium';
const URL_=(process.env.SMOKE_URL??'http://127.0.0.1:8765/')+'?testHooks=1';
const SHOTS=process.env.SHOTS;
const LONG=120000;
const SIZES=[[1366,1024],[1180,820]];
const axePath=createRequire(import.meta.url).resolve('axe-core/axe.min.js');
let failed=0;
const errors=[];
function check(name,ok,detail=''){
 if(!ok)failed++;
 console.log((ok?'PASS':'FAIL')+'  '+name+(detail===''?'':'  ('+detail+')'));
}
const browser=await playwright[engine].launch(process.env.CHROME_PATH&&engine==='chromium'?{executablePath:process.env.CHROME_PATH}:{});
try{
 const page=await browser.newPage({viewport:{width:SIZES[0][0],height:SIZES[0][1]}});
 page.on('pageerror',error=>errors.push(String(error)));
 const shot=name=>SHOTS?page.screenshot({path:SHOTS+'/fx-slot-'+engine+'-'+name+'.png'}):null;
 const open=async()=>{
  await page.goto(URL_,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelectorAll('#keyboard .key').length>=12&&document.querySelectorAll('#factoryPresetList .preset-item').length>0,null,{timeout:LONG});
  await page.click('#keyboard .key');
  await page.waitForFunction(()=>globalThis.__project6581Test?.ready?.(),null,{timeout:LONG});
 };
 const toFx=()=>page.click('#tabFx');
 const load=async item=>{
  if(!await page.locator('#presetDialog').evaluate(dialog=>dialog.open))await page.click('#presetOpen');
  await item.click();
  await page.waitForFunction(()=>!document.getElementById('presetDialog').open,null,{timeout:LONG});
 };
 const chains=()=>page.evaluate(async()=>{
  const {readFxChainsDom}=await import('./src/fx-chains-dom.js');
  return readFxChainsDom(id=>document.getElementById(id));
 });
 const order=async key=>(await chains())[key].order.join();
 const marked=async()=>(await page.locator('#presetCurrent').textContent()).endsWith('•');
 const lane=title=>page.locator('.ss-fx-lane--'+title.toLowerCase());
 const chevron=(title,slot)=>page.getByRole('button',{name:new RegExp('^'+title+' slot '+slot+', ')});
 const button=(title,slot)=>lane(title).locator('.ss-fx-chipslot').nth(slot-1).getByRole('button').first();
 const list=page.getByRole('listbox',{name:/ slot \d, effect$/});
 const pick=async(title,slot,effect)=>{
  await chevron(title,slot).click();
  await list.getByRole('option',{name:effect,exact:true}).click();
 };
 const setRange=(id,value)=>page.evaluate(([id,value])=>{
  const range=document.getElementById(id);
  range.value=String(value);
  for(const type of ['input','change'])range.dispatchEvent(new Event(type,{bubbles:true}));
 },[id,value]);
 const valueOf=id=>page.evaluate(id=>document.getElementById(id).value,id);
 /** Presses the middle of an element with the mouse, for as long as `during` takes. */
 const press=async(locator,during)=>{
  const box=await locator.boundingBox(),at={x:box.x+box.width/2,y:box.y+box.height/2};
  await page.mouse.move(at.x,at.y);
  await page.mouse.down();
  await during(at);
  await page.mouse.up();
 };

 await open();
 await toFx();

 // 1. The chevron and the keys.
 await chevron('Synth',2).focus();
 await page.keyboard.press('Enter');
 check('the chevron opens the list, with this slot\'s effect selected',await list.count()===1&&await list.getByRole('option',{selected:true}).textContent()==='Phaser'&&await chevron('Synth',2).getAttribute('aria-expanded')==='true');
 await shot('list');
 await page.keyboard.press('Escape');
 check('Escape closes it and gives the focus back',await list.count()===0&&await chevron('Synth',2).evaluate(node=>node===document.activeElement));
 await chevron('Synth',2).click();
 await chevron('Synth',2).click();
 check('a second tap on the chevron closes it',await list.count()===0);
 await pick('Synth',2,'Phaser');
 check('picking the effect that is there changes nothing',await order('synth')==='distortion,phaser,delay,eq,compressor,limiter'&&!await marked()&&!(await chains()).synth.phaser.enabled);

 // 2. and 3. A second delay, with settings of its own.
 const delayTime=await valueOf('fxDelayTime');
 await pick('Synth',2,'Delay 2');
 const two=(await chains()).synth;
 check('Delay 2 is in the slot, switched on',two.order.join()==='distortion,delay2,delay,eq,compressor,limiter'&&two.delay2.enabled&&!two.delay.enabled,two.order.join());
 check('the lane shows it',await button('Synth',2).textContent()==='Delay 2'&&await button('Synth',2).getAttribute('aria-pressed')==='true');
 check('the focus is on the new button\'s chevron',await chevron('Synth',2).evaluate(node=>node===document.activeElement));
 check('its box is where the Phaser\'s was',(await page.locator('.ss-fx-band--synth .ss-fx-sec').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label'))))[1]==='Synth delay 2');
 await page.waitForFunction(()=>document.getElementById('presetCurrent').textContent.endsWith('•'),null,{timeout:5000}).catch(()=>{});
 check('the patch is marked as changed',await marked());
 await setRange('fxDelay2Time',640);
 check('its Time is its own',(await chains()).synth.delay2.timeMs===640&&await valueOf('fxDelayTime')===delayTime);

 // 4. Replaced and brought back.
 await pick('Synth',2,'Phaser');
 const mapped=await page.evaluate(async()=>{
  const {applyMapping}=await import('./src/midi-map-targets.js');
  let moved=0;
  const turn=key=>applyMapping({channel:1,cc:20,key,kind:'slider'},100,{doc:document,last:new Map(),knobs:{moveSlider(){moved++;return 'moving'}}});
  return [turn('#fxDelay2Time'),turn('#fxPhaserRate'),moved];
 });
 check('a knob mapped to the replaced effect does nothing',mapped.join()==='missing,moving,1',mapped.join());
 await pick('Synth',2,'Delay 2');
 check('picked again, it has its settings',(await chains()).synth.delay2.timeMs===640);

 // 5. Save, reload, load; then a factory preset.
 const saved=(await chains()).synth;
 await page.click('#presetOpen');
 await page.click('#presetSaveAs');
 await page.fill('#presetSaveDialog input[type="text"]','Slot smoke');
 await page.locator('#presetSaveDialog button[type="submit"], #presetSaveConfirm').first().click();
 await page.waitForFunction(()=>!document.getElementById('presetSaveDialog').open,null,{timeout:LONG});
 await open();
 await load(page.locator('#userPresetList .preset-item').first());
 await toFx();
 check('saved, reloaded and loaded: the same',JSON.stringify((await chains()).synth)===JSON.stringify(saved));
 check('and the lane shows it',await button('Synth',2).textContent()==='Delay 2');
 await load(page.locator('#factoryPresetList .preset-item').first());
 await toFx();
 check('a factory preset puts the lane and Delay 2 back at the start',await button('Synth',2).textContent()==='Phaser'&&await valueOf('fxDelay2Time')===await page.evaluate(()=>document.getElementById('fxDelayTime').defaultValue));

 // 6. Hold, tap and drag.
 const on=()=>button('Synth',3).getAttribute('aria-pressed');
 const before=await on();
 await press(button('Synth',3),()=>list.waitFor({timeout:3000}));
 check('held, a button opens the list and does not switch the effect',await list.count()===1&&await on()===before);
 await page.keyboard.press('Escape');
 await button('Synth',3).click();
 check('a tap after it switches the effect',await on()!==before&&await list.count()===0);
 await button('Synth',3).click();
 const target=await button('Synth',1).boundingBox();
 await press(button('Synth',3),async()=>{await page.mouse.move(target.x+20,target.y+10,{steps:40})});
 check('a drag moves it and opens nothing',await order('synth')==='delay,distortion,phaser,eq,compressor,limiter'&&await list.count()===0&&await on()!==null,await order('synth'));
 await press(button('Synth',3),async at=>{
  await page.mouse.move(at.x,at.y+60,{steps:4});
  // Longer than the hold: nothing may happen, so there is nothing to wait for.
  await page.waitForTimeout(700);
 });
 check('a press that leaves the button opens nothing',await list.count()===0);
 await button('Synth',1).focus();
 await page.keyboard.press('Alt+ArrowRight');
 await page.keyboard.press('Alt+ArrowRight');
 check('Alt and the arrows still move it',await order('synth')==='distortion,phaser,delay,eq,compressor,limiter',await order('synth'));

 // 7. and 9. The widest chain: two distortions and two phasers, in Drums with two EQs.
 for(const title of ['Synth','Drums']){
  await pick(title,2,'Distortion 2');
  await pick(title,3,'Phaser');
  await pick(title,4,'Phaser 2');
 }
 await pick('Drums',5,'EQ');
 await pick('Drums',6,'EQ 2');
 await chevron('Synth',5).click();
 const full=list.getByRole('option',{name:'Distortion',exact:true});
 check('an effect that is in twice cannot be picked again',await full.getAttribute('aria-disabled')==='true');
 const strength=row=>row.evaluate(node=>Number(getComputedStyle(node).opacity));
 check('and it is dimmed',await strength(full)<await strength(list.getByRole('option',{name:'EQ',exact:true})));
 await full.click({force:true});
 check('a tap on it does nothing',await list.count()===1);
 await page.keyboard.press('Escape');
 for(const [width,height] of SIZES){
  await page.setViewportSize({width,height});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await shot('widest-'+width);
  const problems=await page.evaluate(()=>{
   const found=[],GAP=1.5;
   // The longest text a Reduction shows.
   for(const value of document.querySelectorAll('.ss-fx-band:not(.ss-fx-band--master) .ss-fx-reduction__val'))value.textContent='−12.3 dB';
   /** The text itself, not its box. */
   const textBox=node=>{const range=document.createRange();range.selectNodeContents(node);return range.getBoundingClientRect()};
   for(const band of document.querySelectorAll('.ss-fx-band--synth,.ss-fx-band--drums')){
    for(const part of ['.ss-fader__lab,.ss-eq__band--name','.ss-fader__val']){
     const texts=[...band.querySelectorAll('.ss-fx-band__row .ss-fx-faders :is('+part+')')].map(node=>({text:node.textContent,box:textBox(node)}));
     texts.sort((a,b)=>a.box.left-b.box.left);
     texts.slice(1).forEach((next,i)=>{if(next.box.left<texts[i].box.right+GAP)found.push(texts[i].text+' and '+next.text+' are '+(next.box.left-texts[i].box.right).toFixed(1)+' apart')});
    }
   }
   for(const node of document.querySelectorAll('.ss-fx-chip,.ss-fx-sec .ss-module__title,.ss-fx-band:not(.ss-fx-band--master) :is(.ss-fx-top .ss-readout,.ss-readout__lcd)'))if(node.scrollWidth>node.clientWidth+1)found.push(node.textContent+' is cut off');
   const page=document.scrollingElement;
   if(page.scrollWidth>page.clientWidth||page.scrollHeight>page.clientHeight)found.push('the page scrolls');
   return found;
  });
  check('the widest chain fits at '+width+' × '+height,problems.length===0,problems.join('; '));
 }
 await page.setViewportSize({width:SIZES[0][0],height:SIZES[0][1]});

 // 8. EQ 2 has tools of its own.
 await pick('Synth',5,'EQ');
 await pick('Synth',6,'EQ 2');
 const heard=await page.evaluate(async()=>{
// The address the app loaded it by: another would give a second copy of the module.
  const {name}=performance.getEntriesByType('resource').find(entry=>entry.name.includes('/src/fx-eq-engine.js'));
  const {eqEngine,setEqEngine}=await import(name);
  const real=eqEngine();
  globalThis.__heard=[];
  setEqEngine({...real,setListen(...args){globalThis.__heard.push(args);real.setListen(...args)}});
  return Boolean(real);
 });
 check('the engine runs',heard);
 await press(page.getByRole('button',{name:'Mid band, Synth EQ 2: hold to listen'}),()=>page.waitForFunction(()=>globalThis.__heard.length>0));
 check('its Listen reaches the engine as eq2',(await page.evaluate(()=>JSON.stringify(globalThis.__heard)))==='[["synth","mid","eq2"],["synth",null]]',await page.evaluate(()=>JSON.stringify(globalThis.__heard)));
 await page.getByRole('button',{name:/^Synth EQ 2 adv/i}).click();
 const popup=page.getByRole('dialog',{name:/^Synth EQ 2/});
 check('ADV opens its own pop-up',await popup.count()===1&&await popup.locator('#fxEq2MidFreq').count()===1);
 await shot('eq2');
 await page.evaluate(()=>{
  const input=document.getElementById('fxSynthOrder');
  input.value='distortion,phaser,delay,eq,compressor,limiter';
  input.dispatchEvent(new Event('change',{bubbles:true}));
 });
 check('when EQ 2 leaves the chain its pop-up closes, and its controls stay in the page',await popup.count()===0&&await page.locator('#fxParked #fxEq2MidFreq').count()===1);

 // 10. axe on all of FX, in both themes: effects on and off in each chain, a chain muted and one soloed, then
 // an open list. A list field's name and value are two boxes that axe reads as one word ("ModeMetal"), so
 // those fields are left out of the label rule; their spoken names hold the name ("distortion mode, Metal").
 await page.addScriptTag({path:axePath});
 const axe=scope=>page.evaluate(async scope=>{
  const wcag=['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa'],LABEL='label-content-name-mismatch';
  const found=[
   ...(await globalThis.axe.run(scope,{runOnly:wcag,rules:{[LABEL]:{enabled:false}}})).violations,
   ...(await globalThis.axe.run({include:[[scope]],exclude:[['.ss-readout']]},{runOnly:{type:'rule',values:[LABEL]}})).violations
  ];
  return found.map(violation=>violation.id+' × '+violation.nodes.length+': '+violation.nodes.map(node=>node.target.join(' ')).slice(0,4).join(', '));
 },scope);
 for(const title of ['Synth','Drums'])if(await button(title,1).getAttribute('aria-pressed')==='true')await button(title,1).click();
 for(const title of ['Synth','Drums'])if(await button(title,2).getAttribute('aria-pressed')==='false')await button(title,2).click();
 await page.getByRole('button',{name:'Synth mute',exact:true}).click();
 await page.getByRole('button',{name:'Drums solo',exact:true}).click();
 for(const theme of ['light','dark']){
  await page.evaluate(theme=>{document.documentElement.dataset.uiTheme=theme},theme);
  const closed=await axe('.ss-fx');
  check('axe finds nothing on FX, '+theme,closed.length===0,closed.join(' | '));
  await shot('axe-'+theme);
  await chevron('Drums',4).click();
  const opened=await axe('.ss-popover[role=listbox]');
  check('nor in an open list, '+theme,opened.length===0,opened.join(' | '));
  await page.keyboard.press('Escape');
 }
 check('no page errors',errors.length===0,errors.join(' | '));
}finally{
 await browser.close();
}
console.log(failed?failed+' failed':'All passed');
process.exitCode=failed?1:0;
