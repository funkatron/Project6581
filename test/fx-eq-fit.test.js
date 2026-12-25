import test from 'node:test';
import assert from 'node:assert/strict';
import {FIT_BANDS_HZ,averageBands,bandLevels,frameLevelDb} from '../src/fx-eq-fit.js';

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
