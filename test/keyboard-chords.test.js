import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createBlockChord,keyboardChord,normalizeChordSettings} from '../src/keyboard-chords.js';
import {defaultPresetSettings,validatePresetSettings} from '../src/preset-library.js';
import {UnisonSidController} from '../src/unison-sid-controller.js';

const major={tonic:0,id:'major',lock:true};

test('fixed shapes resolve the root once; inversions retain the original chord quality',()=>{
 assert.deepEqual(keyboardChord(61,{shape:'minor',inversion:1},major),{notes:[63,67,72],name:'Cm/D♯'});
 assert.deepEqual(keyboardChord(60,{shape:'augmented',inversion:2},major),{notes:[68,72,76],name:'Caug/G♯'});
 assert.deepEqual(keyboardChord(127,{shape:'major',inversion:1}),{notes:[119,122,127],name:'G/B'});
});

test('In Key derives quality from the scale and forces root snapping',()=>{
 const chord=key=>keyboardChord(key,{shape:'in-key'},{...major,lock:false});
 assert.deepEqual(chord(63),{notes:[62,65,69],name:'Dm'});
 assert.deepEqual(chord(67),{notes:[67,71,74],name:'G'});
 assert.deepEqual(chord(71),{notes:[71,74,77],name:'Bdim'});
 assert.deepEqual(keyboardChord(60,{shape:'in-key'}),{notes:[60],name:'C'});
});

test('reduced chords retain the defining interval and respect routed SID capacity',()=>{
 const controller=new UnisonSidController(()=>{},{voiceCount:6,unisonCount:2,mode:'poly'});
 assert.equal(controller.capacityForRoute([0,1]),3);
 assert.equal(controller.capacityForRoute([0,1],{layer:true}),1);
 assert.equal(controller.capacityForRoute([]),0);
 assert.deepEqual(keyboardChord(60,{shape:'diminished',inversion:1},major,2),{notes:[60,66],name:'Cdim'});
 assert.deepEqual(keyboardChord(60,{shape:'minor',inversion:1},major,1),{notes:[60],name:'Cm'});
});

test('each block owns its own releases and fallback freshly allocates its pitches',()=>{
 const events=[];
 const playback=createBlockChord({
  describe:(key,budget)=>keyboardChord(key,{},major,budget),
  play(note){events.push(['on',note]);return ()=>events.push(['off',note])},
  show(){}
 });
 playback.sync(60,3);
 playback.sync(61,3); // Same locked chord. No extra gates.
 playback.sync(67,3);
 playback.sync(60,3);
 playback.clear();
 assert.deepEqual(events,[
  ['on',60],['on',64],['on',67],['off',60],['off',64],['off',67],
  ['on',67],['on',71],['on',74],['off',67],['off',71],['off',74],
  ['on',60],['on',64],['on',67],['off',60],['off',64],['off',67]
 ]);
});

test('v6 presets round-trip chord settings and older settings default to off',()=>{
 const preset=defaultPresetSettings();
 delete preset.performance.chord;
 assert.deepEqual(validatePresetSettings(preset).performance.chord,normalizeChordSettings());
 const chord={enabled:true,shape:'sus4',inversion:2};
 preset.performance.chord=chord;
 assert.deepEqual(validatePresetSettings(JSON.parse(JSON.stringify(preset))).performance.chord,chord);
});

test('chord controls follow the design system in the keyboard drawer',()=>{
 const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
 const shell=read('src/ui2/shell.js'),css=read('src/ui2/shell.css');
 assert.match(shell,/\$\('chordToggle'\)\?\.classList\.add\('ss-led'\)/);
 assert.match(read('index.html'),/<div id="chordSettings" class="chord-settings ss-picker" popover/);
 assert.match(read('src/keyboard-chord-ui.js'),/select\.dispatchEvent\(new Event\('change',\{bubbles:true\}\)\)/);
 assert.doesNotMatch(css.slice(css.indexOf('Chord mode:')),/#[0-9a-f]{6}(?![0-9a-f])(?<!#202c3b)/i,'chord styling uses tokens');
 assert.match(read('index.html'),/<h2 id="chordSettingsTitle" class="ss-picker__title">Chord<\/h2>/);
 assert.match(read('src/ui-help-content.js'),/Chord plays a triad from one key/);
});
