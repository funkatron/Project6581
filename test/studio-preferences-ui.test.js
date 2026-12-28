import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const studio=readFileSync(new URL('../src/sid-studio.js',import.meta.url),'utf8');
const prefs=readFileSync(new URL('../src/studio-preferences-ui.js',import.meta.url),'utf8');

test('system preferences dialog mounts from studio',()=>{
 assert.match(studio,/import \{mountPreferencesDialog[,}]/);
 assert.match(studio,/mountPreferencesDialog\(\$\)/);
 assert.match(prefs,/dialog\.showModal\(\)/);
});
test('studio routes drum steps and grid taps to the worklet while the audio clock plays the drums',()=>{
 assert.match(studio,/if\(drum\.worklet\)\{for\(const hit of hits\)bumpDrumBusMeter\(hit\.lane\);return\}/);
 assert.match(studio,/triggerDrumLane:auditionDrumLane,/);
 assert.match(studio,/workletDrums:\(\)=>Boolean\(sidAudio\)&&drumsOnAudioClock\(\),/);
});
