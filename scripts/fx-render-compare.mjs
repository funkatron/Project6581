#!/usr/bin/env node
/**
 * Compares the sound of the effects between two copies of the studio, sample for sample: for a change
 * to src/master-fx-bus.js that must not be heard (agents/fx-slot-picker-plan.md, P1).
 *
 * Each address gets a page of its own, which renders the same test signal through its own effects bus
 * offline. The two sets of samples are compared here. Fails on a difference, and on a silent case.
 *
 *   git worktree add /tmp/base main
 *   (cd /tmp/base && node <this repository>/scripts/serve-isolated.mjs 8764) &
 *   node scripts/serve-isolated.mjs 8765 &
 *   CHROME_PATH=/usr/bin/google-chrome node scripts/fx-render-compare.mjs http://127.0.0.1:8764/ http://127.0.0.1:8765/
 *
 * Needs playwright in node_modules.
 */
import {chromium} from 'playwright';

const [baseUrl,newUrl]=process.argv.slice(2);
if(!baseUrl||!newUrl){
 console.error('Usage: node scripts/fx-render-compare.mjs <base-url> <new-url>');
 process.exit(2);
}
/** Chrome may add up a node's inputs in another order: that much, and no more, is not a change. */
const MAX_DIFFERENCE=1e-6;
/** A copy from before 0.205.0 fades a new order in at the start of the render: that much is left out (samples). */
const FADE_IN=2400;
const ALL=['distortion','phaser','delay','eq','compressor','limiter'];
// late: the effects go on in the middle of the render. master: through the master stage, not a chain.
const CASES=[
 ...ALL.map(name=>({label:name,effects:[name]})),
 {label:'flanger',effects:['flanger']},
 {label:'all on',effects:ALL},
 {label:'all on, reverse order',effects:ALL,order:[...ALL].reverse()},
 {label:'all on, DC blocker off',effects:ALL,dcBlock:false},
 {label:'all on from the middle',effects:ALL,late:true},
 {label:'all off',effects:[]},
 {label:'master stage',effects:['compressor','limiter'],master:true}
];

/** Runs in the page: renders every case and returns its samples, both channels, as base64. */
async function renderCases({url,cases}){
 const FRAMES=96000,RATE=48000,BPM=120,SWITCH_SECONDS=1,REWIRED_MS=100;
 const {createMasterFxBus,createMasterStage}=await import(new URL('src/master-fx-bus.js',url).href);
 const {fillTestSignal,probeSettings}=await import(new URL('src/fx-probe.js',url).href);
 const toBase64=samples=>{
  const bytes=new Uint8Array(samples.buffer,samples.byteOffset,samples.byteLength);
  let text='';
  for(let i=0;i<bytes.length;i+=0x8000)text+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
  return btoa(text);
 };
 const results=[];
 for(const item of cases){
  const context=new OfflineAudioContext(2,FRAMES,RATE);
  const buffer=context.createBuffer(2,FRAMES,RATE);
  fillTestSignal(buffer.getChannelData(0),buffer.getChannelData(1),RATE);
  const source=context.createBufferSource();
  source.buffer=buffer;
  const settings={...probeSettings(item.effects),...(item.order?{order:item.order}:{})};
  const unit=item.master?createMasterStage(context):createMasterFxBus(context,source);
  if(item.master)source.connect(unit.input);
  if(item.dcBlock===false)unit.setDcBlock(false);
  if(item.late)context.suspend(SWITCH_SECONDS).then(()=>{unit.apply(settings,BPM);context.resume()});
  else unit.apply(settings,BPM);
  // The bus rewires a new order from a timer (16 ms), which must not race the render: this later one ends after it.
  if(item.order)await new Promise(resolve=>setTimeout(resolve,REWIRED_MS));
  unit.output.connect(context.destination);
  source.start(0);
  const rendered=await context.startRendering();
  results.push([0,1].map(channel=>toBase64(rendered.getChannelData(channel))));
 }
 return results;
}

const fromBase64=text=>{const bytes=new Uint8Array(Buffer.from(text,'base64'));return new Float32Array(bytes.buffer)};

const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{});
try{
 const renders=[];
 for(const url of [baseUrl,newUrl]){
  const page=await browser.newPage();
  // Any file of that address will do: the page only has to be on it, without starting the studio.
  await page.goto(new URL('src/fx-probe.js',url).href);
  renders.push(await page.evaluate(renderCases,{url,cases:CASES}));
  await page.close();
 }
 let failed=0;
 CASES.forEach((item,index)=>{
  let peak=0,difference=0;
  for(const channel of [0,1]){
   const before=fromBase64(renders[0][index][channel]),after=fromBase64(renders[1][index][channel]);
   for(let i=item.order?FADE_IN:0;i<before.length;i++){
    peak=Math.max(peak,Math.abs(before[i]));
    // Not a number in either render counts as a difference.
    const gap=Math.abs(before[i]-after[i]);
    difference=gap<=difference?difference:Number.isNaN(gap)?Infinity:gap;
   }
  }
  const ok=peak>0&&difference<=MAX_DIFFERENCE;
  if(!ok)failed++;
  console.log((ok?'PASS':'FAIL')+'  '+item.label+'  (largest difference '+difference+', peak '+peak.toFixed(3)+')');
 });
 console.log(failed?failed+' of '+CASES.length+' cases differ':'All '+CASES.length+' cases match');
 process.exitCode=failed?1:0;
}finally{
 await browser.close();
}
