// Classify every rule in v1-base.css (the trimmed v1 rules) by what it matches across
// all app states (see states.mjs): vis, hidden (dynamic), retired (only inside
// .ss-retired/.ss-native-hidden/the v1 header), none, err.
// node scripts/ui2-css/deadcss.mjs [out.json]  (serve the repo on :8765 or set UI2_URL)
import {chromium} from 'playwright';
import {eachState} from './states.mjs';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
const b=await chromium.launch();const p=await b.newPage({viewport:{width:1366,height:1024}});
await p.goto(process.env.UI2_URL??'http://127.0.0.1:8765/');await p.waitForTimeout(1500);
// collect rules from v1 sheets
const used={};
await eachState(p,async label=>{
 const r=await p.evaluate(()=>{
  const out={};
  const vis=e=>{if(e.closest('.ss-retired'))return false;const s=getComputedStyle(e);if(s.display==='none'||s.visibility==='hidden')return false;const b=e.getBoundingClientRect();if(b.width===0&&b.height===0&&s.display!=='contents')return false;
   // hidden ancestors
   let n=e;while(n&&n!==document.documentElement){if(getComputedStyle(n).display==='none')return false;n=n.parentElement}return true};
  for(const sheet of document.styleSheets){
   if(!/v1-base/.test(sheet.href||''))continue;
   const walk=(rules,media)=>{for(const rule of rules){
    if(rule.cssRules&&!rule.selectorText){walk(rule.cssRules,(media||'')+(rule.conditionText||rule.media?.mediaText||'?')+'|');continue}
    if(!rule.selectorText)continue;
    const key=(media||'')+rule.selectorText;
    const parts=rule.selectorText.split(/,(?![^(]*\))/);
    let state=out[key]??'none';
    for(const part of parts){
     const base=part.replace(/::?(before|after|backdrop|placeholder|marker|-webkit-[a-z-]+|selection|first-line|first-letter)\b/g,'').replace(/:(hover|active|focus|focus-visible|focus-within|checked|disabled|enabled|not\(\[open\]\)|empty|placeholder-shown|indeterminate)/g,'').trim()||'*';
     let els=[];try{els=[...document.querySelectorAll(base)]}catch{state='err';continue}
     if(!els.length)continue;
     if(els.some(vis)){state='vis';break}
     // why hidden: 'retired' if every element sits in a container v2 hides for good
     // permanent: inside a container v2 retires for good (ss-retired, ss-native-hidden, the v1 header)
     const permanent=e=>!!e.closest('.ss-retired,.ss-native-hidden,.ss-natives,main.ss-shell>header');
     const cls=els.every(permanent)?'retired':'hidden';
     if(state==='none'||(state==='retired'&&cls==='hidden'))state=cls;
    }
    out[key]=state;
   }};
   walk(sheet.cssRules,'');
  }
  return out;
 });
 for(const [k,v] of Object.entries(r)){const prev=used[k];const rank={vis:4,hidden:3,retired:2,err:1,none:0};if(!prev||rank[v]>rank[prev])used[k]=v}
});
await b.close();
const counts={};for(const v of Object.values(used))counts[v]=(counts[v]||0)+1;
console.log(counts);
const out=process.argv[2]??'ui2-css-rules.json';
writeFileSync(out,JSON.stringify(used,null,1));
// Removal candidates: rules that only match retired elements, plus rules that match nothing
// and name a class or id that no longer appears in the code (dynamic states stay).
const root=new URL('../../',import.meta.url);
const read=path=>readFileSync(new URL(path,root),'utf8');
const source=[...readdirSync(new URL('src/',root)).filter(f=>f.endsWith('.js')).map(f=>read('src/'+f)),
 ...readdirSync(new URL('src/ui2/',root)).filter(f=>f.endsWith('.js')).map(f=>read('src/ui2/'+f)),read('index.html')].join('\n');
const remove=Object.entries(used).filter(([key,state])=>{
 if(state==='retired')return true;
 if(state!=='none')return false;
 const tokens=[...key.split('|').pop().matchAll(/[.#]([A-Za-z][\w-]*)/g)].map(m=>m[1]);
 return tokens.some(token=>!source.includes(token));
}).map(([key])=>key);
writeFileSync(out.replace(/\.json$/,'')+'-remove.json',JSON.stringify(remove,null,1));
console.log('wrote',out,'and',remove.length,'removal candidates');
