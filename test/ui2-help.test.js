import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {HELP_CONTENT} from '../src/ui-help-content.js';
import {FX_SECTIONS} from '../src/ui2/fx-logic.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const pages=readdirSync(new URL('../src/ui2/',import.meta.url)).filter(name=>name.endsWith('.js')&&name!=='gallery.js');

test('every v2 module ? opens a help entry (U9)',()=>{
 const keys=new Set();
 for(const name of pages){
  for(const match of read('src/ui2/'+name).matchAll(/helpKey:'([a-z0-9-]+)'(?!\+)/g))keys.add(match[1]);
  for(const match of read('src/ui2/'+name).matchAll(/(?:openHelp|onHelp\?\.)\('([a-z0-9-]+)'\)/g))keys.add(match[1]);
 }
 for(const spec of FX_SECTIONS)keys.add('fx-'+spec.key);
 // The DRUMS chip panel's help keys (drum-sheet.js HELP map).
 for(const key of read('src/ui2/drum-sheet.js').match(/const HELP=\{([^}]+)\}/)[1].match(/'([a-z0-9-]+)'/g))keys.add(key.replace(/'/g,''));
 // The SYNTH Step pop-up's own help key.
 for(const match of read('src/ui2/page-synth.js').matchAll(/help:\{steps:'([a-z0-9-]+)'\}/g))keys.add(match[1]);
 assert.ok(keys.size>=19,'found the module help keys');
 for(const key of keys){
  const entry=HELP_CONTENT[key];
  assert.ok(entry,'help entry for '+key);
  assert.ok(entry.title&&entry.bullets.length>0,key+' has a title and text');
 }
});

test('FX sections and the DRUMS modules and panel each have their own help',()=>{
 assert.match(read('src/ui2/page-fx.js'),/helpKey:'fx-'\+spec\.effect/);
 assert.match(read('src/ui2/drum-sheet.js'),/help\.addEventListener\('click',\(\)=>onHelp\?\.\(helpKeys\[kind\]\?\?'drum-sids'\)\)/);
 const drums=read('src/ui2/page-drums.js');
 // Lane levels moved into the Pattern lane heads (drum-seq help covers them).
 assert.doesNotMatch(drums,/title:'Lane levels'/);
 assert.match(drums,/title:'Drum SIDs',helpKey:'drum-sids'/);
});

test('help text matches the current drums (no SID-4-only wording, no plan codes)',()=>{
 for(const key of ['drum-seq','keyboard','drum-bus-kick','drum-bus-sn','drum-bus-hat','drum-sids','drum-lfo']){
  const text=HELP_CONTENT[key].bullets.join(' ');
  assert.doesNotMatch(text,/on SID 4\.|\bP8\b|long-press/i,key);
 }
});

test('the help popup uses the design system under ?ui=2, and hides Go to controls there',()=>{
 const css=read('src/ui2/shell.css');
 assert.match(css,/(?:^|[},\n])\.help-popover\{[^}]*background:var\(--panel\);color:var\(--ink\)/);
 assert.match(css,/(?:^|[},\n])\.help-popover-header\{[^}]*background:var\(--block\);color:var\(--block-ink\)/);
 assert.match(css,/(?:^|[},\n])\.help-popover-go\{[^}]*background:var\(--panel-raised\)/);
 assert.match(read('src/ui-help-dialog.js'),/go\.hidden=true/);
});
