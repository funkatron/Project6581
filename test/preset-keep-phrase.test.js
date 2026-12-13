import test from 'node:test';
import assert from 'node:assert/strict';
import {FACTORY_PRESETS,keepPlayingPhrase,PHRASE_PERFORMANCE_FIELDS,validatePresetSettings} from '../src/preset-library.js';

// Drafts plan D1, Q1: a preset loaded while the synth phrase plays brings its sound,
// and the phrase (Arpeggiator, Game Arp, scale) carries on.

const settingsOf=index=>validatePresetSettings(FACTORY_PRESETS[index].settings);

function twoDifferentPresets(){
 const current=settingsOf(0);
 current.performance.game.sequence.steps[3].offset=7;
 current.performance.scale={tonic:2,id:'dorian',lock:true};
 current.performance.arp.pattern='down';
 const next=settingsOf(1);
 return {current,next};
}

test('the phrase comes from the current settings, everything else from the preset',()=>{
 const {current,next}=twoDifferentPresets();
 const kept=keepPlayingPhrase(next,current);
 for(const field of PHRASE_PERFORMANCE_FIELDS)assert.deepEqual(kept.performance[field],current.performance[field],field);
 assert.deepEqual(kept.sound,next.sound);
 assert.equal(kept.performance.masterBpm,next.performance.masterBpm);
 assert.deepEqual(kept.performance.routing,next.performance.routing);
 assert.equal(kept.includesDrums,next.includesDrums);
 assert.doesNotThrow(()=>validatePresetSettings(kept));
});

test('the result shares nothing with its inputs',()=>{
 const {current,next}=twoDifferentPresets();
 const kept=keepPlayingPhrase(next,current);
 kept.performance.game.sequence.steps[3].offset=-12;
 assert.equal(current.performance.game.sequence.steps[3].offset,7);
 assert.notEqual(next.performance,kept.performance);
});
