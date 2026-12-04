// node scripts/ui2-css/prune.mjs <remove.json>: deletes those rules from studio-core.css and seq-ui.css.
// Keys are deadcss.mjs keys (media conditions joined with |). Always screenshot-diff afterwards.
import {readFileSync,writeFileSync} from 'node:fs';
const remove=new Set(JSON.parse(readFileSync(process.argv[2],'utf8')));
const norm=s=>s.replace(/\s+/g,' ').replace(/\s*([>+~,(){}])\s*/g,'$1').replace(/:\s+/g,':').replace(/"/g,"'").trim().toLowerCase();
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
  if(h.startsWith('@media')||h.startsWith('@supports')){
   const cond=h.replace(/^@(media|supports)\s*/,'');
   const inner=prune(body,(prefix?prefix+'|':'')+norm(cond));
   if(inner.trim())out+=lead+h+'{'+inner+'}';
  }else if(h.startsWith('@')){out+=lead+h+'{'+body+'}'}
  else{
   const key=(prefix?prefix+'|':'')+norm(h);
   if(removeN.has(key)){hit.add(key);removedCount++}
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
