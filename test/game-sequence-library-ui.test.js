import test from 'node:test';
import assert from 'node:assert/strict';
import {sequenceActionState,sequenceFilename} from '../src/game-sequence-library-ui.js';

const user=[{id:'user-1',name:'Mine'}],factory=[{id:'factory-action',name:'Action'}];

test('sequence actions: only your own loaded sequence can be saved over, renamed or deleted',()=>{
 const own=sequenceActionState({currentId:'user-1',changed:true,userSequences:user,factorySequences:factory});
 assert.equal(own.selectedId,'user-1');
 assert.equal(own.save,true);assert.equal(own.rename,true);assert.equal(own.delete,true);
 const unchanged=sequenceActionState({currentId:'user-1',changed:false,userSequences:user,factorySequences:factory});
 assert.equal(unchanged.save,false);
 const fromFactory=sequenceActionState({currentId:'factory-action',changed:true,userSequences:user,factorySequences:factory});
 assert.equal(fromFactory.factoryId,'factory-action');assert.equal(fromFactory.selectedId,null);
 assert.equal(fromFactory.save,false);assert.equal(fromFactory.rename,false);assert.equal(fromFactory.delete,false);
 assert.equal(fromFactory.saveAs,true);
});

test('sequence actions: nothing loaded, or an id that no longer exists',()=>{
 for(const currentId of [null,'user-gone']){
  const state=sequenceActionState({currentId,changed:true,userSequences:[],factorySequences:factory});
  assert.equal(state.selectedId,null);assert.equal(state.save,false);
  assert.equal(state.exportAll,false);assert.equal(state.saveAs,true);assert.equal(state.import,true);
 }
});

test('sequence file names are file-safe and never empty',()=>{
 assert.match(sequenceFilename('My Seq / 2!'),/^[a-z0-9-]+\.6581seq\.json$/);
 assert.match(sequenceFilename('???'),/^[a-z0-9-]+\.6581seq\.json$/);
});
