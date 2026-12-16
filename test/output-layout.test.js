import test from 'node:test';
import assert from 'node:assert/strict';
import {createOutputLayout,normalizeOutputLayout,splitUnavailableReason,SPLIT_CHANNELS} from '../src/output-layout.js';
import {fxInputRouting} from '../src/master-fx-bus.js';

function fakeNode(kind){
 const node={kind,connections:[]};
 node.connect=(target,output,input)=>{node.connections.push({target,output,input})};
 node.disconnect=(target,output)=>{
  node.connections=target===undefined?[]:node.connections.filter(link=>!(link.target===target&&(output===undefined||link.output===output)));
 };
 node.to=target=>node.connections.some(link=>link.target===target);
 return node;
}

function setup({maxChannels=4,stems=true}={}){
 const destination={...fakeNode('destination'),channelCount:2,channelCountMode:'explicit',channelInterpretation:'speakers',maxChannelCount:maxChannels};
 const context={destination,createChannelMerger:()=>fakeNode('merger'),createChannelSplitter:()=>fakeNode('splitter')};
 const node=fakeNode('worklet');
 const makeBus=()=>{
  const bus={output:fakeNode('busOut'),drumsInput:fakeNode('drumsIn'),mixChain:fakeNode('gate'),mixDry:fakeNode('gate'),only:null,stems:false,applied:[],dc:[]};
  bus.setOnly=value=>{bus.only=value};
  bus.setStemsAvailable=value=>{bus.stems=value};
  bus.apply=(settings,bpm)=>{bus.applied.push([settings,bpm])};
  bus.setDcBlock=value=>{bus.dc.push(value)};
  return bus;
 };
 const bus=makeBus();
 const safety=fakeNode('safety');
 safety.connect(destination);
 let bypass=false;
 const recordRaw=fakeNode('recordRaw'),recordGuarded=fakeNode('recordGuarded');
 const layout=createOutputLayout({context,node,bus,safety,createBus:()=>makeBus(),guard:output=>{const guarded=fakeNode('guard');output.connect(guarded);return guarded},
  createLimiter:()=>fakeNode('limiter'),recordRaw,recordGuarded,diagnosticBypass:()=>bypass});
 if(stems)layout.setStems(true);
 return {layout,destination,node,bus,safety,recordRaw,recordGuarded,setBypass:value=>{bypass=value}};
}

test('layout names: anything but split is the stereo mix',()=>{
 assert.equal(normalizeOutputLayout('split'),'split');
 for(const value of ['stereo','',null,undefined,'8ch'])assert.equal(normalizeOutputLayout(value),'stereo');
});

test('the split needs the FX bus, the stems and four channels',()=>{
 assert.equal(splitUnavailableReason({stems:true,maxChannels:4}),null);
 assert.equal(splitUnavailableReason({stems:true,maxChannels:8}),null);
 assert.equal(splitUnavailableReason({stems:true,maxChannels:2}),'channels');
 assert.equal(splitUnavailableReason({stems:false,maxChannels:4}),'stems');
 assert.equal(splitUnavailableReason({hasBus:false,stems:true,maxChannels:4}),'engine');
 assert.equal(splitUnavailableReason({stems:true,maxChannels:4,diagnosticBypass:true}),'diagnostic');
 assert.equal(splitUnavailableReason(),'stems');
});

test('a bus limited to one stem carries only that stem',()=>{
 const off={mixChain:0,mixDry:0,keysChain:0,keysDry:0,drumsChain:0,drumsDry:0};
 assert.deepEqual(fxInputRouting({keys:true,drums:true},true,'keys'),{...off,keysChain:1,chain:true});
 assert.deepEqual(fxInputRouting({keys:false,drums:true},true,'keys'),{...off,keysDry:1,chain:false});
 assert.deepEqual(fxInputRouting({keys:true,drums:true},true,'drums'),{...off,drumsChain:1,chain:true});
 assert.deepEqual(fxInputRouting({keys:true,drums:false},true,'drums'),{...off,drumsDry:1,chain:false});
 assert.deepEqual(fxInputRouting({keys:false,drums:false},true,'drums'),{...off,drumsDry:1,chain:false});
});

test('nothing changes until the split is asked for',()=>{
 const {layout,destination,bus,safety}=setup();
 assert.deepEqual(layout.state(),{wanted:'stereo',active:'stereo',reason:null,maxChannels:4});
 assert.ok(safety.to(destination));
 assert.equal(destination.channelCount,2);
 assert.equal(bus.only,null);
 assert.equal(layout.drums(),null);
});

test('split: synth on channels 1–2, drums through their own chain on 3–4',()=>{
 const {layout,destination,node,bus,safety}=setup();
 layout.applyFx({delay:{enabled:true}},120);
 layout.setDcBlock(false);
 assert.equal(layout.set('split').active,'split');
 const drums=layout.drums();
 assert.equal(bus.only,'keys');
 assert.equal(drums.bus.only,'drums');
 assert.ok(node.connections.some(link=>link.target===drums.bus.drumsInput&&link.output===2));
 assert.ok(!safety.to(destination)&&safety.to(drums.synthSplit));
 assert.deepEqual(drums.synthSplit.connections.map(link=>[link.output,link.input]),[[0,0],[1,1]]);
 assert.deepEqual(drums.drumSplit.connections.map(link=>[link.output,link.input]),[[0,2],[1,3]]);
 assert.ok(drums.merger.to(destination));
 assert.equal(destination.channelCount,SPLIT_CHANNELS);
 assert.equal(destination.channelInterpretation,'discrete');
 assert.deepEqual(drums.bus.applied.at(-1),[{delay:{enabled:true}},120]);
 assert.deepEqual(drums.bus.dc,[false]);
 layout.applyFx({delay:{enabled:false}},90);
 assert.deepEqual(drums.bus.applied.at(-1),[{delay:{enabled:false}},90]);
 // Back to stereo: the original wiring and destination settings.
 assert.equal(layout.set('stereo').active,'stereo');
 assert.ok(safety.to(destination)&&!safety.to(drums.synthSplit));
 assert.ok(!drums.merger.to(destination));
 assert.ok(!node.to(drums.bus.drumsInput));
 assert.equal(bus.only,null);
 assert.equal(destination.channelCount,2);
 assert.equal(destination.channelInterpretation,'speakers');
});

test('falls back to the stereo mix, keeps the wish, and follows the device',()=>{
 const {layout,destination,safety,bus}=setup({maxChannels:2});
 assert.deepEqual(layout.set('split'),{wanted:'split',active:'stereo',reason:'channels',maxChannels:2});
 assert.ok(safety.to(destination));
 assert.equal(bus.only,null);
 destination.maxChannelCount=6;
 assert.equal(layout.refresh().active,'split');
 destination.maxChannelCount=2;
 assert.deepEqual(layout.refresh(),{wanted:'split',active:'stereo',reason:'channels',maxChannels:2});
 assert.ok(safety.to(destination));
});

test('waits for the stems, and steps aside for the diagnostic bypass',()=>{
 const {layout,setBypass}=setup({stems:false});
 assert.equal(layout.set('split').reason,'stems');
 assert.equal(layout.setStems(true).active,'split');
 setBypass(true);
 assert.deepEqual([layout.refresh().active,layout.state().reason],['stereo','diagnostic']);
 setBypass(false);
 assert.equal(layout.refresh().active,'split');
});

test('dispose returns to stereo and ignores later requests',()=>{
 const {layout,destination,safety}=setup();
 layout.set('split');
 layout.dispose();
 assert.ok(safety.to(destination));
 assert.equal(destination.channelCount,2);
 assert.equal(layout.set('split').active,'stereo');
});

test('recordings get both sides: the drums chain joins the record taps while split',()=>{
 const {layout,recordRaw,recordGuarded}=setup();
 layout.set('split');
 const drums=layout.drums();
 assert.ok(drums.bus.output.to(recordRaw)&&drums.guarded.to(recordGuarded));
 layout.set('stereo');
 assert.ok(!drums.bus.output.to(recordRaw)&&!drums.guarded.to(recordGuarded));
 assert.ok(drums.bus.output.to(drums.guarded),'the drums chain itself stays wired for the next split');
});

test('FX meter: the drums taps get their own meter inputs while split and leave with it',()=>{
 const destination={...fakeNode('destination'),channelCount:2,channelCountMode:'explicit',channelInterpretation:'speakers',maxChannelCount:4};
 const context={destination,createChannelMerger:()=>fakeNode('merger'),createChannelSplitter:()=>fakeNode('splitter')};
 const node=fakeNode('worklet'),safety=fakeNode('safety'),meter=fakeNode('meter');
 let drumBus=null;
 const makeBus=()=>({output:fakeNode('busOut'),drumsInput:fakeNode('drumsIn'),mixChain:fakeNode('gate'),mixDry:fakeNode('gate'),
  meterTaps:[fakeNode('tap'),fakeNode('tap')],reduction:()=>({compressor:-3,limiter:-1}),
  setOnly(){},setStemsAvailable(){},apply(){},setDcBlock(){}});
 const layout=createOutputLayout({context,node,bus:makeBus(),safety,createBus:()=>(drumBus=makeBus()),
  guard:output=>{const guarded=fakeNode('guard');output.connect(guarded);return guarded},createLimiter:()=>fakeNode('limiter')});
 layout.setStems(true);
 layout.setMeter(meter);
 assert.equal(layout.drumsReduction(),null);
 layout.set('split');
 assert.deepEqual(drumBus.meterTaps.map(tap=>tap.connections.map(link=>[link.target===meter,link.input])),[[[true,2]],[[true,3]]]);
 assert.deepEqual(layout.drumsReduction(),{compressor:-3,limiter:-1});
 layout.set('stereo');
 assert.ok(drumBus.meterTaps.every(tap=>!tap.to(meter)));
 assert.equal(layout.drumsReduction(),null);
});
