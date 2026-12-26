import test from 'node:test';
import assert from 'node:assert/strict';
import {FIT_BANDS_HZ,FIT_CAPTURE_MS,FIT_FRAME_MS,FIT_MIN_FRAMES,FIT_PRESENT_DB,averageBands,bandLevels,createFitCapture,fitSuggestion,frameLevelDb,
 suggestEqFit,withoutEq} from '../src/fx-eq-fit.js';
import {defaultFxEq,validateFxEq} from '../src/fx-eq.js';
import {BUS_OUTPUT_GAIN_DB} from '../src/fx-chains.js';

const FFT_SIZE=8192,BINS=FFT_SIZE/2;
const near=(actual,expected,tolerance,message)=>assert.ok(Math.abs(actual-expected)<=tolerance,(message??'')+' '+actual+' is not '+expected);
const frame=(fill,bins={})=>{const levels=new Float32Array(BINS).fill(fill);for(const [bin,db] of Object.entries(bins))levels[bin]=db;return levels};
const binAt=(hz,sampleRate)=>Math.round(hz*FFT_SIZE/sampleRate);

test('band levels: one loud bin is read in its own band and in no other',()=>{
 for(const sampleRate of [44100,48000]){
  for(const hz of [63,1000,10000]){
   const levels=bandLevels(frame(-200,{[binAt(hz,sampleRate)]:-20}),sampleRate,FFT_SIZE);
   assert.equal(levels.length,FIT_BANDS_HZ.length);
   levels.forEach((db,i)=>{
    if(FIT_BANDS_HZ[i]===hz)near(db,-20,0.1,hz+' Hz');
    else assert.ok(db<-150,FIT_BANDS_HZ[i]+' Hz reads '+db);
   });
  }
 }
});

test('band levels: a tone at any band centre is seen in that band, at the usual sample rates',()=>{
 for(const sampleRate of [44100,48000])FIT_BANDS_HZ.forEach((hz,i)=>{
  const levels=bandLevels(frame(-200,{[binAt(hz,sampleRate)]:-20}),sampleRate,FFT_SIZE);
  near(levels[i],-20,0.1,sampleRate+': '+hz+' Hz');
 });
});

test('band levels: two equal bins in a band add up to 3 dB more',()=>{
 const bin=binAt(1000,48000);
 near(bandLevels(frame(-200,{[bin]:-20,[bin+1]:-20}),48000,FFT_SIZE)[FIT_BANDS_HZ.indexOf(1000)],-16.99,0.01);
});

test('band levels: every band has a value where its bins are too wide apart, or end below it',()=>{
 for(const sampleRate of [96000,192000,22050])
  for(const [i,db] of bandLevels(frame(-60),sampleRate,FFT_SIZE).entries())assert.ok(Number.isFinite(db),sampleRate+': '+FIT_BANDS_HZ[i]+' Hz');
});

test('silence is −Infinity in every band, not NaN',()=>{
 const silent=frame(-Infinity);
 assert.ok(bandLevels(silent,48000,FFT_SIZE).every(db=>db===-Infinity));
 assert.equal(frameLevelDb(silent),-Infinity);
 assert.deepEqual(averageBands([[-Infinity],[-Infinity]]),[-Infinity]);
});

test('levels are added and averaged as power',()=>{
 near(frameLevelDb([-20,-20]),-16.99,0.01);
 const [first,second]=averageBands([[-20,-30],[-40,-30]]);
 near(first,-22.97,0.01);
 near(second,-30,1e-9);
 assert.deepEqual(averageBands([]),[]);
});

// ── Fit (E10): synthetic band levels, no audio ──
const SILENT=-200;
/** Band levels: `fill` everywhere, then {hz: db} for single bands. */
const levels=(fill,at={})=>FIT_BANDS_HZ.map(hz=>at[hz]??fill);
/** Band levels by region: under 160 Hz, 160 Hz to 5 kHz, above 5 kHz. */
const regions=(low,mid,high)=>FIT_BANDS_HZ.map(hz=>hz<160?low:hz>5000?high:mid);
const FIELDS_OF={low:['lowGain','lowFreq','lowQ'],mid:['midGain','midFreq','midQ'],high:['highGain','highFreq','highQ']};
/** What every suggestion must hold, whatever fired. */
function checkSuggestion(result,current){
 assert.deepEqual(validateFxEq(result.eq),result.eq,'it is a valid EQ');
 assert.equal(result.eq.enabled,true);
 const reasoned=result.reasons.map(reason=>reason.band);
 assert.ok(reasoned.length>0&&new Set(reasoned).size===reasoned.length,'one reason per band at most');
 for(const reason of result.reasons){
  const gain=result.eq[reason.band+'Gain'];
  assert.ok(gain>=-6&&gain<=3&&gain!==0,reason.band+' gain '+gain);
  assert.equal(reason.db,gain);
  assert.equal(reason.hz,result.eq[reason.band+'Freq']);
 }
 assert.ok(result.reasons.filter(reason=>reason.db>0).length<=1,'one boost at most');
 assert.ok(result.reasons.some(reason=>reason.db<0),'no boost without a cut');
 for(const [band,fields] of Object.entries(FIELDS_OF))if(!reasoned.includes(band))
  for(const field of fields)assert.equal(result.eq[field],current[field],field+' is kept');
}

test('Fit: either side silent suggests nothing, as too quiet',()=>{
 const playing=levels(-30);
 assert.deepEqual(suggestEqFit(levels(SILENT),playing,defaultFxEq()),{eq:null,reason:'quiet'});
 assert.deepEqual(suggestEqFit(playing,levels(-Infinity),defaultFxEq()),{eq:null,reason:'quiet'});
 assert.deepEqual(suggestEqFit(null,playing,defaultFxEq()),{eq:null,reason:'quiet'});
});

test('Fit: the other chain peaks at 63 Hz and the target has less there: a Low cut an octave above it',()=>{
 const target=levels(SILENT,{63:-36}),other=levels(SILENT,{63:-28});
 const current=defaultFxEq(),result=suggestEqFit(target,other,current);
 checkSuggestion(result,current);
 assert.ok(result.eq.lowGain>=-6&&result.eq.lowGain<=-3,'low gain '+result.eq.lowGain);
 assert.equal(result.eq.lowFreq,126);
 assert.deepEqual(result.reasons.map(reason=>reason.band),['low']);
});

test('Fit: both chains strong at 2500 Hz and within 3 dB of each other: a Mid cut there',()=>{
 const target=levels(SILENT,{2500:-20}),other=levels(SILENT,{2500:-22});
 const current=defaultFxEq(),result=suggestEqFit(target,other,current);
 checkSuggestion(result,current);
 assert.equal(result.eq.midFreq,2500);
 assert.ok(result.eq.midGain<=-3,'mid gain '+result.eq.midGain);
 assert.ok(result.eq.midQ>=1);
 assert.equal(result.eq.midQ,4,'one band alone: a narrow cut');
});

test('Fit: the wider the clash, the wider the Mid cut',()=>{
 const wide={1600:-21,2000:-20,2500:-20,3150:-21,4000:-21};
 const result=suggestEqFit(levels(SILENT,wide),levels(SILENT,wide),defaultFxEq());
 assert.equal(result.eq.midQ,1);
 assert.ok([2000,2500].includes(result.eq.midFreq));
});

test('Fit: the target more than 3 dB louder than the other chain in the shared band: no Mid cut',()=>{
 const result=suggestEqFit(levels(SILENT,{2500:-20}),levels(SILENT,{2500:-24}),defaultFxEq());
 assert.deepEqual(result,{eq:null,reason:'no-clash'});
});

test('Fit: spectra that do not overlap suggest nothing, even though every band has room',()=>{
 assert.deepEqual(suggestEqFit(levels(-30),levels(-60),defaultFxEq()),{eq:null,reason:'no-clash'});
 assert.deepEqual(suggestEqFit(regions(SILENT,SILENT,-30),regions(-30,SILENT,SILENT),defaultFxEq()),{eq:null,reason:'no-clash'});
});

test('Fit: a Mid cut, and above 5 kHz the target is 12 dB over the other chain: one boost, on High',()=>{
 const target=regions(SILENT,SILENT,-30).map((db,i)=>FIT_BANDS_HZ[i]===1000?-25:db);
 const other=regions(SILENT,SILENT,-42).map((db,i)=>FIT_BANDS_HZ[i]===1000?-25:db);
 const current=defaultFxEq(),result=suggestEqFit(target,other,current);
 checkSuggestion(result,current);
 assert.ok(result.eq.midGain<0);
 assert.ok(result.eq.highGain>=1.5&&result.eq.highGain<=3,'high gain '+result.eq.highGain);
 const boosts=result.reasons.filter(reason=>reason.db>0);
 assert.deepEqual(boosts.map(reason=>reason.band),['high']);
});

test('Fit: a Mid cut, and room both low and high: only the region with more room gets the boost',()=>{
 const shared={1000:-25};
 const target=FIT_BANDS_HZ.map(hz=>shared[hz]??(hz<160?-28:hz>5000?-28:SILENT));
 const other=FIT_BANDS_HZ.map(hz=>shared[hz]??(hz<160?-38:hz>5000?-44:SILENT));
 const current=defaultFxEq(),result=suggestEqFit(target,other,current);
 checkSuggestion(result,current);
 assert.ok(result.eq.highGain>0);
 assert.equal(result.eq.lowGain,current.lowGain);
 const flipped=suggestEqFit(target,FIT_BANDS_HZ.map(hz=>shared[hz]??(hz<160?-44:hz>5000?-38:SILENT)),current);
 assert.ok(flipped.eq.lowGain>0);
 assert.equal(flipped.eq.highGain,current.highGain);
});

test('Fit: a band that got a cut never gets a boost',()=>{
 // Mid clashes at 1000 Hz and has the most room at 400 Hz: the boost goes elsewhere or nowhere.
 const target=levels(SILENT,{400:-22,1000:-22,8000:-30}),other=levels(SILENT,{1000:-22,8000:-40});
 const current=defaultFxEq(),result=suggestEqFit(target,other,current);
 checkSuggestion(result,current);
 assert.ok(result.eq.midGain<0);
 assert.equal(result.eq.midFreq,1000);
 assert.ok(result.eq.highGain>0,'the High band has room and no cut');
});

test('Fit: a band with no reason keeps the current EQ\'s values, whatever they are',()=>{
 const current={...defaultFxEq(),enabled:false,lowGain:9.5,lowFreq:333,highGain:-11,highFreq:9900,midGain:7,midFreq:440,midQ:6.3};
 const result=suggestEqFit(levels(SILENT,{2500:-20}),levels(SILENT,{2500:-20}),current);
 checkSuggestion(result,current);
 assert.deepEqual(result.reasons.map(reason=>reason.band),['mid']);
 assert.equal(result.eq.midGain,-6,'the same level in the loudest band: the full cut');
});

test('Fit: a shelf it suggests is a plain one, and the other shelf keeps its Q',()=>{
 const current={...defaultFxEq(),lowQ:1.8,highQ:1.6};
 const result=suggestEqFit(levels(SILENT,{100:-30}),levels(SILENT,{100:-12}),current);
 assert.deepEqual(result.reasons.map(reason=>reason.band),['low']);
 assert.equal(result.eq.lowQ,defaultFxEq().lowQ);
 assert.equal(result.eq.highQ,1.6);
});

test('Fit: every suggestion over many made-up spectra is valid and inside the limits',()=>{
 let seed=6581,suggested=0;
 const random=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648;
 for(let round=0;round<400;round++){
  const shape=()=>FIT_BANDS_HZ.map(()=>random()<0.25?SILENT:-70+60*random());
  const current={...defaultFxEq(),lowGain:Math.round(random()*48-24)/2,midQ:Math.round(3+random()*50)/10};
  const result=suggestEqFit(shape(),shape(),current);
  if(!result.eq){assert.ok(['quiet','no-clash'].includes(result.reason));continue}
  suggested++;
  checkSuggestion(result,current);
 }
 assert.ok(suggested>50,'the spectra did exercise the rules: '+suggested);
});

test('withoutEq: an EQ that is off changes nothing; a -6 dB Mid at 1000 Hz, Q 1, raises the 1000 Hz band by 6.000 dB',()=>{
 const bands=levels(-30),eq={...defaultFxEq(),midGain:-6,midFreq:1000,midQ:1};
 assert.equal(withoutEq(bands,eq,48000),bands);
 const flat=withoutEq(bands,{...eq,enabled:true},48000),at=FIT_BANDS_HZ.indexOf(1000);
 near(flat[at],-24,0.0005,'1000 Hz');
 assert.ok(flat[FIT_BANDS_HZ.indexOf(100)]<-29.9&&flat[FIT_BANDS_HZ.indexOf(10000)]<-29.9,'far from the bell nothing moves');
});

// A capture with a fake clock and a fake probe.
const RATE=48000,FRAMES=FIT_CAPTURE_MS/FIT_FRAME_MS;
function fakeCapture({synth,drums,level=()=>0,usable}){
 const queue=[],reads=[];
 let tick=0;
 const capture=createFitCapture({sampleRate:RATE,fftSize:FFT_SIZE,level,usable,
  schedule:(fn,ms)=>queue.push({fn,ms}),
  read(chain,buffer){reads.push(chain);buffer.set((chain==='synth'?synth:drums)(tick))}});
 /** Runs the scheduled frames. Returns how many ran. */
 const run=(count=Infinity)=>{let ran=0;while(queue.length&&ran<count){tick=ran;queue.shift().fn();ran++}return ran};
 return {capture,queue,reads,run};
}
const tone=(hz,db)=>()=>frame(SILENT,{[binAt(hz,RATE)]:db});
const silence=()=>frame(-Infinity);

test('capture: 80 frames of both chains 50 ms apart, then levels as heard',async()=>{
 const {capture,queue,reads,run}=fakeCapture({synth:tone(1000,-20),drums:tone(63,-10),level:chain=>chain==='synth'?-6:3});
 assert.equal(queue.length,1,'the first frame waits its turn');
 assert.equal(queue[0].ms,FIT_FRAME_MS);
 assert.equal(run(),FRAMES);
 assert.equal(reads.length,2*FRAMES);
 const result=await capture.result;
 near(result.synth[FIT_BANDS_HZ.indexOf(1000)],-20-BUS_OUTPUT_GAIN_DB-6,0.1,'synth');
 near(result.drums[FIT_BANDS_HZ.indexOf(63)],-10-BUS_OUTPUT_GAIN_DB+3,0.1,'drums');
 assert.equal(result.synth.length,FIT_BANDS_HZ.length);
});

test('capture: one chain silent, or fewer than 30 frames with both playing, is quiet',async()=>{
 const oneSided=fakeCapture({synth:tone(1000,-20),drums:silence});
 oneSided.run();
 assert.deepEqual(await oneSided.capture.result,{quiet:true});
 const short=n=>fakeCapture({synth:tone(1000,-20),drums:tick=>tick<n?tone(63,-10)():silence()});
 const few=short(FIT_MIN_FRAMES-1),enough=short(FIT_MIN_FRAMES);
 few.run();enough.run();
 assert.deepEqual(await few.capture.result,{quiet:true});
 assert.ok((await enough.capture.result).synth);
 assert.deepEqual(fitSuggestion({quiet:true},'synth',defaultFxEq(),RATE),{eq:null,reason:'quiet'});
});

test('capture: a chain under FIT_PRESENT_DB does not count, and frames that are not usable do not either',async()=>{
 const faint=fakeCapture({synth:tone(1000,-20),drums:tone(63,FIT_PRESENT_DB+BUS_OUTPUT_GAIN_DB-1)});
 faint.run();
 assert.deepEqual(await faint.capture.result,{quiet:true});
 let held=true;
 const during=fakeCapture({synth:tone(1000,-20),drums:tone(63,-10),usable:()=>!held});
 during.run();
 assert.deepEqual(await during.capture.result,{quiet:true},'a band was held for Listen the whole time');
});

test('capture: factory levels are enough to compare, and what an idle chain reads is not',async()=>{
 // Measured in Chrome after the level retune, in dB of the engine's full scale: the quietest kit's median, a held Init chord, an idle chain.
 const KIT=-59,PATCH=-51,IDLE=-111;
 const heard=(synth,drums)=>{const page=fakeCapture({synth:tone(100,synth+BUS_OUTPUT_GAIN_DB),drums:tone(100,drums+BUS_OUTPUT_GAIN_DB)});page.run();return page.capture.result};
 const captured=await heard(PATCH,KIT);
 assert.equal(captured.quiet,undefined);
 const forDrums=fitSuggestion(captured,'drums',defaultFxEq(),RATE);
 assert.ok(forDrums.eq.lowGain<0,'the synth leads the drums at 100 Hz: a Low cut on the drums');
 assert.deepEqual(await heard(PATCH,IDLE),{quiet:true});
 assert.deepEqual(await heard(IDLE,KIT),{quiet:true});
});

test('capture: cancel() stops it and resolves as cancelled',async()=>{
 const {capture,queue,run}=fakeCapture({synth:tone(1000,-20),drums:tone(63,-10)});
 run(10);
 capture.cancel();
 assert.deepEqual(await capture.result,{cancelled:true});
 run();
 assert.equal(queue.length,0,'the frame that was waiting schedules no other');
 assert.deepEqual(fitSuggestion({cancelled:true},'drums',defaultFxEq(),RATE),{eq:null,reason:'quiet'});
});

test('capture to suggestion: the target is the chain named, with its own EQ taken back off',()=>{
 const at=FIT_BANDS_HZ.indexOf(2500);
 const captured={synth:levels(SILENT,{2500:-26}),drums:levels(SILENT,{2500:-21})};
 // Heard, the synth is 5 dB under the drums at 2500 Hz. Its EQ has 6 dB cut there: flat it would be 1 dB over.
 const eq={...defaultFxEq(),enabled:true,midGain:-6,midFreq:2500,midQ:1};
 near(withoutEq(captured.synth,eq,RATE)[at],-20,0.01);
 const forSynth=fitSuggestion(captured,'synth',eq,RATE),forDrums=fitSuggestion(captured,'drums',defaultFxEq(),RATE);
 assert.equal(forSynth.eq.midFreq,2500);
 assert.ok(forSynth.eq.midGain<0);
 assert.deepEqual(forDrums,{eq:null,reason:'no-clash'},'the drums are 5 dB over the synth there: they keep the band');
});

test('capture: with a clock, a late timer is made up for and the frames stay 50 ms apart on average',async()=>{
 let clock=1000;
 const waits=[],queue=[];
 const capture=createFitCapture({sampleRate:RATE,fftSize:FFT_SIZE,level:()=>0,now:()=>clock,read(chain,buffer){buffer.set(tone(1000,-20)())},
  schedule:(fn,ms)=>{waits.push(ms);queue.push(fn)}});
 // Every timer fires 7 ms late.
 while(queue.length){clock+=waits.at(-1)+7;queue.shift()()}
 await capture.result;
 assert.equal(waits.length,FRAMES);
 assert.equal(waits[0],FIT_FRAME_MS);
 assert.ok(waits.slice(1).every(ms=>ms===FIT_FRAME_MS-7),'each wait is shortened by what the last one overran');
 assert.equal(clock-1000,FIT_CAPTURE_MS+7);
});
