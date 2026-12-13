// UI redesign U0: list every control in the running app so the v2 layout can
// adopt each one (see agents/ui2-architecture.md). Optional tool, not part of
// `npm test`.
//
// Usage:
//   node scripts/ui-inventory.mjs                      # boots the app with Playwright (Chromium)
//   node scripts/ui-inventory.mjs --collected rows.json # render from rows already collected
//   options: --out agents/ui2-control-inventory.md  --json rows.json (also save raw rows)
//
// Playwright is not a repo dependency; install it ad hoc as for scripts/browser-smoke.mjs.
import {readFileSync,writeFileSync,readdirSync,statSync} from 'node:fs';
import {createServer} from 'node:http';
import {join,dirname,extname,relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=join(dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2);
const arg=name=>{const i=args.indexOf(name);return i>=0?args[i+1]:undefined};
const outPath=arg('--out')||join(root,'agents/ui2-control-inventory.md');

const REGION_ORDER=['header','tabbar','statusbar','voicePanel','lfoPanel','playPanel','drumPanel',
 'fxPanel','keyboardPanel','presetDialog','preferencesDialog','studioHelp','diagPanel','other'];
const REGION_TITLE={
 header:'Header (top bar)',tabbar:'Tab bar',statusbar:'Status bar',voicePanel:'SYNTH (#voicePanel)',
 lfoPanel:'LFOs (#lfoPanel, moves to SYNTH in v2)',playPanel:'SEQ (#playPanel)',drumPanel:'DRUMS (#drumPanel)',
 fxPanel:'FX (#fxPanel)',keyboardPanel:'Keyboard drawer (#keyboardPanel)',presetDialog:'Preset library dialog',
 preferencesDialog:'Preferences dialog',studioHelp:'Help dialog',diagPanel:'Diagnostics',other:'Other'
};
// The tab buttons of v1 (LFOs moved into SYNTH, so there is no LFO tab).
const TABS=['tabPlay','tabDrum','tabFx','tabVoice'];
const GROUP_MIN=2;

function listFiles(dir,exts){
 const out=[];
 for(const name of readdirSync(dir)){
  const path=join(dir,name);
  if(statSync(path).isDirectory())continue;
  if(exts.includes(extname(name)))out.push(path);
 }
 return out;
}

function loadSources(){
 const read=files=>files.map(path=>({path:relative(root,path),text:readFileSync(path,'utf8')}));
 return {
  src:read([...listFiles(join(root,'src'),['.js']),join(root,'index.html')]),
  test:read(listFiles(join(root,'test'),['.js','.mjs']))
 };
}

const escapeRe=text=>text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');

/** Events bound directly by id: $('id').addEventListener('x' / getElementById('id')... / querySelector('#id')... */
export function directEvents(id,sources){
 const events=new Set();
 const ref='(?:\\$\\([\'"]'+escapeRe(id)+'[\'"]\\)|getElementById\\([\'"]'+escapeRe(id)+'[\'"]\\)|querySelector\\([\'"]#'+escapeRe(id)+'[\'"]\\))';
 const re=new RegExp(ref+'\\??\\.addEventListener\\([\'"](\\w+)[\'"]','g');
 for(const {text} of sources){
  for(const m of text.matchAll(re))events.add(m[1]);
 }
 return [...events].sort();
}

/** Files that mention the id as a string literal or selector. */
export function filesMentioning(id,sources){
 const re=new RegExp('[\'"`#]'+escapeRe(id)+'[\'"`\\s\\]),.:]');
 return sources.filter(({text})=>re.test(text)).map(({path})=>path.replace(/^(src|test)\//,''));
}

const camel=name=>name.replace(/-([a-z])/g,(_,c)=>c.toUpperCase());

/** Source modules that build a control without an id: by data attribute (name and value) or first class. */
function sourceModules(row,sources){
 const js=sources.filter(({path})=>path.startsWith('src/')&&path.endsWith('.js'));
 const tests=[];
 for(const [attr,value] of Object.entries(row.data)){
  if(INSTANCE_ATTRS.has(attr))continue;
  const name=attr.slice(5);
  const attrRe=new RegExp('(?:'+escapeRe(attr)+'|dataset\\.'+escapeRe(camel(name))+')\\b');
  const valueRe=value?new RegExp('[\'"`]'+escapeRe(value)+'[\'"`]'):null;
  tests.push(text=>attrRe.test(text)&&(!valueRe||valueRe.test(text)));
 }
 const token=(row.cls||'').split(/\s+/)[0];
 if(!tests.length&&token){
  const re=new RegExp('[\'"`\\s.]'+escapeRe(token)+'[\'"`\\s]');
  tests.push(text=>re.test(text));
 }
 if(!tests.length)return [];
 return js.filter(({text})=>tests.every(t=>t(text))).map(({path})=>path.replace(/^src\//,''));
}

const kindOf=row=>row.tag==='input'?row.type:(row.role&&row.tag!=='button'?row.tag+'['+row.role+']':row.tag);
const keyOf=row=>row.id?'#'+row.id:Object.entries(row.data).map(([k,v])=>'['+k+'='+v+']').join('')||
 (row.cls?'.'+row.cls.split(/\s+/)[0]:'')+(row.name?'[name='+row.name+']':'')||
 '[aria-label="'+maskedLabel(row)+'"]';
function rangeOf(row){
 if(row.min!==undefined)return row.min+'–'+row.max+(row.step&&row.step!=='1'?' step '+row.step:'');
 if(row.options)return row.options.length+' options'+(row.options.length?': '+row.options.slice(0,4).join(', ')+(row.options.length>4?', …':''):'');
 return '';
}
const cell=text=>String(text??'').replace(/\|/g,'\\|');

// Data attributes that number an instance (which lane, step, preset, note) rather than
// say what the control is. Controls that differ only in these form one family.
const INSTANCE_ATTRS=new Set(['data-lane','data-id','data-note','data-step','data-on','data-help-bound','data-state','data-bus']);
// Controls with no identifying attribute or class are told apart by their label,
// with numbers masked so "LFO 1 Rate" and "LFO 2 Rate" form one family.
const maskedLabel=row=>row.label.replace(/\d+/g,'#');
const identityOf=row=>{
 const attrs=Object.entries(row.data).filter(([k])=>!INSTANCE_ATTRS.has(k)).map(([k,v])=>k+'='+v).sort().join(',');
 return attrs||(row.cls?'':'label='+maskedLabel(row));
};
const familyKey=row=>[row.region,row.tag,row.type,row.cls.split(/\s+/)[0]||'',identityOf(row),
 Object.keys(row.data).filter(k=>INSTANCE_ATTRS.has(k)).sort().join(',')].join('|');

/** Collapse families of id-less controls (per-SID copies, grid cells, preset list items). */
export function groupRows(rows){
 const families=new Map();
 for(const row of rows){
  if(row.id)continue;
  const key=familyKey(row);
  if(!families.has(key))families.set(key,[]);
  families.get(key).push(row);
 }
 const out=[];
 const done=new Set();
 for(const row of rows){
  if(done.has(row))continue;
  const family=!row.id&&families.get(familyKey(row));
  if(family&&family.length>=GROUP_MIN){
   family.forEach(r=>done.add(r));
   const scopes={};
   for(const r of family)for(const [k,v] of Object.entries(r.scope||{}))(scopes[k]??=new Set()).add(v);
   out.push({...row,count:family.length,scopes,
    sampleLabels:[...new Set(family.map(r=>r.label).filter(Boolean))].slice(0,3)});
  }else{
   done.add(row);
   out.push({...row,count:1,scopes:Object.fromEntries(Object.entries(row.scope||{}).map(([k,v])=>[k,new Set([v])]))});
  }
 }
 return out;
}

const scopeText=scopes=>Object.entries(scopes||{}).map(([k,set])=>{
 const values=[...set].sort((a,b)=>Number(a)-Number(b)||String(a).localeCompare(String(b)));
 return k+' '+(values.length>4?values[0]+'…'+values.at(-1):values.join(','));
}).join('; ');

export function renderInventory(rows,sources,{date=new Date().toISOString().slice(0,10),commit=''}={}){
 const grouped=groupRows(rows);
 const byRegion=new Map(REGION_ORDER.map(r=>[r,[]]));
 for(const row of grouped)(byRegion.get(row.region)||byRegion.get('other')).push(row);
 const lines=[];
 lines.push('# UI v2 control inventory');
 lines.push('');
 lines.push('Generated by `node scripts/ui-inventory.mjs` on '+date+(commit?' at `'+commit+'`':'')+'. Do not edit by hand; rerun after UI changes.');
 lines.push('');
 lines.push('Captured with the default patch at 1366 × 1024 after visiting every tab. Some controls exist only in some states (for example an LFO shows Rate Hz, or Rate division when Sync is on); they appear as they were at capture.');
 lines.push('');
 lines.push('Every v2 page must adopt each control listed for it (see `agents/ui2-architecture.md`, A2). Columns:');
 lines.push('- **Key**: `#id`, or data attributes / first class for controls built without an id. `×N` = a family of N controls that differ only by which SID, lane, step or item they belong to.');
 lines.push('- **Scope**: the SID engine, drum bus, LFO, lane or step the control (or family) sits under, from ancestor `data-*` attributes.');
 lines.push('- **Events**: events bound directly by id in `src/` (`$(\'id\').addEventListener`). Empty means bound indirectly (delegation or a variable); check the source module before adopting.');
 lines.push('- **Tests**: test files that mention the id. Keep the id and behaviour these rely on.');
 lines.push('');
 lines.push('## Summary');
 lines.push('');
 lines.push('| Region | Controls | With id | Families |');
 lines.push('| --- | ---: | ---: | ---: |');
 for(const region of REGION_ORDER){
  const all=rows.filter(r=>r.region===region);
  if(!all.length)continue;
  const fam=byRegion.get(region).filter(r=>r.count>1).length;
  lines.push('| '+REGION_TITLE[region]+' | '+all.length+' | '+all.filter(r=>r.id).length+' | '+fam+' |');
 }
 lines.push('| **Total** | '+rows.length+' | '+rows.filter(r=>r.id).length+' | |');
 for(const region of REGION_ORDER){
  const list=byRegion.get(region);
  if(!list.length)continue;
  lines.push('');
  lines.push('## '+REGION_TITLE[region]);
  lines.push('');
  lines.push('| Key | Kind | Label | Scope | Range / options | Events | Tests | Source |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
  for(const row of list){
   const key=keyOf(row)+(row.count>1?' ×'+row.count:'');
   const label=row.count>1?(row.sampleLabels.join(' · ')||row.label):row.label;
   const events=row.id?directEvents(row.id,sources.src).join(', '):'';
   const tests=row.id?filesMentioning(row.id,sources.test).join(', '):'';
   const source=row.id?filesMentioning(row.id,sources.src).join(', '):sourceModules(row,sources.src).join(', ');
   lines.push('| '+[key,kindOf(row),label,scopeText(row.scopes),rangeOf(row),events,tests,source].map(cell).join(' | ')+' |');
  }
 }
 lines.push('');
 lines.push('## DOM-walking handlers to check before adopting');
 lines.push('');
 lines.push('Handlers that find related elements by position (`closest`, `parentElement`, sibling access) may break when a control is moved into the v2 layout. Files and counts:');
 lines.push('');
 lines.push('| File | `closest(` | `parentElement` / `parentNode` | sibling access |');
 lines.push('| --- | ---: | ---: | ---: |');
 for(const {path,text} of sources.src){
  if(!path.endsWith('.js'))continue;
  const c=(text.match(/\.closest\(/g)||[]).length;
  const p=(text.match(/\.parent(?:Element|Node)\b/g)||[]).length;
  const s=(text.match(/\.(?:next|previous)ElementSibling\b/g)||[]).length;
  if(c+p+s)lines.push('| '+path.replace(/^src\//,'')+' | '+c+' | '+p+' | '+s+' |');
 }
 lines.push('');
 return lines.join('\n');
}

function serve(dir){
 const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css',
  '.json':'application/json','.wasm':'application/wasm','.svg':'image/svg+xml','.png':'image/png'};
 const server=createServer((req,res)=>{
  const path=join(dir,decodeURIComponent(new URL(req.url,'http://x').pathname).replace(/\/$/,'/index.html'));
  if(!path.startsWith(dir)){res.writeHead(403);res.end();return}
  try{
   const body=readFileSync(path);
   res.writeHead(200,{'content-type':types[extname(path)]||'application/octet-stream'});
   res.end(body);
  }catch{res.writeHead(404);res.end()}
 });
 return new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server)));
}

async function collectWithBrowser(){
 const {chromium}=await import('playwright');
 const server=await serve(root);
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1366,height:1024}});
  await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelectorAll('#keyboard .key').length>=12,null,{timeout:20000});
  for(const tab of TABS)await page.locator('#'+tab).click();
  return await page.evaluate(readFileSync(join(root,'scripts/ui-inventory-collect.js'),'utf8'));
 }finally{
  await browser.close();
  server.close();
 }
}

async function main(){
 const collected=arg('--collected');
 const rows=collected?JSON.parse(readFileSync(collected,'utf8')):await collectWithBrowser();
 if(arg('--json'))writeFileSync(arg('--json'),JSON.stringify(rows,null,1));
 let commit='';
 try{commit=readFileSync(join(root,'.git/HEAD'),'utf8').trim()}catch{}
 if(commit.startsWith('ref: ')){
  try{commit=readFileSync(join(root,'.git',commit.slice(5)),'utf8').trim()}catch{commit=''}
 }
 writeFileSync(outPath,renderInventory(rows,loadSources(),{commit:commit.slice(0,7)}));
 console.log('Wrote '+relative(root,outPath)+' ('+rows.length+' controls)');
}

if(process.argv[1]===fileURLToPath(import.meta.url))await main();
