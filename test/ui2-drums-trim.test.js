// DRUMS: the Drums trim in the DRUM SIDS header and its pop-up (board E, drum Boost removal).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {placeTrimSheet,trimButtonText} from '../src/ui2/drums-trim-sheet.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('the header button shows the trim in dB',()=>{
 assert.equal(trimButtonText('24'),'+24 dB');
 assert.equal(trimButtonText('0'),'+0 dB');
 assert.equal(trimButtonText('-6.5'),'-6.5 dB');
});

test('the pop-up hangs under the button when it fits, else over it, else as low as it can',()=>{
 const host={left:0,top:0,right:1366,bottom:700};
 const button={left:1218,right:1321,top:397,bottom:417};
 assert.deepEqual(placeTrimSheet({host:{...host,bottom:900},button,width:300,height:300}),{left:1021,top:425,side:'top'});
 assert.deepEqual(placeTrimSheet({host,button,width:300,height:300}),{left:1021,top:89,side:'bottom'});
 assert.deepEqual(placeTrimSheet({host:{...host,bottom:500},button,width:300,height:450}),{left:1021,top:42,side:null});
 assert.equal(placeTrimSheet({host:{left:0,top:0,right:400,bottom:900},button:{left:300,right:420,top:10,bottom:30},width:300}).left,92,'kept inside the host');
});

test('the pop-up writes #fxDrumsTrim and follows it; the page mounts it in the DRUM SIDS header',()=>{
 const sheet=read('src/ui2/drums-trim-sheet.js');
 assert.match(sheet,/source\.value=range\.value;\n\s*source\.dispatchEvent\(new Event\(type,\{bubbles:true\}\)\)/);
 assert.match(sheet,/source\?\.addEventListener\('input',sync\)/);
 assert.match(sheet,/\$\('fxPanel'\)\?\.addEventListener\('change',sync\)/);
 assert.match(sheet,/helpButton\.before\(button\)/);
 assert.match(read('src/ui2/page-drums.js'),/createDrumsTrimSheet\(\{host:page,head:sidsModule\.head/);
 // 0.1 dB steps on both chains (Edward, 2026-12-21).
 for(const id of ['fxSynthTrim','fxDrumsTrim'])assert.match(read('index.html'),new RegExp('id="'+id+'"[^>]*step="0\\.1"'));
});
