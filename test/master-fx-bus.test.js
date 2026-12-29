import test from 'node:test';
import assert from 'node:assert/strict';
import {shelfQBells} from '../src/fx-eq-curve.js';
import {createEqProbe,createEqStage,createMasterFxBus,createMasterStage,fxInputRouting} from '../src/master-fx-bus.js';
import {EQ_SMOOTH_SECONDS} from '../src/fx-eq.js';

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
 node.stop=()=>{node.started=false};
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
 assert.ok(bus.sum.connections.includes(bus.modIn)&&bus.modIn.connections.includes(bus.modDry));
 assert.ok(bus.modDry.connections.includes(bus.post));
 assert.ok(bus.post.connections.includes(bus.delayIn)&&bus.delayIn.connections.includes(bus.delayDry));
 assert.ok(bus.delayDry.connections.includes(bus.delayOut)&&bus.delayOut.connections.includes(bus.chainSum));
 assert.equal(bus.dcBlock.type,'highpass');
 assert.equal(bus.dcBlock.frequency.value,20);
 assert.equal(bus.phaserDcL.type,'highpass');
 assert.equal(bus.phaserDcL.frequency.value,20);
 assert.equal(bus.flangerDcL.type,'highpass');
 assert.equal(bus.phaserFollowL.gain.value,0);
 assert.ok(bus.chainOut.connections.includes(bus.eq.input)&&bus.eq.output.connections.includes(bus.compIn),'the EQ sits between the DC blocker and the compressor');
 assert.ok(!bus.eq.input.connections.includes(bus.eq.low),'an idle EQ is not fed');
 assert.ok(bus.compIn.connections.includes(bus.dry));
 assert.ok(!bus.compIn.connections.includes(bus.compressor),'an idle compressor is not fed');
 assert.ok(bus.dry.connections.includes(bus.limitIn));
 assert.ok(bus.wet.connections.includes(bus.limitIn));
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
 assert.ok(source.connections.includes(bus.mixChain));
 assert.ok(bus.mixChain.connections.includes(bus.chainIn));
 assert.ok(bus.chainIn.connections.includes(bus.distIn));
 assert.ok(bus.distIn.connections.includes(bus.distDry));
 assert.ok(bus.distIn.connections.includes(bus.drive));
 assert.ok(!bus.drive.connections.includes(bus.pre),'idle distortion is not fed');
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

function fakeContext(){
 return {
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
}

test('input routing: what enters the chain and what goes straight to the output',()=>{
 const off={mixChain:0,mixDry:0,keysChain:0,keysDry:0,drumsChain:0,drumsDry:0};
 assert.deepEqual(fxInputRouting({keys:true,drums:true},true),{...off,mixChain:1,chain:true});
 assert.deepEqual(fxInputRouting({keys:false,drums:false},true),{...off,mixDry:1,chain:false});
 assert.deepEqual(fxInputRouting({keys:true,drums:false},true),{...off,keysChain:1,drumsDry:1,chain:true});
 assert.deepEqual(fxInputRouting({keys:false,drums:true},true),{...off,drumsChain:1,keysDry:1,chain:true});
 // Without the keys and drums stems one bus can't be split out: the mix runs through.
 assert.deepEqual(fxInputRouting({keys:true,drums:false},false),{...off,mixChain:1,chain:true});
 assert.deepEqual(fxInputRouting(undefined,false),{...off,mixChain:1,chain:true});
});

test('Bypass (both inputs off) is a straight wire: the mix reaches the output unchanged',()=>{
 const source={connections:[],connect(target){source.connections.push(target)}};
 const bus=createMasterFxBus(fakeContext(),source);
 bus.apply({input:{keys:false,drums:false},distortion:{enabled:true,drive:12,tone:9000,mix:1,level:0},
  compressor:{enabled:true,threshold:-30,ratio:10,makeup:6}});
 assert.equal(bus.bypassed(),true);
 // One path: source → mixDry (gain 1) → output (gain untouched). Every other path is silent or unplugged.
 assert.ok(source.connections.includes(bus.mixDry));
 assert.ok(bus.mixDry.connections.length>0,'the dry route still ends at the output through the low cut');
 assert.equal(bus.mixDry.gain.value,1);
 assert.equal(bus.output.gain.value,undefined);
 for(const gate of [bus.mixChain,bus.keysChain,bus.keysDry,bus.drumsChain,bus.drumsDry])assert.equal(gate.gain.value,0);
 assert.ok(!bus.limitOut.connections.includes(bus.end),'the chain is out of the path');
 bus.apply({input:{keys:true,drums:true}});
 assert.equal(bus.mixDry.gain.value,0);
 assert.equal(bus.mixChain.gain.value,1);
 assert.ok(bus.limitOut.connections.includes(bus.end)&&bus.end.connections.includes(bus.toOutput));
});

test('Align chains: everything a chain sends out passes its align delay, 0 until set',()=>{
 const bus=createMasterFxBus(fakeContext(),null);
 assert.ok(bus.toOutput.connections.includes(bus.align)&&bus.align.connections.includes(bus.output));
 for(const node of [bus.end,bus.dryDcOn,bus.dryDcOff])assert.ok(node.connections.includes(bus.toOutput));
 bus.setAlignDelay(0.012);
 assert.ok(Math.abs(bus.align.delayTime.value-0.012)<1e-9);
 bus.setAlignDelay(-1);
 assert.equal(bus.align.delayTime.value,0,'never negative');
 bus.setAlignDelay(1);
 assert.equal(bus.align.delayTime.value,0.05,'never past the most a chain can add');
});

test('one input on: that stem runs through the chain, the other goes dry (needs stems)',()=>{
 const source={connections:[],connect(target){source.connections.push(target)}};
 const bus=createMasterFxBus(fakeContext(),source);
 bus.apply({input:{keys:false,drums:true}});
 assert.equal(bus.mixChain.gain.value,1,'no stems yet: the mix runs through');
 bus.setStemsAvailable(true);
 assert.equal(bus.mixChain.gain.value,0);
 assert.equal(bus.drumsChain.gain.value,1);
 assert.equal(bus.keysDry.gain.value,1);
 assert.equal(bus.keysChain.gain.value,0);
 assert.equal(bus.drumsDry.gain.value,0);
 assert.ok(bus.keysInput.connections.includes(bus.keysChain)&&bus.keysInput.connections.includes(bus.keysDry));
 assert.ok(bus.keysDry.connections.includes(bus.dryIn)&&bus.dryDcOn.connections.includes(bus.toOutput));
 assert.ok(bus.drumsChain.connections.includes(bus.chainIn));
 bus.setStemsAvailable(false);
 assert.equal(bus.mixChain.gain.value,1);
 assert.equal(bus.keysDry.gain.value,0);
});

test('limiter: off is a gain-1 wire after the compressor; on routes through gain, compressor and clip',()=>{
 const source={connections:[],connect(target){source.connections.push(target)}};
 const bus=createMasterFxBus(fakeContext(),source);
 assert.ok(bus.dry.connections.includes(bus.limitIn)&&bus.wet.connections.includes(bus.limitIn));
 assert.ok(bus.limitDry.connections.includes(bus.limitOut)&&bus.limitWet.connections.includes(bus.limitOut)&&bus.limitOut.connections.includes(bus.end));
 assert.ok(bus.limitIn.connections.includes(bus.limitFeed)&&bus.limitFeed.connections.includes(bus.limitDry));
 assert.ok(bus.limitGain.connections.includes(bus.limiter)&&bus.limiter.connections.includes(bus.limitClip)&&bus.limitClip.connections.includes(bus.limitWet));
 assert.equal(bus.limitDry.gain.value,1);
 assert.equal(bus.limitWet.gain.value,0);
 bus.apply({limiter:{enabled:true,input:3,ceiling:-1,release:80}});
 assert.equal(bus.limitDry.gain.value,0);
 assert.equal(bus.limitWet.gain.value,1);
 assert.equal(bus.limiter.threshold.value,-1);
 assert.equal(bus.limiter.ratio.value,20);
 assert.equal(bus.limiter.release.value,0.08);
 assert.ok(Math.abs(bus.limitGain.gain.value-10**(3/20))<1e-12);
 assert.ok(Math.max(...bus.limitClip.curve)<=10**(-1/20));
 // Bypass stays a straight wire around the limiter too.
 bus.apply({input:{keys:false,drums:false},limiter:{enabled:true}});
 assert.equal(bus.mixDry.gain.value,1);
 assert.ok(bus.mixDry.connections.includes(bus.dryIn));
});

test('DC blocker: on by default, a preference switches the chain end to a plain wire',()=>{
 const source={connections:[],connect(target){source.connections.push(target)}};
 const bus=createMasterFxBus(fakeContext(),source);
 assert.ok(bus.dcBlock.connections.includes(bus.dcOn)&&bus.dcOn.connections.includes(bus.chainOut));
 assert.ok(bus.dcOff.connections.includes(bus.chainOut));
 assert.equal(bus.dcOff.gain.value,0,'on by default');
 bus.setDcBlock(false);
 assert.equal(bus.dcOn.gain.value,0);
 assert.equal(bus.dcOff.gain.value,1);
 bus.setDcBlock(true);
 assert.equal(bus.dcOn.gain.value,1);
 assert.equal(bus.dcOff.gain.value,0);
});

test('DC blocker also covers the bypassed (dry) sound, on by default, same preference',()=>{
 const source={connections:[],connect(target){source.connections.push(target)}};
 const bus=createMasterFxBus(fakeContext(),source);
 assert.equal(bus.dryLowCut.type,'highpass');
 assert.equal(bus.dryLowCut.frequency.value,20);
 assert.ok(bus.dryLowCut.connections.includes(bus.dryDcOn)&&bus.dryDcOn.connections.includes(bus.toOutput));
 assert.ok(bus.dryDcOff.connections.includes(bus.toOutput));
 assert.equal(bus.dryDcOn.gain.value,1);
 assert.equal(bus.dryDcOff.gain.value,0);
 bus.setDcBlock(false);
 assert.equal(bus.dryDcOn.gain.value,0);
 assert.equal(bus.dryDcOff.gain.value,1);
 bus.setDcBlock(true);
 assert.equal(bus.dryDcOn.gain.value,1);
});

test('idle effects are not fed: each is connected only while enabled',()=>{
 const source={connections:[],connect(target){source.connections.push(target)}};
 const bus=createMasterFxBus(fakeContext(),source);
 const fed=()=>({
  distortion:bus.drive.connections.includes(bus.pre),
  delay:bus.delayIn.connections.includes(bus.delaySend),
  compressor:bus.compIn.connections.includes(bus.compressor),
  limiter:bus.limitFeed.connections.includes(bus.limitGain),
  sweep:bus.modIn.connections.length>1
 });
 assert.deepEqual(fed(),{distortion:false,delay:false,compressor:false,limiter:false,sweep:false});
 assert.ok(bus.modIn.connections.includes(bus.modDry),'the dry wire through the sweep stays');
 bus.apply({distortion:{enabled:true},delay:{enabled:true},compressor:{enabled:true},limiter:{enabled:true},phaser:{enabled:true}});
 assert.deepEqual(fed(),{distortion:true,delay:true,compressor:true,limiter:true,sweep:true});
 bus.apply({});
 assert.deepEqual(fed(),{distortion:false,delay:false,compressor:false,limiter:false,sweep:false});
});

test('master stage: off or skipped is a plain wire; on feeds its compressor and limiter',()=>{
 const stage=createMasterStage(fakeContext());
 const fed=()=>[stage.input.connections.includes(stage.compressor),stage.limitIn.connections.some(feed=>feed.connections?.some(node=>node.connections?.includes(stage.limiter)))];
 assert.deepEqual(fed(),[false,false]);
 stage.apply({compressor:{enabled:true,threshold:-18,ratio:4,makeup:0},limiter:{enabled:true,input:0,ceiling:-0.3,release:120}});
 assert.deepEqual(fed(),[true,true]);
 stage.setSkipped(true);
 assert.deepEqual(fed(),[false,false],'split outputs: nothing runs');
 assert.deepEqual(stage.reduction(),{compressor:0,limiter:0});
 stage.setSkipped(false);
 assert.deepEqual(fed(),[true,true],'the settings come back');
 stage.setGain(0.5);
 assert.equal(stage.output.gain.value,0.5);
 stage.setSkipped(true);
 assert.equal(stage.output.gain.value,1,'split outputs: the master level does not apply');
});

test('a chain without a mix source carries its stem alone',()=>{
 const bus=createMasterFxBus(fakeContext(),null);
 bus.setStemsAvailable(true);bus.setOnly('drums');
 bus.apply({input:{keys:true,drums:true}});
 assert.equal(bus.drumsChain.gain.value,1);
 assert.equal(bus.mixChain.gain.value,0);
});

test('a chain runs its six effects in the order given, with the DC blocker after the last of distortion, phaser and delay',()=>{
 const source={connections:[],connect(target){source.connections.push(target)}};
 const bus=createMasterFxBus(fakeContext(),source);
 const follows=(from,to)=>from.connections.includes(to);
 assert.ok(follows(bus.delayOut,bus.chainSum)&&follows(bus.chainOut,bus.eq.input)&&follows(bus.eq.output,bus.compIn),'default: delay, DC blocker, EQ, compressor');
 bus.apply({order:['compressor','delay','distortion','limiter','phaser','eq']});
 assert.deepEqual(bus.order(),['compressor','delay','distortion','limiter','phaser','eq']);
 assert.ok(follows(bus.chainIn,bus.compIn)&&!follows(bus.chainIn,bus.distIn));
 assert.ok(follows(bus.limitIn,bus.delayIn)&&follows(bus.delayOut,bus.distIn)&&follows(bus.sum,bus.limitFeed));
 assert.ok(follows(bus.limitOut,bus.modIn)&&follows(bus.post,bus.chainSum)&&follows(bus.chainOut,bus.eq.input)&&follows(bus.eq.output,bus.end));
 assert.ok(!follows(bus.limitIn,bus.limitFeed)&&!follows(bus.limitOut,bus.end)&&!follows(bus.sum,bus.modIn)&&!follows(bus.eq.output,bus.compIn),'the old wires are gone');
 bus.apply({order:['eq','distortion','phaser','delay','compressor','limiter']});
 assert.ok(follows(bus.chainIn,bus.eq.input)&&follows(bus.eq.output,bus.distIn)&&follows(bus.chainOut,bus.compIn),'the EQ first: it feeds the distortion');
 bus.apply({order:['compressor','delay','distortion','limiter','phaser']});
 assert.deepEqual(bus.order(),['eq','compressor','delay','distortion','limiter','phaser'],'an order from before the EQ: the EQ goes before its compressor');
 bus.apply({});
 assert.ok(follows(bus.chainIn,bus.distIn)&&follows(bus.chainOut,bus.eq.input)&&follows(bus.eq.output,bus.compIn)&&follows(bus.limitOut,bus.end),'no order: the default');
 // Bypassed, the last effect stays off the output in any order.
 bus.apply({input:{keys:false,drums:false},order:['limiter','compressor','eq','delay','phaser','distortion']});
 assert.ok(follows(bus.sum,bus.chainSum)&&!follows(bus.chainOut,bus.end));
});

test('the bus applies its chain\'s EQ and passes Listen on',()=>{
 const bus=createMasterFxBus(fakeContext(),{connect(){}});
 assert.equal(bus.eq.input.connections.includes(bus.eq.low),false);
 bus.apply({eq:{enabled:true,midGain:-6}});
 assert.equal(bus.eq.mid.gain.value,-6);
 assert.ok(bus.eq.input.connections.includes(bus.eq.low));
 bus.setStemsAvailable(true);
 assert.equal(bus.eq.mid.gain.value,-6,'re-applied settings keep the EQ');
 bus.setEqListen('mid');
 assert.equal(bus.eq.listening(),'mid');
 bus.setEqListen(null);
 assert.equal(bus.eq.listening(),null);
 bus.apply({});
 assert.equal(bus.eq.input.connections.includes(bus.eq.low),false,'a chain without an EQ: off');
});

// EQ stage (agents/fx-eq-plan.md, E3).
const eqContext=()=>({currentTime:0,createGain:()=>gainNode(),createBiquadFilter:()=>filterNode()});
/** A context whose params can glide, recording each setTargetAtTime as [value, time, timeConstant]. */
function glidingContext(){
 const glides=[];
 const gliding=param=>{param.setTargetAtTime=(value,time,seconds)=>{param.value=value;glides.push({param,value,seconds})};return param};
 const context={currentTime:0,glides,
  createGain(){const node=gainNode();gliding(node.gain);return node},
  createBiquadFilter(){const node=filterNode();gliding(node.frequency);gliding(node.Q);gliding(node.gain);return node}};
 return context;
}

test('EQ stage: new, it is off: the sound takes the dry wire and the filters are not fed',()=>{
 const eq=createEqStage(eqContext());
 assert.ok(eq.input.connections.includes(eq.dry));
 assert.equal(eq.input.connections.includes(eq.low),false);
 assert.equal(eq.input.connections.includes(eq.listenFilter),false);
 assert.equal(eq.dry.gain.value,1);
 assert.equal(eq.wet.gain.value,0);
 assert.equal(eq.normal.gain.value,1);
 assert.equal(eq.listenGain.gain.value,0);
 assert.deepEqual([eq.low.type,eq.mid.type,eq.high.type],['lowshelf','peaking','highshelf']);
 const path=[eq.low,...eq.lowBells,eq.mid,eq.high,...eq.highBells,eq.wet];
 path.slice(1).forEach((node,i)=>assert.ok(path[i].connections.includes(node),'filter '+i+' feeds the next'));
 for(const bell of [...eq.lowBells,...eq.highBells]){assert.equal(bell.type,'peaking');assert.equal(Math.abs(bell.gain.value),0)}
 assert.ok(eq.dry.connections.includes(eq.normal)&&eq.wet.connections.includes(eq.normal)&&eq.normal.connections.includes(eq.output));
 assert.ok(eq.listenFilter.connections.includes(eq.listenGain)&&eq.listenGain.connections.includes(eq.output));
 assert.equal(eq.listening(),null);
});

test('EQ stage: switched on, the filters are fed and hold the settings; switched off, they are unfed again',()=>{
 const eq=createEqStage(eqContext());
 eq.apply({enabled:true,lowGain:-3,lowFreq:90,midGain:-6,midFreq:2500,midQ:2,highGain:1.5,highFreq:8000});
 assert.ok(eq.input.connections.includes(eq.low));
 assert.deepEqual([eq.low.gain.value,eq.low.frequency.value],[-3,90]);
 assert.deepEqual([eq.mid.gain.value,eq.mid.frequency.value,eq.mid.Q.value],[-6,2500,2]);
 assert.deepEqual([eq.high.gain.value,eq.high.frequency.value],[1.5,8000]);
 assert.deepEqual([eq.wet.gain.value,eq.dry.gain.value],[1,0]);
 eq.apply({enabled:true,midGain:-6});
 assert.equal(eq.input.connections.filter(node=>node===eq.low).length,1,'fed once, however often it is applied');
 eq.apply({enabled:false,midGain:-6});
 assert.equal(eq.input.connections.includes(eq.low),false);
 assert.deepEqual([eq.wet.gain.value,eq.dry.gain.value],[0,1]);
 assert.equal(eq.mid.gain.value,-6,'the settings stay while it is off');
});

test('EQ stage: a shelf\'s Q goes to its own two bells, and the default leaves them flat',()=>{
 const eq=createEqStage(eqContext()),values=bells=>bells.map(({frequency,gain,Q})=>({freq:frequency.value,gain:gain.value,q:Q.value}));
 eq.apply({enabled:true,lowGain:6,lowFreq:200,lowQ:1.5});
 assert.deepEqual(values(eq.lowBells),shelfQBells('lowshelf',200,6,1.5,48000));
 for(const bell of eq.highBells)assert.equal(Math.abs(bell.gain.value),0);
 eq.apply({enabled:true,highGain:-4,highFreq:5000,highQ:0.4});
 assert.deepEqual(values(eq.highBells),shelfQBells('highshelf',5000,-4,0.4,48000));
 for(const bell of eq.lowBells)assert.equal(Math.abs(bell.gain.value),0);
});

test('EQ stage: a missing EQ leaves it off, and a bad one is refused',()=>{
 const eq=createEqStage(eqContext());
 eq.apply(undefined);
 assert.equal(eq.input.connections.includes(eq.low),false);
 assert.equal(eq.dry.gain.value,1);
 assert.throws(()=>eq.apply({midGain:40}),RangeError);
});

test('EQ stage: where values can glide, the filters glide with the EQ time constant',()=>{
 const context=glidingContext(),eq=createEqStage(context);
 context.glides.length=0;
 eq.apply({enabled:true,midFreq:3000});
 const glide=context.glides.find(entry=>entry.param===eq.mid.frequency);
 assert.equal(glide.value,3000);
 assert.equal(glide.seconds,EQ_SMOOTH_SECONDS);
 for(const param of [eq.low.frequency,eq.low.gain,eq.mid.gain,eq.mid.Q,eq.high.frequency,eq.high.gain])
  assert.equal(context.glides.find(entry=>entry.param===param).seconds,EQ_SMOOTH_SECONDS);
 assert.ok(context.glides.some(entry=>entry.param===eq.wet.gain&&entry.value===1),'on/off is a crossfade');
 assert.ok(eq.input.connections.includes(eq.low));
});

test('EQ stage: Listen plays one band through its own filter and gives the normal path back',()=>{
 const eq=createEqStage(eqContext());
 eq.apply({enabled:false,lowFreq:200,midFreq:2500,midQ:3,highFreq:5000});
 eq.listen('mid');
 assert.equal(eq.listening(),'mid');
 assert.ok(eq.input.connections.includes(eq.listenFilter),'works with the EQ off');
 assert.deepEqual([eq.listenFilter.type,eq.listenFilter.frequency.value,eq.listenFilter.Q.value],['bandpass',2500,3]);
 assert.deepEqual([eq.normal.gain.value,eq.listenGain.gain.value],[0,1]);
 eq.apply({enabled:false,lowFreq:200,midFreq:4000,midQ:3,highFreq:5000});
 assert.equal(eq.listenFilter.frequency.value,4000,'a swept band moves what is heard');
 eq.listen('low');
 assert.deepEqual([eq.listenFilter.type,eq.listenFilter.frequency.value],['lowpass',200]);
 eq.listen('high');
 assert.deepEqual([eq.listenFilter.type,eq.listenFilter.frequency.value],['highpass',5000]);
 eq.listen(null);
 assert.equal(eq.listening(),null);
 assert.deepEqual([eq.normal.gain.value,eq.listenGain.gain.value],[1,0]);
 assert.equal(eq.input.connections.includes(eq.listenFilter),false);
 eq.listen('sideways');
 assert.equal(eq.listening(),null,'an unknown band is no band');
});

test('EQ probe: one analyser on what each chain sends to the mix, taken off again by close()',()=>{
 const analysers=[],bus=()=>({toOutput:gainNode()}),synth=bus(),drums=bus(),speakers=gainNode();
 synth.toOutput.connect(speakers);
 const context={sampleRate:44100,createAnalyser(){
  const node={level:analysers.length?-40:-20,getFloatFrequencyData(levels){levels.fill(node.level)}};
  analysers.push(node);
  return node;
 }};
 const probe=createEqProbe(context,synth,drums);
 assert.equal(probe.sampleRate,44100);
 assert.deepEqual(analysers.map(node=>node.fftSize),[8192,8192]);
 assert.equal(probe.bins,4096);
 assert.deepEqual(synth.toOutput.connections,[speakers,analysers[0]]);
 assert.deepEqual(drums.toOutput.connections,[analysers[1]]);
 const levels=new Float32Array(probe.bins);
 probe.read('synth',levels);assert.equal(levels[100],-20);
 probe.read('drums',levels);assert.equal(levels[100],-40);
 probe.close();probe.close();
 assert.deepEqual(synth.toOutput.connections,[speakers],'the sound still reaches the mix');
 assert.deepEqual(drums.toOutput.connections,[]);
});

test('distortion: its curve is made again for a new Drive or voice, and kept through edits of other effects',()=>{
 const bus=createMasterFxBus(fakeContext()),fx=(distortion,eq={})=>({distortion:{enabled:true,drive:12,tone:14000,mix:1,level:0,voice:'metal',...distortion},eq});
 bus.apply(fx({}));
 const metal=bus.shaper.curve;
 bus.apply(fx({},{enabled:true,midGain:-6}));
 assert.equal(bus.shaper.curve,metal);
 bus.apply(fx({drive:24}));
 const driven=bus.shaper.curve;
 assert.notDeepEqual(driven,metal);
 bus.apply(fx({drive:24,voice:'fuzz'}));
 assert.notDeepEqual(bus.shaper.curve,driven);
 bus.apply(fx({}));
 assert.deepEqual(bus.shaper.curve,metal,'back to the first settings, back to the first curve');
});

// Two of an effect in a chain (agents/fx-slot-picker-plan.md, P2).
const WITH_DELAY_2=['distortion','delay2','delay','eq','compressor','limiter'];
const delayOf=(timeMs,extra={})=>({enabled:true,sync:false,timeMs,feedback:0,mix:1,...extra});

test('two delays in a chain are wired in order, each with its own time',()=>{
 const bus=createMasterFxBus(fakeContext(),{connect(){}}),follows=(from,to)=>from.connections.includes(to);
 assert.equal(bus.nodesOf('delay2'),undefined,'nothing is built for a copy that is not used');
 bus.apply({order:WITH_DELAY_2,delay2:delayOf(250),delay:delayOf(375)});
 const first=bus.nodesOf('delay2'),second=bus.nodesOf('delay');
 assert.notEqual(first,second);
 assert.ok(follows(bus.sum,first.delayIn)&&follows(first.delayOut,second.delayIn)&&follows(second.delayOut,bus.chainSum));
 assert.equal(first.echo.delayTime.value,0.25);assert.equal(second.echo.delayTime.value,0.375);
});

test('an effect that leaves the chain is dropped, and is a new one when it returns: no old echoes, no LFO left running',()=>{
 const bus=createMasterFxBus(fakeContext(),{connect(){}});
 const phaser=bus.nodesOf('phaser');
 bus.apply({order:WITH_DELAY_2,delay2:delayOf(250)});
 const delay2=bus.nodesOf('delay2');
 assert.equal(bus.nodesOf('phaser'),undefined);
 assert.equal(phaser.lfo.started,false);
 bus.apply({});
 assert.equal(bus.nodesOf('delay2'),undefined);
 assert.notEqual(bus.nodesOf('phaser'),phaser);
 assert.equal(bus.lfo,bus.nodesOf('phaser').lfo,'the bus gives the new one');
 bus.apply({order:WITH_DELAY_2,delay2:delayOf(250)});
 assert.notEqual(bus.nodesOf('delay2'),delay2);
});

test('an effect that is replaced keeps sounding as it did until the dip is silent, then goes; back and forth in one dip keeps it',t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const context=fakeContext(),make=context.createGain;
 context.createGain=()=>{const node=make();node.gain.linearRampToValueAtTime=value=>{node.gain.value=value};return node};
 const bus=createMasterFxBus(context,{connect(){}}),phaser={enabled:true,rate:3};
 bus.apply({phaser});
 const nodes=bus.nodesOf('phaser');
 bus.apply({order:WITH_DELAY_2,phaser:{enabled:false,rate:1},delay2:delayOf(250)});
 assert.equal(nodes.lfo.frequency.value,3,'not touched');
 assert.equal(bus.nodesOf('phaser'),nodes);
 assert.ok(bus.sum.connections.includes(nodes.modIn),'still wired');
 bus.apply({phaser});
 t.mock.timers.runAll();
 assert.equal(bus.nodesOf('phaser'),nodes,'picked again in the dip: it stays');
 assert.equal(bus.nodesOf('delay2'),undefined);
 assert.equal(nodes.lfo.started,true);
 bus.apply({order:WITH_DELAY_2,phaser,delay2:delayOf(250)});
 t.mock.timers.runAll();
 assert.equal(bus.nodesOf('phaser'),undefined);
 assert.ok(bus.sum.connections.includes(bus.nodesOf('delay2').delayIn));
});

test('Listen goes to the EQ it names, and ends on the other',()=>{
 const bus=createMasterFxBus(fakeContext(),{connect(){}});
 bus.apply({order:['distortion','phaser','eq2','eq','compressor','limiter']});
 const listening=()=>['eq','eq2'].map(name=>bus.nodesOf(name)?.listening()??null);
 bus.setEqListen('mid','eq2');
 assert.deepEqual(listening(),[null,'mid']);
 bus.setEqListen('low');
 assert.deepEqual(listening(),['low',null]);
 bus.setEqListen('high','eq2');bus.setEqListen(null);
 assert.deepEqual(listening(),[null,null],'none ends both');
 bus.apply({});
 bus.setEqListen('mid','eq2');
 assert.deepEqual(listening(),[null,null],'an EQ that is not in the chain');
});

test('while the audio is not running a new order is wired at once: a fade on a clock that stands still would never end',t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const context=fakeContext(),make=context.createGain;
 context.createGain=()=>{const node=make();node.gain.linearRampToValueAtTime=value=>{node.gain.value=value};return node};
 const bus=createMasterFxBus(context,{connect(){}}),wired=()=>bus.sum.connections.includes(bus.nodesOf('delay2')?.delayIn);
 context.state='suspended';
 bus.apply({order:WITH_DELAY_2,delay2:delayOf(250)});
 assert.ok(wired());
 bus.apply({});
 context.state='running';
 bus.apply({order:WITH_DELAY_2,delay2:delayOf(250)});
 assert.ok(!wired(),'running: after the dip');
 t.mock.timers.runAll();
 assert.ok(wired());
});
