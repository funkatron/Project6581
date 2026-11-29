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

function shaperNode(){
 const node={kind:'shaper',curve:null,oversample:'',channelCount:0,channelCountMode:'',connections:[]};
 node.connect=target=>node.connections.push(target);
 return node;
}

function filterNode(){
 const node={kind:'filter',type:'',channelCount:0,channelCountMode:'',connections:[]};
 node.frequency={setValueAtTime(value){node.frequency.value=value}};
 node.Q={setValueAtTime(value){node.Q.value=value}};
 node.gain={setValueAtTime(value){node.gain.value=value}};
 node.connect=target=>node.connections.push(target);
 return node;
}

function delayNode(){
 const node={kind:'delay',channelCount:0,channelCountMode:'',connections:[]};
 node.delayTime={setValueAtTime(value){node.delayTime.value=value}};
 node.connect=target=>node.connections.push(target);
 return node;
}

test('the bypassed bus keeps a dry wire and silences the compressor path',()=>{
 const gains=[];
 const context={
  currentTime:0,
  createGain(){const node=gainNode();gains.push(node);return node},
  createDynamicsCompressor:()=>compressorNode(),
  createWaveShaper:()=>shaperNode(),
  createBiquadFilter:()=>filterNode(),
  createDelay:()=>delayNode()
 };
 const source={connections:[],connect(target){source.connections.push(target)}};
 const bus=createMasterFxBus(context,source);
 assert.equal(source.connections.length,2);
 assert.equal(bus.dry.gain.value,1);
 assert.equal(bus.wet.gain.value,0);
 assert.equal(bus.compressor.ratio.value,1);
 assert.ok(bus.dry.connections.includes(bus.post));
 assert.ok(bus.wet.connections.includes(bus.post));
 assert.ok(bus.delayDry.connections.includes(bus.output));
 assert.equal(bus.delayWet.gain.value,0);
 assert.equal(bus.delaySend.gain.value,0);
 bus.apply({compressor:{enabled:true,threshold:-12,ratio:8,makeup:0}});
 assert.equal(bus.dry.gain.value,0);
 assert.equal(bus.wet.gain.value,1);
 assert.equal(bus.compressor.threshold.value,-12);
 assert.equal(bus.compressor.ratio.value,8);
 assert.equal(bus.distDry.gain.value,1);
 assert.equal(bus.distWet.gain.value,0);
 assert.equal(bus.shaper.oversample,'2x');
 assert.equal(bus.shaper.curve.length,8193);
 assert.ok(source.connections.includes(bus.distDry));
 assert.ok(source.connections.includes(bus.drive));
 assert.ok(bus.drive.connections.includes(bus.pre));
 assert.ok(bus.pre.connections.includes(bus.shaper));
 assert.ok(bus.shaper.connections.includes(bus.scoop));
 assert.ok(bus.scoop.connections.includes(bus.presence));
 assert.ok(bus.presence.connections.includes(bus.tone));
 assert.ok(bus.sum.connections.includes(bus.dry));
 assert.ok(bus.sum.connections.includes(bus.compressor));
 bus.apply({
  distortion:{enabled:true,drive:0,tone:14000,mix:1,level:0},
  compressor:{enabled:true,threshold:-12,ratio:8,makeup:0}
 });
 assert.equal(bus.distDry.gain.value,0);
 assert.equal(bus.distWet.gain.value,1);
 assert.equal(bus.tone.frequency.value,14000);
 assert.equal(bus.drive.gain.value,1);
 assert.ok(Math.abs(bus.pre.gain.value)<0.5);
 assert.ok(Math.abs(bus.scoop.gain.value)<0.5);
 assert.equal(bus.dry.gain.value,0);
 assert.equal(bus.delayDry.gain.value,1);
 bus.apply({distortion:{enabled:true,drive:12,tone:14000,mix:1,level:0}});
 assert.ok(bus.pre.gain.value>14);
 assert.ok(bus.scoop.gain.value<-14);
 assert.equal(bus.presence.gain.value,14);
 bus.apply({distortion:{enabled:true,voice:'fuzz',drive:12,tone:14000,presence:2,mix:1,level:0}});
 assert.equal(bus.scoop.gain.value,0);
 assert.equal(bus.presence.gain.value,2);
 assert.ok(bus.pre.gain.value<8);
 assert.equal(bus.tone.frequency.value,14000);
 assert.equal(bus.drive.gain.value,1);
 bus.apply({delay:{enabled:true,sync:true,division:0.75,timeMs:375,feedback:0.4,mix:0.35}},120);
 assert.equal(bus.delayDry.gain.value,1);
 assert.equal(bus.delayWet.gain.value,0.35);
 assert.equal(bus.delaySend.gain.value,1);
 assert.equal(bus.feedback.gain.value,0.4);
 assert.ok(Math.abs(bus.echo.delayTime.value-0.375)<1e-9);
});
