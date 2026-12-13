import test from 'node:test';
import assert from 'node:assert/strict';
import {stepLibraryId} from '../src/library-step.js';

test('stepLibraryId steps and wraps both ways',()=>{
 const ids=['a','b','c'];
 assert.equal(stepLibraryId(ids,'a',1),'b');
 assert.equal(stepLibraryId(ids,'c',1),'a');
 assert.equal(stepLibraryId(ids,'a',-1),'c');
 assert.equal(stepLibraryId(ids,'b',-1),'a');
});

test('stepLibraryId: with no current id (or one not listed), next is the first and previous the last',()=>{
 const ids=['a','b','c'];
 assert.equal(stepLibraryId(ids,null,1),'a');
 assert.equal(stepLibraryId(ids,undefined,-1),'c');
 assert.equal(stepLibraryId(ids,'gone',1),'a');
 assert.equal(stepLibraryId(ids,'gone',-1),'c');
});

test('stepLibraryId: an empty list gives nothing; one item steps to itself',()=>{
 assert.equal(stepLibraryId([],'a',1),null);
 assert.equal(stepLibraryId(['a'],'a',1),'a');
 assert.equal(stepLibraryId(['a'],'a',-1),'a');
});
