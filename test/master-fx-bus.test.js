import test from 'node:test';
import assert from 'node:assert/strict';
import {createMasterFxBus} from '../src/master-fx-bus.js';

function gainNode(){
 const node={kind:'gain',connections:[],channelCount:0,channelCountMode:'',channelInterpretation:''};
 node.gain={setValueAtTime(value){node.gain.value=value}};
 node.connect=target=>node.connections.push(target);
 node.disconnect=target=>{
  if(target===undefined){node.connections=[];return}
  node.connections=node.connections.filter(item=>item!==target);
 };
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
 node.disconnect=target=>{
  if(target===undefined){node.connections=[];return}
  node.connections=node.connections.filter(item=>item!==target);
 };
 return node;
}

function delayNode(){
 const node={kind:'delay',channelCount:0,channelCountMode:'',connections:[]};
 node.delayTime={setValueAtTime(value){node.delayTime.value=value}};
 node.connect=(target)=>node.connections.push(target);
 return node;
}

function oscNode(){
 const node={kind:'osc',type:'',started:false,connections:[]};
 node.frequency={setValueAtTime(value){node.frequency.value=value}};
 node.connect=target=>node.connections.push(target);
 node.start=()=>{node.started=true};
 return node;
}

function splitterNode(){
 const node={kind:'splitter',connections:[]};
 node.connect=(target,output)=>{node.connections.push({target,output})};
 return node;
}

function mergerNode(){
 const node={kind:'merger',connections:[]};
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
  createDelay:()=>delayNode(),
  createOscillator:()=>oscNode(),
  createChannelSplitter:()=>splitterNode(),
  createChannelMerger:()=>mergerNode()
 };
 const source={connections:[],connect(target){source.connections.push(target)}};
 const bus=createMasterFxBus(context,source);
 assert.equal(source.connections.length,2);
 assert.equal(bus.dry.gain.value,1);
 assert.equal(bus.wet.gain.value,0);
 assert.equal(bus.compressor.ratio.value,1);
 assert.ok(bus.sum.connections.includes(bus.modDry));
 assert.ok(bus.modDry.connections.includes(bus.post));
 assert.ok(bus.post.connections.includes(bus.delayDry));
 assert.ok(bus.delayDry.connections.includes(bus.chainOut));
 assert.equal(bus.chainOut.type,'highpass');
 assert.equal(bus.chainOut.frequency.value,20);
 assert.equal(bus.phaserDcL.type,'highpass');
 assert.equal(bus.phaserDcL.frequency.value,20);
 assert.equal(bus.flangerDcL.type,'highpass');
 assert.equal(bus.phaserFollowL.gain.value,0);
 assert.ok(bus.chainOut.connections.includes(bus.compIn));
 assert.ok(bus.compIn.connections.includes(bus.dry));
 assert.ok(bus.compIn.connections.includes(bus.compressor));
 assert.ok(bus.dry.connections.includes(bus.output));
 assert.ok(bus.wet.connections.includes(bus.output));
 assert.equal(bus.delayWet.gain.value,0);
 assert.equal(bus.delaySend.gain.value,0);
 assert.equal(bus.modWet.gain.value,0);
 assert.equal(bus.phaserSendL.gain.value,0);
 assert.equal(bus.flangerSendL.gain.value,0);
 assert.equal(bus.phaserStagesL.length,4);
 assert.equal(bus.lfo.started,true);
 assert.equal(bus.rightSign.gain.value,1);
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
 assert.ok(!bus.sum.connections.includes(bus.compressor));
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
 bus.apply({phaser:{enabled:true,mode:'phaser',stereo:true,rate:2,depth:1,feedback:1,mix:0.5}});
 assert.equal(bus.lfo.frequency.value,2);
 assert.equal(bus.rightSign.gain.value,-1);
 assert.equal(bus.phaserSendL.gain.value,1);
 assert.equal(bus.flangerSendL.gain.value,0);
 assert.equal(bus.phaserFbL.gain.value,1.5);
 assert.equal(bus.flangerFbL.gain.value,0);
 assert.equal(bus.phaseDepthL.gain.value,1100);
 assert.equal(bus.modWet.gain.value,0.5);
 assert.equal(bus.modDry.gain.value,1);
 assert.equal(bus.flangerL.delayTime.value,0.004);
 bus.apply({phaser:{enabled:true,mode:'flanger',stereo:false,rate:0.4,depth:1,feedback:0.8,mix:0.4}});
 assert.equal(bus.phaserSendL.gain.value,0);
 assert.equal(bus.flangerSendL.gain.value,1);
 assert.ok(Math.abs(bus.flangerFbL.gain.value-1.2)<1e-9);
 assert.equal(bus.phaserFbL.gain.value,0);
 assert.equal(bus.rightSign.gain.value,1);
 assert.equal(bus.flangeDepthL.gain.value,0.0025);
});

test('split gives each bus its own chain and a bypassed bus stays a wire',()=>{
 const context={
  currentTime:0,
  createGain:()=>gainNode(),
  createDynamicsCompressor:()=>compressorNode(),
  createWaveShaper:()=>shaperNode(),
  createBiquadFilter:()=>filterNode(),
  createDelay:()=>delayNode(),
  createOscillator:()=>oscNode(),
  createChannelSplitter:()=>splitterNode(),
  createChannelMerger:()=>mergerNode()
 };
 const source={connections:[],connect(target){source.connections.push(target)}};
 const bus=createMasterFxBus(context,source);
 bus.apply({bus:'split',distortion:{enabled:true,drive:12,tone:14000,presence:14,mix:1,level:0}});
 assert.ok(bus.chainOut.connections.includes(bus.compIn));
 assert.equal(bus.keysWire.gain.value,0);
 bus.setStemsAvailable(true);
 assert.ok(!bus.chainOut.connections.includes(bus.compIn));
 assert.ok(bus.keys.chainOut.connections.includes(bus.compIn));
 assert.ok(bus.drums.chainOut.connections.includes(bus.compIn));
 assert.equal(bus.keysWire.gain.value,0);
 assert.equal(bus.drumsWire.gain.value,0);
 assert.equal(bus.dry.gain.value,1);
 assert.ok(bus.compIn.connections.includes(bus.compressor));
 bus.apply({bus:'split',drums:{distortion:{enabled:true,drive:12,tone:9000,presence:2,mix:1,level:0}}});
 assert.equal(bus.keysWire.gain.value,1);
 assert.ok(!bus.keys.chainOut.connections.includes(bus.compIn));
 assert.equal(bus.drumsWire.gain.value,0);
 assert.ok(bus.drums.chainOut.connections.includes(bus.compIn));
 assert.equal(bus.drums.tone.frequency.value,9000);
 assert.equal(bus.drums.presence.gain.value,2);
 assert.equal(bus.tone.frequency.value,14000);
 bus.setStemsAvailable(false);
 assert.ok(bus.chainOut.connections.includes(bus.compIn));
 assert.equal(bus.keysWire.gain.value,0);
 assert.equal(bus.drumsWire.gain.value,0);
});
