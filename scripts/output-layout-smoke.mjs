#!/usr/bin/env node
/**
 * Browser check for split outputs (agents/separate-outputs-plan.md, S1): the real FX bus and
 * output-layout.js in headless Chrome, rendered offline to four channels. Two test tones stand
 * in for the SID stems (keys 440 Hz, drums 1000 Hz).
 *
 * Checks (each prints PASS/FAIL):
 *  1. Stereo: both tones on channels 1–2, silence on 3–4, and the render is sample-identical
 *     with and without the layout object.
 *  2. Split: only the keys tone on 1–2 and only the drums tone on 3–4.
 *  3. Split, with Drums switched out of the FX: the drums still arrive on 3–4.
 *  4. Split then back to stereo: identical to the plain stereo render.
 *
 * Needs Chrome and playwright-core in node_modules.
 *   node scripts/output-layout-smoke.mjs [--port 8793]
 */
import {createServer} from 'node:http';
import {createReadStream,existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2);
const port=Number(args[args.indexOf('--port')+1])||8793;
const types={'.html':'text/html','.js':'text/javascript','.json':'application/json'};

function serve(){
 return new Promise(resolve=>{
  const server=createServer((req,res)=>{
   const url=(req.url??'/').split('?')[0];
   if(url==='/blank'){res.writeHead(200,{'Content-Type':'text/html'});res.end('<!doctype html><title>output layout</title>');return}
   const file=path.join(root,decodeURIComponent(url));
   if(!file.startsWith(root)||!existsSync(file)){res.writeHead(404);res.end();return}
   res.writeHead(200,{'Content-Type':types[path.extname(file)]??'application/octet-stream'});
   createReadStream(file).pipe(res);
  });
  server.listen(port,()=>resolve(server));
 });
}

async function renderAll(){
 const {createMasterFxBus,createMasterStage}=await import('/src/master-fx-bus.js');
 const {createOutputLayout}=await import('/src/output-layout.js');
 const RATE=48000,FRAMES=RATE/2;
 async function render({withLayout=true,steps=[],chains={},oneChain=null}){
  const context=new OfflineAudioContext(4,FRAMES,RATE);
  const tone=frequency=>{
   const osc=context.createOscillator(),gain=context.createGain();
   osc.frequency.value=frequency;gain.gain.value=0.2;gain.channelCount=2;gain.channelCountMode='explicit';
   osc.connect(gain);osc.start();return gain;
  };
  const keys=tone(440),drums=tone(1000),mix=context.createGain();
  keys.connect(mix);drums.connect(mix);
  const outputs=[mix,keys,drums];
  // Stands in for the SID worklet node: output 0 the mix, 1 the keys stem, 2 the drums stem.
  const node={connect:(target,output=0)=>outputs[output].connect(target),
   disconnect:(target,output=0)=>outputs[output].disconnect(target)};
  if(oneChain){
   // The graph before chains: one chain on the mix.
   const old=createMasterFxBus(context,node);
   old.apply({...oneChain,input:{keys:true,drums:true}},120);
   old.output.connect(context.destination);
   const buffer=await context.startRendering();
   return {channels:[0,1,2,3].map(index=>buffer.getChannelData(index))};
  }
  // The engine's graph: Synth chain on the keys stem, Drums chain on the drums stem, master stage.
  const bus=createMasterFxBus(context,node),drumsBus=createMasterFxBus(context,null),master=createMasterStage(context);
  node.connect(bus.keysInput,1);node.connect(drumsBus.drumsInput,2);
  bus.setStemsAvailable(true);bus.setOnly('keys');
  drumsBus.setStemsAvailable(true);drumsBus.setOnly('drums');
  bus.output.connect(master.input);drumsBus.output.connect(master.input);
  const createOutputStage=()=>context.createGain();
  const safety=createOutputStage();
  master.output.connect(safety);safety.connect(context.destination);
  const all={input:{keys:true,drums:true}};
  if(chains.synth)bus.apply({...chains.synth,...all},120);
  if(chains.drums)drumsBus.apply({...chains.drums,...all},120);
  if(chains.master)master.apply(chains.master);
  let state=null;
  if(withLayout){
   const layout=createOutputLayout({context,drumsBus,master,outputStage:safety,guard:output=>output,createOutputStage});
   layout.setStems(true);
   for(const step of steps)state=layout.set(step);
   state??=layout.state();
  }
  const buffer=await context.startRendering();
  const channels=[0,1,2,3].map(index=>buffer.getChannelData(index));
  // Level of one frequency in the second half of the render (after the limiter settles).
  const level=(data,frequency)=>{
   let re=0,im=0;const start=FRAMES/2,count=FRAMES-start;
   for(let i=start;i<FRAMES;i++){const phase=2*Math.PI*frequency*i/RATE;re+=data[i]*Math.cos(phase);im+=data[i]*Math.sin(phase)}
   return 2*Math.hypot(re,im)/count;
  };
  return {state,channels,levels:channels.map(data=>({keys:level(data,440),drums:level(data,1000)}))};
 }
 const same=(a,b)=>a.channels.every((data,index)=>data.every((sample,i)=>sample===b.channels[index][i]));
 const plain=await render({withLayout:false});
 const stereo=await render({});
 const split=await render({steps:['split']});
 const squash={compressor:{enabled:true,threshold:-40,ratio:20,makeup:0}};
 const drumsOnly=await render({chains:{drums:squash}});
 const mastered=await render({chains:{master:squash}});
 const splitMastered=await render({steps:['split'],chains:{master:squash}});
 // A preset from before chains, both groups through the effects: delay on each chain, the
 // compressor on the master stage (migrateMasterFx). Compared with the one chain it replaces.
 const echo={delay:{enabled:true,sync:false,timeMs:60,mix:0.4,feedback:0.3}};
 const far=(a,b)=>{let worst=0;for(let c=0;c<2;c++)for(let i=0;i<a.channels[c].length;i++)worst=Math.max(worst,Math.abs(a.channels[c][i]-b.channels[c][i]));return worst};
 const migrated=far(await render({oneChain:{...echo,...squash}}),await render({withLayout:false,chains:{synth:echo,drums:echo,master:squash}}));
 const back=await render({steps:['split','stereo']});
 const strip=run=>({state:run.state,levels:run.levels});
 return {plain:strip(plain),stereo:strip(stereo),split:strip(split),drumsOnly:strip(drumsOnly),mastered:strip(mastered),splitMastered:strip(splitMastered),back:strip(back),
  migrated,stereoSame:same(plain,stereo),backSame:same(plain,back)};
}

const results=[];
function check(name,ok,detail=''){
 results.push(ok);
 console.log((ok?'PASS':'FAIL')+'  '+name+(detail?'  '+detail:''));
}
const fmt=levels=>levels.map(l=>l.keys.toFixed(3)+'/'+l.drums.toFixed(3)).join(' ');
const LOUD=0.1,QUIET=0.001;

const server=await serve();
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
try{
 const page=await browser.newPage();
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto('http://127.0.0.1:'+port+'/blank');
 const out=await page.evaluate(renderAll);
 const pair=(levels,a,b,test)=>test(levels[a])&&test(levels[b]);
 check('stereo: both tones on channels 1–2, silence on 3–4',
  pair(out.stereo.levels,0,1,l=>l.keys>LOUD&&l.drums>LOUD)&&pair(out.stereo.levels,2,3,l=>l.keys<QUIET&&l.drums<QUIET),fmt(out.stereo.levels));
 check('stereo: the layout object changes nothing (sample-identical)',out.stereoSame);
 check('split is active on four channels',out.split.state?.active==='split',JSON.stringify(out.split.state));
 check('split: only the keys tone on 1–2, only the drums tone on 3–4',
  pair(out.split.levels,0,1,l=>l.keys>LOUD&&l.drums<QUIET)&&pair(out.split.levels,2,3,l=>l.drums>LOUD&&l.keys<QUIET),fmt(out.split.levels));
 const down=(run,name)=>run.levels[0][name]<out.stereo.levels[0][name]*0.95,kept=(run,name)=>Math.abs(run.levels[0][name]/out.stereo.levels[0][name]-1)<0.02;
 check('a compressor on the Drums chain turns the drums down and leaves the synth alone',down(out.drumsOnly,'drums')&&kept(out.drumsOnly,'keys'),fmt(out.drumsOnly.levels));
 check('the master stage works on both',down(out.mastered,'drums')&&down(out.mastered,'keys'),fmt(out.mastered.levels));
 check('split: the master stage is skipped',
  Math.abs(out.splitMastered.levels[0].keys/out.split.levels[0].keys-1)<0.02&&Math.abs(out.splitMastered.levels[2].drums/out.split.levels[2].drums-1)<0.02,fmt(out.splitMastered.levels));
 check('an old preset with delay and compressor sounds the same as chains',out.migrated<1e-3,'largest sample difference '+out.migrated.toExponential(1));
 check('split then stereo: identical to the plain stereo render',out.backSame&&out.back.state?.active==='stereo');
 check('no page errors',errors.length===0,errors.join('; '));
}finally{
 await browser.close();
 server.close();
}
const failed=results.filter(ok=>!ok).length;
console.log('\n'+(results.length-failed)+'/'+results.length+' checks passed');
process.exit(failed?1:0);
