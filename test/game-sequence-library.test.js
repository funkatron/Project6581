import test from 'node:test';
import assert from 'node:assert/strict';
import {FACTORY_PRESETS} from '../src/preset-library.js';
import {
 FACTORY_SEQUENCES,MAX_USER_SEQUENCES,USER_SEQUENCE_STORAGE_KEY,checkSequenceNames,mergeImportedSequences,newUserSequenceId,
 parseSequenceFileText,readUserSequences,serializeSequenceBank,serializeSequenceFile,suggestSequenceName,validateGameSequence,
 writeUserSequences
} from '../src/game-sequence-library.js';
import {defaultSequence,sequenceForStyle} from '../src/game-step-sequencer.js';

function memoryStorage(){
 const items=new Map();
 return {getItem:key=>items.has(key)?items.get(key):null,setItem:(key,value)=>{items.set(key,String(value))},items};
}
/** A user sequence whose step `step` is raised, so sequences differ. */
function userSequence(name,step=3,rate=4){
 const sequence=defaultSequence();
 sequence.steps[step].offset=7;
 return {id:newUserSequenceId(),name,...sequence,rate};
}

test('a sequence holds its name, length, sixteen steps and rate, and nothing else',()=>{
 const checked=validateGameSequence({...userSequence(' Riff ',2,8),style:'custom',route:'sid2'});
 assert.deepEqual(Object.keys(checked).sort(),['length','name','rate','steps']);
 assert.equal(checked.name,'Riff');
 assert.equal(checked.rate,8);
 assert.equal(checked.steps.length,16);
 assert.equal(checked.steps[2].offset,7);
});

test('bad sequences are refused',()=>{
 const good=userSequence('Ok');
 assert.throws(()=>validateGameSequence({...good,rate:5}),RangeError);
 assert.throws(()=>validateGameSequence({...good,rate:undefined}),RangeError);
 assert.throws(()=>validateGameSequence({...good,length:5}),RangeError);
 assert.throws(()=>validateGameSequence({...good,steps:good.steps.slice(0,8)}),RangeError);
 assert.throws(()=>validateGameSequence({...good,name:''}),RangeError);
 assert.throws(()=>validateGameSequence(null),TypeError);
});

test('the built-in phrases are factory sequences that match the Pattern picker',()=>{
 assert.deepEqual(FACTORY_SEQUENCES.map(sequence=>sequence.style),['action','adventure','arcade','custom']);
 for(const factory of FACTORY_SEQUENCES.filter(sequence=>sequence.style!=='custom')){
  const picker=sequenceForStyle(factory.style);
  assert.equal(factory.length,picker.length);
  assert.deepEqual(factory.steps,picker.steps);
  assert.ok(Object.isFrozen(factory));
 }
 assert.equal(new Set(FACTORY_SEQUENCES.map(sequence=>sequence.id)).size,4);
});

test('the Sweep Riff is a read-only factory phrase with its own rate, and the PWM Sweep Lead patch holds it',()=>{
 const riff=FACTORY_SEQUENCES.find(sequence=>sequence.id==='factory-sweep-riff');
 assert.ok(Object.isFrozen(riff));
 assert.deepEqual([riff.length,riff.rate],[16,2]);
 assert.deepEqual(riff.steps.map(step=>step.offset),[0,0,12,7,10,0,7,12,-4,-4,8,3,7,-4,3,10]);
 const {game}=FACTORY_PRESETS.find(preset=>preset.id==='pwm-sweep-lead').settings.performance;
 assert.deepEqual([game.style,game.rate,game.enabled],['custom',2,false]);
 assert.deepEqual(game.sequence,{length:riff.length,steps:riff.steps});
});

test('user sequences round-trip through storage',()=>{
 const storage=memoryStorage();
 const saved=writeUserSequences(storage,[userSequence('Riff',5,2),userSequence('Bass run',7)]);
 const read=readUserSequences(storage);
 assert.deepEqual(read,saved);
 assert.equal(read[0].rate,2);
 assert.equal(read[1].steps[7].offset,7);
 assert.deepEqual(readUserSequences(memoryStorage()),[],'nothing stored reads as none');
});

test('storage refuses duplicates, factory names, too many, and unknown formats',()=>{
 const storage=memoryStorage();
 const factoryName=FACTORY_SEQUENCES[0].name;
 assert.throws(()=>writeUserSequences(storage,[userSequence('Riff'),userSequence('riff')]),RangeError);
 assert.throws(()=>writeUserSequences(storage,[userSequence(factoryName.toUpperCase())]),RangeError);
 const one=userSequence('Same id');
 assert.throws(()=>checkSequenceNames([one,{...one,name:'Other'}]),RangeError);
 const many=Array.from({length:MAX_USER_SEQUENCES+1},(_,i)=>userSequence('Seq '+i));
 assert.throws(()=>writeUserSequences(storage,many),RangeError);
 assert.equal(storage.items.size,0,'nothing was stored by a refused write');
 assert.equal(writeUserSequences(storage,many.slice(0,MAX_USER_SEQUENCES)).length,MAX_USER_SEQUENCES);
 storage.setItem(USER_SEQUENCE_STORAGE_KEY,JSON.stringify({version:99,sequences:[]}));
 assert.throws(()=>readUserSequences(storage),RangeError);
 storage.setItem(USER_SEQUENCE_STORAGE_KEY,'{not json');
 assert.throws(()=>readUserSequences(storage),SyntaxError);
});

test('a name already taken gets a suggestion that is free',()=>{
 const all=[...FACTORY_SEQUENCES,userSequence('Riff')];
 assert.equal(suggestSequenceName('New one',all),'New one');
 const suggested=suggestSequenceName('Riff',all);
 assert.notEqual(suggested.toLowerCase(),'riff');
 assert.ok(!all.some(sequence=>sequence.name.toLowerCase()===suggested.toLowerCase()));
 const long=suggestSequenceName('x'.repeat(64),[userSequence('x'.repeat(64))]);
 assert.ok(long.length<=64);
});

test('a sequence file and a bank both import, with new ids and no id in the file',()=>{
 const riff=userSequence('Riff',4,8),run=userSequence('Run',9);
 const file=JSON.parse(serializeSequenceFile(riff));
 assert.equal('id' in file,false);
 const [fromFile]=parseSequenceFileText(serializeSequenceFile(riff)).sequences;
 assert.notEqual(fromFile.id,riff.id);
 assert.deepEqual({...fromFile,id:riff.id},riff);
 const fromBank=parseSequenceFileText(serializeSequenceBank([riff,run])).sequences;
 assert.deepEqual(fromBank.map(({id:_id,...rest})=>rest),[riff,run].map(({id:_id,...rest})=>rest));
});

test('bad files are refused',()=>{
 assert.throws(()=>parseSequenceFileText('{nope'),SyntaxError);
 assert.throws(()=>parseSequenceFileText('[]'),RangeError);
 assert.throws(()=>parseSequenceFileText(JSON.stringify({format:'6581drum',version:1})),RangeError);
 const file=JSON.parse(serializeSequenceFile(userSequence('Riff')));
 assert.throws(()=>parseSequenceFileText(JSON.stringify({...file,version:2})),RangeError);
 assert.throws(()=>parseSequenceFileText(JSON.stringify({...file,steps:[]})),RangeError);
 const bank=JSON.parse(serializeSequenceBank([userSequence('Riff')]));
 assert.throws(()=>parseSequenceFileText(JSON.stringify({...bank,version:2})),RangeError);
 assert.throws(()=>parseSequenceFileText(JSON.stringify({...bank,sequences:null})),RangeError);
});

test('import: same name replaces and keeps the id, a factory name is renamed, the limit holds',()=>{
 const mine=userSequence('Riff',2);
 const incoming=[userSequence('riff',9),userSequence(FACTORY_SEQUENCES[1].name,5),userSequence('New')];
 const merged=mergeImportedSequences([mine],incoming);
 assert.equal(merged.sequences.length,3);
 assert.equal(merged.sequences[0].id,mine.id);
 assert.equal(merged.sequences[0].steps[9].offset,7);
 assert.equal(merged.replaced.length,1);
 assert.equal(merged.imported.length,3);
 checkSequenceNames(merged.sequences);
 const full=Array.from({length:MAX_USER_SEQUENCES},(_,i)=>userSequence('Seq '+i));
 assert.throws(()=>mergeImportedSequences(full,[userSequence('One more')]),RangeError);
});
