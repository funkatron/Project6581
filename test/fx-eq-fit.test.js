import test from 'node:test';
import assert from 'node:assert/strict';
import {FIT_BANDS_HZ,FIT_BAND_EDGE,averageBands,bandBins,bandLevels,frameLevelDb} from '../src/fx-eq-fit.js';

const FFT_SIZE=8192,BINS=FFT_SIZE/2;
const frameAt=db=>new Float32Array(BINS).fill(db);
const near=(actual,expected,tolerance,message)=>assert.ok(Math.abs(actual-expected)<=tolerance,(message??'')+' got '+actual+', expected '+expected);

test('Fit bands: 28 one-third-octave centres from 31.5 Hz to 16 kHz, rising',()=>{
 assert.equal(FIT_BANDS_HZ.length,28);
 assert.deepEqual([FIT_BANDS_HZ[0],FIT_BANDS_HZ.at(-1)],[31.5,16000]);
 assert.ok(FIT_BANDS_HZ.every((hz,i)=>i===0||hz>FIT_BANDS_HZ[i-1]));
});

test('bandLevels: one loud bin reads its level in the band that holds it, and the other bands stay silent',()=>{
 const sampleRate=48000,frame=frameAt(-200),bin=Math.round(1000*FFT_SIZE/sampleRate);
 frame[bin]=-20;
 const levels=bandLevels(frame,sampleRate,FFT_SIZE),band=FIT_BANDS_HZ.indexOf(1000);
 near(levels[band],-20,0.1,'1 kHz band');
 levels.forEach((db,i)=>{if(i!==band)assert.ok(db<-150,FIT_BANDS_HZ[i]+' Hz band reads '+db)});
});

test('bandLevels: a band is the power sum of its bins, and a silent frame is -Infinity in every band',()=>{
 const sampleRate=48000,levels=bandLevels(frameAt(-60),sampleRate,FFT_SIZE);
 bandBins(sampleRate,FFT_SIZE).forEach(([first,last],band)=>near(levels[band],-60+10*Math.log10(last-first+1),1e-6,FIT_BANDS_HZ[band]+' Hz'));
 assert.ok(bandLevels(frameAt(-Infinity),sampleRate,FFT_SIZE).every(db=>db===-Infinity));
});

test('bandBins: at 48 kHz and 44.1 kHz every band holds at least one bin of its own, inside its edges',()=>{
 for(const sampleRate of [48000,44100]){
  const width=sampleRate/FFT_SIZE;
  bandBins(sampleRate,FFT_SIZE).forEach(([first,last],band)=>{
   const centre=FIT_BANDS_HZ[band];
   assert.ok(first<=last,centre+' Hz at '+sampleRate);
   assert.ok(first*width>=centre/FIT_BAND_EDGE-1e-9&&last*width<=centre*FIT_BAND_EDGE+1e-9,centre+' Hz at '+sampleRate+' stays inside its edges');
  });
 }
});

test('bandLevels: at 96 kHz, where the lowest bands are narrower than a bin, every band still reads a finite level',()=>{
 const levels=bandLevels(frameAt(-60),96000,FFT_SIZE);
 assert.equal(levels.length,28);
 assert.ok(levels.every(Number.isFinite));
 const [first,last]=bandBins(96000,FFT_SIZE)[0];
 assert.equal(first,last,'31.5 Hz takes the one bin nearest it');
 near(first*96000/FFT_SIZE,31.5,96000/FFT_SIZE/2,'that bin');
});

test('bandLevels: a change of sample rate between calls uses the new rate\'s bins',()=>{
 const frame=frameAt(-200);
 frame[Math.round(1000*FFT_SIZE/48000)]=-20;
 const at48=bandLevels(frame,48000,FFT_SIZE),at96=bandLevels(frame,96000,FFT_SIZE);
 near(at48[FIT_BANDS_HZ.indexOf(1000)],-20,0.1);
 near(at96[FIT_BANDS_HZ.indexOf(2000)],-20,0.1,'the same bin is twice the frequency at 96 kHz');
});

test('frameLevelDb: the power sum of the bins',()=>{
 near(frameLevelDb([-20,-20]),-16.99,0.005);
 assert.equal(frameLevelDb([-Infinity,-Infinity]),-Infinity);
});

test('averageBands: the power average of the frames, band by band',()=>{
 const quiet=FIT_BANDS_HZ.map(()=>-40),loud=FIT_BANDS_HZ.map(()=>-20);
 const average=averageBands([loud,quiet]);
 assert.equal(average.length,28);
 average.forEach(db=>near(db,-22.97,0.005));
 assert.ok(averageBands([]).every(db=>db===-Infinity),'no frames is silence');
});
