// DRUMS chip panel (S4, src/ui2/drum-sheet.js): source checks. Behaviour is checked in the
// browser smoke (scripts/browser-smoke.mjs, DRUMS block); the test fake DOM has no selectors.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('the panel adopts the v1 nodes for each chip kind',()=>{
 const src=read('src/ui2/drum-sheet.js');
 assert.match(src,/PULSE_FADERS=\['Pulse width','PWM depth','PWM rate \(Hz\)'\]/,'Pulse: the three pulse ranges');
 assert.match(src,/\$\('drumLfoControls'\)/,'LFO: the drum LFO panel, id kept');
 // The drum LFO panel shows the selected bus: the v1 tab is selected before adopting.
 assert.match(src,/if\(kind==='lfo'\)\$\('drumBusTab'\+bus\)\?\.click\(\);\n   adopt\(\);/);
});

test('the panel re-adopts after v1 rebuilds, and closes by Esc from anywhere, Close or the scrim',()=>{
 const src=read('src/ui2/drum-sheet.js');
 assert.match(src,/panel\?\.addEventListener\('drum-sids-rendered',\(\)=>\{if\(kind!=='lfo'\)adopt\(\)\}\)/);
 assert.match(src,/addEventListener\('drum-lfo-rendered',\(\)=>\{if\(kind==='lfo'\)adopt\(\)\}\)/);
 assert.match(src,/doc\.addEventListener\('keydown',onDocKey\)/);
 assert.match(src,/doc\.removeEventListener\('keydown',onDocKey\)/);
 assert.match(src,/close\.addEventListener\('click',\(\)=>api\.close\(\)\)/);
 assert.match(src,/scrim\.addEventListener\('click',\(\)=>api\.close\(\)\)/);
 assert.match(src,/back\?\.focus\?\.\(\)/,'focus returns to the chip');
});

test('the DRUMS page opens the panel from the column chips; a disabled chip does nothing',()=>{
 const page=read('src/ui2/page-drums.js');
 assert.match(page,/sheet=createDrumSheet\(\{host:page,\$,onHelp,doc,win\}\)/);
 // P.Env opens the SYNTH pitch sheet (SID 4–6 tabs, no vibrato group); Pulse and LFO the drum panel.
 assert.match(page,/kind==='penv'\?pitch\?\.open\(bus,from\):sheet\?\.open\(kind,bus,from\)/);
 assert.match(page,/pitch=createPitchSheet\(\{doc,host:page,onHelp,vibrato:false,idPrefix:'ui2DrumPitchTab',/);
 assert.match(page,/querySelector\('\.drum-bus-pitch \.pitch-envelope-editor'\)/);
 const col=read('src/ui2/drum-sid-column.js');
 assert.match(col,/if\(c\.button\.getAttribute\('aria-disabled'\)==='true'\)return;/);
 // Chips keep reading the shape and pulse after those nodes move into the panel.
 assert.match(col,/let card=null,hatLane='ch',templateSelect=null,pulseInput=null;/);
});

test('Pulse is a small pop-up above its chip; LFO stays the wide panel',()=>{
 const src=read('src/ui2/drum-sheet.js');
 assert.match(src,/const pop=kind==='pulse';\n   sheet\.classList\.toggle\('ss-dsheet--pop',pop\);/);
 assert.match(src,/sheet\.style\.setProperty\('bottom',Math\.round\(box\.bottom-chipBox\.top\+6\)\+'px'\)/);
});
