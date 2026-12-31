import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {seqReadoutText,formatOffset} from '../src/ui2/page-seq.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('SEQ readout text: short Plays on and Custom; offsets signed',()=>{
 assert.equal(seqReadoutText('arpRoute',{value:'all',textContent:'All (shared voices)'}),'All');
 assert.equal(seqReadoutText('gameRoute',{value:'layer',textContent:'Layer (per SID)'}),'Layer');
 assert.equal(seqReadoutText('gameRoute',{value:'sid2',textContent:'SID 2'}),'SID 2');
 assert.equal(seqReadoutText('gameArpStyle',{value:'custom',textContent:'Custom steps'}),'Custom');
 assert.equal(seqReadoutText('arpPattern',{value:'updown',textContent:'Up / Down'}),'Up / Down');
 assert.deepEqual([0,12,-5,'x'].map(formatOffset),['0','+12','-5','—']);
});

test('SEQ page adopts every #playPanel control and re-skins the steps after each render',()=>{
 const page=read('src/ui2/page-seq.js');
 for(const id of ['arpOn','arpPattern','arpRate','arpGameTrigger','arpRoute','gameArpOn','arpSync','gameArpStyle','seqLength','gameRate','gameRoute','seqRun','seqStop','seqReset','arpClear','seqStatus','arpStatus','seqGrid','playPanel'])
  assert.ok(page.includes("'"+id+"'"),id);
 assert.match(page,/grid\.addEventListener\('seq-steps-rendered',skinSteps\)/);
 assert.match(read('src/performance-play.js'),/\$\('seqGrid'\)\.dispatchEvent\?\.\(new Event\('seq-steps-rendered'\)\)/);
 assert.match(page,/steps\.body\.append\(grid,foot\)/,'cells stay in #seqGrid: the playing-step highlight finds them by index');
 assert.match(page,/panel\.prepend\(page\)/,'inside #playPanel: edits still mark the patch unsaved');
 const boot=read('src/studio-bootstrap.js');
 assert.ok(boot.indexOf('if(version!==2)return;')<boot.indexOf('page-seq.js'));
 assert.match(read('src/ui2/pages.css'),/\.ss-seq \.seq-step\[hidden\]\{display:flex !important\}/,'all 16 steps stay on screen');
 // Dimmed faders, readable text (Edward, 2026-12-31; the whole step was dimmed before).
 assert.match(read('src/ui2/pages.css'),/\.seq-step\.is-inactive \.ss-fader__slot[^{}]*\{opacity:\.35/);
 assert.match(page,/if\(inactive\)cell\.setAttribute\('inert',''\);else cell\.removeAttribute\('inert'\)/,'inactive steps cannot be touched or focused');
});
