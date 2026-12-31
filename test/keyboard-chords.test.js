import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chordCapacity,chordChecklist,createBlockChord,keyboardChord,normalizeChordSettings} from '../src/keyboard-chords.js';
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
});

test('In Key uses the key\'s major or natural minor scale when the chosen scale does not have seven notes',()=>{
 // Edward, 2026-12-31. It played the root only before.
 for(const id of ['minor-pentatonic','blues']){
  const chord=key=>keyboardChord(key,{shape:'in-key'},{tonic:0,id,lock:false});
  assert.deepEqual(chord(60),{notes:[60,63,67],name:'Cm'},id);
  assert.deepEqual(chord(65),{notes:[65,68,72],name:'Fm'},id);
 }
 for(const id of ['chromatic','major-pentatonic']){
  const chord=key=>keyboardChord(key,{shape:'in-key'},{tonic:0,id,lock:false});
  assert.deepEqual(chord(60),{notes:[60,64,67],name:'C'},id);
  assert.deepEqual(chord(62),{notes:[62,65,69],name:'Dm'},id);
  assert.deepEqual(chord(61),{notes:[60,64,67],name:'C'},id+': a key outside the scale moves to a note in it');
 }
 assert.deepEqual(keyboardChord(64,{shape:'in-key'},{tonic:2,id:'chromatic'}),{notes:[64,67,71],name:'Em'},'D: E minor');
});

test('In Key is the first shape and the one chosen when nothing else was',()=>{
 assert.equal(normalizeChordSettings().shape,'in-key');
 assert.equal(normalizeChordSettings({enabled:true,shape:'nonsense'}).shape,'in-key');
 assert.equal(normalizeChordSettings({shape:'major'}).shape,'major','a saved choice stays');
 const options=readFileSync(new URL('../index.html',import.meta.url),'utf8').match(/<select id="chordShape"[^>]*>(.*?)<\/select>/)[1];
 assert.match(options,/^<option value="in-key"/);
});

test('reduced chords retain the defining interval and respect routed SID capacity',()=>{
 const controller=new UnisonSidController(()=>{},{voiceCount:6,unisonCount:2,mode:'poly'});
 assert.equal(controller.capacityForRoute([0,1]),3);
 // Layer: Unison 2 → one oscillator per SID; Voices 6 → two per SID: two notes (2026-12-11).
 assert.equal(controller.capacityForRoute([0,1],{layer:true}),2);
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
 assert.match(read('src/ui-help-content.js'),/[Cc]hord/);
});

test('chordCapacity matches the SID controller for every assign, voices, unison and route',()=>{
 const routes=[[[0],false],[[0,1,2],false],[[0,1,2],true],[[1,2],false]];
 for(const mode of ['mono','legato','duo','poly'])for(let voices=1;voices<=9;voices++)for(let unison=1;unison<=9;unison++)for(const [chips,layer] of routes){
  const controller=new UnisonSidController(()=>{});
  controller.configure({mode,voiceCount:voices,unisonCount:unison});
  assert.equal(chordCapacity({mode,voices:controller.voiceCount,unison:controller.unisonCount,chips,layer}),
   controller.capacityForRoute(chips,{layer}),[mode,voices,unison,chips.join(''),layer].join(' '));
 }
});

test('chord checklist: Poly, voices ÷ unison per route, Game Arp pauses, Root Arp arpeggiates',()=>{
 const base={mode:'poly',voices:9,unison:3,chips:[0,1,2],layer:false,rootArp:false,gameArp:false,shape:'major',scale:major};
 const warns=opts=>chordChecklist({...base,...opts}).filter(item=>item.state==='warn').map(item=>item.text);
 assert.deepEqual(warns({}),[],'unison 3 across all three SIDs still fits a triad');
 // Layer: Unison counts across SID 1–3, so V9 U3 (one per SID) fits a triad; U6 or Voices 6 don't.
 assert.deepEqual(warns({layer:true}),[]);
 assert.deepEqual(warns({layer:true,unison:1}),[]);
 assert.equal(warns({layer:true,unison:6}).length,1);
 assert.equal(warns({layer:true,voices:6,unison:1}).length,1);
 assert.match(warns({chips:[0],unison:1,voices:3}).join(),/^$/);
 assert.match(warns({mode:'duo'})[0],/Duo plays 2 tones/);
 assert.match(warns({gameArp:true})[0],/paused/);
 assert.equal(chordChecklist({...base,rootArp:true}).find(item=>/Root Arp/.test(item.text)).state,'info');
 // In Key plays full chords on any scale, so that is information, not a warning (Edward, 2026-12-31).
 assert.deepEqual(warns({shape:'in-key',scale:{id:'chromatic'}}),[]);
 const states=opts=>chordChecklist({...base,shape:'in-key',...opts}).map(item=>item.state);
 assert.equal(states({scale:{id:'chromatic'}}).length,states({}).length+1,'the checklist says which scale it uses');
 assert.match(warns({chips:[]})[0],/Play target/);
});
