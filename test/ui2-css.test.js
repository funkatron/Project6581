import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {generate,scalePx,scopeCss,SCOPE,RENAMED_TOKENS} from '../scripts/sync-ui2-tokens.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
/** Splits a selector list at top-level commas (not inside :is(), :not(), :has()…). */
function splitSelectors(list){
 const out=[];let depth=0,start=0;
 for(let i=0;i<list.length;i++){
  if(list[i]==='(')depth++;
  else if(list[i]===')')depth--;
  else if(list[i]===','&&depth===0){out.push(list.slice(start,i));start=i+1}
 }
 out.push(list.slice(start));
 return out;
}

const ui2Css=readdirSync(new URL('../src/ui2/',import.meta.url)).filter(name=>name.endsWith('.css'));

test('generated tokens.css and components.css match the design/ui2 sources',()=>{
 for(const [path,text] of Object.entries(generate()))assert.equal(read(path),text,path+' is stale: run node scripts/sync-ui2-tokens.mjs');
});

test('no v2 token shares a name with a v1 custom property (v2 tokens sit on :root)',()=>{
 const v1=new Set();
 for(const path of ['src/studio-core.css','src/seq-ui.css']){
  for(const m of read(path).matchAll(/--([a-z0-9-]+)\s*:/g))v1.add(m[1]);
 }
 const v2=[...read('src/ui2/tokens.css').matchAll(/^ --([a-z0-9-]+):/gm)].map(m=>m[1]);
 assert.deepEqual(v2.filter(name=>v1.has(name)),[]);
 assert.ok(v2.includes('ss-bar-h'));
 assert.deepEqual(RENAMED_TOKENS,{'bar-h':'ss-bar-h'});
 assert.doesNotMatch(read('src/ui2/components.css'),/var\(--bar-h\b/);
});

test('every v2 rule is scoped under :root[data-ui="2"]',()=>{
 assert.ok(ui2Css.length>=3);
 for(const name of ui2Css){
  const css=read('src/ui2/'+name).replace(/\/\*[\s\S]*?\*\//g,'');
  assert.doesNotMatch(css,/@media|@supports|@layer/,name+': no at-rules, so every selector below is checked');
  for(const match of css.matchAll(/([^{}]+)\{[^{}]*\}/g)){
   for(const selector of splitSelectors(match[1])){
    assert.ok(selector.trim().startsWith(SCOPE),name+': unscoped selector '+selector.trim());
   }
  }
 }
});

test('every design token becomes a custom property, in both themes for colours',()=>{
 const tokens=JSON.parse(read('design/ui2/tokens.json'));
 const css=read('src/ui2/tokens.css');
 const [light,dark]=css.split(':root[data-ui="2"][data-ui-theme="dark"]');
 for(const token of tokens.color.tokens){
  const name=RENAMED_TOKENS[token.name]??token.name;
  assert.ok(light.includes('--'+name+':'+token.value.light),token.name);
  assert.ok(dark.includes('--'+name+':'+token.value.dark),token.name+' dark');
 }
 for(const token of [...tokens.spacing.tokens,...tokens.radius.tokens])assert.match(light,new RegExp('--'+(RENAMED_TOKENS[token.name]??token.name)+':'));
 assert.match(light,/--u:clamp\(0\.5px, min\(100vw \/ 1366, 100dvh \/ 1024\), 1\.4px\)/);
 assert.match(light,/--fader-pitch:calc\(44 \* var\(--u\)\)/);
});

test('px lengths scale with --u; hairlines keep at least 1px; no transform scaling',()=>{
 assert.equal(scalePx('padding:10px 8px'),'padding:calc(10 * var(--u)) calc(8 * var(--u))');
 assert.equal(scalePx('border:1px solid'),'border:max(1px, calc(1 * var(--u))) solid');
 assert.equal(scalePx('margin-top:-5px'),'margin-top:calc(-5 * var(--u))');
 assert.equal(scalePx('inset:0px'),'inset:0');
 assert.equal(scopeCss('a{x:1}b,c{y:2px}'),scopeCss('a{x:1}b,c{y:2px}'));
 for(const name of ui2Css)assert.doesNotMatch(read('src/ui2/'+name),/transform:\s*scale/,name);
});

test('v1 stylesheets are untouched by v2',()=>{
 for(const path of ['src/studio-core.css','src/seq-ui.css'])assert.doesNotMatch(read(path),/data-ui|ss-/,path);
});
