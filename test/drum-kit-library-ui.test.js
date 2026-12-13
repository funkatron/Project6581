import test from 'node:test';
import assert from 'node:assert/strict';
import {kitActionState,suggestKitName,kitFilename} from '../src/drum-kit-library-ui.js';

const user=[{id:'user-a',name:'Mine'},{id:'user-b',name:'Other'}];

test('kitActionState: an unedited user kit can be renamed, deleted and exported, not saved',()=>{
 const state=kitActionState({match:{id:'user-a',edited:false},userKits:user});
 assert.equal(state.selectedId,'user-a');
 assert.deepEqual([state.save,state.rename,state.delete,state.export],[false,true,true,true]);
});

test('kitActionState: an edited user kit can also be saved',()=>{
 assert.equal(kitActionState({match:{id:'user-a',edited:true},userKits:user}).save,true);
});

test('kitActionState: a factory kit or no match allows only Save as, Import and Export all',()=>{
 for(const match of [{id:'factory-6581',edited:false},{id:'factory-6581',edited:true},null]){
  const state=kitActionState({match,userKits:user});
  assert.equal(state.selectedId,null);
  assert.deepEqual([state.save,state.rename,state.delete,state.export],[false,false,false,false]);
  assert.deepEqual([state.saveAs,state.import,state.exportAll],[true,true,true]);
 }
});

test('kitActionState: Export all needs at least one user kit',()=>{
 assert.equal(kitActionState({match:null,userKits:[]}).exportAll,false);
});

test('suggestKitName: a taken name (any case) gets " copy"; a free one is kept; 64 characters at most',()=>{
 const kits=[{name:'Factory 6581'},...user];
 assert.equal(suggestKitName('factory 6581',kits),'factory 6581 copy');
 assert.equal(suggestKitName('Fresh',kits),'Fresh');
 const long=suggestKitName('x'.repeat(64),[{name:'x'.repeat(64)}]);
 assert.equal(long.length,64);
 assert.notEqual(long,'x'.repeat(64),'a full-length taken name still changes');
});

test('kitFilename: file-safe name with the .6581kit.json ending',()=>{
 assert.equal(kitFilename('My Kit #2'),'my-kit-2.6581kit.json');
 assert.equal(kitFilename('!!!'),'drum-kit.6581kit.json');
});
