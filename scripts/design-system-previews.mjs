#!/usr/bin/env node
/**
 * Draws the design system's previews (SID Studio v2) from the running app, so that they cannot drift from it.
 *
 * For each part it writes <folder>/<Component>/preview.html: the part's own markup with the app's own rules for
 * it, at --u = 1px, in the tokens' names. The parts around it are kept as empty shells, because rules name them.
 * A part with a second state is drawn twice, one under the other.
 *
 * Needs dist/residfp.wasm, a server (node scripts/serve-isolated.mjs 8765) and playwright in node_modules.
 *   node scripts/design-system-previews.mjs <folder>     CHROME_PATH=… for an installed Chrome
 */
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright';

const folder=process.argv[2];
if(!folder)throw new Error('Give the folder to write to');
const LONG=120000;
/** Between the two states of a part, in px. */
const STATE_GAP=16;
/** Recording, with the output guard's light on: both by the app's own ways, a tap on Rec and a peak over full scale. */
async function recordOverGuard(){
 const {publishFxLevels}=await import('/src/fx-levels.js?v=__BUILD_ID__');
 const rec=document.getElementById('recordToggle');
 rec.click();
 while(rec.dataset.recording!=='true')await new Promise(requestAnimationFrame);
 publishFxLevels({output:[1,1]});
}
/**
 * `tab` is the page's tab; `before` runs in the page first; `pick` finds the part. `second` puts the part in its
 * second state, and `marks` are the selectors that tell the states apart: their rules are kept in both.
 */
const PARTS=[
 {name:'TopBar',group:'Navigation',subtitle:'The one bar with the master meter under it: at rest, then recording with the output guard light on',tab:'tabVoice',pick:()=>document.querySelector('.ss-shell-bar'),also:()=>document.querySelector('.ss-shell-meter'),second:recordOverGuard,marks:['.is-lit','[data-recording="true"]']},
 {name:'Module',group:'Containers',subtitle:'Header band with Help, SID groups in their tints',tab:'tabVoice',pick:()=>[...document.querySelectorAll('#voicePanel .ss-module')].find(node=>/envelope/i.test(node.querySelector('.ss-module__title')?.textContent??''))},
 {name:'DrumLanes',group:'Drums',subtitle:'The pattern grid: lane levels, M and S, 16 steps',tab:'tabDrum',pick:()=>[...document.querySelectorAll('#drumPanel .ss-module')].find(node=>/pattern/i.test(node.querySelector('.ss-module__title')?.textContent??''))},
 {name:'DrumSids',group:'Drums',subtitle:'SID 4 to 6, every control on the page',tab:'tabDrum',pick:()=>[...document.querySelectorAll('#drumPanel .ss-module')].find(node=>/drum sids/i.test(node.querySelector('.ss-module__title')?.textContent??''))},
 {name:'ChainEQ',group:'Effects',subtitle:'Switched on: ADV, the mini curve, hold-to-listen names, three gains',tab:'tabFx',before:()=>document.getElementById('fxEqEnabled').click(),pick:()=>document.querySelector('.ss-fx-band--synth .ss-fx-sec--eq')},
 {name:'Drawer',group:'Navigation',subtitle:'The keyboard drawer, Keys',tab:'tabVoice',pick:()=>document.querySelector('.ss-shell-drawer')},
 {name:'DrumPads',group:'Drums',subtitle:'The keyboard drawer, Pads',tab:'tabVoice',before:()=>[...document.querySelectorAll('.ss-shell-drawer button')].find(node=>/^pads$/i.test(node.textContent.trim())).click(),pick:()=>document.querySelector('.ss-shell-drawer')}
];

/** In the page: the part as markup and rules. */
function capture([pickText,alsoText,marks]){
 const parts=[new Function('return ('+pickText+')()')(),alsoText?new Function('return ('+alsoText+')()')():null].filter(Boolean);
 if(!parts.length)return null;
 const css=text=>text
  .replace(/calc\((-?[\d.]+) \* var\(--u\)\)/g,'$1px')
  .replace(/max\(1px, ([\d.]+px)\)/g,'$1')
  .replace(/calc\(var\(--u\) \* (-?[\d.]+)\)/g,'$1px')
  .replace(/var\(--u\)/g,'1px')
  .replace(/var\(--ss-bar-h\)/g,'var(--bar-h)')
  .replace(/:root\[data-ui-theme="?dark"?\]/g,'[data-theme="dark"]');
 const all=parts.flatMap(part=>[part,...part.querySelectorAll('*')]).filter(node=>!node.closest('.ss-native-hidden'));
 const shells=[];
 for(let node=parts[0].parentElement;node&&node!==document.body;node=node.parentElement)shells.push(node);
 const plain=selector=>marks.reduce((text,mark)=>text.replaceAll(mark,''),selector).replace(/::[\w-]+(\([^)]*\))?/g,'').replace(/:(hover|active|focus-visible|focus-within|focus)\b/g,'')||'*';
 const matches=selector=>{try{const test=plain(selector);return all.some(node=>node.matches(test))}catch{return false}};
 const kept=[];
 const walk=(rules,kept)=>{for(const rule of rules){
  if(rule instanceof globalThis.CSSMediaRule){if(matchMedia(rule.conditionText).matches)walk(rule.cssRules,kept);continue}
  // v1-base.css is in a layer of its own, so that every other rule wins over it.
  if(rule instanceof globalThis.CSSLayerBlockRule){const inside=[];walk(rule.cssRules,inside);if(inside.length)kept.push('@layer '+rule.name+'{\n'+inside.join('\n')+'\n}');continue}
  if(!(rule instanceof globalThis.CSSStyleRule))continue;
  if(/^(:root(\[[^\]]*\])?|html|body)$/.test(rule.selectorText.trim())){
   // Colours a style sheet of the app adds to the tokens.
   const own=[...rule.style].filter(name=>/^--(fx|readout|glow|seq)/.test(name));
   if(own.length)kept.push(css(rule.selectorText)+'{'+own.map(name=>name+':'+css(rule.style.getPropertyValue(name))).join(';')+'}');
   continue;
  }
  // From the shells only what is handed down: the custom properties.
  if(!matches(rule.selectorText)){
   const handed=[...rule.style].filter(name=>name.startsWith('--'));
   if(handed.length&&shells.some(node=>node.matches(plain(rule.selectorText).replace(/^:root\[[^\]]*\] /,''))))kept.push(css(rule.selectorText)+'{'+handed.map(name=>name+':'+css(rule.style.getPropertyValue(name))).join(';')+'}');
   continue;
  }
  kept.push(css(rule.cssText.replace(/\s*\{\s*/,'{').replace(/;\s*\}/,'}').replace(/;\s+/g,';')));
 }};
 for(const sheet of document.styleSheets)walk(sheet.cssRules,kept);
 const html=parts.map(part=>{
  const box=part.getBoundingClientRect(),copy=part.cloneNode(true);
  const canvases=[...part.querySelectorAll('canvas')];
  [...copy.querySelectorAll('canvas')].forEach((canvas,i)=>{
   const image=document.createElement('img');
   image.className=canvas.className;image.alt=canvas.getAttribute('aria-label')??'';
   image.src=canvases[i].toDataURL();
   canvas.replaceWith(image);
  });
  // A copy's controls are pictures: no hidden native ones, no second set of ids beyond what rules name.
  for(const node of copy.querySelectorAll('.ss-native-hidden,script,[hidden]:not(.ss-fader__band),.ss-audio-lock'))node.remove();
  copy.style.width=box.width+'px';copy.style.height=box.height+'px';copy.style.boxSizing='border-box';
  copy.style.position='relative';copy.style.inset='auto';copy.style.margin='0';
  return copy.outerHTML;
 }).join('');
 const wrapped=shells.reduce((inner,node)=>{
  const shell=node.cloneNode(false);
  const handed=[...node.style].filter(name=>name.startsWith('--')).map(name=>[name,node.style.getPropertyValue(name)]);
  shell.removeAttribute('style');shell.removeAttribute('role');shell.removeAttribute('aria-labelledby');shell.removeAttribute('aria-label');
  shell.style.display='contents';
  for(const [name,value] of handed)shell.style.setProperty(name,value);
  const [open,close]=shell.outerHTML.split(/(?=<\/[\w-]+>$)/);
  return open+inner+close;
 },html);
 const boxes=parts.map(part=>part.getBoundingClientRect());
 return {html:wrapped,css:kept.join('\n'),width:Math.ceil(Math.max(...boxes.map(box=>box.width))),height:Math.ceil(boxes.reduce((total,box)=>total+box.height,0))};
}

const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{});
try{
 // At this size --u is 1px.
 const page=await browser.newPage({viewport:{width:1366,height:1024}});
 await page.goto((process.env.SMOKE_URL??'http://127.0.0.1:8765/')+'?testHooks=1',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.querySelectorAll('#keyboard .key').length>=12,null,{timeout:LONG});
 await page.click('#keyboard .key');
 await page.waitForFunction(()=>globalThis.__project6581Test?.ready?.(),null,{timeout:LONG});
 for(const part of PARTS){
  await page.evaluate(id=>document.getElementById(id).click(),part.tab);
  if(part.before)await page.evaluate(part.before);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const draw=()=>page.evaluate(capture,[String(part.pick),part.also?String(part.also):null,part.marks??[]]);
  const got=await draw();
  if(!got)throw new Error(part.name+' is not in the app');
  if(part.second){
   await page.evaluate(part.second);
   const other=await draw();
   got.html+='<div style="height:'+STATE_GAP+'px"></div>'+other.html;
   got.height+=STATE_GAP+other.height;
  }
  const text='<!-- @dsCard group="'+part.group+'" height='+got.height+' width='+got.width+' subtitle="'+part.subtitle+'" -->\n'
   +'<!-- Drawn from the app by scripts/design-system-previews.mjs in meadestreet/Project6581. Do not edit by hand. -->\n'
   +'<style>body{margin:0;color:var(--ink);background:var(--panel);font-family:var(--font-sans)}\n'+got.css+'</style>\n'+got.html+'\n';
  await mkdir(join(folder,part.name),{recursive:true});
  await writeFile(join(folder,part.name,'preview.html'),text);
  console.log(part.name,got.width+' × '+got.height,Math.round(text.length/1024)+' KB');
 }
}finally{
 await browser.close();
}
