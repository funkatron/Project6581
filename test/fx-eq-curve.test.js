import test from 'node:test';
import assert from 'node:assert/strict';
import {biquadCoefficients,biquadGainDb,dbAtY,eqResponseDb,hzAtX,logFrequencies,shelfQBells,xAtHz,yAtDb} from '../src/fx-eq-curve.js';
import {defaultFxEq} from '../src/fx-eq.js';

const RATE=48000;
const near=(actual,expected,tolerance,message)=>assert.ok(Math.abs(actual-expected)<=tolerance,(message??'')+' got '+actual+', expected '+expected);
const gain=(type,freq,db,q,hz)=>biquadGainDb(biquadCoefficients(type,freq,db,q,RATE),hz,RATE);

test('one band: the plan\'s test values at 48 kHz, within 0.001 dB',()=>{
 near(gain('peaking',1000,-6,1,1000),-6,0.001,'bell at its centre');
 near(gain('peaking',1000,-6,1,100),-0.065,0.001,'bell a decade below');
 near(gain('lowshelf',120,6,1,120),3,0.001,'low shelf at its corner');
 near(gain('lowshelf',120,6,1,20),5.995,0.001,'low shelf well below');
 near(gain('highshelf',6000,-9,1,6000),-4.5,0.001,'high shelf at its corner');
 for(const type of ['lowshelf','peaking','highshelf'])for(const hz of [20,1000,15000])near(gain(type,1000,0,1,hz),0,1e-9,type+' at 0 dB');
});

test('an unknown filter type is refused',()=>{
 assert.throws(()=>biquadCoefficients('notch',1000,0,1,RATE),RangeError);
});

test('the default EQ is flat at every frequency',()=>{
 for(const db of eqResponseDb(defaultFxEq(),logFrequencies(128),RATE))near(db,0,1e-9);
});

test('two bands add up: the response equals the sum of each band alone',()=>{
 const frequencies=logFrequencies(64);
 const low={...defaultFxEq(),lowGain:6,lowFreq:200},mid={...defaultFxEq(),midGain:-9,midFreq:800,midQ:2.5};
 const both=eqResponseDb({...low,midGain:mid.midGain,midFreq:mid.midFreq,midQ:mid.midQ},frequencies,RATE);
 const a=eqResponseDb(low,frequencies,RATE),b=eqResponseDb(mid,frequencies,RATE);
 both.forEach((db,i)=>near(db,a[i]+b[i],1e-9,'at '+frequencies[i]+' Hz'));
});

/** A shelf with a Q, straight from the filter cookbook: what the node's shelf and the two bells must add up to. */
function shelfWithQ(type,freq,db,q){
 const A=10**(db/40),w=2*Math.PI*freq/RATE,c=Math.cos(w),r=Math.sqrt(A)*Math.sin(w)/q,s=type==='lowshelf'?1:-1;
 return [A*((A+1)-s*(A-1)*c+r),s*2*A*((A-1)-s*(A+1)*c),A*((A+1)-s*(A-1)*c-r),(A+1)+s*(A-1)*c+r,-s*2*((A-1)+s*(A+1)*c),(A+1)+s*(A-1)*c-r];
}
test('a shelf with a Q is exact: the plain shelf and its two bells equal the cookbook\'s shelf with that Q',()=>{
 const frequencies=logFrequencies(64);
 for(const [band,type,freqs] of [['low','lowshelf',[30,120,600]],['high','highshelf',[1500,6000,16000]]])
  for(const freq of freqs)for(const db of [-12,-3.5,0,6,12])for(const q of [0.3,0.6,0.7,1,2]){
   const drawn=eqResponseDb({...defaultFxEq(),[band+'Freq']:freq,[band+'Gain']:db,[band+'Q']:q},frequencies,RATE);
   const exact=shelfWithQ(type,freq,db,q/0.7*Math.SQRT1_2);
   drawn.forEach((value,i)=>near(value,biquadGainDb(exact,frequencies[i],RATE),1e-6,[type,freq,db,q,frequencies[i]].join(' ')));
  }
});

test('a shelf\'s bells are flat at the default Q, and cancel out when the shelf has no gain',()=>{
 for(const bell of shelfQBells('lowshelf',120,9,0.7,RATE))assert.equal(Math.abs(bell.gain),0);
 const [a,b]=shelfQBells('highshelf',6000,0,2,RATE);
 near(a.freq,b.freq,1e-9);near(a.gain,-b.gain,1e-9);assert.equal(a.q,b.q);
 assert.ok(Math.abs(a.gain)>3,'they do have a gain');
});

test('enabled is ignored: the caller decides whether to draw the curve',()=>{
 const eq={...defaultFxEq(),midGain:-6};
 assert.deepEqual(eqResponseDb({...eq,enabled:true},[1000],RATE),eqResponseDb({...eq,enabled:false},[1000],RATE));
});

test('logFrequencies: from 20 Hz to 20 kHz, an equal ratio apart',()=>{
 const list=logFrequencies(128);
 assert.equal(list.length,128);
 near(list[0],20,1e-9);
 near(list.at(-1),20000,1e-6);
 near(list[2]/list[1],list[1]/list[0],1e-9);
 assert.deepEqual(logFrequencies(1),[20]);
});

test('axes: Hz and dB go to a position and back',()=>{
 for(const hz of [20,1000,20000])near(hzAtX(xAtHz(hz,600),600),hz,1e-6);
 assert.equal(xAtHz(20,600),0);
 near(xAtHz(20000,600),600,1e-9);
 for(const db of [-15,-6,0,12,15])near(dbAtY(yAtDb(db,180,15),180,15),db,1e-9);
 assert.equal(yAtDb(15,180,15),0,'the top of the range is the top of the axis');
 assert.equal(yAtDb(0,180,15),90);
 assert.equal(yAtDb(-15,180,15),180);
});
