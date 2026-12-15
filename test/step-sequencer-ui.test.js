import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const css=readFileSync(new URL('../src/v1-base.css',import.meta.url),'utf8');
const script=readFileSync(new URL('../src/sid-studio.js',import.meta.url),'utf8');
const keyboard=readFileSync(new URL('../src/keyboard-input.js',import.meta.url),'utf8');

test('the Arp/Seq workspace is usable and the original Sound controls remain',()=>{
 assert.ok(script,'App module must exist');
 const syntax=spawnSync(process.execPath,['--input-type=module','--check'],{input:script,encoding:'utf8'});
 assert.equal(syntax.status,0,syntax.stderr);
 for(const id of ['tabVoice','tabPlay','voicePanel','playPanel','seqNatives','seqGrid','seqRun','seqStop',
  'seqLength','seqReset','gameArpOn','gameArpStyle','arpSync','arpLatch','gameRate',
  'keyboardPanel','keyboardToggle','keyboard','presetOpen','sidStart','recordToggle'])
  assert.match(html,new RegExp('id="'+id+'"'));
 assert.doesNotMatch(html,/<style>/);
 assert.match(html,/src\/v1-base\.css\?v=__BUILD_ID__/);
 assert.match(css,/\.workspace\[data-tab="play"\] \.voice-panel\{display:none!important\}/);
 const play=html.slice(html.indexOf('id="playPanel"'),html.indexOf('id="drumPanel"'));
 assert.equal(play.includes('LFO'),false,'the Arp panel does not mention LFOs');
});

// Step editor controls, step edits, rests, gate timers, Preview/Stop and fast gates:
// behavioral tests in test/performance-transport.test.js.
test('keyboard remains full width and can collapse without stopping preview',()=>{
 assert.match(css,/#keyboard\[hidden\]\{display:none!important\}/);
 assert.match(html,/id="keyboardToggle" aria-expanded="true"/);
 assert.match(keyboard,/function setKeyboardVisible\(visible\)\{/);
 assert.match(keyboard,/for\(const note of transport\.held\)keyUp\(note\)/);
 assert.match(keyboard,/setItem\('project6581\.keyboard-visible'/);
 assert.match(keyboard,/\$\('keyboard'\)\.hidden=!visible/);
});

test('preset settings include the editable phrase and restore its controls',()=>{
 assert.match(script,/rate:Number\(\$\('gameRate'\)\.value\),sequence:transport\.sequence/);
 assert.match(script,/transport\.setSequence\(validateSequence\(next\.performance\.game\.sequence\)\)/);
 assert.match(script,/renderSequenceSteps\(\)/);
});

