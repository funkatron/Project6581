import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const studio=readFileSync(new URL('../src/sid-studio.js',import.meta.url),'utf8');

test('drum LFO on cutoff/resonance/volume reaches the drum chip (the worklet skips drum chips)',()=>{
 const update=studio.slice(studio.indexOf('function updateModulation('),studio.indexOf("$('masterBpm').addEventListener('input'"));
 const at=update.indexOf('drumLfoFilterDelta[chip]=moving?delta:undefined;');
 assert.ok(at>0,'the frame loop records each drum chip LFO offset');
 assert.ok(at<update.indexOf('if(uiOnly)return;'),'before the uiOnly return, so it runs every frame');
 assert.match(update,/applyDrumChipFilter\(chip,drumLaneVolume\[chip\]===undefined\?\{\}:\{volume:drumLaneVolume\[chip\]\}\);/);
});

test('drum chip filter adds the LFO offset on top of the bus/lane filter, clamped, and writes only on register change',()=>{
 const apply=studio.slice(studio.indexOf('function applyDrumChipFilter('),studio.indexOf('function applyDrumEngineFilterForLane('));
 assert.match(apply,/filter\.cutoff=Math\.max\(50,Math\.min\(10000,Number\(filter\.cutoff\)\+delta\.cutoff\)\);/);
 assert.match(apply,/filter\.volume=Math\.max\(0,Math\.min\(100,Number\(filter\.volume\)\+delta\.volume\)\);/);
 assert.match(apply,/const stamp=JSON\.stringify\(registers\);/);
 assert.match(studio,/ drumLaneVolume\[chip\]=volume;\n const wrote=applyDrumChipFilter\(chip,\{volume\}\);/);
});
