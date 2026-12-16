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
 const context={destination,createGain:()=>fakeNode('gain'),createChannelMerger:()=>fakeNode('merger'),createChannelSplitter:()=>fakeNode('splitter')};
 const master={input:fakeNode('masterIn'),skipped:false,setSkipped(value){master.skipped=value}};
 const drumsBus={output:fakeNode('drumsOut')};
 drumsBus.output.connect(master.input);
 const safety=fakeNode('safety');
 safety.connect(destination);
 const recordRaw=fakeNode('recordRaw'),recordGuarded=fakeNode('recordGuarded');
 const layout=createOutputLayout({context,drumsBus,master,outputStage:safety,guard:output=>{const guarded=fakeNode('guard');output.connect(guarded);return guarded},
  createOutputStage:()=>fakeNode('stage'),recordRaw,recordGuarded});
 if(stems)layout.setStems(true);
 return {layout,destination,drumsBus,master,safety,recordRaw,recordGuarded};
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
 const {layout,destination,drumsBus,master,safety}=setup();
 assert.deepEqual(layout.state(),{wanted:'stereo',active:'stereo',reason:null,maxChannels:4});
 assert.ok(safety.to(destination));
 assert.equal(destination.channelCount,2);
 assert.ok(drumsBus.output.to(master.input)&&!master.skipped);
 assert.equal(layout.drums(),null);
});

test('split: synth on channels 1–2, the Drums chain past the master stage on 3–4',()=>{
 const {layout,destination,drumsBus,master,safety}=setup();
 assert.equal(layout.set('split').active,'split');
 const drums=layout.drums();
 assert.ok(!drumsBus.output.to(master.input),'the drums leave the master stage');
 assert.equal(master.skipped,true,'the master stage is a plain wire for the synth');
 assert.ok(drumsBus.output.to(drums.guardIn)&&drums.guarded.to(drums.stage));
 assert.ok(!safety.to(destination)&&safety.to(drums.synthSplit));
 assert.deepEqual(drums.synthSplit.connections.map(link=>[link.output,link.input]),[[0,0],[1,1]]);
 assert.deepEqual(drums.drumSplit.connections.map(link=>[link.output,link.input]),[[0,2],[1,3]]);
 assert.ok(drums.merger.to(destination));
 assert.equal(destination.channelCount,SPLIT_CHANNELS);
 assert.equal(destination.channelInterpretation,'discrete');
 // Back to stereo: the original wiring and destination settings.
 assert.equal(layout.set('stereo').active,'stereo');
 assert.ok(safety.to(destination)&&!safety.to(drums.synthSplit));
 assert.ok(!drums.merger.to(destination));
 assert.ok(drumsBus.output.to(master.input)&&!drumsBus.output.to(drums.guardIn));
 assert.equal(master.skipped,false);
 assert.equal(destination.channelCount,2);
 assert.equal(destination.channelInterpretation,'speakers');
});

test('falls back to the stereo mix, keeps the wish, and follows the device',()=>{
 const {layout,destination,safety,master}=setup({maxChannels:2});
 assert.deepEqual(layout.set('split'),{wanted:'split',active:'stereo',reason:'channels',maxChannels:2});
 assert.ok(safety.to(destination));
 assert.equal(master.skipped,false);
 destination.maxChannelCount=6;
 assert.equal(layout.refresh().active,'split');
 destination.maxChannelCount=2;
 assert.deepEqual(layout.refresh(),{wanted:'split',active:'stereo',reason:'channels',maxChannels:2});
 assert.ok(safety.to(destination));
});

test('waits for the stems',()=>{
 const {layout}=setup({stems:false});
 assert.equal(layout.set('split').reason,'stems');
 assert.equal(layout.setStems(true).active,'split');
});

test('dispose returns to stereo and ignores later requests',()=>{
 const {layout,destination,safety,drumsBus,master}=setup();
 layout.set('split');
 layout.dispose();
 assert.ok(safety.to(destination)&&drumsBus.output.to(master.input));
 assert.equal(destination.channelCount,2);
 assert.equal(layout.set('split').active,'stereo');
});

test('recordings get both sides: the Drums chain joins the record taps while split',()=>{
 const {layout,drumsBus,recordRaw,recordGuarded}=setup();
 layout.set('split');
 const drums=layout.drums();
 assert.ok(drumsBus.output.to(recordRaw)&&drums.guarded.to(recordGuarded));
 layout.set('stereo');
 assert.ok(!drumsBus.output.to(recordRaw)&&!drums.guarded.to(recordGuarded));
});
