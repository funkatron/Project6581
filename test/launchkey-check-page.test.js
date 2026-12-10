import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LANE_COLOURS,PLAYHEAD_ON,PLAYHEAD_OFF} from '../src/launchkey-pad-sequencer.js';

const page=readFileSync(new URL('../src/tools/launchkey-check.html',import.meta.url),'utf8');

test('the Launchkey check page sends the DAW mode messages the app uses and leaves DAW mode on close',()=>{
 for(const bytes of ['9F 0C 7F','BF 09 00','BF 03 01','BF 03 02','9F 0C 00'])assert.ok(page.includes('data-send="'+bytes+'"'),bytes);
 assert.match(page,/addEventListener\('pagehide',\(\)=>\{if\(entered\)try\{out\(\)\?\.send\(\[0x9f,0x0c,0x00\]\)\}catch\{\}\}\)/);
 assert.match(page,/requestMIDIAccess\(\{sysex\}\)/);
 assert.match(page,/\$\('connect'\)\.addEventListener\('click',\(\)=>connect\(false\)\)/,'plain connect asks no SysEx');
});

test('the check page shows swatches for every shade the pad sequencer uses',()=>{
 const hints=/const PALETTE_HINT=\{([^}]*)\}/.exec(page)[1];
 const indices=new Set([...hints.matchAll(/(\d+):'/g)].map(m=>Number(m[1])));
 for(const {on,off} of Object.values(LANE_COLOURS)){assert.ok(indices.has(on),String(on));assert.ok(indices.has(off),String(off))}
 assert.ok(indices.has(PLAYHEAD_ON)&&indices.has(PLAYHEAD_OFF));
});
