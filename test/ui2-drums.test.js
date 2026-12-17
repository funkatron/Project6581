import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DRUM_SIDS,laneAudible,sidFlag,sidToggleLanes,silentOpenHatSteps,cellLabel,tempoNote,normalizeMix} from '../src/ui2/drums-logic.js';
import {DRUM_LANE_IDS,hitsOnStep} from '../src/drum-step-sequencer.js';
import {resolveDrumHitsOnStep} from '../src/drum-voice-policy.js';
import {drumLaneAudible} from '../src/transport-state.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const mixOf=(mute=[],solo=[])=>normalizeMix({
 mute:Object.fromEntries(mute.map(lane=>[lane,true])),
 solo:Object.fromEntries(solo.map(lane=>[lane,true]))
});
/** Lane M/S buttons as the transport keeps them; a SID tap flips the listed lanes. */
function tapSid(mix,sid,kind){
 const lanes=DRUM_SIDS.find(s=>s.sid===sid).lanes;
 const next=normalizeMix(mix);
 for(const lane of sidToggleLanes(mix,lanes,kind))next[kind][lane]=!next[kind][lane];
 return next;
}
const sidLit=(mix,sid,kind)=>sidFlag(mix,DRUM_SIDS.find(s=>s.sid===sid).lanes,kind);

test('drum SIDs map to their lanes: SID 4 Kick, SID 5 Snare, SID 6 both hats',()=>{
 assert.deepEqual(DRUM_SIDS.map(s=>[s.sid,s.chip,s.bus,[...s.lanes]]),[[4,3,0,['kick']],[5,4,1,['sn']],[6,5,2,['ch','oh']]]);
});

test('M/S sync, SID → lanes: SID 4/5 flip one lane, SID 6 sets or clears both hats',()=>{
 let mix=mixOf();
 mix=tapSid(mix,4,'mute');
 assert.equal(mix.mute.kick,true);
 assert.equal(sidLit(mix,4,'mute'),true);
 mix=tapSid(mix,5,'solo');
 assert.equal(mix.solo.sn,true);
 // SID 6 with one hat muted: the tap mutes the other (lit = both), the next tap clears both.
 mix=mixOf(['oh']);
 assert.equal(sidLit(mix,6,'mute'),false);
 assert.deepEqual(sidToggleLanes(mix,['ch','oh'],'mute'),['ch']);
 mix=tapSid(mix,6,'mute');
 assert.deepEqual([mix.mute.ch,mix.mute.oh,sidLit(mix,6,'mute')],[true,true,true]);
 mix=tapSid(mix,6,'mute');
 assert.deepEqual([mix.mute.ch,mix.mute.oh,sidLit(mix,6,'mute')],[false,false,false]);
});

test('M/S sync, lanes → SID: a SID lights from the lane flags alone',()=>{
 assert.equal(sidLit(mixOf(['kick']),4,'mute'),true);
 assert.equal(sidLit(mixOf([],['sn']),5,'solo'),true);
 assert.equal(sidLit(mixOf(['ch']),6,'mute'),false,'one hat muted: SID 6 M stays dark');
 assert.equal(sidLit(mixOf(['ch','oh']),6,'mute'),true);
 assert.equal(sidLit(mixOf([],['ch','oh']),6,'solo'),true);
 assert.equal(sidLit(mixOf(['kick']),5,'mute'),false);
});

test('lane LEDs use the playback audibility rule',()=>{
 const cases=[[[],[]],[['kick'],[]],[[],['sn']],[['oh'],['oh','ch']],[['ch','oh'],['kick']]];
 for(const [mute,solo] of cases){
  const mix=mixOf(mute,solo);
  for(const lane of DRUM_LANE_IDS)assert.equal(laneAudible(mix,lane),drumLaneAudible({drum:mix},lane),mute+'/'+solo+' '+lane);
 }
});

/** Deterministic patterns (xorshift), so the fixture is stable. */
function fixturePatterns(count){
 let seed=0x6581;
 const rand=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296};
 const mixes=[[[],[]],[['ch'],[]],[['oh'],[]],[[],['oh']],[[],['ch']],[[],['kick']],[['ch','oh'],[]],[[],['ch','oh']]];
 return Array.from({length:count},(_,i)=>{
  const density=0.25+0.5*rand();
  const grid=DRUM_LANE_IDS.map(()=>Array.from({length:16},()=>rand()<density));
  const [mute,solo]=mixes[i%mixes.length];
  return {grid,mix:mixOf(mute,solo)};
 });
}

test('silent open hat hatch matches playback in 16 patterns',()=>{
 let hatched=0,playedOh=0;
 for(const {grid,mix} of fixturePatterns(16)){
  const silent=new Set(silentOpenHatSteps(grid,mix));
  for(let step=0;step<16;step++){
   // Playback path (sid-studio.js triggerDrumStep, worklet-drums.js): drop inaudible lanes, then resolve.
   const played=resolveDrumHitsOnStep(hitsOnStep({grid},step).filter(hit=>drumLaneAudible({drum:mix},hit.lane)));
   const ohPlays=played.some(hit=>hit.lane==='oh');
   const expected=grid[DRUM_LANE_IDS.indexOf('oh')][step]&&drumLaneAudible({drum:mix},'oh')&&!ohPlays;
   assert.equal(silent.has(step),expected,'step '+(step+1));
   if(expected)hatched++;
   if(ohPlays)playedOh++;
  }
 }
 assert.ok(hatched>0&&playedOh>0,'fixture covers both hatched and sounding open hats');
});

test('hatch rules: closed hat muted or soloed out lets the open hat play',()=>{
 const grid=DRUM_LANE_IDS.map(lane=>Array.from({length:16},(_,i)=>(lane==='ch'||lane==='oh')&&i===2));
 assert.deepEqual(silentOpenHatSteps(grid,mixOf()),[2]);
 assert.deepEqual(silentOpenHatSteps(grid,mixOf(['ch'])),[]);
 assert.deepEqual(silentOpenHatSteps(grid,mixOf([],['oh'])),[]);
 assert.deepEqual(silentOpenHatSteps(grid,mixOf(['oh'])),[],'a muted open hat is dimmed, not hatched');
});

test('cell names and tempo note',()=>{
 assert.equal(cellLabel('oh',8,{hit:true,silentHat:true}),'Open hat step 9, silent: closed hat plays');
 assert.equal(cellLabel('sn',0,{hit:true}),'Snare step 1, hit');
 assert.equal(cellLabel('ch',15,{hit:false}),'Closed hat step 16, rest');
 assert.equal(tempoNote({sync:true,masterBpm:'128'}),'Follows master tempo, 128 BPM');
 assert.equal(tempoNote({sync:false,masterBpm:'128'}),'Own tempo');
});

test('DRUMS page adopts every #drumPanel transport control and re-adopts after v1 rebuilds',()=>{
 const page=read('src/ui2/page-drums.js');
 for(const id of ['drumPanel','drumGrid','drumGridScroller','drumSeqRun','drumSeqStop','drumSync','drumRate','drumBpm','drumBpmValue',
  'drumStatus','drumKit','drumKitsOpen','drumGroovesOpen','drumLfoControls','masterBpm'])
  assert.ok(page.includes("'"+id+"'"),id);
 assert.match(page,/grid\.addEventListener\('drum-grid-rendered',adoptGrid\)/);
 assert.match(page,/panel\.addEventListener\('drum-sids-rendered',adoptPans\)/);
 assert.match(page,/addEventListener\('drum-lfo-rendered',refreshLfo\)/);
 assert.match(read('src/drum-panel-ui.js'),/host\.dispatchEvent\?\.\(new Event\('drum-grid-rendered'\)\)/);
 assert.match(read('src/sid-engine-panels-ui.js'),/\$\('drumPanel'\)\?\.dispatchEvent\?\.\(new Event\('drum-sids-rendered'\)\)/);
 assert.match(read('src/drum-lfo-panel-ui.js'),/root\.dispatchEvent\?\.\(new Event\('drum-lfo-rendered'\)\)/);
 assert.match(page,/panel\.prepend\(page\)/,'everything stays inside #drumPanel');
 // S3: the drum SID columns replace Edit sound… and the drum sound editor.
 assert.doesNotMatch(page,/createDrumEditor/);
 assert.match(page,/for\(const sid of sids\)sid\.col\.adopt\(\$\('drumBusPanel'\+sid\.spec\.bus\)\)/);
});

test('lane levels are level bars in the Pattern lane heads; no Lane levels module (S2)',()=>{
 const page=read('src/ui2/page-drums.js');
 assert.match(page,/mountFader\(input,\{orientation:'bar',label:LANE_NAMES\[lane\],color:LANE_TINT\[lane\],defaultValue:100/);
 // The v1 lane label is hidden; its long-press voice help moves to the bar's touch area.
 assert.match(page,/if\(label\)\{label\.hidden=true;name\.append\(label\)\}/);
 assert.match(page,/bindHelpGesture\(fader\.slot,\{helpId:label\.dataset\.helpId,label:LANE_NAMES\[lane\]/);
 // The bar fills the name column at full lane height (the touch area).
 const css=read('src/ui2/pages.css');
 assert.match(css,/#drumPanel \.ss-drums-lanename\{[^}]*align-self:stretch/);
 assert.match(css,/#drumPanel \.ss-drums-lanename \.ss-fader--bar\{flex:1\}/);
 assert.doesNotMatch(page,/title:'Lane levels'/);
 // Adoption is idempotent: a lane row already holding its name block is skipped.
 assert.match(page,/if\(!laneRow\|\|laneRow\.querySelector\('\.ss-drums-lanename'\)\)return;/);
 // The lane LED sits before the M/S group, kept across grid rebuilds.
 assert.match(page,/laneRow\.insertBefore\(laneLeds\[lane\]\.element,ms\?\?null\)/);
});

test('drum SID columns adopt every main control from the v1 bus and SID cards (S3)',()=>{
 const col=read('src/ui2/drum-sid-column.js');
 for(const selector of ['select[aria-label$="sequence sound"]','select[aria-label$="pitch offset semitones"]','.drum-bus-waves','.drum-hat-edit',
  'select[data-prop="model"]','select[data-prop="outputBoostDb"]','select[data-filter="mode"]','input[data-filter="volume"]'])
  assert.ok(col.includes(selector),selector);
 assert.match(col,/CHIP_FADERS=\[\['cutoff'/);
 assert.match(col,/VOICE_FADERS=\['Attack','Decay','Sustain','Release'\]/);
 // Pulse sliders sit in the column: without a pulse wave they are idle (inert), never hidden.
 assert.match(col,/PULSE_FADERS=\['Pulse width','PWM depth','PWM rate \(Hz\)'\]/);
 assert.match(col,/pulse\.element\.classList\.toggle\('is-idle',!live\)/);
 assert.doesNotMatch(col,/\.hidden=/,'stable layout: nothing in a column is hidden');
 // Headers like SYNTH's (ss-group__h): no On, M, S or meter (Edward, 2026-12-12); SID 6 adds
 // the Closed hat | Open hat lane tabs (design system .ss-tabs).
 assert.match(col,/el\(doc,'div','ss-group__h ss-dsid__head'\)/);
 assert.match(col,/head\.append\(hatSlot\)/);
 assert.doesNotMatch(col,/createMeter|data-prop="enabled"|ss-drums-ms/);
 assert.match(col,/buttons\.className='ss-dsid__tabs ss-tabs'/);
 // Wave choices are one segmented group; Boost and the filter type are centred pickers.
 assert.match(col,/waveGroup\.classList\.add\('ss-seg'\)/);
 assert.match(col,/classList\.add\('ss-readout--c'\)/);
});

test('pattern cells keep the grid value apart from the shown state (level 0 lanes still play)',()=>{
 const src=read('src/drum-panel-ui.js');
 assert.match(src,/cell\.dataset\.hit = hit \? '1' : '0';/);
 assert.match(src,/syncCell\(cell, on && laneLevel > 0, on\);/);
});

test('each SID LFO button proxies that SID\'s own drum LFO On switch (E1)',()=>{
 const page=read('src/ui2/page-drums.js');
 assert.match(page,/lfo\.addEventListener\('click',\(\)=>toggleLfo\(spec\.bus\)\);/);
 assert.match(page,/const lfoOn=bus=>\$\('drumLfoOn'\+bus\);/);
 assert.doesNotMatch(page,/LFO_LATER/);
});

test('Kit picker (K3): #drumKit sits after #drumRate in v1 and the Kit readout follows Rate in v2',()=>{
 const html=read('index.html');
 assert.ok(html.indexOf('id="drumRate"')<html.indexOf('id="drumKit"'),'v1 order');
 assert.ok(html.indexOf('id="drumKit"')<html.indexOf('id="drumSync"'),'v1: before Sync');
 const page=read('src/ui2/page-drums.js');
 assert.match(page,/rate\?\.element,kit\?\.element,stepPair\('drumKitPrev','drumKitNext'[^)]*\),adoptButton\('drumKitsOpen'[^)]*\),\s*stepPair\('drumGroovePrev','drumGrooveNext'[^)]*\),adoptButton\('drumGroovesOpen'[^)]*\),tempo/,'v2 transport order: Rate, Kit, kit ▲ ▼, Kits…, groove ▲ ▼, Grooves…, tempo');
 assert.match(page,/kitSelect\?\.addEventListener\('drum-kit-state',\(\)=>kit\?\.refresh\(\)\)/);
});

test('Kit picker (K3, K9): the studio fills it with factory and user kits, applies on change and re-syncs after edits and loads',()=>{
 const studio=read('src/sid-studio.js');
 assert.match(studio,/kitOptionGroup\(KIT_GROUP_LABELS\.factory,FACTORY_DRUM_KITS\)/);
 assert.match(studio,/if\(userDrumKits\.length\)groups\.push\(kitOptionGroup\(KIT_GROUP_LABELS\.user,userDrumKits\)\)/);
 assert.match(studio,/drumKitSelect\?\.addEventListener\('change',/);
 assert.match(studio,/applyKitById\(drumKitSelect\.value\)/);
 assert.match(studio,/function refreshPresetDirty\(\)\{[^}]*syncDrumKitPicker\(\)\}/,'every drum edit re-checks the kit');
 const apply=studio.slice(studio.indexOf('function applyPresetControls('),studio.indexOf('function formatMasterFxReadout('));
 assert.match(apply,/syncDrumKitPicker\(\)/,'preset loads re-check the kit');
});

test('User kits (K9): apply and match use factory and user kits; every write goes through saveUserKits',()=>{
 const studio=read('src/sid-studio.js');
 assert.match(studio,/function allDrumKits\(\)\{\s*return \[\.\.\.FACTORY_DRUM_KITS,\.\.\.userDrumKits\];/);
 const apply=studio.slice(studio.indexOf('function applyKitById('),studio.indexOf('function currentDrumKitMatch('));
 assert.match(apply,/findKit\(id,allDrumKits\(\)\)/);
 assert.match(studio,/matchKit\(drumKit,engines,drumLfoStates,allDrumKits\(\),currentDrumsFx\(\)\)/);
 assert.match(studio,/try\{userDrumKits=readUserKits\(localStorage\)\}/);
 assert.equal((studio.match(/writeUserKits\(/g)||[]).length,1,'one write path');
 const save=studio.slice(studio.indexOf('function saveUserKits('),studio.indexOf('function userKitIndex('));
 assert.match(save,/if\(userKitStorageError\)throw new Error\(/);
 assert.match(save,/fillDrumKitOptions\(\);\s*syncDrumKitPicker\(\);/);
});

test('Kit library (K10): the dialog has its lists, actions and status, and Kits… follows #drumKit',()=>{
 const html=read('index.html');
 for(const id of ['drumKitDialog','drumKitDialogTitle','drumKitClose','factoryKitList','userKitList','drumKitSave','drumKitSaveAs',
  'drumKitRename','drumKitDelete','drumKitExport','drumKitExportAll','drumKitImport','drumKitFile','drumKitStatus','drumKitExportLink','drumKitsOpen'])
  assert.ok(html.includes('id="'+id+'"'),id);
 assert.match(html,/<dialog id="drumKitDialog" aria-labelledby="drumKitDialogTitle">/);
 assert.match(html,/<output id="drumKitStatus" role="status" aria-live="polite">/);
 const kit=html.indexOf('id="drumKit"'),open=html.indexOf('id="drumKitsOpen"');
 assert.ok(kit<open&&open<html.indexOf('id="drumSync"'),'v1: Kits… right after the Kit picker');
 const studio=read('src/sid-studio.js');
 assert.match(studio,/mountDrumKitLibrary\(\{[\s\S]*?applyKit:applyKitById,[\s\S]*?importText:importUserKits,[\s\S]*?applyDraft:applyKitDraft,[\s\S]*?\}\)/);
});

test('Groove library (D5): the dialog has its list, actions and status, and Grooves… follows Kits…',()=>{
 const html=read('index.html');
 for(const id of ['drumGrooveDialog','drumGrooveDialogTitle','drumGrooveClose','userGrooveList','drumGrooveSave','drumGrooveSaveAs',
  'drumGrooveRename','drumGrooveDelete','drumGrooveExport','drumGrooveExportAll','drumGrooveImport','drumGrooveFile',
  'drumGrooveStatus','drumGrooveExportLink','drumGroovesOpen'])
  assert.ok(html.includes('id="'+id+'"'),id);
 assert.match(html,/<dialog id="drumGrooveDialog" aria-labelledby="drumGrooveDialogTitle">/);
 assert.match(html,/<output id="drumGrooveStatus" role="status" aria-live="polite">/);
 assert.match(html,/id="drumGroovesOpen" aria-haspopup="dialog"/);
 const kits=html.indexOf('id="drumKitsOpen"'),grooves=html.indexOf('id="drumGroovesOpen"');
 assert.ok(kits<grooves&&grooves<html.indexOf('id="drumSync"'),'v1: Grooves… right after Kits…');
 const file=html.indexOf('id="drumGrooveFile"');
 assert.ok(file>html.indexOf('id="drumGrooveDialog"')&&file<html.indexOf('</dialog>',html.indexOf('id="drumGrooveDialog"')),'the file input is in the dialog');
 for(const gone of ['drumGrooveImportBtn'])assert.ok(!html.includes('id="'+gone+'"'),gone+' is gone');
 const page=read('src/ui2/page-drums.js');
 assert.ok(page.indexOf("adoptButton('drumKitsOpen'")<page.indexOf("adoptButton('drumGroovesOpen'"),'v2: Grooves… after Kits…');
});

test('Kit and groove ▲ ▼: buttons with names in both layouts, stepping kits and My grooves',()=>{
 const html=read('index.html');
 for(const id of ['drumKitPrev','drumKitNext','drumGroovePrev','drumGrooveNext'])
  assert.match(html,new RegExp('<button type="button" id="'+id+'" aria-label="[^"]+"><span aria-hidden="true">'),id);
 assert.ok(html.indexOf('id="drumKitNext"')<html.indexOf('id="drumKitsOpen"'),'kit ▲ ▼ before Kits…');
 assert.ok(html.indexOf('id="drumGrooveNext"')<html.indexOf('id="drumGroovesOpen"'),'groove ▲ ▼ before Grooves…');
 const studio=read('src/sid-studio.js');
 assert.match(studio,/stepLibraryId\(allDrumKits\(\)\.map\(kit=>kit\.id\),currentDrumKitMatch\(\)\?\.id,delta\)/);
 assert.match(studio,/if\(id\)applyKitById\(id\)/,'kits load through the kit-draft rule');
 assert.match(studio,/stepLibraryId\(allGrooves\(\)\.map\(groove=>groove\.id\),currentGrooveId,delta\)/);
 assert.match(studio,/loadGrooveById\(id\)/);
 assert.match(studio,/function saveUserGrooves[\s\S]*?syncGrooveStepButtons\(\);/,'groove buttons follow the list');
});

test('Groove drafts (D6): Drafts in the Groove library, kept before groove and drum preset loads',()=>{
 const html=read('index.html');
 const dialog=html.slice(html.indexOf('<dialog id="drumGrooveDialog"'),html.indexOf('</dialog>',html.indexOf('<dialog id="drumGrooveDialog"')));
 for(const id of ['grooveDraftsTitle','grooveDraftsClear','grooveDraftList'])assert.ok(dialog.includes('id="'+id+'"'),id);
 const studio=read('src/sid-studio.js');
 const keep=studio.slice(studio.indexOf('function keepDraftsForLoad('),studio.indexOf('function kitDraft('));
 assert.match(keep,/grooveChanged:grooveChanged\(\)/,'the cover rule hears about groove changes');
 assert.match(keep,/draftStore\.keep\(\{kind:'groove',name:groove\.name,data:\{groove\}\}\)/);
 assert.match(studio,/function loadGroove\([\s\S]*?keepDraftsForLoad\(\{replaces:\['kit','groove'\]\}\)/,'groove loads keep a draft');
 assert.match(studio,/keepDraftsForLoad\(\{replaces:\['preset',\.\.\.\(replacesKit\?\['kit'\]:\[\]\),\.\.\.\(replacesPattern\?\['groove'\]:\[\]\)\]/,'drum preset loads keep a draft');
 assert.match(studio,/function applyGrooveDraft\([\s\S]*?applyDrumGroove\(draft\.data\.groove\);[\s\S]*?grooveBaseline=null;[\s\S]*?draftStore\.remove\(id\)/);
 assert.match(studio,/mountDrumGrooveLibrary\(\{[\s\S]*?applyDraft:applyGrooveDraft,[\s\S]*?saveDraft:saveGrooveDraft,[\s\S]*?\}\)/);
});

test('Factory grooves (G1): a read-only list beside My grooves; ▲ ▼ and the library load factory grooves first',()=>{
 const html=read('index.html');
 const dialog=html.slice(html.indexOf('<dialog id="drumGrooveDialog"'),html.indexOf('</dialog>',html.indexOf('<dialog id="drumGrooveDialog"')));
 assert.ok(dialog.indexOf('id="factoryGrooveList"')>0&&dialog.indexOf('id="factoryGrooveList"')<dialog.indexOf('id="userGrooveList"'),'Factory grooves before My grooves');
 const studio=read('src/sid-studio.js');
 assert.match(studio,/function allGrooves\(\)\{\s*return \[\.\.\.FACTORY_GROOVES,\.\.\.userGrooves\];/);
 assert.match(studio,/mountDrumGrooveLibrary\(\{[\s\S]*?getFactoryGrooves:\(\)=>FACTORY_GROOVES,[\s\S]*?loadGroove:loadGrooveById,/);
});
