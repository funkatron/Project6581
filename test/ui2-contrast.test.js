import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// U9: WCAG contrast for the v2 design tokens, light and dark themes.
const css=readFileSync(new URL('../src/ui2/tokens.css',import.meta.url),'utf8');
function theme(selector){
 const start=css.indexOf(selector+'{');
 assert.ok(start>=0,'missing '+selector);
 const body=css.slice(start+selector.length+1,css.indexOf('}',start));
 const tokens={};
 for(const match of body.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})\b/gi))tokens[match[1]]=match[2];
 return tokens;
}
function luminance(hex){
 const [r,g,b]=[1,3,5].map(i=>{const c=parseInt(hex.slice(i,i+2),16)/255;return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4});
 return r*0.2126+g*0.7152+b*0.0722;
}
export function ratio(a,b){
 const [hi,lo]=[luminance(a),luminance(b)].sort((x,y)=>y-x);
 return (hi+0.05)/(lo+0.05);
}
// [foreground, background, minimum]: 4.5 for text, 3 for focus rings and large/bold UI text.
const PAIRS=[
 ['ink','panel',4.5],['ink','panel-raised',4.5],['ink-muted','panel',4.5],['ink-muted','panel-raised',4.5],
 ['ink','case',4.5],['block-ink','block',4.5],['bar-ink','bar',4.5],['control-ink','control',4.5],
 ['sid1-ink','panel',4.5],
 ['focus','panel',3],['focus','case',3]
];
// Hand-written overrides in components-local.css win over the generated tokens.
const local=readFileSync(new URL('../src/ui2/components-local.css',import.meta.url),'utf8');
const overrides={};
for(const match of local.matchAll(/:root,:root\[data-ui-theme="dark"\]\{([^}]*)\}/g))
 for(const token of match[1].matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})\b/gi))overrides[token[1]]=token[2];
const light={...theme(':root'),...overrides};
const dark={...light,...theme(':root[data-ui-theme="dark"]'),...overrides};
test('the header-text contrast override is in place',()=>assert.equal(overrides['block-ink'],'#ffffff'));
for(const [name,tokens] of [['light',light],['dark',dark]]){
 test('v2 '+name+' theme text and focus colours meet WCAG contrast',()=>{
  for(const [fg,bg,min] of PAIRS){
   assert.ok(tokens[fg]&&tokens[bg],name+': tokens '+fg+' and '+bg);
   const value=ratio(tokens[fg],tokens[bg]);
   assert.ok(value>=min,name+': '+fg+' on '+bg+' is '+value.toFixed(2)+':1, needs '+min+':1');
  }
 });
}

// The SID columns are tinted: 18 % of their colour in the panel's (SYNTH, DRUMS).
const TINT=0.18;
function tinted(colour,panel){
 const part=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)),under=part(panel);
 return '#'+part(colour).map((value,i)=>Math.round(value*TINT+under[i]*(1-TINT)).toString(16).padStart(2,'0')).join('');
}
for(const [name,tokens] of [['light',light],['dark',dark]]){
 test('v2 '+name+' theme labels can be read on the tinted SID columns',()=>{
  const pairs=[...['sid1','sid2','sid3','drum-kick','drum-snare','drum-hat'].map(column=>['ink-muted',column]),...['sid1','sid2','sid3'].map(column=>[column+'-ink',column])];
  for(const [fg,column] of pairs){
   const value=ratio(tokens[fg],tinted(tokens[column],tokens.panel));
   assert.ok(value>=4.5,name+': '+fg+' on the '+column+' column is '+value.toFixed(2)+':1');
  }
 });
}

const pages=readFileSync(new URL('../src/ui2/pages.css',import.meta.url),'utf8');
test('the pitch designer\'s tabs can be read, chosen or not, in both themes',()=>{
 const ink=pages.match(/\.ss-pitchsheet__tab\[aria-selected=true\]\{[^}]*?[^-]color:(#[0-9a-f]{6})/i)?.[1];
 assert.ok(ink,'a chosen tab has one text colour');
 const tints=[...pages.matchAll(/\.ss-pitchsheet__tab--(\w+)\{--tab-tint:(#[0-9a-f]{6})\}/gi)];
 assert.deepEqual(tints.map(match=>match[1]),['sid1','sid2','sid3','kick','snare','hat']);
 for(const [,tab,tint] of tints){
  assert.ok(ratio(ink,tint)>=4.5,tab+' chosen: '+ratio(ink,tint).toFixed(2)+':1');
  for(const tokens of [light,dark])assert.ok(ratio(tint,tokens.bar)>=4.5,tab+' not chosen: '+ratio(tint,tokens.bar).toFixed(2)+':1');
 }
});

test('what is off or unused dims its faders, never their names and values',()=>{
 for(const css of [local,pages])for(const [,selectors,body] of css.replace(/\/\*[\s\S]*?\*\//g,'').matchAll(/([^{}]+)\{([^{}]*)\}/g)){
  if(!/opacity:0?\.\d/.test(body))continue;
  for(const selector of selectors.split(','))assert.doesNotMatch(selector.trim(),/(\.ss-fader\.is-disabled|\.is-idle \.ss-dsid__faders|\.seq-step\.is-inactive)$/);
 }
});

test('white text is on --block, not on --accent, where it is 3.74:1',()=>{
 const read=file=>readFileSync(new URL('../src/ui2/'+file,import.meta.url),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
 const rules=file=>[...read(file).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([,selector,body])=>({selector:selector.trim(),body}));
 const filled=file=>rules(file).filter(rule=>/background(-color)?:var\(--accent\)/.test(rule.body)&&!rule.selector.endsWith('::before')).flatMap(rule=>rule.selector.split(',').map(part=>part.trim()));
 for(const file of ['components-local.css','shell.css','pages.css','loading-sheet.css'])assert.deepEqual(filled(file),[],file);
 // components.css is generated from the design system's file: components-local.css puts it right.
 const corrected=rules('components-local.css').filter(rule=>/background:var\(--block\)/.test(rule.body)).flatMap(rule=>rule.selector.split(',').map(part=>part.trim()));
 for(const selector of filled('components.css'))assert.ok(corrected.includes(selector),selector+' is corrected');
});

test('the Rec button is red while it records, and its countdown can be read',()=>{
 const shell=readFileSync(new URL('../src/ui2/shell.css',import.meta.url),'utf8');
 const rule=shell.match(/#recordToggle[^{}]*\[data-recording="?true"?\][^{}]*\{([^}]*)\}/)?.[1]??'';
 const background=rule.match(/background:(#[0-9a-f]{6})/i)?.[1],color=rule.match(/(?:^|;)color:(#[0-9a-f]{6})/i)?.[1];
 assert.ok(background&&color,'the top bar has a rule of its own for it, because its button style wins over v1-base.css');
 const [red,green,blue]=[1,3,5].map(i=>parseInt(background.slice(i,i+2),16));
 assert.ok(red>2*green&&red>2*blue,background+' is red');
 assert.ok(ratio(color,background)>=4.5,color+' on '+background+' is '+ratio(color,background).toFixed(2)+':1');
});

test('SID card sliders have accessible names (U9 audit: drum SID Pan was unnamed)',()=>{
 const src=readFileSync(new URL('../src/sid-engine-panels-ui.js',import.meta.url),'utf8');
 assert.match(src,/input\.setAttribute\('aria-label','SID '\+\(index\+1\)\+' '\+labelText\);/);
 assert.ok(readFileSync(new URL('../scripts/ui2-a11y-audit.mjs',import.meta.url),'utf8').includes('UNNAMED'));
});
