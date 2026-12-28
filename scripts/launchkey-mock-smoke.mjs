#!/usr/bin/env node
/**
 * Browser smoke test with a mock Launchkey 37 MK3 (test/fixtures/launchkey-mock.js):
 * the real app, real reSIDfp WASM and real audio worklet in headless Chrome, driven
 * through fake Web MIDI ports that behave like the hardware on Raiden.
 *
 * Checks (each prints PASS/FAIL with its numbers):
 *  1. MIDI connects to the Launchkey's MIDI In.
 *  2. Key velocity sets the SID level (chip-level message) and the recorded loudness
 *     (Root Arp off: arps play at full velocity by design); chord mode keeps velocity too.
 *  3. Drum pad velocity sets the hit loudness (Standalone, channel 10).
 *  4. Pad pressure reaches the worklet as aftertouch, and ends at 0 on release.
 *  5. DAW mode: Drum-layout pads lit in lane colours; a pad hit blinks white.
 *  6. DAW mode: pad pressure (on DAW In) still reaches the worklet as aftertouch.
 *  6b. DAW mode screen: knob 1's name row names the focused SID, and the SID range with Track focus All.
 *  7. MAP shows the Launchkey pad on each on-screen drum pad; a pad can be remapped.
 *
 * Needs dist/residfp.wasm (npm run build:wasm) and Chrome; playwright-core in node_modules
 * (npm i --no-save playwright-core).
 *   node scripts/launchkey-mock-smoke.mjs [--port 8777] [--keep-wav DIR]
 */
import {createServer} from 'node:http';
import {createReadStream,existsSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {decodeWavMonoPcm} from '../src/drum-audio-analysis.js';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2);
const port=Number(args[args.indexOf('--port')+1])||8777;
const keepWav=args.includes('--keep-wav')?path.resolve(args[args.indexOf('--keep-wav')+1]):null;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.wasm':'application/wasm','.json':'application/json','.svg':'image/svg+xml'};

function serve(){
 return new Promise(resolve=>{
  const server=createServer((req,res)=>{
   const url=(req.url??'/').split('?')[0];
   const file=path.join(root,decodeURIComponent(url==='/'?'/index.html':url));
   if(!file.startsWith(root)||!existsSync(file)){res.writeHead(404);res.end();return}
   res.writeHead(200,{'Content-Type':types[path.extname(file)]??'application/octet-stream',
    'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp'});
   createReadStream(file).pipe(res);
  });
  server.listen(port,()=>resolve(server));
 });
}

// Records what the page sends the audio worklet: aftertouch, and each key's level. The level is a
// chip-level item when the page writes the notes, and the note's velocity when the worklet does.
const workletSpy=()=>{
 const seen=globalThis.__workletMessages=[];
 // Runs in the page (addInitScript), where MessagePort exists.
 const Port=globalThis.MessagePort;
 const original=Port.prototype.postMessage;
 Port.prototype.postMessage=function(message,...rest){
  if(message?.type==='aftertouch')seen.push({type:'aftertouch',pressure:message.pressure,chips:message.chips});
  if(message?.type==='writes'&&Array.isArray(message.writes))
   for(const item of message.writes){
    if(item?.type==='chip-level')seen.push({type:'key-level',chip:item.chip,level:item.level});
    else if(item?.type==='note-op'&&item.op==='noteOn'&&Number.isFinite(item.options?.velocity))
     for(const chip of item.options.chipMask??[0])seen.push({type:'key-level',chip,level:item.options.velocity/127});
   }
  return original.call(this,message,...rest);
 };
};

const results=[];
function check(name,ok,detail){
 results.push({name,ok});
 console.log((ok?'PASS':'FAIL')+'  '+name+(detail?'  ('+detail+')':''));
}
const rms=(samples,sampleRate,fromMs,toMs)=>{
 const a=Math.floor(fromMs*sampleRate/1000),b=Math.min(samples.length,Math.floor(toMs*sampleRate/1000));
 let sum=0;for(let i=a;i<b;i++)sum+=samples[i]*samples[i];
 return Math.sqrt(sum/Math.max(1,b-a));
};

/**
 * The loudest stretch of a recording. A slow machine records less audio than the time that passed
 * and starts the note late, so no fixed place in the recording is sure to hold it.
 */
function loudestRms({samples,sampleRate},windowMs=100){
 let loudest=0;
 const lastMs=samples.length*1000/sampleRate-windowMs;
 for(let from=0;from<=lastMs;from+=windowMs/4)loudest=Math.max(loudest,rms(samples,sampleRate,from,from+windowMs));
 return loudest;
}

async function main(){
 if(!existsSync(path.join(root,'dist/residfp.wasm')))throw new Error('Missing dist/residfp.wasm — npm run build:wasm');
 const server=await serve();
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH??'/usr/bin/google-chrome',
  args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
 try{
  const page=await browser.newPage({viewport:{width:1366,height:1024}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript({path:path.join(root,'test/fixtures/launchkey-mock.js')});
  await page.addInitScript(workletSpy);
  await page.goto(`http://127.0.0.1:${port}/index.html?testHooks=1`,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelectorAll('#keyboard .key').length>=12,null,{timeout:60000});
  await page.click('#keyboard .key');
  await page.waitForFunction(()=>globalThis.__project6581Test?.ready?.(),null,{timeout:120000});
  await page.evaluate(()=>globalThis.__project6581Test.panic());

  // 1. MIDI on: the app picks the Launchkey's MIDI In.
  await page.evaluate(()=>{const box=document.getElementById('midiEnable');box.checked=true;box.dispatchEvent(new Event('change'))});
  await page.waitForFunction(()=>/Launchkey/.test(document.getElementById('midiPort')?.selectedOptions?.[0]?.textContent??''),null,{timeout:10000});
  const portName=await page.evaluate(()=>document.getElementById('midiPort').selectedOptions[0].textContent);
  check('MIDI connects to the Launchkey MIDI In',/MIDI In/.test(portName),portName);

  // One SID, one note at a time: Mono, unison 1, keyboard on SID 1, Root Arp off.
  await page.evaluate(()=>{
   const set=(id,value)=>{const el=document.getElementById(id);if(!el)return;el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}))};
   set('voiceAssign','mono');set('unisonCount','1');set('keyboardRoute','sid1');
   const arp=document.getElementById('arpOn');
   if(arp?.checked){arp.checked=false;arp.dispatchEvent(new Event('change',{bubbles:true}))}
  });
  await delay(300);
  const capture=async(ms,script)=>{
   const recording=page.evaluate(ms=>globalThis.__project6581Test.capturePcmWav(ms).then(r=>Array.from(r.bytes)),ms);
   await delay(60);
   await script();
   const bytes=Buffer.from(await recording);
   const decoded=decodeWavMonoPcm(bytes);
   return {...decoded,bytes};
  };
  const lk=(method,...a)=>page.evaluate(({method,a})=>globalThis.__launchkey[method](...a),{method,a});
  // One note held for its whole recording, from silence.
  const captureHeld=async(down,up)=>{
   await page.evaluate(()=>globalThis.__project6581Test.panic());
   const recording=await capture(900,down);
   await up();
   return recording;
  };
  const workletMessages=()=>page.evaluate(()=>globalThis.__workletMessages.splice(0));
  await workletMessages();

  // 2. Key velocity: a soft note, then a hard one (so no tail of the hard one is under the soft one).
  const softKey=await captureHeld(()=>lk('keyDown',60,25),()=>lk('keyUp',60));
  const hardKey=await captureHeld(()=>lk('keyDown',60,127),()=>lk('keyUp',60));
  const levels=(await workletMessages()).filter(m=>m.type==='key-level'&&m.chip===0).map(m=>Math.round(m.level*100)/100);
  const loud=loudestRms(hardKey),soft=loudestRms(softKey);
  check('key velocity → SID 1 level',levels.includes(1)&&levels.some(l=>Math.abs(l-25/127)<0.01),'levels '+levels.join(', '));
  check('soft key is quieter in the recording',soft>0&&soft<loud*0.6,'RMS hard '+loud.toFixed(4)+', soft '+soft.toFixed(4));

  // 2b. Chord mode: every chord note plays at the key's velocity.
  const chordOn=await page.evaluate(()=>{const button=document.getElementById('chordToggle');
   if(!button)return false;if(button.getAttribute('aria-pressed')!=='true')button.click();return button.getAttribute('aria-pressed')==='true'});
  if(chordOn){
   await page.evaluate(()=>{const el=document.getElementById('voiceAssign');el.value='poly';el.dispatchEvent(new Event('change',{bubbles:true}))});
   await delay(200);await workletMessages();
   await lk('keyDown',60,40);await delay(200);await lk('keyUp',60);await delay(200);
   const chordLevels=(await workletMessages()).filter(m=>m.type==='key-level').map(m=>Math.round(m.level*100)/100);
   check('chord mode: the chord plays at the key\'s velocity',chordLevels.some(l=>Math.abs(l-40/127)<0.01),'levels '+chordLevels.join(', '));
   await page.evaluate(()=>{
    const button=document.getElementById('chordToggle');
    if(button.getAttribute('aria-pressed')==='true')button.click();
    const el=document.getElementById('voiceAssign');el.value='mono';el.dispatchEvent(new Event('change',{bubbles:true}));
   });
   await delay(200);
  }else check('chord mode turns on (#chordToggle)',false);

  // 3. Drum pad velocity (Standalone): pad 1 = Kick on channel 10.
  const softPad=await captureHeld(()=>lk('padDown',1,25),()=>lk('padUp',1));
  const hardPad=await captureHeld(()=>lk('padDown',1,127),()=>lk('padUp',1));
  const hardHit=loudestRms(hardPad),softHit=loudestRms(softPad);
  check('soft pad hit is quieter than a hard one',softHit>0&&softHit<hardHit*0.8,'RMS hard '+hardHit.toFixed(4)+', soft '+softHit.toFixed(4));

  // 4. Pad pressure → aftertouch in the worklet, 0 on release.
  await workletMessages();
  await lk('keyDown',64,100);
  await lk('padPressure',1,127);await delay(150);
  await lk('padPressure',1,0);await delay(150);
  await lk('keyUp',64);
  const at=(await workletMessages()).filter(m=>m.type==='aftertouch');
  check('pad pressure reaches the worklet as aftertouch',at.some(m=>m.pressure===1&&m.chips.includes(0))&&at.at(-1)?.pressure===0,
   'pressures '+at.map(m=>m.pressure).join(', '));

  // 5. DAW mode: pad LEDs in lane colours; a hit blinks white.
  await lk('clearSent');
  const dawAvailable=await page.evaluate(()=>{const box=document.getElementById('midiDawMode');return Boolean(box&&!box.disabled)});
  if(dawAvailable){
   await page.evaluate(()=>{const box=document.getElementById('midiDawMode');box.checked=true;box.dispatchEvent(new Event('change'))});
   await delay(300);
   const daw=await page.evaluate(()=>globalThis.__launchkey.state.daw);
   check('DAW mode on (9F 0C 7F sent and echoed)',daw===true);
   // Pad lights need the Pad LEDs pref; turn it on if it isn't.
   await page.evaluate(()=>{const box=document.getElementById('midiPadLeds');if(box&&!box.checked){box.checked=true;box.dispatchEvent(new Event('change'))}});
   await delay(300);
   const leds=await page.evaluate(()=>globalThis.__launchkey.ledMessages());
   const colourOf=note=>leds.filter(m=>m[0]===0x99&&m[1]===note).at(-1)?.[2];
   const lanes=[40,41,42,43].map(colourOf);
   check('Drum-layout pads 1–4 lit on channel 10',lanes.every(c=>c>0),'colours '+lanes.join(', '));
   await lk('clearSent');
   await lk('padDown',1,100);await delay(30);
   const blink=await page.evaluate(()=>globalThis.__launchkey.ledMessages());
   await lk('padUp',1);await delay(200);
   const after=await page.evaluate(()=>globalThis.__launchkey.ledMessages());
   check('a pad hit blinks white, then shows its colour again',blink.some(m=>m[0]===0x99&&m[1]===40&&m[2]===3)&&after.at(-1)?.[2]===lanes[0],
    'messages '+JSON.stringify(after.filter(m=>m[1]===40)));
   // 6. DAW mode pad pressure arrives on DAW In.
   await workletMessages();
   await lk('keyDown',64,100);
   await lk('padPressure',1,127);await delay(150);
   await lk('padPressure',1,0);await delay(150);
   await lk('keyUp',64);
   const dawAt=(await workletMessages()).filter(m=>m.type==='aftertouch');
   check('DAW mode: pad pressure (DAW In) reaches the worklet',dawAt.some(m=>m.pressure===1),'pressures '+dawAt.map(m=>m.pressure).join(', '));
   // 6b. Screen: knob 1's name row names the focused SID; with Track focus All, the range (not SID 3).
   const toggle=(id,on)=>page.evaluate(([id,on])=>{const box=document.getElementById(id);
    if(box&&!box.disabled&&box.checked!==on){box.checked=on;box.dispatchEvent(new Event('change'))}return box?.checked},[id,on]);
   const lcdOn=await toggle('midiLcd',true);await delay(400);
   const pickupWas=await page.evaluate(()=>document.getElementById('midiKnobPickup')?.checked);
   await toggle('midiKnobPickup',false);
   // Turns knob 1 and returns the name on the screen (the last one sent), once it matches or after
   // 5 s. The sent messages are not cleared first: a glide still running when the focus changes can
   // send the new name before the knob turns, and the app does not send the same text twice.
   const knobName=async(value,expected)=>{
    await lk('knob',1,value);
    const lastName=()=>page.evaluate(()=>{
     const row=globalThis.__launchkey.sent.daw.filter(m=>m[0]===0xf0&&m[6]===0x07&&m[7]===0x38).at(-1);
     return row?String.fromCharCode(...row.slice(8,-1)):'';
    });
    let name=await lastName();
    for(const end=Date.now()+5000;!expected.test(name)&&Date.now()<end;name=await lastName())await delay(50);
    return name;
   };
   const SID2_NAME=/^SID2\b/,ALL_NAME=/^SID1-3\b/;
   for(let i=0;i<3;i++){await lk('button','trackPrev');await delay(50)}
   await lk('button','trackNext');await delay(100);// SID 2
   const one=await knobName(30,SID2_NAME);
   for(let i=0;i<2;i++){await lk('button','trackNext');await delay(50)}// All
   const all=await knobName(90,ALL_NAME);
   await toggle('midiKnobPickup',Boolean(pickupWas));
   check('screen: knob 1 names SID 2, then SID 1-3 with focus All',lcdOn&&SID2_NAME.test(one)&&ALL_NAME.test(all),
    'SID 2 focus "'+one+'", All "'+all+'"');
  }else check('DAW mode switch available for the Launchkey',false);

  // 7. MAP: the on-screen drum pads show their Launchkey pad, and can be remapped:
  //    tapping one selects it without playing; a Launchkey pad note then plays it.
  await page.evaluate(()=>{const box=document.getElementById('midiDawMode');if(box?.checked){box.checked=false;box.dispatchEvent(new Event('change'))}});
  await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim().toLowerCase()==='pads')?.click());
  await delay(200);
  // MIDI map is in the Studio menu (☰) under UI v2.
  if(await page.$('#ui2StudioMenu')){await page.click('#ui2StudioMenu');await delay(150)}
  await page.click('#midiMapToggle');await delay(400);
  const padTags=await page.evaluate(()=>{
   const pads=[...document.querySelectorAll('.ss-pad[data-lane]')].map(p=>p.getBoundingClientRect());
   return [...document.querySelectorAll('.ss-map-box')].filter(box=>{const r=box.getBoundingClientRect();
    return pads.some(p=>Math.abs(p.left+1-r.left)<2&&Math.abs(p.top+1-r.top)<2)}).map(box=>box.querySelector('.ss-map-tag')?.textContent??'');
  });
  check('MAP: on-screen drum pads tagged with their Launchkey pads',padTags.length===4&&padTags.every(t=>/^Pad \d$/.test(t)),padTags.join(', '));
  const tapSilent=await capture(500,async()=>{await page.click('.ss-pad[data-lane="kick"]');await delay(50)});
  check('MAP: tapping the KICK pad selects it without playing',rms(tapSilent.samples,tapSilent.sampleRate,0,500)<0.002,
   'RMS '+rms(tapSilent.samples,tapSilent.sampleRate,0,500).toFixed(4));
  await lk('padDown',5,100);await delay(50);await lk('padUp',5);await delay(100);
  // Leave map mode with the banner's Done (the toggle sits in the closed Studio menu).
  await page.click('.ss-map-banner__btn:last-child');await delay(200);
  const learned=await captureHeld(()=>lk('padDown',5,127),()=>lk('padUp',5));
  check('a Launchkey pad learned onto KICK plays the kick',loudestRms(learned)>0.005,
   'RMS '+loudestRms(learned).toFixed(4));

  check('no page errors',errors.length===0,errors.slice(0,3).join(' | '));
  if(keepWav){
   await mkdir(keepWav,{recursive:true});
   for(const [name,{bytes}] of Object.entries({'key-soft':softKey,'key-hard':hardKey,'pad-soft':softPad,'pad-hard':hardPad}))
    await writeFile(path.join(keepWav,name+'.wav'),bytes);
  }
 }finally{
  await browser.close();
  server.close();
 }
 const failed=results.filter(r=>!r.ok).length;
 console.log(`\n${results.length-failed}/${results.length} passed`);
 process.exitCode=failed?1:0;
}
main().catch(err=>{console.error(err);process.exit(1)});
