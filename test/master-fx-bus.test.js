import test from 'node:test';
import assert from 'node:assert/strict';
import {createMasterFxBus} from '../src/master-fx-bus.js';

function gainNode(){
 const node={kind:'gain',connections:[],channelCount:0,channelCountMode:'',channelInterpretation:''};
 node.gain={setValueAtTime(value){node.gain.value=value}};
 node.connect=target=>node.connections.push(target);
 node.disconnect=()=>{node.connections=[]};
 return node;
}

function compressorNode(){
 const node={kind:'compressor',connections:[],channelCount:0,channelCountMode:''};
 for(const name of ['threshold','ratio','knee','attack','release']){
  node[name]={setValueAtTime(value){node[name].value=value}};
 }
 node.connect=target=>node.connections.push(target);
 return node;
}

test('the bypassed bus keeps a dry wire and silences the compressor path',()=>{
 const gains=[];
 const context={
  currentTime:0,
  createGain(){const node=gainNode();gains.push(node);return node},
  createDynamicsCompressor:()=>compressorNode()
 };
 const source={connections:[],connect(target){source.connections.push(target)}};
 const bus=createMasterFxBus(context,source);
 assert.equal(source.connections.length,2);
 assert.equal(bus.dry.gain.value,1);
 assert.equal(bus.wet.gain.value,0);
 assert.equal(bus.compressor.ratio.value,1);
 assert.ok(bus.dry.connections.includes(bus.output));
 assert.ok(bus.wet.connections.includes(bus.output));
 bus.apply({compressor:{enabled:true,threshold:-12,ratio:8,makeup:0}});
 assert.equal(bus.dry.gain.value,0);
 assert.equal(bus.wet.gain.value,1);
 assert.equal(bus.compressor.threshold.value,-12);
 assert.equal(bus.compressor.ratio.value,8);
});
