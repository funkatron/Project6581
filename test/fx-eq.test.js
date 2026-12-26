import test from 'node:test';
import assert from 'node:assert/strict';
import {EQ_BANDS,EQ_GAIN_DB,EQ_HIGH_HZ,EQ_LOW_HZ,EQ_MID_HZ,EQ_MID_Q,EQ_SHELF_Q,defaultFxEq,validateFxEq} from '../src/fx-eq.js';

const RANGES={lowGain:EQ_GAIN_DB,lowFreq:EQ_LOW_HZ,lowQ:EQ_SHELF_Q,midGain:EQ_GAIN_DB,midFreq:EQ_MID_HZ,midQ:EQ_MID_Q,highGain:EQ_GAIN_DB,highFreq:EQ_HIGH_HZ,highQ:EQ_SHELF_Q};

test('the default EQ is off and flat',()=>{
 assert.deepEqual(defaultFxEq(),{enabled:false,lowGain:0,lowFreq:120,lowQ:0.7,midGain:0,midFreq:1000,midQ:1,highGain:0,highFreq:6000,highQ:0.7});
 assert.deepEqual(EQ_BANDS,['low','mid','high']);
});

test('a missing EQ or an empty one is the default; each call gives a fresh object',()=>{
 for(const value of [undefined,null,{}])assert.deepEqual(validateFxEq(value),defaultFxEq());
 assert.notEqual(validateFxEq(undefined),validateFxEq(undefined));
});

test('given fields are kept and missing ones get their defaults; the input is not changed',()=>{
 const input={enabled:true,midGain:-6};
 assert.deepEqual(validateFxEq(input),{...defaultFxEq(),enabled:true,midGain:-6});
 assert.deepEqual(input,{enabled:true,midGain:-6});
});

test('an EQ saved before the shelves had a Q loads with the plain shelves',()=>{
 const older={...defaultFxEq(),enabled:true,lowGain:6,highGain:-9};
 delete older.lowQ;delete older.highQ;
 assert.deepEqual(validateFxEq(older),{...older,lowQ:EQ_SHELF_Q.default,highQ:EQ_SHELF_Q.default});
});

test('values are not rounded',()=>{
 assert.equal(validateFxEq({midFreq:1234.5}).midFreq,1234.5);
});

test('each number field accepts its ends and refuses one step past them',()=>{
 for(const [field,range] of Object.entries(RANGES)){
  assert.equal(validateFxEq({[field]:range.min})[field],range.min,field);
  assert.equal(validateFxEq({[field]:range.max})[field],range.max,field);
  assert.throws(()=>validateFxEq({[field]:range.min-range.step}),RangeError,field+' below');
  assert.throws(()=>validateFxEq({[field]:range.max+range.step}),RangeError,field+' above');
 }
});

test('a number field refuses what is not a finite number',()=>{
 for(const field of Object.keys(RANGES))for(const bad of [NaN,Infinity,'3',true,{}])
  assert.throws(()=>validateFxEq({[field]:bad}),RangeError,field);
});

test('an EQ that is not an object, or an enabled that is not a boolean, is refused',()=>{
 for(const bad of [3,'eq',true,[]])assert.throws(()=>validateFxEq(bad),TypeError);
 for(const bad of [1,'yes',0])assert.throws(()=>validateFxEq({enabled:bad}),TypeError);
});
