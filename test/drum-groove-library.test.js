import test from 'node:test';
import assert from 'node:assert/strict';
import {
 MAX_USER_GROOVES,USER_GROOVE_STORAGE_KEY,checkGrooveNames,mergeImportedGrooves,newUserGrooveId,parseGrooveFileText,
 readUserGrooves,serializeGrooveBank,serializeGrooveFile,writeUserGrooves
} from '../src/drum-groove-library.js';
import {buildDrumGroove,parseDrumGrooveText} from '../src/drum-groove.js';
import {defaultDrumKit,defaultDrumSequence} from '../src/drum-step-sequencer.js';
import {defaultFxChain} from '../src/fx-chains.js';

function memoryStorage(){
 const items=new Map();
 return {getItem:key=>items.has(key)?items.get(key):null,setItem:(key,value)=>{items.set(key,String(value))},items};
}
/** A user groove whose kick has a hit at `step` toggled, so grooves differ. */
function userGroove(name,step=3){
 const drumSequence=defaultDrumSequence();
 drumSequence.grid[0][step]=!drumSequence.grid[0][step];
 return {...buildDrumGroove({name,drumSequence,drumKit:defaultDrumKit()}),id:newUserGrooveId()};
}

test('user grooves round-trip through storage with their pattern',()=>{
 const storage=memoryStorage();
 const saved=writeUserGrooves(storage,[userGroove('Funk',5),userGroove('Break',7)]);
 const read=readUserGrooves(storage);
 assert.deepEqual(read.map(groove=>groove.name),['Funk','Break']);
 assert.equal(read[0].id,saved[0].id);
 assert.deepEqual(read[1].drumSequence.grid,saved[1].drumSequence.grid);
 assert.deepEqual(readUserGrooves(memoryStorage()),[],'nothing stored reads as none');
});

test('at most 50 grooves are kept; the 51st is refused and nothing is written',()=>{
 const storage=memoryStorage();
 const grooves=Array.from({length:MAX_USER_GROOVES},(_,i)=>userGroove('Groove '+i));
 writeUserGrooves(storage,grooves);
 const before=storage.items.get(USER_GROOVE_STORAGE_KEY);
 assert.throws(()=>writeUserGrooves(storage,[...grooves,userGroove('One more')]),RangeError);
 assert.equal(storage.items.get(USER_GROOVE_STORAGE_KEY),before);
});

test('two grooves may not share a name in any case, or an id',()=>{
 assert.throws(()=>checkGrooveNames([userGroove('Funk'),userGroove('FUNK')]),RangeError);
 const one=userGroove('Funk');
 assert.throws(()=>checkGrooveNames([one,{...userGroove('Other'),id:one.id}]),RangeError);
});

test('bad stored data and bad files are refused',()=>{
 const storage=memoryStorage();
 storage.setItem(USER_GROOVE_STORAGE_KEY,JSON.stringify({version:99,grooves:[]}));
 assert.throws(()=>readUserGrooves(storage),RangeError);
 assert.throws(()=>parseGrooveFileText('{not json'),SyntaxError);
 assert.throws(()=>parseGrooveFileText(JSON.stringify({format:'6581kit',version:1})),RangeError);
 assert.throws(()=>parseGrooveFileText(JSON.stringify({format:'6581drum-bank',version:1})),RangeError);
 assert.throws(()=>parseGrooveFileText(JSON.stringify({format:'6581drum',version:3,name:'x'})),RangeError);
 assert.throws(()=>parseGrooveFileText(JSON.stringify({format:'6581drum-bank',version:3,grooves:[]})),RangeError);
});

test('one groove exports as a .6581drum.json file that the old reader and the library both read',()=>{
 const groove=userGroove('Funk',9);
 const text=serializeGrooveFile(groove);
 assert.equal(JSON.parse(text).id,undefined,'files carry no storage id');
 assert.deepEqual(parseDrumGrooveText(text).drumSequence.grid,groove.drumSequence.grid);
 const [imported]=parseGrooveFileText(text).grooves;
 assert.equal(imported.name,'Funk');
 assert.notEqual(imported.id,groove.id,'an import gets a new id');
});

test('a groove file written before the library (pattern and kit only) imports',()=>{
 const old=JSON.stringify({format:'6581drum',version:1,name:'Old groove',drumSequence:defaultDrumSequence(),drumKit:defaultDrumKit()});
 const [groove]=parseGrooveFileText(old).grooves;
 assert.equal(groove.name,'Old groove');
 assert.equal(groove.drumSids,null);
});

test('Export all writes a bank that imports back, and a same-named import replaces in place',()=>{
 const existing=[userGroove('Funk',1),userGroove('Break',2)];
 const {grooves:incoming}=parseGrooveFileText(serializeGrooveBank([userGroove('funk',11),userGroove('New',12)]));
 const {grooves,imported,replaced}=mergeImportedGrooves(existing,incoming);
 assert.deepEqual(grooves.map(groove=>groove.name),['funk','Break','New']);
 assert.equal(grooves[0].id,existing[0].id,'a replaced groove keeps its id');
 assert.equal(grooves[0].drumSequence.grid[0][11],!existing[0].drumSequence.grid[0][11]);
 assert.deepEqual(replaced,['funk']);
 assert.deepEqual(imported.map(groove=>groove.id),[existing[0].id,grooves[2].id]);
 const full=Array.from({length:MAX_USER_GROOVES},(_,i)=>userGroove('Groove '+i));
 assert.throws(()=>mergeImportedGrooves(full,[userGroove('Extra')]),RangeError);
});

test('Groove library actions: Save needs a changed groove from My grooves; Rename and Delete need one',async()=>{
 const {grooveActionState,grooveFilename}=await import('../src/drum-groove-library-ui.js');
 const userGrooves=[userGroove('Funk')];
 const none=grooveActionState({currentId:null,changed:true,userGrooves});
 assert.deepEqual([none.save,none.rename,none.delete,none.saveAs,none.export,none.exportAll],[false,false,false,true,true,true]);
 const loaded=grooveActionState({currentId:userGrooves[0].id,changed:false,userGrooves});
 assert.deepEqual([loaded.save,loaded.rename,loaded.delete],[false,true,true]);
 assert.equal(grooveActionState({currentId:userGrooves[0].id,changed:true,userGrooves}).save,true);
 assert.equal(grooveActionState({currentId:'gone',changed:true,userGrooves}).rename,false,'a deleted groove is not selected');
 assert.equal(grooveActionState({currentId:null,changed:false,userGrooves:[]}).exportAll,false);
 assert.match(grooveFilename('Funk Break #2'),/^funk-break-2\.6581drum\.json$/);
});

// Level retune (agents/level-retune-plan.md, L2.4): version 1 banks and files hold Drums trims
// on the old scale, 18.5 dB higher.
test('a version 1 groove bank reads with its Drums trims 18.5 dB lower and is stored as version 2',()=>{
 const storage=memoryStorage();
 const groove={...userGroove('Old'),drumTrim:27,version:1};
 storage.setItem(USER_GROOVE_STORAGE_KEY,JSON.stringify({version:1,grooves:[groove]}));
 assert.equal(readUserGrooves(storage)[0].drumTrim,8.5);
 const stored=JSON.parse(storage.items.get(USER_GROOVE_STORAGE_KEY));
 assert.equal(stored.version,2);
 assert.equal(stored.grooves[0].drumTrim,8.5);
 assert.equal(stored.grooves[0].id,groove.id);
 assert.equal(readUserGrooves(storage)[0].drumTrim,8.5,'a second read does not lower it again');
});

test('a version 2 groove bank keeps its trims, whatever version its rows name',()=>{
 const storage=memoryStorage();
 const saved=writeUserGrooves(storage,[{...userGroove('New'),drumTrim:8.5}]);
 assert.equal(JSON.parse(storage.items.get(USER_GROOVE_STORAGE_KEY)).version,2);
 assert.equal(readUserGrooves(storage)[0].drumTrim,8.5);
 storage.setItem(USER_GROOVE_STORAGE_KEY,JSON.stringify({version:2,grooves:[{...saved[0],version:1}]}));
 assert.equal(readUserGrooves(storage)[0].drumTrim,8.5);
});

test('groove files: version 1 is lowered, version 2 is not; a bank row without a version takes the bank\'s',()=>{
 const groove={...userGroove('Funk'),drumTrim:27};
 const file=version=>{const {id:_id,...rest}=groove;return JSON.stringify({...rest,version})};
 assert.equal(parseGrooveFileText(file(1)).grooves[0].drumTrim,8.5);
 assert.equal(parseGrooveFileText(file(2)).grooves[0].drumTrim,27);
 assert.equal(JSON.parse(serializeGrooveFile(groove)).version,2);
 const row=version=>{const {id:_id,version:_version,...rest}=groove;return version===undefined?rest:{...rest,version}};
 const bank=(version,rows)=>JSON.stringify({format:'6581drum-bank',version,grooves:rows});
 assert.equal(parseGrooveFileText(bank(1,[row()])).grooves[0].drumTrim,8.5);
 assert.equal(parseGrooveFileText(bank(1,[row(1)])).grooves[0].drumTrim,8.5);
 assert.equal(parseGrooveFileText(bank(2,[row()])).grooves[0].drumTrim,27);
 assert.equal(parseGrooveFileText(bank(2,[row(2)])).grooves[0].drumTrim,27);
 assert.equal(JSON.parse(serializeGrooveBank([groove])).version,2);
});

test('a groove keeps a second delay through storage and a file (agents/fx-slot-picker-plan.md, P2)',()=>{
 const drumFx={...defaultFxChain(),order:['distortion','delay2','delay','eq','compressor','limiter'],delay2:{enabled:true,sync:false,timeMs:250}};
 const groove={...buildDrumGroove({name:'Two delays',drumSequence:defaultDrumSequence(),drumKit:defaultDrumKit(),drumFx}),id:newUserGrooveId()};
 const storage=memoryStorage(),[saved]=writeUserGrooves(storage,[groove]);
 assert.equal(saved.drumFx.delay2.timeMs,250);
 assert.deepEqual(readUserGrooves(storage)[0].drumFx,saved.drumFx);
 assert.deepEqual(parseGrooveFileText(serializeGrooveFile(saved)).grooves[0].drumFx,saved.drumFx);
});
