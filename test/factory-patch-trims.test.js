// Every factory patch has a Synth trim of its own (agents/level-retune-plan.md, L3), so the patches
// match each other and the drum kits in loudness. The levels are measured by scripts/level-survey.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {FACTORY_SYNTH_TRIM_DB,FACTORY_SYNTH_TRIM_MAX_DB} from '../src/factory-patch-trims.js';
import {FACTORY_PRESETS,defaultPresetSettings} from '../src/preset-library.js';
import {FX_TRIM_MIN_DB} from '../src/fx-chains.js';

test('the trim table names every factory patch, and only those',()=>{
 assert.deepEqual(Object.keys(FACTORY_SYNTH_TRIM_DB).sort(),FACTORY_PRESETS.map(preset=>preset.id).sort());
});

test('every trim is between the lowest the control allows and the factory cap, in 0.1 dB steps',()=>{
 for(const [id,trim] of Object.entries(FACTORY_SYNTH_TRIM_DB)){
  assert.ok(Number.isFinite(trim)&&trim>=FX_TRIM_MIN_DB&&trim<=FACTORY_SYNTH_TRIM_MAX_DB,id+': '+trim);
  assert.equal(Math.round(trim*10)/10,trim,id+': '+trim);
 }
});

test('each factory patch loads with its trim; settings that are not a factory patch start at 0 dB',()=>{
 for(const preset of FACTORY_PRESETS)assert.equal(preset.settings.sound.fx.synth.trim,FACTORY_SYNTH_TRIM_DB[preset.id],preset.id);
 assert.equal(defaultPresetSettings().sound.fx.synth.trim,0);
});
