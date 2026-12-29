// Every saved sound in one file: what goes in comes out, imports add rather than overwrite, and a save
// that fails half way leaves the earlier sounds in place.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ALL_SOUNDS_VERSION,mergeAllSounds,parseAllSounds,saveAllSounds,serializeAllSounds} from '../src/all-sounds.js';
import {exportPreset,exportPresetBank,FACTORY_PRESETS,MAX_USER_PRESETS,readUserPresets,writeUserPresets} from '../src/preset-library.js';
import {FACTORY_DRUM_KITS} from '../src/drum-kits.js';
import {serializeKitBank,serializeKitFile,writeUserKits} from '../src/drum-kit-library.js';
import {FACTORY_GROOVES} from '../src/drum-grooves-factory.js';
import {serializeGrooveBank,serializeGrooveFile,writeUserGrooves} from '../src/drum-groove-library.js';
import {FACTORY_SEQUENCES,serializeSequenceBank,serializeSequenceFile,writeUserSequences} from '../src/game-sequence-library.js';
import {MAX_DRAFTS_PER_KIND,validateDraft} from '../src/drafts.js';

const sink={getItem:()=>null,setItem(){},removeItem(){}};
const EMPTY=Object.freeze({presets:[],kits:[],grooves:[],sequences:[],drafts:[]});
const preset=(name,id=name,cutoff=1000)=>{
 const settings=structuredClone(FACTORY_PRESETS[0].settings);
 settings.sound.engines[0].filter.cutoff=cutoff;
 return {id,name,settings};
};
const draft=(n,kind='sequence')=>{
 const {name,length,steps,rate}=FACTORY_SEQUENCES[0];
 const varied=steps.map((step,i)=>({...step,on:Boolean((n>>i)&1)}));
 return validateDraft({id:'draft-'+n,kind,name:'Draft '+n,savedAt:1000+n,data:{sequence:{name:name+' '+n,length,steps:varied,rate}}});
};
function library(){
 return {
  presets:writeUserPresets(sink,[preset('My lead'),preset('My bass')]),
  kits:writeUserKits(sink,[{...structuredClone(FACTORY_DRUM_KITS[0]),id:'user-kit',name:'My kit'}]),
  grooves:writeUserGrooves(sink,[{...structuredClone(FACTORY_GROOVES[0]),id:'user-groove',name:'My groove'}]),
  sequences:writeUserSequences(sink,[{...structuredClone(FACTORY_SEQUENCES[0]),id:'user-sequence',name:'My sequence'}]),
  drafts:[draft(2),draft(1)]
 };
}
const withoutId=({id:_id,...rest})=>rest;

test('every kind of sound survives the trip to an empty browser',()=>{
 const mine=library();
 const {next,added,replaced,draftsLeftOut}=mergeAllSounds(EMPTY,parseAllSounds(serializeAllSounds(mine)));
 for(const part of ['presets','kits','grooves','sequences'])
  assert.deepEqual(next[part].map(withoutId),mine[part].map(withoutId),part);
 assert.deepEqual(next.drafts,mine.drafts);
 assert.deepEqual({added,replaced,draftsLeftOut},{added:7,replaced:0,draftsLeftOut:0});
});

test('importing the same file twice changes nothing',()=>{
 const text=serializeAllSounds(library());
 const once=mergeAllSounds(EMPTY,parseAllSounds(text)).next;
 const again=mergeAllSounds(once,parseAllSounds(text));
 assert.deepEqual(again.next,once);
 assert.deepEqual([again.added,again.replaced,again.unchanged],[0,0,7]);
});

test('a sound with the same name but other content counts as replaced, and the rest stays',()=>{
 const mine={...EMPTY,presets:writeUserPresets(sink,[preset('My lead','a',500),preset('Only here','b')])};
 const incoming=parseAllSounds(serializeAllSounds({...EMPTY,presets:[preset('my LEAD','c',2000),preset('New','d')]}));
 const {next,added,replaced}=mergeAllSounds(mine,incoming);
 assert.deepEqual([added,replaced],[1,1]);
 assert.deepEqual(next.presets.map(row=>row.name),['my LEAD','Only here','New']);
 assert.equal(next.presets[0].id,'a');
 assert.equal(next.presets[0].settings.sound.engines[0].filter.cutoff,2000);
});

test('with a full draft list, the drafts already here stay and the rest is counted',()=>{
 const mine={...EMPTY,drafts:Array.from({length:MAX_DRAFTS_PER_KIND-1},(_,i)=>draft(i+1))};
 const {next,draftsLeftOut}=mergeAllSounds(mine,{...EMPTY,drafts:[draft(100),draft(102),draft(101)]});
 assert.equal(next.drafts.length,MAX_DRAFTS_PER_KIND);
 for(const row of mine.drafts)assert.ok(next.drafts.includes(row));
 assert.ok(next.drafts.some(row=>row.id==='draft-102'),'the newest one gets the free place');
 assert.equal(draftsLeftOut,2);
});

test('too many presets together are refused before anything is saved',()=>{
 const many=from=>Array.from({length:60},(_,i)=>preset('P'+(from+i)));
 assert.ok(60<MAX_USER_PRESETS);
 assert.throws(()=>mergeAllSounds({...EMPTY,presets:many(0)},{...EMPTY,presets:many(100)}),RangeError);
});

test('a file that one library exported goes to that library',()=>{
 const mine=library();
 const files={
  presets:[exportPreset(mine.presets[0]),exportPresetBank(mine.presets)],
  kits:[serializeKitFile(mine.kits[0]),serializeKitBank(mine.kits)],
  grooves:[serializeGrooveFile(mine.grooves[0]),serializeGrooveBank(mine.grooves)],
  sequences:[serializeSequenceFile(mine.sequences[0]),serializeSequenceBank(mine.sequences)]
 };
 for(const [part,texts] of Object.entries(files))for(const text of texts){
  const {next}=mergeAllSounds(EMPTY,parseAllSounds(text));
  assert.equal(next[part][0].name,mine[part][0].name,part);
  for(const other of Object.keys(EMPTY))if(other!==part)assert.deepEqual(next[other],[],part+' leaves '+other+' alone');
 }
});

test('other files are refused',()=>{
 for(const text of ['not json','null','[]','{"format":"something-else","version":1}'])
  assert.throws(()=>parseAllSounds(text));
 const file=JSON.parse(serializeAllSounds(EMPTY));
 assert.throws(()=>parseAllSounds(JSON.stringify({...file,version:ALL_SOUNDS_VERSION+1})),RangeError);
 assert.throws(()=>parseAllSounds(JSON.stringify({...file,kits:{format:'6581kit-bank',version:2,kits:[{}]}})));
});

test('a failed save puts back what was saved before it',()=>{
 const mine=library(),store={...mine};
 const save=Object.fromEntries(Object.keys(mine).map(part=>[part,next=>{store[part]=next}]));
 save.sequences=()=>{throw new Error('full')};
 const next=mergeAllSounds(mine,{...EMPTY,presets:[preset('New')],kits:[]}).next;
 assert.throws(()=>saveAllSounds(mine,next,save),/full/);
 assert.deepEqual(store,mine);
});

test('the largest preset bank still fits the preset reader',()=>{
 const presets=Array.from({length:MAX_USER_PRESETS},(_,i)=>({...structuredClone(FACTORY_PRESETS[i%FACTORY_PRESETS.length]),id:'p'+i,name:'P'+i}));
 const stored=new Map();
 const storage={getItem:key=>stored.get(key)??null,setItem:(key,value)=>{stored.set(key,value)},removeItem(){}};
 writeUserPresets(storage,presets);
 const parsed=parseAllSounds(serializeAllSounds({...EMPTY,presets:readUserPresets(storage)}));
 assert.equal(parsed.presets.length,MAX_USER_PRESETS);
});
