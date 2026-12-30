import test from 'node:test';
import assert from 'node:assert/strict';
import {
 PRESET_VERSION,PRESET_STORAGE_KEY,LEGACY_PRESET_STORAGE_KEY_V3,LEGACY_PRESET_STORAGE_KEY_V4,LEGACY_PRESET_STORAGE_KEY_V5,FACTORY_PRESETS,FACTORY_GROUPS,factoryGroup,LAYER_FACTORY_IDS,SHOWCASE_FACTORY_IDS,SFX_FACTORY_IDS,STARTUP_FACTORY_PRESET_ID,
 defaultPresetSettings,validatePresetSettings,readUserPresets,writeUserPresets,exportPreset,exportPresetBank,
 importPresetFile,presetLoadRequiresSilence,
} from '../src/preset-library.js';
import {sequenceEvent} from '../src/game-step-sequencer.js';

const makeStorage=()=>{
 const values=new Map();
 return {
  getItem:key=>values.has(key)?values.get(key):null,
  setItem:(key,value)=>values.set(key,value),
  removeItem:key=>{values.delete(key)},
  values
 };
};

function legacyV4Sound(base){
 return {
  model:base.sound.engines[0].model,
  voice:{...base.sound.engines[0].voice},
  instrument:{...base.sound.instrument},
  filter:{...base.sound.engines[0].filter},
  lfos:base.sound.lfos.map(lfo=>({...lfo}))
 };
}

test('factory bank contains useful original sounds and complete performance settings',()=>{
 assert.ok(FACTORY_PRESETS.length>=5);
 const ids=new Set(),names=new Set();
 for(const p of FACTORY_PRESETS){
  assert.ok(p.name.length);
  assert.equal(ids.has(p.id),false);
  assert.equal(names.has(p.name),false);
  ids.add(p.id);names.add(p.name);
  const result=validatePresetSettings(p.settings);
  assert.deepEqual(result,p.settings);
  assert.equal(result.sound.engines.length,6);
  assert.equal(result.sound.engines.some(engine=>'outputBoostDb' in engine),false);
  if(result.sound.fx.drums)assert.equal(result.sound.fx.drums.trim,24,p.id+': the default Drums trim');
  assert.equal(result.sound.lfos.length,3);
  assert.equal(typeof result.performance.routing.keyboard,'string');
  assert.equal(typeof result.performance.masterBpm,'number');
  assert.equal(typeof result.performance.arp.enabled,'boolean');
  assert.equal(typeof result.performance.game.style,'string');
 }
});
test('presetLoadRequiresSilence detects routing and voice budget changes',()=>{
 const base=defaultPresetSettings();
 const timbre=structuredClone(base);
 timbre.sound.engines[0].filter.cutoff=2000;
 assert.equal(presetLoadRequiresSilence(base,timbre),false);
 const routing=structuredClone(base);
 routing.performance.routing.keyboard='layer';
 assert.equal(presetLoadRequiresSilence(base,routing),true);
 const voices=structuredClone(base);
 voices.sound.instrument.voiceCount=4;
 assert.equal(presetLoadRequiresSilence(base,voices),true);
 const compressed=structuredClone(base);
 compressed.sound.fx.synth.compressor.enabled=true;
 assert.equal(presetLoadRequiresSilence(base,compressed),false);
 const driven=structuredClone(base);
 driven.sound.fx.synth.distortion.enabled=true;
 assert.equal(presetLoadRequiresSilence(base,driven),false);
 const echoed=structuredClone(base);
 echoed.sound.fx.synth.delay.enabled=true;
 assert.equal(presetLoadRequiresSilence(base,echoed),false);
});

test('user preset can save and reload every sound and performance setting',()=>{
 const storage=makeStorage(),settings=defaultPresetSettings();
 settings.sound.engines[0].model=8580;
 settings.sound.engines[0].voice.wave='noise';
 settings.sound.engines[0].voice.attack=.45;
 settings.sound.instrument.voiceCount=7;
 settings.sound.instrument.mode='poly';
 settings.sound.instrument.unisonCount=2;
 settings.sound.engines[0].filter.cutoff=2300;
 settings.sound.lfos[2]={...settings.sound.lfos[2],enabled:true,wave:'sample-hold',rate:2.25,depth:.45,target:'volume'};
 settings.performance.masterBpm=147;
 settings.performance.routing={keyboard:'sid2',arp:'layer',game:'all'};
 settings.performance.arp={enabled:true,latch:true,pattern:'updown',rate:8,sync:false,localBpm:98,gameTrigger:'new-root'};
 settings.performance.game={...settings.performance.game,enabled:true,style:'adventure',rate:8};
 const saved=writeUserPresets(storage,[{id:'abc123',name:'My 8580',settings}]);
 assert.deepEqual(readUserPresets(storage),saved);
 assert.deepEqual(saved[0].settings,settings);
 assert.equal(JSON.parse(storage.values.get(PRESET_STORAGE_KEY)).version,PRESET_VERSION);
});
test('single preset and entire bank export then import without losing LFOs or arp timing',()=>{
 const first={name:'First',settings:FACTORY_PRESETS[0].settings};
 const second={name:'Second',settings:FACTORY_PRESETS[1].settings};
 assert.deepEqual(importPresetFile(exportPreset(first)),[first]);
 assert.deepEqual(importPresetFile(exportPresetBank([first,second])),[first,second]);
});
test('arp and Game Arp division rates accept numeric strings from JSON',()=>{
 const base=defaultPresetSettings();
 base.performance.arp.rate='4';
 base.performance.game.rate='8';
 const validated=validatePresetSettings(base);
 assert.equal(validated.performance.arp.rate,4);
 assert.equal(validated.performance.game.rate,8);
 const assault=FACTORY_PRESETS.find(p=>p.id==='complex-layer-commando');
 const clone=JSON.parse(JSON.stringify(assault.settings));
 clone.performance.arp.rate='4';
 assert.doesNotThrow(()=>validatePresetSettings(clone));
});
test('invalid file, unsupported version, duplicate names and invalid slider values are rejected',()=>{
 const good={name:'Good',settings:defaultPresetSettings()};
 const bad=JSON.parse(exportPreset(good));
 bad.version=99;
 assert.throws(()=>importPresetFile(JSON.stringify(bad)),/Unsupported preset version/);
 assert.throws(()=>importPresetFile('not JSON'));
 assert.throws(()=>importPresetFile(exportPresetBank([good,{...good,name:'GOOD'}])),/Duplicate name/);
 const invalid=defaultPresetSettings();
 invalid.sound.engines[0].filter.cutoff=-100;
 assert.throws(()=>validatePresetSettings(invalid),/cutoff/);
 invalid.sound.engines[0].filter.cutoff=4000;
 invalid.performance.masterBpm=500;
 assert.throws(()=>validatePresetSettings(invalid),/BPM/);
 invalid.performance.masterBpm=120;
 invalid.sound.lfos[0].target='eval()';
 assert.throws(()=>validatePresetSettings(invalid),/LFO target/);
 const badLayers=defaultPresetSettings();badLayers.sound.instrument.unisonCount=4;
 assert.throws(()=>validatePresetSettings(badLayers),/unison layers/);
 badLayers.sound.instrument.unisonCount=1;badLayers.sound.instrument.mode='duophonic';
 assert.throws(()=>validatePresetSettings(badLayers),/voice assignment/);
});
test('failed local validation never destroys the existing saved bank',()=>{
 const storage=makeStorage();
 writeUserPresets(storage,[{id:'1',name:'Original',settings:defaultPresetSettings()}]);
 const initial=storage.values.get(PRESET_STORAGE_KEY);
 assert.throws(()=>writeUserPresets(storage,[
  {id:'1',name:'Original',settings:defaultPresetSettings()},
  {id:'2',name:'original',settings:defaultPresetSettings()}
 ]),/Duplicate/);
 assert.equal(storage.values.get(PRESET_STORAGE_KEY),initial);
});

test('C64-inspired prototype bank covers four distinct categories without changing preset format',()=>{
 const prototypes=[
  ['tight-pulse-bass','Bass','square'],
  ['shimmer-pwm-keys','Keys','square'],
  ['bright-pulse-lead','Leads','square'],
  ['noise-snare','Drums','noise']
 ];
 for(const [id,category,wave] of prototypes){
  const p=FACTORY_PRESETS.find(p=>p.id===id);
  assert.ok(p,'missing prototype '+id);
  assert.equal(p.category,category);
  assert.equal(p.settings.sound.engines[0].voice.wave,wave);
  assert.equal(p.settings.performance.game.enabled,false);
  assert.deepEqual(importPresetFile(exportPreset(p)),[{name:p.name,settings:p.settings}]);
 }
 const legacy=['deep-bass','arcade-lead','chiptune-pluck','pulsing-pad','soft-flute','filter-motion'];
 for(const id of [...legacy,...prototypes.map(([id])=>id)])
  assert.ok(FACTORY_PRESETS.some(p=>p.id===id),'legacy or prototype factory sound removed: '+id);
 assert.equal(PRESET_VERSION,9);
 assert.equal(FACTORY_PRESETS[0].settings.sound.fx.synth.compressor.enabled,false);
 assert.equal(FACTORY_PRESETS[0].settings.sound.fx.synth.distortion.enabled,false);
 assert.equal(FACTORY_PRESETS[0].settings.sound.fx.synth.delay.enabled,false);
 assert.equal(FACTORY_PRESETS[0].id,STARTUP_FACTORY_PRESET_ID);
 assert.equal(FACTORY_PRESETS[0].settings.sound.engines[0].voice.pitchEnvelope.enabled,false);
});

test('composer showcase presets demonstrate triple-SID layers and LFOs',()=>{
 assert.equal(SHOWCASE_FACTORY_IDS.length,20,'Showcase bank size');
 for(const id of SHOWCASE_FACTORY_IDS){
  const preset=FACTORY_PRESETS.find(p=>p.id===id);
  assert.ok(preset,id);
  assert.equal(preset.category,'Showcase');
  assert.equal(preset.settings.performance.routing.keyboard,'layer');
  assert.equal(preset.settings.performance.routing.arp,'layer');
  assert.equal(preset.settings.performance.routing.game,'layer');
  assert.ok(preset.settings.sound.engines.every(engine=>engine.voice.enabled));
  assert.ok(preset.settings.sound.lfos.filter(lfo=>lfo.enabled).length>=2);
  assert.deepEqual(validatePresetSettings(preset.settings),preset.settings);
  if(id!=='showcase-galway-epic'){
   assert.equal(preset.settings.performance.game.enabled,false,'Showcase uses Root Arp only by default');
  }
  if(preset.settings.performance.arp.enabled){
   assert.ok(preset.settings.performance.arp.rate<=4,'Showcase Root Arp uses gentle division');
  }
 }
 const galway=FACTORY_PRESETS.find(p=>p.id==='showcase-galway-epic');
 assert.ok(galway.settings.sound.engines[1].voice.pwmDepth>=20);
 assert.equal(galway.settings.performance.game.enabled,true,'Galway Epic Pad ships with gentle Game Arp');
 assert.equal(galway.settings.performance.game.style,'adventure');
 assert.equal(galway.settings.performance.game.rate,4);
 const commando=FACTORY_PRESETS.find(p=>p.id==='showcase-hubbard-commando');
 assert.ok(commando.settings.sound.engines[0].filter.volume>=85);
 assert.equal(commando.settings.performance.game.style,'action');
 const monty=FACTORY_PRESETS.find(p=>p.id==='showcase-hubbard-monty');
 assert.equal(monty.settings.sound.instrument.mode,'legato');
 assert.equal(monty.settings.performance.game.style,'adventure');
});

test('SFX factory bank provides seventeen one-shot effects on SID 1 or layer',()=>{
 assert.equal(SFX_FACTORY_IDS.length,17);
 for(const id of SFX_FACTORY_IDS){
  const preset=FACTORY_PRESETS.find(p=>p.id===id);
  assert.ok(preset,id);
  assert.equal(preset.category,'SFX');
  assert.ok(preset.settings.sound.instrument.voiceCount>=1&&preset.settings.sound.instrument.voiceCount<=3);
  assert.equal(preset.settings.performance.arp.enabled,false);
  assert.equal(preset.settings.performance.game.enabled,false);
  assert.deepEqual(validatePresetSettings(preset.settings),preset.settings);
 }
 const boom=FACTORY_PRESETS.find(p=>p.id==='sfx-explosion-boom');
 assert.equal(boom.settings.performance.routing.keyboard,'layer');
 const laser=FACTORY_PRESETS.find(p=>p.id==='sfx-laser-zap');
 assert.equal(laser.settings.sound.engines[0].voice.pitchEnvelope.enabled,true);
});

test('Init factory preset is the loud three-SID startup showcase',()=>{
 const init=FACTORY_PRESETS.find(p=>p.id===STARTUP_FACTORY_PRESET_ID);
 assert.ok(init);
 assert.equal(init.name,'Init');
 assert.equal(init.category,'Showcase');
 const {sound,performance}=init.settings;
 assert.equal(sound.instrument.voiceCount,9);
 assert.equal(sound.instrument.unisonCount,3);
 assert.equal(sound.instrument.mode,'poly');
 assert.equal(performance.routing.keyboard,'layer');
 assert.equal(performance.routing.arp,'layer');
 assert.equal(performance.routing.game,'layer');
 assert.ok(sound.engines.every(engine=>engine.voice.enabled));
 assert.ok(sound.engines[0].filter.volume>=85);
 assert.ok(sound.engines[1].filter.volume>=80);
 assert.ok(sound.lfos.every(lfo=>lfo.enabled));
 assert.ok(sound.lfos.some(lfo=>lfo.target==='pwmDepth'));
 assert.ok(sound.lfos.some(lfo=>lfo.target==='cutoff'));
 assert.equal(performance.arp.enabled,true);
 assert.equal(performance.game.enabled,false);
});

test('layer factory presets use three distinct engines and layer routing',()=>{
 assert.ok(LAYER_FACTORY_IDS.length>=9);
 for(const id of LAYER_FACTORY_IDS){
  const preset=FACTORY_PRESETS.find(p=>p.id===id);
  assert.ok(preset,'missing layer preset '+id);
  assert.equal(preset.settings.performance.routing.keyboard,'layer',id);
  assert.equal(preset.settings.performance.routing.arp,'layer',id);
  const waves=new Set(preset.settings.sound.engines.map(e=>e.voice.wave));
  assert.ok(waves.size>=2,id+' should vary waveforms across engines');
  assert.notEqual(preset.settings.sound.engines[0].pan,preset.settings.sound.engines[2].pan,id);
  assert.deepEqual(validatePresetSettings(preset.settings),preset.settings);
 }
});

test('noise snare and clap use short pitch envelopes for transients',()=>{
 for(const id of ['noise-snare','noise-clap']){
  const preset=FACTORY_PRESETS.find(p=>p.id===id);
  const env=preset.settings.sound.engines[0].voice.pitchEnvelope;
  assert.equal(env.enabled,true,id);
  assert.ok(env.points.length>=2,id);
 }
 const kick=FACTORY_PRESETS.find(p=>p.id==='low-thud-kick');
 assert.equal(kick.settings.sound.engines[0].voice.pitchEnvelope.enabled,true);
});

test('expanded C64 factory bank retains legacy sounds and has six originals per new category',()=>{
 const newIds={
  Bass:['tight-pulse-bass','pwm-drive-bass','filtered-saw-bass','hollow-square-bass','octave-runner-bass','warm-triangle-bass'],
  Keys:['shimmer-pwm-keys','chip-pluck-keys','bell-keys','chord-stab-keys','organ-keys','slow-glass-pad'],
  Leads:['bright-pulse-lead','nasal-pwm-lead','smooth-legato-lead','tremolo-pulse-lead','octave-chase-lead','filtered-saw-lead'],
  Drums:['noise-snare','low-thud-kick','closed-noise-hat','open-noise-hat','noise-clap','low-tom']
 };
 const legacy=['deep-bass','arcade-lead','chiptune-pluck','pulsing-pad','soft-flute','filter-motion'];
 // Drum kit sounds (drum kits plan K2), in the Drums group after the six originals.
 const kitDrums=['pulse-kick','clean-kick','clean-snare','rimshot','metal-hat-closed','metal-hat-open','mid-tom','high-tom'];
 // Pitch-envelope sounds outside the SFX bank (Laser Fall is in SFX_FACTORY_IDS).
 const pitchSounds={'dive-bass':'Bass','scoop-lead':'Leads','sweep-kick':'Drums','arcade-tom':'Drums'};
 // Wave steps on SID 1–3.
 const stepSounds={'tracker-steps-lead':'Leads','step-arp-keys':'Keys','noise-pluck-bass':'Bass','glitch-stutter':'FX'};
 const plain=['pwm-sweep-lead'];
 const extra=plain.length+kitDrums.length+Object.keys(pitchSounds).length+LAYER_FACTORY_IDS.length+Object.keys(stepSounds).length;
 const allNew=Object.values(newIds).flat();
 assert.equal(allNew.length,24);
 assert.equal(FACTORY_PRESETS.length,67+extra);
 assert.deepEqual(new Set(FACTORY_PRESETS.map(p=>p.id)),new Set([...SHOWCASE_FACTORY_IDS,...SFX_FACTORY_IDS,...legacy,...allNew,...kitDrums,...Object.keys(pitchSounds),...LAYER_FACTORY_IDS,...Object.keys(stepSounds),...plain]));
 assert.equal(new Set(FACTORY_PRESETS.map(p=>p.name.toLowerCase())).size,67+extra);
 for(const id of kitDrums)assert.equal(FACTORY_PRESETS.find(p=>p.id===id)?.category,'Drums',id);
 for(const [id,category] of Object.entries(pitchSounds)){
  const preset=FACTORY_PRESETS.find(p=>p.id===id);
  assert.equal(preset?.category,category,id);
  assert.equal(preset.settings.sound.engines[0].voice.pitchEnvelope.enabled,true,id);
 }
 assert.equal(FACTORY_PRESETS.find(p=>p.id==='sfx-laser-fall').settings.sound.engines[0].voice.pitchEnvelope.enabled,true);
 assert.deepEqual(FACTORY_GROUPS,['Showcase','Bass','Keys','Leads','Drums','SFX','FX']);
 for(const [category,ids] of Object.entries(newIds)){
  assert.equal(ids.length,6);
  for(const id of ids){
   const preset=FACTORY_PRESETS.find(p=>p.id===id);
   assert.ok(preset,id+' is missing');
   assert.equal(preset.category,category);
   assert.equal(factoryGroup(preset.category),category);
   assert.deepEqual(validatePresetSettings(preset.settings),preset.settings);
   assert.deepEqual(importPresetFile(exportPreset(preset)),[{name:preset.name,settings:preset.settings}]);
   if(!['octave-runner-bass','octave-chase-lead'].includes(id))
    assert.equal(preset.settings.performance.game.enabled,false,id+' should play directly');
  }
 }
 for(const preset of FACTORY_PRESETS)
  assert.ok(FACTORY_GROUPS.includes(factoryGroup(preset.category)),preset.id+' has no browser group');
 assert.equal(PRESET_VERSION,9);
 assert.equal(FACTORY_PRESETS[0].settings.sound.fx.synth.compressor.enabled,false);
 assert.equal(FACTORY_PRESETS[0].settings.sound.fx.synth.distortion.enabled,false);
 assert.equal(FACTORY_PRESETS[0].settings.sound.fx.synth.delay.enabled,false);
});

test('octave presets use explicit Game Arp patterns and do not change global neutral reset',()=>{
 for(const [id,expected] of [
  ['octave-runner-bass',[0,12,0,12]],
  ['octave-chase-lead',[0,12,7,12]]
 ]){
  const preset=FACTORY_PRESETS.find(p=>p.id===id);
  const game=preset.settings.performance.game;
  assert.equal(game.enabled,true);
  assert.equal(game.style,'custom');
  assert.equal(game.sequence.length,4);
  assert.deepEqual(game.sequence.steps.slice(0,4).map(s=>s.offset),expected);
  assert.deepEqual(expected.map((offset,i)=>sequenceEvent(48,game.sequence,i).note),expected.map(offset=>48+offset));
 }
 assert.deepEqual(defaultPresetSettings().performance.game.sequence.steps.map(s=>s.offset),Array(16).fill(0));
});

test('legacy factory category labels group with the expanded bank without rewriting metadata',()=>{
 assert.equal(factoryGroup('Lead'),'Leads');
 assert.equal(factoryGroup('Pluck'),'Keys');
 assert.equal(factoryGroup('Pad'),'Keys');
 assert.equal(factoryGroup('FX'),'FX');
 assert.equal(FACTORY_PRESETS.find(p=>p.id==='arcade-lead').category,'Lead');
});

test('version 3 preset files import with default disabled pitch envelope',()=>{
 const base=defaultPresetSettings();
 const voice={...base.sound.engines[0].voice};
 delete voice.pitchEnvelope;
 const settings={sound:legacyV4Sound({...base,sound:{...base.sound,engines:base.sound.engines}}),performance:base.performance};
 delete settings.sound.engines;
 const raw=JSON.stringify({type:'project6581-preset',version:3,preset:{name:'Legacy',settings}});
 const [imported]=importPresetFile(raw);
 assert.equal(imported.settings.sound.engines[0].voice.pitchEnvelope.enabled,false);
 assert.equal(JSON.parse(exportPreset(imported)).version,PRESET_VERSION);
});

test('local v3 bank migrates to current storage on read',()=>{
 const storage=makeStorage();
 const base=defaultPresetSettings();
 const voice={...base.sound.engines[0].voice};
 delete voice.pitchEnvelope;
 const legacySound=legacyV4Sound(base);
 storage.setItem(LEGACY_PRESET_STORAGE_KEY_V3,JSON.stringify({
  version:3,
  presets:[{id:'keep-me',name:'Keep',settings:{sound:legacySound,performance:base.performance}}]
 }));
 const items=readUserPresets(storage);
 assert.equal(items.length,1);
 assert.equal(items[0].name,'Keep');
 assert.equal(items[0].settings.sound.engines[0].voice.pitchEnvelope.enabled,false);
 assert.ok(storage.getItem(PRESET_STORAGE_KEY));
 assert.equal(storage.getItem(LEGACY_PRESET_STORAGE_KEY_V3),null);
});

test('local v4 bank migrates to current storage on read',()=>{
 const storage=makeStorage();
 const base=defaultPresetSettings();
 const legacySound=legacyV4Sound(base);
 storage.setItem(LEGACY_PRESET_STORAGE_KEY_V4,JSON.stringify({
  version:4,
  presets:[{id:'v4',name:'V4',settings:{sound:legacySound,performance:base.performance}}]
 }));
 const items=readUserPresets(storage);
 assert.equal(items.length,1);
 assert.equal(items[0].settings.sound.engines.length,6);
 assert.equal(storage.getItem(LEGACY_PRESET_STORAGE_KEY_V4),null);
 assert.equal(items[0].settings.sound.fx.synth.compressor.enabled,false);
});

test('local v5 bank migrates to the current bank with every effect off',()=>{
 const storage=makeStorage();
 const base=defaultPresetSettings();
 delete base.sound.fx;
 storage.setItem(LEGACY_PRESET_STORAGE_KEY_V5,JSON.stringify({
  version:5,
  presets:[{id:'v5',name:'V5',settings:base}]
 }));
 const items=readUserPresets(storage);
 assert.equal(items[0].settings.sound.fx.synth.compressor.enabled,false);
 assert.equal(items[0].settings.sound.fx.synth.distortion.enabled,false);
 assert.equal(items[0].settings.sound.fx.synth.delay.enabled,false);
 assert.equal(storage.getItem(LEGACY_PRESET_STORAGE_KEY_V5),null);
 assert.equal(JSON.parse(storage.getItem(PRESET_STORAGE_KEY)).version,PRESET_VERSION);
});

test('four SID presets expand to kick, snare, and cymbal chips',()=>{
 const settings=defaultPresetSettings();
 settings.sound.engines=settings.sound.engines.slice(0,4);
 settings.sound.engines[3].pan=-40;
 settings.sound.drumBuses=[
  {filter:{cutoff:1111,resonance:1,volume:10,mode:'lowpass'}},
  {filter:{cutoff:2222,resonance:2,volume:20,mode:'bandpass'}},
  {filter:{cutoff:3333,resonance:3,volume:30,mode:'highpass'}}
 ];
 const result=validatePresetSettings(settings);
 assert.equal(result.sound.engines.length,6);
 assert.equal(result.sound.engines[3].filter.cutoff,1111);
 assert.equal(result.sound.engines[3].pan,-40);
 assert.equal(result.sound.engines[4].filter.cutoff,2222);
 assert.equal(result.sound.engines[4].pan,0);
 assert.equal(result.sound.engines[5].filter.mode,'highpass');
 assert.equal(result.sound.engines.some(engine=>'outputBoostDb' in engine),false);
});

test('enabled pitch envelope validates and round-trips',()=>{
 const settings=defaultPresetSettings();
 settings.sound.engines[0].voice.pitchEnvelope={
  enabled:true,interpolation:'curve',end:'zero',
  points:[{ms:0,semitones:12},{ms:80,semitones:0}]
 };
 const validated=validatePresetSettings(settings);
 const [imported]=importPresetFile(exportPreset({name:'Sweep',settings:validated}));
 assert.deepEqual(imported.settings.sound.engines[0].voice.pitchEnvelope,validated.sound.engines[0].voice.pitchEnvelope);
});

test('invalid pitch envelope times reject preset settings',()=>{
 const settings=defaultPresetSettings();
 settings.sound.engines[0].voice.pitchEnvelope={
  enabled:true,interpolation:'linear',end:'hold',
  points:[{ms:0,semitones:0},{ms:0,semitones:5}]
 };
 assert.throws(()=>validatePresetSettings(settings),/Pitch point/);
});

test('every factory preset validates after tuning',()=>{
 for(const preset of FACTORY_PRESETS)
  assert.deepEqual(validatePresetSettings(preset.settings),preset.settings,preset.id);
});

test('the three toms keep their own pitch dip, whatever shape the pitch editor offers as Tom',()=>{
 for(const id of ['low-tom','mid-tom','high-tom']){
  const envelope=FACTORY_PRESETS.find(p=>p.id===id).settings.sound.engines[0].voice.pitchEnvelope;
  assert.deepEqual(envelope,{enabled:true,interpolation:'linear',end:'hold',
   points:[{ms:0,semitones:0},{ms:35,semitones:-14},{ms:220,semitones:-4}]},id);
 }
});
test('drum SIDs load switched on even when a patch saved one off',async()=>{
 const {defaultPresetSettings,validatePresetSettings}=await import('../src/preset-library.js');
 const preset=structuredClone(defaultPresetSettings());
 preset.sound.engines[3].voice.enabled=false;
 preset.sound.engines[0].voice.enabled=false;
 const loaded=validatePresetSettings(preset);
 assert.equal(loaded.sound.engines[3].voice.enabled,true);
 assert.equal(loaded.sound.engines[0].voice.enabled,false);
});

test('a SID 1–3 patch keeps its wave steps; patches without them stay as they were',()=>{
 const settings=defaultPresetSettings();
 const plain=validatePresetSettings(JSON.parse(JSON.stringify(settings)));
 assert.equal('waveSteps' in plain.sound.engines[0].voice,false);
 settings.sound.engines[1].voice.waveSteps={enabled:true,count:3,stepMs:40,then:'hold',steps:[{wave:'noise',semitones:99,pulse:50,gate:true}]};
 const saved=validatePresetSettings(JSON.parse(JSON.stringify(settings)));
 const steps=saved.sound.engines[1].voice.waveSteps;
 assert.equal(steps.enabled,true);
 assert.equal(steps.count,3);
 assert.equal(steps.then,'hold');
 assert.equal(steps.steps[0].semitones,48,'out-of-range values are clamped, not rejected');
 assert.equal(steps.steps.length,8);
});

test('wave-step factory sounds play steps on all three layered SIDs',()=>{
 for(const [id,group] of Object.entries({'tracker-steps-lead':'Leads','step-arp-keys':'Keys','noise-pluck-bass':'Bass','glitch-stutter':'FX'})){
  const preset=FACTORY_PRESETS.find(p=>p.id===id);
  assert.equal(factoryGroup(preset?.category),group,id);
  assert.equal(preset.settings.performance.routing.keyboard,'layer',id);
  for(const engine of preset.settings.sound.engines.slice(0,3)){
   assert.equal(engine.voice.waveSteps.enabled,true,id);
   assert.ok(engine.voice.waveSteps.count>=1,id);
  }
 }
});

test('a preset keeps its Synth EQ, and one saved before the EQ loads with it off (agents/fx-eq-plan.md, E1)',()=>{
 const eq={enabled:true,lowGain:-3,lowFreq:90,lowQ:1.4,midGain:-4.5,midFreq:2500,midQ:2.5,highGain:1.5,highFreq:8000,highQ:0.4};
 const settings=defaultPresetSettings();
 settings.sound.fx.synth.eq=eq;
 const validated=validatePresetSettings(settings);
 assert.deepEqual(validated.sound.fx.synth.eq,eq);
 assert.deepEqual(validatePresetSettings(structuredClone(validated)).sound.fx.synth.eq,eq);
 const older=defaultPresetSettings();
 delete older.sound.fx.synth.eq;
 assert.deepEqual(validatePresetSettings(older).sound.fx.synth.eq,{enabled:false,lowGain:0,lowFreq:120,lowQ:0.7,midGain:0,midFreq:1000,midQ:1,highGain:0,highFreq:6000,highQ:0.7});
});

test('a preset keeps a second delay through storage and a file (agents/fx-slot-picker-plan.md, P2)',()=>{
 const settings=defaultPresetSettings();
 settings.sound.fx.synth={...settings.sound.fx.synth,order:['distortion','delay2','delay','eq','compressor','limiter'],delay2:{enabled:true,sync:false,timeMs:250}};
 const saved=validatePresetSettings(settings),preset={id:'two-delays',name:'Two delays',settings:saved};
 assert.equal(saved.sound.fx.synth.delay2.timeMs,250);
 const storage=makeStorage();
 writeUserPresets(storage,[preset]);
 assert.deepEqual(readUserPresets(storage)[0].settings.sound.fx,saved.sound.fx);
 assert.deepEqual(importPresetFile(exportPreset(preset))[0].settings.sound.fx,saved.sound.fx);
});

// Level retune (agents/level-retune-plan.md, L2.4): banks and files before v9 hold Drums trims on
// the old scale, 18.5 dB higher. A patch has no version of its own; its bank or file does.
function drumsPreset(id,name,drumsTrim){
 const settings=defaultPresetSettings();
 settings.sound.fx.drums.trim=drumsTrim;
 settings.sound.fx.synth.trim=-4;
 return {id,name,settings};
}
const LEGACY_V8_KEY='project6581.user-presets.v8';

test('a v8 bank moves to the v9 key with its Drums trims 18.5 dB lower; Synth trims stay',()=>{
 const storage=makeStorage();
 storage.setItem(LEGACY_V8_KEY,JSON.stringify({version:8,presets:[drumsPreset('a','Old',27)]}));
 const [item]=readUserPresets(storage);
 assert.equal(item.settings.sound.fx.drums.trim,8.5);
 assert.equal(item.settings.sound.fx.synth.trim,-4);
 assert.equal(storage.getItem(LEGACY_V8_KEY),null,'the v8 key is gone');
 const stored=JSON.parse(storage.getItem(PRESET_STORAGE_KEY));
 assert.equal(stored.version,9);
 assert.equal(stored.presets[0].settings.sound.fx.drums.trim,8.5);
 assert.equal(readUserPresets(storage)[0].settings.sound.fx.drums.trim,8.5,'a second read does not lower it again');
});

test('a v9 bank keeps its Drums trims, and is read before any older bank',()=>{
 const storage=makeStorage();
 storage.setItem(PRESET_STORAGE_KEY,JSON.stringify({version:9,presets:[drumsPreset('a','New',8.5)]}));
 storage.setItem(LEGACY_V8_KEY,JSON.stringify({version:8,presets:[drumsPreset('b','Old',27)]}));
 const items=readUserPresets(storage);
 assert.deepEqual(items.map(item=>[item.name,item.settings.sound.fx.drums.trim]),[['New',8.5]]);
 assert.throws(()=>readUserPresets({...makeStorage(),getItem:key=>key===PRESET_STORAGE_KEY?JSON.stringify({version:8,presets:[]}):null}),RangeError,'a v9 key holding another version');
});

test('patch files: v8 and older are lowered on import, v9 is not, v10 is refused',()=>{
 const {id:_id,...preset}=drumsPreset('a','File',27);
 const file=(version,type='project6581-preset')=>JSON.stringify(type==='project6581-preset'?{type,version,preset}:{type,version,presets:[preset]});
 assert.equal(importPresetFile(file(8))[0].settings.sound.fx.drums.trim,8.5);
 assert.equal(importPresetFile(file(8,'project6581-preset-bank'))[0].settings.sound.fx.drums.trim,8.5);
 assert.equal(importPresetFile(file(7))[0].settings.sound.fx.drums.trim,8.5);
 assert.equal(importPresetFile(file(9))[0].settings.sound.fx.drums.trim,27);
 assert.equal(importPresetFile(file(8))[0].settings.sound.fx.synth.trim,-4);
 assert.throws(()=>importPresetFile(file(10)),RangeError);
 assert.equal(JSON.parse(exportPreset({name:'File',settings:preset.settings})).version,9);
});

test('a patch saved without drum buses keeps the SID 4 level its own kick was made with',()=>{
 const saved=structuredClone(defaultPresetSettings());
 delete saved.sound.drumBuses;
 const fresh=validatePresetSettings(structuredClone(saved));
 assert.ok(fresh.sound.drumBuses[0].filter.volume<50,'the default kick plays on its own bus');
 saved.performance.drumKit.lanes.kick={presetId:'low-thud-kick',midiNote:36,level:100,pitchOffsetSemitones:48,voice:{decay:0,sustain:0}};
 const old=validatePresetSettings(saved);
 assert.deepEqual(old.sound.drumBuses[0].filter,{cutoff:2583,resonance:100,volume:100,mode:'lowpass'});
 assert.deepEqual(old.sound.drumBuses.slice(1),fresh.sound.drumBuses.slice(1));
});
