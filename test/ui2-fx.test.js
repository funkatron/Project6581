import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {FX_SECTIONS,fxBypassState} from '../src/ui2/fx-logic.js';
import {MASTER_FX_RANGE_FORMATS,formatToneHertz,formatSweepRate,formatSignedDb} from '../src/master-fx-format.js';
import {defaultMasterFx} from '../src/master-fx.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const html=read('index.html');
const fxPanel=html.slice(html.indexOf('id="fxPanel"'),html.indexOf('</section>',html.indexOf('id="fxPanel"')));

test('every #fxPanel control is on the FX page (no split option anywhere)',()=>{
 const ids=[...fxPanel.matchAll(/<(?:input|select)\b[^>]*\bid="([^"]+)"/g)].map(m=>m[1]);
 const page=read('src/ui2/page-fx.js');
 const placed=new Set(['fxInputKeys','fxInputDrums']);
 for(const spec of FX_SECTIONS){
  for(const item of spec.top)if(item.id)placed.add(item.id);
  for(const f of spec.faders)if(f.id)placed.add(f.id);
 }
 for(const id of ids)assert.ok(placed.has(id),id);
 assert.ok(page.includes("'fxInputKeys'")&&page.includes("'fxInputDrums'"));
 assert.ok(!/fxBus|split/i.test(fxPanel),'no bus select or split text in the FX panel');
});

test('sections run Distortion → Phaser → Delay → Compressor → Limiter, all live',()=>{
 assert.deepEqual(FX_SECTIONS.map(s=>s.title),['Distortion','Phaser','Delay','Compressor','Limiter']);
 const limiter=FX_SECTIONS.at(-1);
 assert.ok(!limiter.later,'the Limiter is live since E6');
 assert.deepEqual(limiter.faders.map(f=>f.id),['fxLimiterInput','fxLimiterCeiling','fxLimiterRelease']);
 for(const key of ['compressor','limiter'])assert.equal(FX_SECTIONS.find(s=>s.key===key).top.find(t=>t.label==='Reduction').kind,'reduction');
 assert.ok(FX_SECTIONS.every(s=>!s.later&&s.faders.every(f=>!f.later)),'nothing left disabled');
});

test('fader text matches the v1 readouts (formatMasterFxReadout)',()=>{
 const f=MASTER_FX_RANGE_FORMATS;
 const fx=defaultMasterFx();
 assert.equal(f.fxDistortionDrive(fx.distortion.drive),fx.distortion.drive+' dB');
 assert.equal(f.fxDistortionTone(14000),formatToneHertz(14000));
 assert.equal(f.fxDistortionTone(14000),'14.0 kHz');
 assert.equal(f.fxDistortionPresence(14),formatSignedDb(14));
 assert.equal(f.fxDistortionLevel(-3),'-3 dB');
 assert.equal(f.fxDistortionMix(100),'100%');
 assert.equal(f.fxCompressorRatio(4),'4:1');
 assert.equal(f.fxCompressorMakeup(0),'+0 dB');
 assert.equal(f.fxPhaserRate(0.4),formatSweepRate(0.4));
 assert.equal(f.fxDelayTime(375),'375 ms');
 assert.equal(f.fxDelayFeedback(35),'35%');
 assert.equal(f.fxLimiterInput(0),'+0 dB');
 assert.equal(f.fxLimiterCeiling(-0.3),'-0.3 dB');
 assert.equal(f.fxLimiterRelease(120),'120 ms');
 // The v1 panel uses the same functions.
 assert.match(read('src/sid-studio.js'),/import \{formatSignedDb,formatToneHertz,formatSweepRate,MASTER_FX_RANGE_FORMATS\} from '\.\/master-fx-format\.js\?v=__BUILD_ID__';/);
});

test('Input: one state with the drawer FX toggle (Bypass lit = Keys and Drums off)',()=>{
 assert.deepEqual(fxBypassState({keys:true,drums:true}).next.input,{keys:false,drums:false},'tap Bypass: both off');
 const bypassed=fxBypassState({keys:false,drums:false},{keys:false,drums:true});
 assert.equal(bypassed.lit,false);
 assert.deepEqual(bypassed.next.input,{keys:false,drums:true},'tap Bypass again: restore');
});

test('hatching: off or bypassed; delay shows Division or Time by Sync without reflow',()=>{
 const page=read('src/ui2/page-fx.js');
 assert.match(page,/sections\[spec\.key\]\?\.module\.setHatched\(spec\.later\|\|bypassed\|\|!on\);/);
 assert.match(page,/setLayoutInert\(sections\.divisionSlot,!sync\);/);
 assert.match(page,/setLayoutInert\(sections\.timeFader,sync\);/);
 assert.match(page,/onPresetState\(soon\);/,'preset loads refresh the skins');
 const boot=read('src/studio-bootstrap.js');
 assert.ok(boot.indexOf('if(version!==2)return;')<boot.indexOf('page-fx.js'));
});
