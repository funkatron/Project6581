import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DRUM_SIDS,DRUM_VOICE_FADERS,drumSidPeak,drumPlayLanes,inertSiblings} from '../src/ui2/drums-logic.js';
import {DRUM_VOICE_ADSR_FIELDS,DRUM_VOICE_PULSE_FIELDS} from '../src/drum-voice-ui-policy.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('every drum voice range (ADSR and pulse) has a fader spec, by its v1 label',()=>{
 for(const [,label] of [...DRUM_VOICE_ADSR_FIELDS,...DRUM_VOICE_PULSE_FIELDS])assert.ok(DRUM_VOICE_FADERS[label],label);
 assert.deepEqual(DRUM_VOICE_ADSR_FIELDS.map(([,label])=>DRUM_VOICE_FADERS[label].label),['A','D','S','R']);
 assert.deepEqual(DRUM_VOICE_PULSE_FIELDS.map(([,label])=>DRUM_VOICE_FADERS[label].label),['PW','PWM','Rate']);
 assert.equal(DRUM_VOICE_FADERS.Decay.format(0.35),'0.35s');
 assert.equal(DRUM_VOICE_FADERS.Sustain.format(0.5),'50%');
 assert.equal(DRUM_VOICE_FADERS['PWM rate (Hz)'].format(1.4),'1.4 Hz');
});

test('Play buttons: one per SID, Play CH and Play OH on SID 6',()=>{
 assert.deepEqual(drumPlayLanes(0),[['kick','Play']]);
 assert.deepEqual(drumPlayLanes(1),[['sn','Play']]);
 assert.deepEqual(drumPlayLanes(2),[['ch','Play CH'],['oh','Play OH']]);
});

test('Output level: chip peak, else the drum bus peak',()=>{
 const [kick,,hat]=DRUM_SIDS;
 assert.equal(drumSidPeak(kick,[0,0,0,0.5],[0.2]),0.5);
 assert.equal(drumSidPeak(kick,[0,0,0,0],[0.2]),0.2);
 assert.equal(drumSidPeak(hat,null,[0,0,0.3]),0.3);
 assert.equal(drumSidPeak(hat,null,null),0);
});

test('modal: everything outside the Panic path becomes inert',()=>{
 const node=(name,children=[])=>{const n={name,children};n.contains=x=>x===n||children.some(c=>c.contains(x));return n};
 const panic=node('panic');
 const rec=node('rec'),bar=node('bar',[node('prefs'),rec,panic]);
 const main=node('main',[bar,node('workspace'),node('drawer')]);
 const body=node('body',[main,node('dialog')]);
 assert.deepEqual(inertSiblings(body,panic).map(n=>n.name),['prefs','rec','workspace','drawer','dialog']);
 assert.deepEqual(inertSiblings(body,null),[]);
});

test('editor adopts the v1 bus card and SID card controls and re-adopts after rebuilds',()=>{
 const src=read('src/ui2/drum-editor-modal.js');
 const voiceUi=read('src/drum-slot-voice-ui.js');
 // Selectors the editor relies on exist in the v1 code.
 assert.match(voiceUi,/bus\.title \+ ' sequence sound'/);
 assert.match(voiceUi,/bus\.title \+ ' pitch offset semitones'/);
 for(const cls of ['drum-hat-edit','drum-bus-waves','drum-bus-controls','drum-bus-pitch'])assert.ok(voiceUi.includes("'"+cls)||voiceUi.includes(cls),cls);
 for(const sel of ["select[aria-label$=\"sequence sound\"]","select[aria-label$=\"pitch offset semitones\"]",'.drum-hat-edit','.drum-bus-waves',
  '.drum-bus-controls .param-row input[type=range]','.drum-bus-pitch .pitch-envelope-editor',
  'select[data-prop="model"]','select[data-filter="mode"]','input[data-prop="enabled"]','select[data-prop="outputBoostDb"]'])
  assert.ok(src.includes(sel),sel);
 assert.match(src,/panel\?\.addEventListener\('drum-sids-rendered',\(\)=>adoptAll\(\)\)/);
 assert.match(src,/lfoHost\?\.addEventListener\('drum-lfo-rendered',skinLfo\)/);
 assert.match(src,/\$\('drumBusTab'\+bus\)\?\.click\(\);/,'a tab selects the v1 bus, which rebuilds its card');
});

test('modal behaviour: aria-modal, Esc and Done close, focus returns, Panic stays reachable',()=>{
 const src=read('src/ui2/drum-editor-modal.js');
 assert.match(src,/dialog\.setAttribute\('aria-modal','true'\)/);
 assert.match(src,/if\(event\.key==='Escape'\)\{event\.preventDefault\(\);event\.stopPropagation\(\);api\.close\(\);return\}/);
 assert.match(src,/doc\.addEventListener\('keydown',onDocKey\);/,'Esc also works after tapping Panic');
 assert.match(src,/done\.addEventListener\('click',\(\)=>api\.close\(\)\)/);
 assert.match(src,/opener\?\.focus\?\.\(\);/);
 assert.match(src,/inertSiblings\(doc\.body,panic\?\?dialog\)/);
 assert.match(read('src/ui2/pages.css'),/\.ss-dedit-open \.ss-shell-bar\{z-index:62\}/,'the bar (Panic) sits above the scrim');
});

test('pan is the DRUMS page fader, lent to the editor and returned on close',()=>{
 const src=read('src/ui2/drum-editor-modal.js');
 assert.match(src,/panSlot\.replaceChildren\(\.\.\.host\.childNodes\)/);
 assert.match(src,/close\(\)\{\n   if\(dialog\.hidden\)return;\n   returnPan\(\);/);
 assert.match(read('src/ui2/page-drums.js'),/panHost:bus=>sids\[bus\]\?\.pan\?\?null/);
});

test('Play auditions through the studio; SID 5/6 drum LFO stays disabled until per-SID LFOs',()=>{
 const studio=read('src/sid-studio.js');
 assert.match(studio,/\$\('drumPanel'\)\?\.addEventListener\('drum-audition',event=>\{/);
 assert.match(studio,/if\(\['kick','sn','ch','oh'\]\.includes\(lane\)\)auditionDrumLane\(lane\);/);
 const src=read('src/ui2/drum-editor-modal.js');
 assert.match(src,/const live=active===0;\n  lfo\.setHatched\(!live\);/);
 assert.match(src,/if\(live\)lfoHost\.removeAttribute\('inert'\);else lfoHost\.setAttribute\('inert',''\);/);
});

test('the editor shows the lane stored ADSR, not the level-scaled playback values',async()=>{
 const {effectiveLaneTimbre}=await import('../src/drum-slot-voice-ui.js');
 const {FACTORY_PRESETS}=await import('../src/preset-library.js');
 const {defaultDrumKit,validateDrumKit}=await import('../src/drum-step-sequencer.js');
 const {drumLaneTimbre}=await import('../src/drum-lane-trigger.js');
 const lanes=validateDrumKit(defaultDrumKit()).lanes;
 const ch=lanes.ch;
 assert.equal(ch.level,20);
 assert.equal(effectiveLaneTimbre(FACTORY_PRESETS,ch).voice.decay,ch.voice.decay,'stored value');
 const factory=FACTORY_PRESETS.find(preset=>preset.id===ch.presetId).settings;
 assert.ok(drumLaneTimbre(factory,ch).voice.decay<ch.voice.decay,'playback still scales by level');
});
