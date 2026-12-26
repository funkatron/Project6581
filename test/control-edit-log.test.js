import test from 'node:test';
import assert from 'node:assert/strict';
import {createControlEditLog} from '../src/control-edit-log.js';

function harness(options){
 let at=0;
 const lines=[],log=createControlEditLog({now:()=>at,trace:(type,details)=>lines.push({type,...details}),...options});
 /** Edits of each control every 10 ms from `from` up to `to`. */
 const drag=(controls,from,to)=>{for(at=from;at<to;at+=10)for(const control of controls)log.note(control)};
 return {log,lines,drag};
}

test('a drag of two controls together is one trace line each, and a later drag is new lines',()=>{
 const {lines,drag}=harness();
 drag(['fxEqMidFreq','fxEqMidGain'],0,3000);
 assert.deepEqual(lines,[{type:'control-edit',control:'fxEqMidFreq'},{type:'control-edit',control:'fxEqMidGain'}]);
 drag(['fxEqMidFreq'],5000,5100);
 assert.deepEqual(lines.slice(2),[{type:'control-edit',control:'fxEqMidFreq'}]);
});

test('edits are counted by control over a stretch of time, and none outside it',()=>{
 const {log,drag}=harness();
 assert.deepEqual(log.between(0,1000),{count:0,controls:{}});
 drag(['a','b'],1000,2000);
 assert.deepEqual(log.between(0,5000),{count:200,controls:{a:100,b:100}});
 assert.equal(log.between(3000,5000).count,0);
 assert.equal(log.between(0,900).count,0);
 const half=log.between(1500,1990);
 assert.ok(half.count>=100&&half.count<=150,'to within a slice: '+half.count);
});

test('old edits are let go, so a long session does not grow the log',()=>{
 const {log,drag}=harness({keep:4});
 drag(['a'],0,10000);
 assert.equal(log.between(0,8000).count,0);
 assert.ok(log.between(9000,10000).count>0);
});

test('watch: input and change events are noted by the control\'s id, or its own label, and never its value',()=>{
 const doc=new globalThis.EventTarget(),lines=[],log=createControlEditLog({now:()=>0,trace:(type,details)=>lines.push(details)});
 log.watch(doc);
 const fire=(type,target)=>{const event=new Event(type);Object.defineProperty(event,'target',{value:target});doc.dispatchEvent(event)};
 const label=text=>({value:'typed text',getAttribute:name=>name==='aria-label'?text:null});
 fire('input',{id:'cutoff',value:'typed text'});fire('change',{id:'cutoff'});fire('input',label('Kick level'));fire('click',{id:'button'});
 assert.deepEqual(log.between(0,1),{count:3,controls:{cutoff:2,'Kick level':1}});
 assert.ok(!JSON.stringify(lines).includes('typed text'));
});
