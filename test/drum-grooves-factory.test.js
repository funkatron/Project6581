import test from 'node:test';
import assert from 'node:assert/strict';
import {FACTORY_GROOVES,FACTORY_GROOVE_DEFS,factoryGroove} from '../src/drum-grooves-factory.js';
import {FACTORY_DRUM_KITS,findKit,kitPatch} from '../src/drum-kits.js';
import {validateDrumGroove} from '../src/drum-groove.js';
import {checkGrooveNames,mergeImportedGrooves,newUserGrooveId,readUserGrooves,suggestGrooveName,
 USER_GROOVE_STORAGE_KEY,writeUserGrooves} from '../src/drum-groove-library.js';
import {grooveActionState} from '../src/drum-groove-library-ui.js';

function memoryStorage(){
 const items=new Map();
 return {getItem:key=>items.has(key)?items.get(key):null,setItem:(key,value)=>{items.set(key,String(value))},items};
}
const userCopy=(groove,name)=>{const {id:_id,...rest}=groove;return {...rest,name,id:newUserGrooveId()}};

test('every factory groove validates, with unique ids and names and a factory kit',()=>{
 assert.ok(FACTORY_GROOVES.length>=8);
 assert.equal(new Set(FACTORY_GROOVES.map(groove=>groove.id)).size,FACTORY_GROOVES.length);
 assert.equal(new Set(FACTORY_GROOVES.map(groove=>groove.name.toLowerCase())).size,FACTORY_GROOVES.length);
 for(const def of FACTORY_GROOVE_DEFS)assert.ok(findKit(def.kit,FACTORY_DRUM_KITS),def.id+' kit '+def.kit);
 for(const groove of FACTORY_GROOVES)assert.doesNotThrow(()=>validateDrumGroove(groove),groove.id);
});

test('factory grooves follow the master tempo at 1/16, and no step has both hats',()=>{
 for(const groove of FACTORY_GROOVES){
  assert.equal(groove.drumSequence.sync,true,groove.id);
  assert.equal(groove.drumSequence.rate,4,groove.id);
  const [,,closed,open]=groove.drumSequence.grid;
  assert.ok(closed.every((hit,i)=>!(hit&&open[i])),groove.id+': closed and open hat on one step');
  assert.ok(groove.drumSequence.grid.some(lane=>lane.some(Boolean)),groove.id+' has hits');
 }
});

test('a factory groove carries its kit as the kit library builds it',()=>{
 const def=FACTORY_GROOVE_DEFS.find(row=>row.kit==='electro');
 const patch=kitPatch(findKit('electro'));
 const groove=factoryGroove(def);
 assert.deepEqual(groove.drumKit,patch.drumKit);
 assert.deepEqual(groove.drumLfos,patch.drumLfos);
 assert.equal(groove.drumTrim,patch.trim,'and its trim, so the groove plays at the kit level');
 assert.deepEqual(groove.drumSids.map(sid=>sid.model),patch.engines.map(sid=>sid.model));
 assert.throws(()=>factoryGroove({...def,kit:'no-such-kit'}),RangeError);
});

test('your grooves may not use a factory groove name; stored ones are renamed once, imports too',()=>{
 const factory=FACTORY_GROOVES[1];
 assert.throws(()=>checkGrooveNames([userCopy(factory,factory.name.toUpperCase())]),RangeError);
 const storage=memoryStorage();
 storage.setItem(USER_GROOVE_STORAGE_KEY,JSON.stringify({version:1,grooves:[userCopy(factory,factory.name)]}));
 const [read]=readUserGrooves(storage);
 assert.notEqual(read.name.toLowerCase(),factory.name.toLowerCase());
 assert.ok(read.name.startsWith(factory.name));
 assert.equal(JSON.parse(storage.getItem(USER_GROOVE_STORAGE_KEY)).grooves[0].name,read.name,'written back');
 const {grooves}=mergeImportedGrooves([],[userCopy(factory,factory.name)]);
 assert.doesNotThrow(()=>writeUserGrooves(memoryStorage(),grooves));
 assert.notEqual(grooves[0].name,factory.name);
});

test('Save as… suggests a free name after a factory groove',()=>{
 const name=FACTORY_GROOVES[0].name;
 const suggested=suggestGrooveName(name,FACTORY_GROOVES);
 assert.notEqual(suggested,name);
 assert.doesNotThrow(()=>checkGrooveNames([userCopy(FACTORY_GROOVES[0],suggested)]));
 assert.equal(suggestGrooveName('Something new',FACTORY_GROOVES),'Something new');
});

test('a factory groove is current but read-only: no Save, Rename or Delete',()=>{
 const id=FACTORY_GROOVES[2].id;
 const state=grooveActionState({currentId:id,changed:true,userGrooves:[],factoryGrooves:FACTORY_GROOVES});
 assert.equal(state.factoryId,id);
 assert.equal(state.selectedId,null);
 assert.equal(state.save||state.rename||state.delete,false);
 assert.equal(state.saveAs,true);
});

test('a factory groove can change its kit for that groove only, by lane, SID and LFO',()=>{
 const base=FACTORY_GROOVE_DEFS.find(row=>row.kit==='percussion');
 const kit=kitPatch(findKit('percussion'));
 const groove=factoryGroove({...base,lanes:{sn:{level:41}},sids:[undefined,{filter:{cutoff:1234}}],lfos:[{depth:0.25}]});
 assert.equal(groove.drumKit.lanes.sn.level,41);
 assert.deepEqual(groove.drumKit.lanes.kick,kit.drumKit.lanes.kick);
 assert.equal(groove.drumSids[1].filter.cutoff,1234);
 assert.equal(groove.drumSids[1].filter.mode,kit.engines[1].filter.mode);
 assert.deepEqual(groove.drumSids[0].filter,kit.engines[0].filter);
 assert.equal(groove.drumLfos[0].depth,0.25);
 assert.equal(groove.drumLfos[0].wave,kit.drumLfos[0].wave);
 assert.deepEqual(kitPatch(findKit('percussion')),kit,'the kit itself is unchanged');
 assert.throws(()=>factoryGroove({...base,lanes:{cowbell:{level:50}}}),RangeError);
});
