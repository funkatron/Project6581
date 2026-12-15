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
 const {createMasterFxBus}=await import('/src/master-fx-bus.js');
 const {createOutputLayout}=await import('/src/output-layout.js');
 const RATE=48000,FRAMES=RATE/2;
 async function render({withLayout=true,steps=[],fx=null}){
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
  const bus=createMasterFxBus(context,node);
  node.connect(bus.keysInput,1);node.connect(bus.drumsInput,2);
  bus.setStemsAvailable(true);
  const createLimiter=()=>{const limiter=context.createDynamicsCompressor();limiter.threshold.value=-1;limiter.knee.value=0;limiter.ratio.value=20;return limiter};
  const safety=createLimiter();
  bus.output.connect(safety);safety.connect(context.destination);
  if(fx)bus.apply(fx,120);
  let state=null;
  if(withLayout){
   const layout=createOutputLayout({context,node,bus,safety,createBus:createMasterFxBus,guard:output=>output,createLimiter});
   layout.setStems(true);
   if(fx)layout.applyFx(fx,120);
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
 const dryDrums=await render({steps:['split'],fx:{input:{keys:true,drums:false}}});
 const back=await render({steps:['split','stereo']});
 const strip=run=>({state:run.state,levels:run.levels});
 return {plain:strip(plain),stereo:strip(stereo),split:strip(split),dryDrums:strip(dryDrums),back:strip(back),
  stereoSame:same(plain,stereo),backSame:same(plain,back)};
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
 check('split with Drums out of the FX: drums still on 3–4, keys on 1–2',
  pair(out.dryDrums.levels,0,1,l=>l.keys>LOUD&&l.drums<QUIET)&&pair(out.dryDrums.levels,2,3,l=>l.drums>LOUD&&l.keys<QUIET),fmt(out.dryDrums.levels));
 check('split then stereo: identical to the plain stereo render',out.backSame&&out.back.state?.active==='stereo');
 check('no page errors',errors.length===0,errors.join('; '));
}finally{
 await browser.close();
 server.close();
}
const failed=results.filter(ok=>!ok).length;
console.log('\n'+(results.length-failed)+'/'+results.length+' checks passed');
process.exit(failed?1:0);
