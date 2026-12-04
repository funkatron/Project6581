import test from 'node:test';
import assert from 'node:assert/strict';
import {valueToPos,posToValue,snapValue,createRelativeDrag,FINE_FACTOR} from '../src/ui2/fader-math.js';

const close=(a,b,eps=1e-9)=>assert.ok(Math.abs(a-b)<=eps,a+' ≈ '+b);

test('linear: ends, middle and every step round-trip',()=>{
 const range={min:0,max:15,step:1};
 assert.equal(valueToPos(0,range),0);
 assert.equal(valueToPos(15,range),1);
 close(valueToPos(7.5,range),0.5);
 for(let v=0;v<=15;v++)assert.equal(posToValue(valueToPos(v,range),range),v);
});

test('linear with a negative minimum and decimal step',()=>{
 const range={min:-50,max:50,step:0.5};
 assert.equal(posToValue(0.5,range),0);
 for(let v=-50;v<=50;v+=0.5)assert.equal(posToValue(valueToPos(v,range),range),v);
});

test('log: equal ratios get equal travel and every step round-trips (cutoff, tone)',()=>{
 const tone={min:400,max:14000,step:1,curve:'log'};
 close(valueToPos(400,tone),0);
 close(valueToPos(14000,tone),1);
 close(valueToPos(Math.sqrt(400*14000),tone),0.5);
 const cutoff={min:30,max:12000,step:1,curve:'log'};
 for(let v=30;v<=12000;v+=37)assert.equal(posToValue(valueToPos(v,cutoff),cutoff),v);
 assert.throws(()=>valueToPos(1,{min:0,max:10,curve:'log'}),RangeError);
});

test('db: bottom is silence, top is max, -6 dB sits 10 % below the top',()=>{
 const gain={min:0,max:1,step:0.001,curve:'db'};
 assert.equal(valueToPos(0,gain),0);
 assert.equal(posToValue(0,gain),0);
 assert.equal(valueToPos(1,gain),1);
 close(valueToPos(0.5011872,gain),0.9,1e-6);
 for(const v of [0.002,0.01,0.1,0.25,0.5,0.75,1])close(posToValue(valueToPos(v,gain),gain),v,0.0006);
 assert.equal(valueToPos(0.001,gain),0,'-60 dB and below sit at the bottom (silence)');
});

test('snapValue clamps, snaps from min and keeps clean decimals',()=>{
 assert.equal(snapValue(0.30000000000000004,{min:0,max:1,step:0.1}),0.3);
 assert.equal(snapValue(99,{min:0,max:10,step:1}),10);
 assert.equal(snapValue(-1,{min:0,max:10,step:1}),0);
 assert.equal(snapValue(1.26,{min:0.1,max:12,step:0.1}),1.3);
 assert.equal(snapValue(7,{min:1,max:8,step:2}),7);
 assert.equal(snapValue(8,{min:1,max:8,step:2}),7,'never above max');
});

test('relative drag: no jump on touch, travel maps to full range, clamped at the ends',()=>{
 const range={min:0,max:100,step:1};
 const drag=createRelativeDrag({value:40,travel:108,range});
 assert.equal(drag.move(0),40,'touching does not change the value');
 assert.equal(drag.move(-54),90,'half the travel upwards adds half the range');
 assert.equal(drag.move(-500),100);
 assert.equal(drag.move(500),0);
});

test('relative drag: small moves accumulate across a step instead of being lost to snapping',()=>{
 const drag=createRelativeDrag({value:0,travel:1000,range:{min:0,max:10,step:1}});
 let value=0;
 for(let dy=-10;dy>=-100;dy-=10)value=drag.move(dy);
 assert.equal(value,1);
});

test('relative drag: fine mode moves ¼ as far and switching it never jumps the value',()=>{
 const range={min:0,max:100,step:0.1};
 const drag=createRelativeDrag({value:50,travel:100,range});
 assert.equal(drag.move(-20),70);
 drag.setFine(true);
 assert.equal(drag.fine,true);
 assert.equal(drag.move(-20),70,'switching to fine keeps the value');
 assert.equal(drag.move(-60),70+40*FINE_FACTOR);
 drag.setFine(false);
 assert.equal(drag.move(-60),80,'switching back keeps the value');
 assert.equal(drag.move(-70),90);
});

test('relative drag works in position space for log faders',()=>{
 const range={min:100,max:10000,step:1,curve:'log'};
 const drag=createRelativeDrag({value:1000,travel:100,range});
 assert.equal(drag.move(-50),10000);
 assert.equal(drag.move(50),100);
 assert.equal(drag.move(0),1000);
});
