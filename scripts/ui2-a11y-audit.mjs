// U9: accessibility audit of the new interface. Not part of the fast Node suite.
// Serve the repo on :8765, then: node scripts/ui2-a11y-audit.mjs [url]
// For each page and each drum editor tab it lists focusable controls with no
// accessible name and duplicate ids, and exits 1 if there are any. It also
// prints the landmarks and any big upward jumps in tab order, for review.
import {chromium} from 'playwright';

const url=process.argv[2]??'http://127.0.0.1:8765/index.html?ui=2';
const browser=await chromium.launch();
const page=await browser.newPage({viewport:{width:1366,height:1024}});
const errors=[];
page.on('pageerror',error=>errors.push(error.message));
await page.goto(url);
await page.waitForTimeout(1500);

function audit(rootSelector){
 const root=document.querySelector(rootSelector);
 const visible=node=>{
  if(node.closest('[inert],[hidden],.ss-retired'))return false;
  const style=getComputedStyle(node);
  if(style.visibility==='hidden'||style.display==='none')return false;
  const box=node.getBoundingClientRect();
  return box.width>0&&box.height>0;
 };
 const name=node=>(node.getAttribute('aria-label')
  ||(node.getAttribute('aria-labelledby')??'').split(' ').map(id=>document.getElementById(id)?.textContent??'').join(' ')
  ||(node.labels?[...node.labels].map(label=>label.textContent).join(' '):'')
  ||node.textContent||node.title||'').trim();
 const focusable=[...root.querySelectorAll('button,input,select,textarea,a[href],[tabindex]')]
  .filter(node=>node.tabIndex>=0&&!node.disabled&&visible(node));
 const unnamed=focusable.filter(node=>!name(node)).map(node=>node.outerHTML.slice(0,140));
 const jumps=[];
 for(let i=1;i<focusable.length;i++){
  const a=focusable[i-1].getBoundingClientRect(),b=focusable[i].getBoundingClientRect();
  if(b.y<a.y-150&&Math.abs(b.x-a.x)<100)jumps.push(name(focusable[i-1]).slice(0,30)+' → '+name(focusable[i]).slice(0,30));
 }
 const landmarks=[...root.querySelectorAll('main,[role=banner],[role=tablist],[role=tabpanel],[role=dialog],section[aria-label]')]
  .filter(visible).map(node=>(node.getAttribute('role')??node.tagName.toLowerCase())+': '+(node.getAttribute('aria-label')??node.id));
 const counts={};
 document.querySelectorAll('[id]').forEach(node=>{counts[node.id]=(counts[node.id]??0)+1});
 const duplicates=Object.keys(counts).filter(id=>counts[id]>1);
 return {count:focusable.length,unnamed,jumps,landmarks,duplicates};
}

let problems=0;
const report=(label,result)=>{
 problems+=result.unnamed.length+result.duplicates.length;
 console.log('\n## '+label+' — '+result.count+' focusable');
 console.log('Landmarks: '+result.landmarks.join(' | '));
 if(result.unnamed.length)console.log('UNNAMED:\n  '+result.unnamed.join('\n  '));
 if(result.duplicates.length)console.log('DUPLICATE IDS: '+result.duplicates.join(', '));
 if(result.jumps.length)console.log('Upward tab jumps (review): '+result.jumps.join('; '));
};

for(const tab of ['tabVoice','tabPlay','tabDrum','tabFx']){
 await page.evaluate(id=>document.getElementById(id).click(),tab);
 await page.waitForTimeout(300);
 report(tab,await page.evaluate(audit,'body'));
}
await page.evaluate(()=>document.getElementById('tabDrum').click());
// The DRUMS SID columns, then each chip panel (P.Env per SID, the LFO once).
report('drum SID columns',await page.evaluate(audit,'.ss-drums-sids'));
for(const [kind,bus] of [['penv',0],['penv',1],['penv',2],['lfo',2],['steps',0]]){
 await page.locator('.ss-dsid[data-drum-bus="'+bus+'"] '+(kind==='steps'?'.ss-dsid__steps':'[data-chip="'+kind+'"]')).click();
 await page.waitForTimeout(300);
 report('drum '+kind+' panel SID '+(bus+4),await page.evaluate(audit,'#drumPanel .ss-dsheet'));
 await page.keyboard.press('Escape');
 await page.waitForTimeout(200);
}
// SYNTH: the steps pop-up from each SID's Step segment.
await page.evaluate(()=>document.getElementById('tabVoice').click());
for(const chip of [0,1,2]){
 await page.locator('.ss-synth-group[data-engine="'+chip+'"] .ss-synth-step').click();
 await page.waitForTimeout(300);
 report('synth steps panel SID '+(chip+1),await page.evaluate(audit,'#voicePanel .ss-dsheet'));
 await page.keyboard.press('Escape');
 await page.waitForTimeout(200);
}
await browser.close();
if(errors.length){console.log('\nPage errors:\n  '+errors.join('\n  '));problems+=errors.length}
console.log('\n'+(problems?problems+' problem(s)':'No unnamed controls, duplicate ids or page errors.'));
process.exit(problems?1:0);
