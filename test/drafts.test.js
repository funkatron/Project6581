import test from 'node:test';
import assert from 'node:assert/strict';
import {
 addDraft,clearDrafts,createDraftStore,draftRowLabel,DRAFTS_STORAGE_KEY,draftsForLoad,draftsOfKind,keepDraft,MAX_DRAFTS_PER_KIND,
 readDrafts,removeDraft,validateDraft,writeDrafts
} from '../src/drafts.js';
import {FACTORY_PRESETS} from '../src/preset-library.js';
import {FACTORY_DRUM_KITS} from '../src/drum-kits.js';
import {buildDrumGroove} from '../src/drum-groove.js';
import {defaultDrumKit,defaultDrumSequence} from '../src/drum-step-sequencer.js';

function memoryStorage(initial={}){
 const items=new Map(Object.entries(initial));
 return {
  getItem:key=>items.has(key)?items.get(key):null,
  setItem:(key,value)=>{items.set(key,String(value))},
  items
 };
}
function failingStorage(stored){
 const storage=memoryStorage(stored===undefined?{}:{[DRAFTS_STORAGE_KEY]:stored});
 storage.setItem=()=>{throw Object.assign(new Error('full'),{name:'QuotaExceededError'})};
 return storage;
}

const presetData=(cutoff=1000)=>{
 const settings=structuredClone(FACTORY_PRESETS[0].settings);
 settings.sound.engines[0].filter.cutoff=100+cutoff;
 return {settings};
};
const kitData=()=>({kit:FACTORY_DRUM_KITS[1]});
const grooveData=(step=5)=>{
 const drumSequence=defaultDrumSequence();
 drumSequence.grid[0][step]=!drumSequence.grid[0][step];
 return {groove:buildDrumGroove({name:'Groove',drumSequence,drumKit:defaultDrumKit()})};
};
const entry=(kind,name,data)=>({kind,name,data});

test('each kind round-trips through storage, newest first',()=>{
 const storage=memoryStorage();
 let drafts=[];
 drafts=addDraft(drafts,entry('preset','Bright Lead',presetData()),1000);
 drafts=addDraft(drafts,entry('kit','Electro',kitData()),2000);
 drafts=addDraft(drafts,entry('groove','Groove',grooveData()),3000);
 writeDrafts(storage,drafts);
 const {drafts:read,dropped}=readDrafts(storage);
 assert.equal(dropped,0);
 assert.deepEqual(read.map(draft=>draft.kind),['groove','kit','preset']);
 assert.deepEqual(read,drafts);
 assert.equal(draftsOfKind(read,'kit')[0].data.kit.id,FACTORY_DRUM_KITS[1].id);
});

test('a missing key reads as no drafts',()=>{
 assert.deepEqual(readDrafts(memoryStorage()),{drafts:[],dropped:0});
});

test('past the limit the oldest draft of that kind goes, and other kinds stay',()=>{
 let drafts=addDraft([],entry('kit','Kit',kitData()),0);
 for(let i=1;i<=MAX_DRAFTS_PER_KIND+1;i++)drafts=addDraft(drafts,entry('preset','Sound '+i,presetData(i)),i);
 const presets=draftsOfKind(drafts,'preset');
 assert.equal(presets.length,MAX_DRAFTS_PER_KIND);
 assert.equal(presets[0].name,'Sound '+(MAX_DRAFTS_PER_KIND+1));
 assert.ok(!presets.some(draft=>draft.name==='Sound 1'),'the oldest preset draft went');
 assert.equal(draftsOfKind(drafts,'kit').length,1);
});

test('the same changes kept again update the time instead of adding a row',()=>{
 let drafts=addDraft([],entry('groove','Groove',grooveData()),100);
 const first=drafts[0];
 drafts=addDraft(drafts,entry('groove','Groove',grooveData()),200);
 assert.equal(drafts.length,1);
 assert.equal(drafts[0].id,first.id);
 assert.equal(drafts[0].savedAt,200);
 drafts=addDraft(drafts,entry('groove','Groove',grooveData(6)),300);
 assert.equal(drafts.length,2,'different data adds a row');
});

test('only the newest draft of a kind is compared, so going back to older changes adds a row',()=>{
 let drafts=addDraft([],entry('preset','A',presetData(1)),1);
 drafts=addDraft(drafts,entry('preset','B',presetData(2)),2);
 drafts=addDraft(drafts,entry('preset','A',presetData(1)),3);
 assert.equal(drafts.length,3);
});

test('a stored list with one bad row reads the others and counts the bad one',()=>{
 const good=addDraft([],entry('kit','Electro',kitData()),5)[0];
 const bad={...good,id:'draft-bad',data:{kit:{...good.data.kit,sids:[]}}};
 const storage=memoryStorage({[DRAFTS_STORAGE_KEY]:JSON.stringify({version:2,drafts:[bad,good]})});
 const {drafts,dropped}=readDrafts(storage);
 assert.equal(dropped,1);
 assert.deepEqual(drafts.map(draft=>draft.id),[good.id]);
});

test('an unknown version, a non-list or bad JSON throws',()=>{
 for(const stored of [JSON.stringify({version:3,drafts:[]}),JSON.stringify({version:2,drafts:{}}),'{nope'])
  assert.throws(()=>readDrafts(memoryStorage({[DRAFTS_STORAGE_KEY]:stored})),RangeError,stored);
});

test('invalid drafts are refused',()=>{
 const good=addDraft([],entry('preset','Sound',presetData()),1)[0];
 assert.throws(()=>validateDraft({...good,kind:'song'}),RangeError);
 assert.throws(()=>validateDraft({...good,name:''}),RangeError);
 assert.throws(()=>validateDraft({...good,savedAt:Number.NaN}),RangeError);
 assert.throws(()=>validateDraft({...good,id:''}),TypeError);
 assert.throws(()=>validateDraft({...good,data:{}}));
});

test('a failed write leaves the stored drafts unchanged and rethrows the storage error',()=>{
 const stored=JSON.stringify({version:2,drafts:addDraft([],entry('kit','Electro',kitData()),1)});
 const storage=failingStorage(stored);
 assert.throws(()=>keepDraft(storage,entry('preset','Sound',presetData()),2),{name:'QuotaExceededError'});
 assert.equal(storage.items.get(DRAFTS_STORAGE_KEY),stored);
});

test('keepDraft reads storage fresh, so drafts written meanwhile by another tab stay',()=>{
 const storage=memoryStorage();
 keepDraft(storage,entry('preset','From this tab',presetData(1)),1);
 const otherTab=addDraft(readDrafts(storage).drafts,entry('kit','From another tab',kitData()),2);
 writeDrafts(storage,otherTab);
 const drafts=keepDraft(storage,entry('preset','From this tab again',presetData(3)),3);
 assert.deepEqual(drafts.map(draft=>draft.name),['From this tab again','From another tab','From this tab']);
});

test('remove and clear',()=>{
 let drafts=addDraft([],entry('preset','A',presetData(1)),1);
 drafts=addDraft(drafts,entry('kit','K',kitData()),2);
 drafts=addDraft(drafts,entry('preset','B',presetData(2)),3);
 assert.deepEqual(removeDraft(drafts,drafts[0].id).map(draft=>draft.name),['K','A']);
 assert.deepEqual(clearDrafts(drafts,'preset').map(draft=>draft.name),['K']);
});

test('the draft store keeps, lists, removes and clears one kind at a time',()=>{
 const storage=memoryStorage();
 let now=1000;
 const store=createDraftStore(()=>storage,()=>now);
 store.keep(entry('preset','Bass',presetData(1)));
 now=2000;
 store.keep(entry('preset','Lead',presetData(2)));
 store.keep(entry('kit','Kit',kitData()));
 const presets=store.list('preset');
 assert.deepEqual(presets.map(draft=>draft.name),['Lead','Bass']);
 assert.equal(presets[0].savedAt,2000);
 store.remove(presets[0].id);
 assert.deepEqual(store.list('preset').map(draft=>draft.name),['Bass']);
 store.clear('preset');
 assert.equal(store.list('preset').length,0);
 assert.equal(store.list('kit').length,1,'clearing presets leaves kit drafts');
});

test('without storage the store lists no drafts and refuses to keep one',()=>{
 const unavailable=createDraftStore(()=>{throw new Error('SecurityError')});
 assert.deepEqual(unavailable.list('preset'),[]);
 assert.throws(()=>unavailable.keep(entry('preset','Bass',presetData())));
 const full=createDraftStore(()=>failingStorage());
 assert.throws(()=>full.keep(entry('preset','Bass',presetData())),{name:'QuotaExceededError'});
});

test('a draft row shows its name and the time it was kept, with the date on another day',()=>{
 const now=new Date(2026,11,13,15,30).getTime();
 const time={hour:'numeric',minute:'2-digit'};
 const today=draftRowLabel({name:'Bass',savedAt:new Date(2026,11,13,9,5).getTime()},now,'en-US');
 assert.equal(today.name,'Bass');
 assert.equal(today.time,new Intl.DateTimeFormat('en-US',time).format(new Date(2026,11,13,9,5)));
 const earlier=new Date(2026,11,12,9,5);
 const yesterday=draftRowLabel({name:'Bass',savedAt:earlier.getTime()},now,'en-US');
 assert.equal(yesterday.time,new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',...time}).format(earlier));
 assert.notEqual(yesterday.time,today.time);
});

test('a load keeps one draft per changed item it replaces, unless a wider draft holds it',()=>{
 const all=['preset','kit','groove'];
 // A preset with drums replaces all three; the kept preset draft has drums.
 for(const presetChanged of [false,true])for(const kitChanged of [false,true])for(const grooveChanged of [false,true]){
  const kept=draftsForLoad({presetChanged,presetHasDrums:true,kitChanged,grooveChanged,replaces:all});
  const expected=presetChanged?['preset']:grooveChanged?['groove']:kitChanged?['kit']:[];
  assert.deepEqual(kept,expected,JSON.stringify({presetChanged,kitChanged,grooveChanged}));
 }
 // A preset draft without drums holds neither the kit nor the pattern.
 assert.deepEqual(draftsForLoad({presetChanged:true,presetHasDrums:false,kitChanged:true,grooveChanged:true,replaces:all}),['preset','groove']);
 assert.deepEqual(draftsForLoad({presetChanged:true,presetHasDrums:false,kitChanged:true,replaces:all}),['preset','kit']);
 // By part: a preset draft that holds the kit but not the pattern leaves the pattern to a groove draft.
 assert.deepEqual(draftsForLoad({presetChanged:true,presetHasKit:true,presetHasPattern:false,kitChanged:true,grooveChanged:true,replaces:all}),['preset','groove']);
 assert.deepEqual(draftsForLoad({presetChanged:true,presetHasKit:true,presetHasPattern:false,kitChanged:true,replaces:all}),['preset']);
 assert.deepEqual(draftsForLoad({presetChanged:true,presetHasKit:false,presetHasPattern:true,kitChanged:true,replaces:all}),['preset','kit']);
 // A preset that brings a kit but no pattern replaces the kit only; one with a pattern only, the groove.
 assert.deepEqual(draftsForLoad({kitChanged:true,grooveChanged:true,replaces:['preset','kit']}),['kit']);
 assert.deepEqual(draftsForLoad({kitChanged:true,grooveChanged:true,replaces:['preset','groove']}),['groove']);
 // A kit load replaces only the kit; a groove load replaces the kit and the pattern.
 assert.deepEqual(draftsForLoad({presetChanged:true,presetHasDrums:true,kitChanged:true,replaces:['kit']}),['kit']);
 assert.deepEqual(draftsForLoad({kitChanged:true,grooveChanged:true,replaces:['kit','groove']}),['groove']);
 assert.deepEqual(draftsForLoad({kitChanged:true,replaces:['kit','groove']}),['kit']);
 // A preset without drums replaces only the preset.
 assert.deepEqual(draftsForLoad({kitChanged:true,grooveChanged:true,replaces:['preset']}),[]);
});

test('a sequence draft is kept, validated and listed under its own kind',async()=>{
 const {FACTORY_SEQUENCES}=await import('../src/game-sequence-library.js');
 const {name,length,steps,rate}=FACTORY_SEQUENCES[0];
 const storage=memoryStorage();
 keepDraft(storage,{kind:'sequence',name:'My steps',data:{sequence:{name:'My steps',length,steps,rate}}},1000);
 const {drafts}=readDrafts(storage);
 assert.equal(draftsOfKind(drafts,'sequence').length,1);
 assert.equal(draftsOfKind(drafts,'groove').length,0);
 assert.deepEqual(drafts[0].data.sequence.steps,steps);
 assert.throws(()=>validateDraft({...drafts[0],data:{sequence:{name,length:5,steps,rate}}}));
});

// Level retune (agents/level-retune-plan.md, L2.4): version 1 drafts hold Drums trims on the old
// scale, 18.5 dB higher.
test('version 1 drafts read with their Drums trims 18.5 dB lower and are stored as version 2',()=>{
 const settings=structuredClone(FACTORY_PRESETS[0].settings);
 settings.parts=['sound','effects','kit','pattern','phrase','tempo'];
 settings.sound.fx.drums={...structuredClone(settings.sound.fx.synth),trim:27};
 settings.sound.fx.synth.trim=-4;
 const groove={...buildDrumGroove({name:'Groove',drumSequence:defaultDrumSequence(),drumKit:defaultDrumKit(),drumTrim:27}),version:1};
 const rows=[
  {id:'draft-preset',kind:'preset',name:'Sound',savedAt:3,data:{settings}},
  {id:'draft-kit',kind:'kit',name:'Kit',savedAt:2,data:{kit:{...structuredClone(FACTORY_DRUM_KITS[1]),trim:27}}},
  {id:'draft-groove',kind:'groove',name:'Groove',savedAt:1,data:{groove}}
 ];
 const storage=memoryStorage({[DRAFTS_STORAGE_KEY]:JSON.stringify({version:1,drafts:rows})});
 const check=({drafts,dropped})=>{
  assert.equal(dropped,0);
  assert.equal(drafts[0].data.settings.sound.fx.drums.trim,8.5);
  assert.equal(drafts[0].data.settings.sound.fx.synth.trim,-4,'the Synth trim is untouched');
  assert.equal(drafts[1].data.kit.trim,8.5);
  assert.equal(drafts[2].data.groove.drumTrim,8.5);
 };
 check(readDrafts(storage));
 assert.equal(JSON.parse(storage.items.get(DRAFTS_STORAGE_KEY)).version,2);
 check(readDrafts(storage));
});

test('version 2 drafts keep their trims; a version 1 list that cannot be written back still reads',()=>{
 const kit={...structuredClone(FACTORY_DRUM_KITS[1]),trim:8.5};
 const rows=[{id:'draft-kit',kind:'kit',name:'Kit',savedAt:2,data:{kit}}];
 const current=memoryStorage({[DRAFTS_STORAGE_KEY]:JSON.stringify({version:2,drafts:rows})});
 assert.equal(readDrafts(current).drafts[0].data.kit.trim,8.5);
 const old=JSON.stringify({version:1,drafts:[{...rows[0],data:{kit:{...kit,trim:27}}}]});
 const full=failingStorage(old);
 assert.equal(readDrafts(full).drafts[0].data.kit.trim,8.5);
 assert.equal(full.items.get(DRAFTS_STORAGE_KEY),old);
 assert.equal(readDrafts(full).drafts[0].data.kit.trim,8.5,'read again from the old list: lowered once');
});
