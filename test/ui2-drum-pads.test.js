import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {padText,PAD_SID,PADS_KEY} from '../src/ui2/drum-pads.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('pads: Kick SID 4, Snare SID 5, both hats SID 6',()=>{
 assert.deepEqual(PAD_SID,{kick:4,sn:5,ch:6,oh:6});
 assert.equal(PADS_KEY,'project6581.ui2-pads');
});

test('a muted or soloed-out lane says so and still plays',()=>{
 assert.deepEqual(padText('kick',{}),{sub:'SID 4',label:'Kick pad, SID 4'});
 assert.deepEqual(padText('ch',{mute:{ch:true}}),{sub:'SID 6 · muted in pattern',label:'Closed hat pad, SID 6, muted in pattern, still plays'});
 assert.equal(padText('sn',{solo:{kick:true}}).sub,'SID 5 · soloed out in pattern');
 assert.equal(padText('kick',{solo:{kick:true}}).sub,'SID 4');
});

test('a pad plays on pointerdown through the studio audition, keyboard activation too',()=>{
 const src=read('src/ui2/drum-pads.js');
 assert.match(src,/const hit=\(\)=>panel\(\)\?\.dispatchEvent\(new CustomEvent\('drum-audition',\{detail:\{lane\}\}\)\);/);
 assert.match(src,/pad\.addEventListener\('pointerdown',event=>\{/);
 assert.match(src,/if\(event\.detail===0\)\{/,'a pointer tap is not played twice');
 assert.match(read('src/sid-studio.js'),/if\(\['kick','sn','ch','oh'\]\.includes\(lane\)\)auditionDrumLane\(lane\);/);
});

test('Pads hide the keyboard, play target and octave in place; the monitor view wins',()=>{
 const css=read('src/ui2/pages.css');
 assert.match(css,/\.ss-shell-drawer\.is-pads>#keyboard\{display:none\}/);
 assert.match(css,/\.ss-shell-drawer\.is-pads :is\(\.ss-shell-play,\.ss-shell-octave\)\{visibility:hidden\}/);
 assert.match(read('src/ui2/drum-pads.js'),/const showPads=mode==='pads'&&!collapsed;/);
 assert.ok(!read('src/ui2/drum-pads.js').includes('keyboard.hidden'),'never sets #keyboard hidden (that is the monitor switch)');
 const boot=read('src/studio-bootstrap.js');
 assert.ok(boot.indexOf('if(version!==2)return;')<boot.indexOf('drum-pads.js'));
});
