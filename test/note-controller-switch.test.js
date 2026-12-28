import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// selectNoteController (sid-studio.js) runs here with stubs: the switch between the page's and the
// worklet's note controller Panics (one writer at a time), then carries on what was playing.
const source=readFileSync(new URL('../src/sid-studio.js',import.meta.url),'utf8');
const start=source.indexOf('function selectNoteController(){');
const body=source.slice(start,source.indexOf('\nfunction ',start+1));

function run({worklet,supported=true,playing}){
 const calls=[];
 const context={
  sidController:{worklet},
  noteControllers:{supported:()=>supported,worklet:()=>({worklet:true}),direct:()=>({worklet:false})},
  audioTiming:{sequencerModules:{}},
  noteControllerOptions:()=>({}),
  capturePlayback:()=>{calls.push('capture');return playing},
  panic:reason=>calls.push('panic:'+reason),
  resumePlayback:playback=>calls.push(['resume',playback]),
  traceStudio(){},updateModulation(){},syncNoteControllerReport(){}
 };
 vm.runInNewContext(body+'\nselectNoteController();',context);
 return {calls,controller:context.sidController};
}

test('switching note controllers carries on what was playing',()=>{
 const playing={drumStep:5,phrase:true,gameStep:2,arpStep:0,drumTiming:'x'};
 const {calls,controller}=run({worklet:false,playing});
 assert.equal(controller.worklet,true);
 assert.deepEqual(calls,['capture','panic:note-controller-switch',['resume',playing]],
  'captured before the Panic and resumed after the new controller is in');
});

test('worklet without note ops: the page keeps writing the notes',()=>{
 const {calls,controller}=run({worklet:false,supported:false,playing:{}});
 assert.equal(controller.worklet,false);assert.deepEqual(calls,[]);
});

test('no switch: no Panic and nothing restarted',()=>{
 const {calls}=run({worklet:true,playing:{}});
 assert.deepEqual(calls,[]);
});
