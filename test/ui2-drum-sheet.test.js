// DRUMS chip panel (S4, src/ui2/drum-sheet.js): source checks. Behaviour is checked in the
// browser smoke (scripts/browser-smoke.mjs, DRUMS block); the test fake DOM has no selectors.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('the panel adopts the v1 drum LFO panel',()=>{
 const src=read('src/ui2/drum-sheet.js');
 assert.match(src,/\$\('drumLfoControls'\)/,'LFO: the drum LFO panel, id kept');
 // The drum LFO panel shows the selected bus: the v1 tab is selected before adopting.
 assert.match(src,/if\(kind==='lfo'\)\$\('drumBusTab'\+bus\)\?\.click\(\);\n   adopt\(\);/);
});

test('the panel re-adopts after v1 rebuilds, and closes by Esc from anywhere, Close or the scrim',()=>{
 const src=read('src/ui2/drum-sheet.js');
 assert.match(src,/\{target:\$\('drumPanel'\),event:'drum-sids-rendered'\}/,'DRUMS: the drum cards rebuild');
 assert.match(src,/rebuilt\?\.target\?\.addEventListener\(rebuilt\.event,\(\)=>\{if\(kind!=='lfo'\)adopt\(\)\}\)/);
 assert.match(src,/addEventListener\('drum-lfo-rendered',\(\)=>\{if\(kind==='lfo'\)adopt\(\)\}\)/);
 assert.match(src,/doc\.addEventListener\('keydown',onDocKey\)/);
 assert.match(src,/doc\.removeEventListener\('keydown',onDocKey\)/);
 assert.match(src,/close\.addEventListener\('click',\(\)=>api\.close\(\)\)/);
 assert.match(src,/scrim\.addEventListener\('click',\(\)=>api\.close\(\)\)/);
 assert.match(src,/back\?\.focus\?\.\(\)/,'focus returns to the chip');
});

test('the DRUMS page opens the pitch sheet from Pitch and the panel from the LFO chip',()=>{
 const page=read('src/ui2/page-drums.js');
 assert.match(page,/sheet=createDrumSheet\(\{host:page,\$,onHelp,doc,win\}\)/);
 // Pitch opens the SYNTH pitch sheet (SID 4–6 tabs, no vibrato group, plus the offset slider);
 // the LFO chip opens the drum panel.
 assert.match(page,/kind==='penv'\?pitch\?\.open\(bus,from\):sheet\?\.open\(kind,bus,from\)/);
 assert.match(page,/pitch=createPitchSheet\(\{doc,host:page,onHelp,vibrato:false,idPrefix:'ui2DrumPitchTab',/);
 assert.match(page,/querySelector\('\.drum-bus-pitch \.pitch-envelope-editor'\)/);
 assert.match(page,/pitch\??\.adoptOffset\(sid\.spec\.bus,sid\.col\.offsetSelect\)/);
 const col=read('src/ui2/drum-sid-column.js');
 // The Pitch button keeps reading the offset and shape after those selects move into the sheet.
 assert.match(col,/let card=null,hatLane='ch',templateSelect=null,offsetSelect=null;/);
});

test('Pulse opens above its chip; LFO opens beside its SID column and stays inside the page',async()=>{
 const {placeDrumSheet}=await import('../src/ui2/drum-sheet.js');
 const host={left:10,right:1010,top:100,bottom:700};
 const chip={left:300,right:380,top:640,bottom:670};
 assert.deepEqual(placeDrumSheet({kind:'pulse',host,chip,width:200,height:150}),{left:290,bottom:66,side:'bottom'});
 // Room on the right of the column: open there, bottom level with the chip.
 const first={left:20,right:340,top:400,bottom:680};
 assert.deepEqual(placeDrumSheet({kind:'lfo',host,chip,column:first,width:160,height:220}),{left:336,bottom:30,side:'left'});
 // Last column: no room on the right, so it opens on the left.
 const last={left:680,right:1000,top:400,bottom:680};
 const spot=placeDrumSheet({kind:'lfo',host,chip:{left:900,right:990,top:640,bottom:670},column:last,width:160,height:220});
 assert.equal(spot.left,680-10-160-6);
 assert.equal(spot.side,'right','the arrow sits on the right edge, at the column');
 // Never outside the page, whatever the sizes.
 const tall=placeDrumSheet({kind:'lfo',host,chip,column:first,width:160,height:580});
 assert.ok(tall.bottom>=8&&tall.bottom+580<=600-8);
 const wide=placeDrumSheet({kind:'pulse',host,chip:{left:950,right:1000,top:640,bottom:670},width:200,height:100});
 assert.ok(wide.left+200<=1000-8);
});

test('SYNTH reuses the steps pop-up for SID 1–3, beside its oscillator group',()=>{
 const page=read('src/ui2/page-synth.js');
 assert.match(page,/createDrumSheet\(\{host:page,\$,onHelp,doc,win,/);
 assert.match(page,/column:'\.ss-synth-group'/);
 assert.match(page,/rerender:false,help:\{steps:'synth-wave-steps'\}/);
 // The page adopts the rebuilt cards first, then the open pop-up takes the new steps.
 assert.match(page,/adopted=adoptAll\(\);bindBandInputs\(\);updateBands\(\);stepsSheet\.refresh\(\)/);
 assert.match(page,/stepsSheet\.open\('steps',chip,step\)/);
 // Lit from the editor's own On, on every change.
 assert.match(page,/steps\.addEventListener\('drum-steps-change',lit\)/);
 const sheet=read('src/ui2/drum-sheet.js');
 // A SID's steps come back after another SID's pop-up took them out of the page.
 assert.match(sheet,/const set=findSteps\(bus\)\?\?stepSets\[bus\];/);
});
