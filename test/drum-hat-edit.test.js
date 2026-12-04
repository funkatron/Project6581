import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DRUM_BUS_LANES,DRUM_HAT_EDIT_LANES,drumBusEditLane} from '../src/drum-voice-ui-policy.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('the hat bus edits the chosen hat lane; kick and snare buses edit their own lane',()=>{
 const [kick,sn,hat]=DRUM_BUS_LANES;
 assert.equal(drumBusEditLane(kick,'oh'),'kick');
 assert.equal(drumBusEditLane(sn,'oh'),'sn');
 assert.equal(drumBusEditLane(hat),'ch');
 assert.equal(drumBusEditLane(hat,'ch'),'ch');
 assert.equal(drumBusEditLane(hat,'oh'),'oh');
 assert.equal(drumBusEditLane(hat,'bogus'),'ch');
 assert.deepEqual(DRUM_HAT_EDIT_LANES.map(([lane,text])=>[lane,text]),[['ch','CH'],['oh','OH']]);
});

test('every per-lane write goes to the edited lane, never to the bus lane directly',()=>{
 const src=read('src/drum-slot-voice-ui.js');
 assert.ok(!src.includes('bus.laneId'),'no write or read keyed by the bus lane');
 assert.match(src,/const laneId = drumBusEditLane\(bus, hatEditLane\);/);
 for(const write of [
  /presetId: presetSelect\.value\};\n      delete laneRow\.voice;\n      delete laneRow\.filter;\n      commitLane\(laneId, laneRow\);/,
  /laneRow\.voice = \{\.\.\.\(laneRow\.voice \?\? \{\}\), \[key\]: raw\};\n      commitLane\(laneId, laneRow\);/,
  /laneRow\.voice = \{\.\.\.\(laneRow\.voice \?\? \{\}\), pitchEnvelope: envelope\};\n          commitLane\(laneId, laneRow\);/
 ])assert.match(src,write);
 assert.match(src,/function commitLane\(laneId, laneRow\) \{\n    const nextKit = getDrumKit\(\);\n    const lanes = \{\.\.\.nextKit\.lanes, \[laneId\]: laneRow\};/,'one lane replaced, the others kept');
});

test('pitch offset stays shared by both hats (Offset CH + OH)',()=>{
 const src=read('src/drum-slot-voice-ui.js');
 assert.match(src,/if \(bus\.slot === 2\) \{\n        const kitNow = getDrumKit\(\);\n        const lanes = \{\n          \.\.\.kitNow\.lanes,\n          ch: \{\.\.\.kitNow\.lanes\.ch, pitchOffsetSemitones: semitones\},\n          oh: \{\.\.\.kitNow\.lanes\.oh, pitchOffsetSemitones: semitones\},/);
});

test('Edit CH / OH selector re-renders, keeps the choice, and is exposed for the v2 editor',()=>{
 const src=read('src/drum-slot-voice-ui.js');
 assert.match(src,/button\.setAttribute\('aria-pressed', String\(hat === laneId\)\);/);
 assert.match(src,/hatEditLane = hat;\n          render\(\);/);
 assert.match(src,/getHatEditLane: \(\) => hatEditLane,/);
 assert.match(src,/setHatEditLane\(lane\) \{/);
});

test('each drum SID LFO targets its own lanes; SID 6 considers both hats (an open hat with Pulse adds the pulse target)',()=>{
 const src=read('src/sid-studio.js');
 assert.match(src,/const lanes=\[\['kick'\],\['sn'\],\['ch','oh'\]\]\[index\]\?\?DRUM_LANE_IDS;/);
 assert.match(src,/return lanes\.map\(laneId=>effectiveLaneTimbre\(FACTORY_PRESETS,drumKit\.lanes\[laneId\]\)\.voice\.wave\);/);
 assert.match(src,/getLfoTargets:index=>drumLfoTargetsForKit\(drumSidWaveforms\(index\)\)/);
});
