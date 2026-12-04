// node scripts/ui2-css/prune.mjs <remove.json>: deletes those rules from studio-core.css and seq-ui.css.
// Keys are deadcss.mjs keys (media conditions joined with |). Always screenshot-diff afterwards.
import {readFileSync,writeFileSync} from 'node:fs';
const remove=new Set(JSON.parse(readFileSync(process.argv[2],'utf8')));
// Compare selectors loosely: no comments, quotes or spacing (CSSOM adds quotes to [type=range]).
const norm=s=>s.replace(/\/\*[\s\S]*?\*\//g,'').replace(/["']/g,'').replace(/\s+/g,' ').replace(/\s*([>+~,(){}])\s*/g,'$1').replace(/:\s+/g,':').trim().toLowerCase();
const removeN=new Set([...remove].map(k=>{const parts=k.split('|');return parts.map(norm).join('|')}));
let hit=new Set(),removedCount=0;
function prune(css,prefix){
 let out='',i=0;
 while(i<css.length){
  const open=css.indexOf('{',i);
  if(open<0){out+=css.slice(i);break}
  const head=css.slice(i,open);
  // find matching close
  let depth=1,j=open+1;
  while(depth&&j<css.length){if(css[j]==='{')depth++;else if(css[j]==='}')depth--;j++}
  const body=css.slice(open+1,j-1);
  const lead=head.match(/^\s*/)[0];
  const h=head.trim();
  const at=h.replace(/\/\*[\s\S]*?\*\//g,'').trim();
  if(/^@(media|supports|container)\b/.test(at)){
   const cond=at.replace(/^@(media|supports|container)\s*/,'');
   const inner=prune(body,(prefix?prefix+'|':'')+norm(cond));
   if(inner.trim())out+=lead+h+'{'+inner+'}';
  }else if(at.startsWith('@')){out+=lead+h+'{'+body+'}'}
  else{
   const key=(prefix?prefix+'|':'')+norm(h);
   if(removeN.has(key)){
    hit.add(key);removedCount++;
    // keep a comment that sat in front of the rule
    const comments=h.match(/\/\*[\s\S]*?\*\//g);
    if(comments)out+=lead+comments.join('\n');
   }
   else out+=lead+h+'{'+body+'}';
  }
  i=j;
 }
 return out;
}
for(const f of ['studio-core.css','seq-ui.css']){
 const path=new URL('../../src/'+f,import.meta.url);
 const css=readFileSync(path,'utf8');
 writeFileSync(path,prune(css,'').replace(/\n{3,}/g,'\n\n'));
}
console.log('removed',removedCount,'of',removeN.size,'unmatched:',[...removeN].filter(k=>!hit.has(k)).slice(0,15));
