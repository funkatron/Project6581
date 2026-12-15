// Which declarations of the v1 base sheet (src/v1-base.css; before C5: studio-core.css, seq-ui.css) still change what UI v2 renders?
// In every app state (states.mjs plus the dialogs and panels it doesn't open) and at several
// window sizes: compare every element's computed style (and ::before/::after) with the v1
// sheets on and off. A v1 rule is needed for a property when it matches an element (its
// media query applying), declares that property, and the property's value changes when
// the v1 sheets go. Over-keeps when another v1 rule wins the cascade; never under-keeps
// in the states walked.
// node scripts/ui2-css/needed.mjs [out.json]  (serve the repo on :8765 or set UI2_URL)
/* global CSSMediaRule, CSSSupportsRule, CSSStyleRule */
import {chromium} from 'playwright';
import {eachState} from './states.mjs';
import {writeFileSync} from 'node:fs';

const URL_=process.env.UI2_URL??'http://127.0.0.1:8765/';
const b=await chromium.launch();
const needed={};// rule key -> {props:Set, states:Set}

async function open(viewport){
 const p=await b.newPage({viewport});
 await p.goto(URL_,{waitUntil:'networkidle'});await p.waitForTimeout(2500);
 return p;
}

// Runs in the page. Returns the [rule key, property] pairs this state needs.
const PROBE=async()=>{
 const V1=/v1-base\.css/;
 const PSEUDO=/::?(before|after)\b/;
 const rules=[];
 const walk=(list,media,file)=>{
  for(const rule of list){
   if(rule instanceof CSSMediaRule){walk(rule.cssRules,[...media,rule.conditionText],file);continue}
   if(rule instanceof CSSSupportsRule){walk(rule.cssRules,[...media,'@supports '+rule.conditionText],file);continue}
   if(!(rule instanceof CSSStyleRule))continue;
   rules.push({rule,media,key:file+' @ '+[...media,rule.selectorText].join('|')});
  }
 };
 for(const s of document.styleSheets)if(V1.test(s.href||''))walk(s.cssRules,[],s.href.match(V1)[0]);
 const read=el=>{
  const o={};
  const cs=getComputedStyle(el);
  for(let k=0;k<cs.length;k++){const n=cs[k];o[n]=cs.getPropertyValue(n)}
  for(const pe of ['::before','::after']){
   const ps=getComputedStyle(el,pe);
   if(ps.content==='none'||ps.content==='normal')continue;
   for(let k=0;k<ps.length;k++){const n=ps[k];o[pe+n]=ps.getPropertyValue(n)}
  }
  return o;
 };
 const setV1=on=>{for(const s of document.styleSheets)if(V1.test(s.href||''))s.disabled=!on};
 // Rules that apply now, and the elements (or pseudo-elements) each matches.
 const live=rules.filter(r=>r.media.every(m=>m.startsWith('@supports ')?CSS.supports(m.slice(10)):matchMedia(m).matches));
 const matchesOf=new Map();// el -> [{r, pseudo}]
 for(const r of live){
  for(const part of r.rule.selectorText.split(/,(?![^(]*\))/)){
   const pm=part.match(PSEUDO);
   const pseudo=pm?'::'+pm[1]:'';
   // Element-state pseudo-classes (:hover, :focus…) stay in: they match only in that state.
   const base=part.replace(/::?(before|after|-webkit-[a-z-]+|-moz-[a-z-]+|placeholder|backdrop|marker|selection)\b(\([^)]*\))?/g,'').trim()||'*';
   let els=[];
   try{els=document.querySelectorAll(base)}catch{continue}
   for(const el of els){
    if(!matchesOf.has(el))matchesOf.set(el,[]);
    matchesOf.get(el).push({r,pseudo});
   }
  }
 }
 const before=new Map();
 for(const el of matchesOf.keys())before.set(el,read(el));
 setV1(false);
 const out=new Set();
 for(const [el,list] of matchesOf){
  const a=before.get(el),c=read(el);
  const changed=new Set();
  for(const k of new Set([...Object.keys(a),...Object.keys(c)]))if(a[k]!==c[k])changed.add(k);
  if(!changed.size)continue;
  for(const {r,pseudo} of list){
   const st=r.rule.style;
   for(let k=0;k<st.length;k++){
    const prop=st[k];// longhands, even when the rule wrote a shorthand
    if(changed.has(pseudo+prop))out.add(r.key+'\u0000'+prop);
   }
  }
 }
 setV1(true);
 return {pairs:[...out],matched:matchesOf.size};
};

async function probe(p,label){
 const {pairs,matched}=await p.evaluate(PROBE);
 for(const pair of pairs){
  const [key,prop]=pair.split('\u0000');
  const entry=needed[key]??={props:new Set(),states:new Set()};
  entry.props.add(prop);entry.states.add(label);
 }
 process.stdout.write(label+': '+matched+' matched, '+pairs.length+' needed\n');
}

// Dialogs and panels the screenshot walk doesn't open.
async function extraStates(p,tag){
 const dialog=async(id,label)=>{
  await p.evaluate(i=>{const d=document.getElementById(i);if(d&&!d.open)d.showModal()},id);await p.waitForTimeout(250);
  await probe(p,tag+label);
  await p.evaluate(i=>document.getElementById(i)?.close(),id);await p.waitForTimeout(120);
 };
 await dialog('drumKitDialog','kits');
 await dialog('drumGrooveDialog','grooves');
 await dialog('presetSaveDialog','preset-save');
 await dialog('presetDialog','presets');
 await dialog('preferencesDialog','prefs');
 await p.evaluate(()=>document.getElementById('diagnosticsOpen')?.click());await p.waitForTimeout(300);
 await probe(p,tag+'diagnostics');
 await p.evaluate(()=>document.getElementById('diagnosticsBack')?.click());await p.waitForTimeout(200);
 // Transient status-bar pieces: the loading spinner and the startup warnings, and each engine LED state.
 const shown=await p.evaluate(()=>{const ids=['sidSpinner','startupPartsStatus','startupCopyDiagnostics'];
  const was=ids.map(id=>document.getElementById(id)?.hidden);ids.forEach(id=>{const e=document.getElementById(id);if(e)e.hidden=false});return was});
 for(const led of ['off','loading','ready','on']){
  await p.evaluate(s=>{const l=document.getElementById('sidLed');if(l)l.dataset.state=s},led);await p.waitForTimeout(80);
  await probe(p,tag+'status-'+led);
 }
 await p.evaluate(was=>{['sidSpinner','startupPartsStatus','startupCopyDiagnostics'].forEach((id,i)=>{const e=document.getElementById(id);if(e)e.hidden=was[i]})},shown);
 await p.evaluate(()=>document.getElementById('midiMapToggle')?.click());await p.waitForTimeout(300);
 await probe(p,tag+'midimap');
 await p.evaluate(()=>document.querySelector('.ss-map-banner__btn:last-child')?.click());await p.waitForTimeout(200);
}

{
 const p=await open({width:1366,height:1024});
 await eachState(p,label=>probe(p,label));
 await extraStates(p,'');
 await p.close();
}
for(const viewport of process.env.MAIN_ONLY?[]:[{width:1180,height:820},{width:1024,height:768},{width:1280,height:640},{width:1440,height:900},
 {width:1920,height:1080},{width:1024,height:600},{width:700,height:900},{width:500,height:800}]){
 const p=await open(viewport);
 const tag=viewport.width+'x'+viewport.height+':';
 for(const t of ['tabVoice','tabPlay','tabDrum','tabFx']){
  await p.evaluate(i=>document.getElementById(i).click(),t);await p.waitForTimeout(250);
  await probe(p,tag+t);
 }
 await extraStates(p,tag);
 await p.close();
}
await b.close();
const out={};
for(const [k,v] of Object.entries(needed))out[k]={props:[...v.props].sort(),states:[...v.states].slice(0,6)};
writeFileSync(process.argv[2]??'ui2-css-needed.json',JSON.stringify(out,null,1));
console.log(Object.keys(out).length,'v1 rules still supply something');
