import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSynthSidMuteState,silencedSynthSids} from '../src/synth-sid-mute.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('silenced: mute silences one SID; any solo silences the SIDs not soloed',()=>{
 assert.deepEqual(silencedSynthSids({mute:[false,false,false],solo:[false,false,false]}),[false,false,false]);
 assert.deepEqual(silencedSynthSids({mute:[false,true,false],solo:[false,false,false]}),[false,true,false]);
 assert.deepEqual(silencedSynthSids({mute:[false,false,false],solo:[true,false,false]}),[false,true,true]);
 assert.deepEqual(silencedSynthSids({mute:[false,false,false],solo:[true,false,true]}),[false,true,false]);
 assert.deepEqual(silencedSynthSids({mute:[true,false,false],solo:[true,false,false]}),[true,true,true],'mute wins over solo');
});

test('state: toggles notify once per change, ignore other chips and no-ops',()=>{
 const state=createSynthSidMuteState();
 const seen=[];
 const stop=state.subscribe(s=>seen.push(s.silenced.join('')));
 assert.equal(state.toggleSolo(1),true);
 assert.equal(state.setSolo(1,true),false,'no change, no event');
 assert.equal(state.toggleMute(3),false,'drum SIDs are not part of synth mute/solo');
 assert.equal(state.toggleMute(-1),false);
 state.toggleMute(1);
 state.setSolo(1,false);
 stop();
 state.toggleMute(0);
 assert.deepEqual(seen,['truefalsetrue','truetruetrue','falsetruefalse']);
 assert.deepEqual(state.get().mute,[true,true,false]);
});

test('engine path: native mute gain, exported, posted by the worklet node, applied on audio start',()=>{
 const bridge=read('native/sid_bridge.cpp');
 assert.match(bridge,/void sid_set_chip_mute\(int chip, int muted\)/);
 assert.match(bridge,/busGain = chip_gain\[index\] \* chip_mute_gain\[index\]/,'mute is applied before the meters, so a muted SID reads silent');
 assert.match(bridge,/chip_mute_gain\.fill\(1\.f\)/,'init starts unmuted');
 assert.match(read('scripts/build-residfp.sh'),/--export=sid_set_chip_mute/);
 assert.match(read('src/residfp-worklet.js'),/type==='set-chip-mute'[\s\S]*sid_set_chip_mute\?\.\(data\.chip,data\.muted\?1:0\)/);
 assert.match(read('src/create-residfp-audio.js'),/setChipMute\(chip,muted\)\{if\(!closed&&node\)node\.port\.postMessage\(\{type:'set-chip-mute',chip,muted:Boolean\(muted\)\}\)/);
 const studio=read('src/sid-studio.js');
 assert.match(studio,/synthSidMute\.subscribe\(\(\{silenced\}\)=>syncSynthSidMutes\(silenced\)\)/);
 assert.match(studio,/syncEngineChipGains\(\);\n\s*syncSynthSidMutes\(\);/);
 assert.doesNotMatch(read('src/preset-library.js'),/synthSidMute|muteSolo/,'not saved in presets');
});
