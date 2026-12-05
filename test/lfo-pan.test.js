import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const studio=readFileSync(new URL('../src/sid-studio.js',import.meta.url),'utf8');

test('LFO → Pan reaches the chip from the frame loop, not only the slider (owner bug, 2026-12-04)',()=>{
 const update=studio.slice(studio.indexOf('function updateModulation('),studio.indexOf("$('masterBpm').addEventListener('input'"));
 const send=update.indexOf('sendChipPan(chip,engineModValues[chip].pan)');
 assert.ok(send>0,'updateModulation posts the modulated pan');
 assert.ok(send<update.indexOf('if(uiOnly)return;'),'before the uiOnly return, so the rAF loop moves the pan');
 assert.doesNotMatch(update,/sidAudio\?\.setPan\?\./,'all pan writes go through sendChipPan');
});

test('modulated pan is only posted when the rounded value changes; a new engine resends the base',()=>{
 assert.match(studio,/function sendChipPan\(chip,pan\)\{\n const value=Math\.round\(pan\);\n if\(sentChipPan\[chip\]===value\)return;/);
 assert.match(studio,/function syncEnginePans\(\)\{\n sentChipPan\.length=0;/);
});
