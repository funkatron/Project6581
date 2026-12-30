import test from 'node:test';
import assert from 'node:assert/strict';
import {createGuardLight,guardRoundsOff} from '../src/output-guard-light.js';
import {OUTPUT_GUARD_KNEE,OUTPUT_TRIM_DB} from '../src/master-fx.js';

/** The master output peak that reaches the guard exactly at its knee: the output trim comes in between. */
const atKnee=OUTPUT_GUARD_KNEE/10**(OUTPUT_TRIM_DB/20);

test('the guard rounds off a peak over its knee on either side, and nothing under it',()=>{
 assert.equal(guardRoundsOff([0,0]),false);
 assert.equal(guardRoundsOff([atKnee*.999,atKnee*.999]),false);
 assert.equal(guardRoundsOff([atKnee*1.001,0]),true);
 assert.equal(guardRoundsOff([0,atKnee*1.001]),true);
});

test('the light comes on once, stays while peaks keep coming, and goes out a hold after the last',()=>{
 const shown=[],timers=new Map();let id=0;
 const light=createGuardLight(lit=>shown.push(lit),{setTimer:run=>{timers.set(++id,run);return id},clearTimer:key=>timers.delete(key)});
 light.push({output:[.5,.5]});
 assert.deepEqual(shown,[]);
 light.push({output:[1.2,.5]});light.push({output:[1.2,.5]});light.push({output:[.2,.2]});
 assert.deepEqual(shown,[true]);
 assert.equal(timers.size,1,'one timer, from the last loud peak');
 [...timers.values()][0]();
 assert.deepEqual(shown,[true,false]);
 light.push({output:[1.2,1.2]});
 assert.deepEqual(shown,[true,false,true]);
 light.stop();
 assert.equal(timers.size,1,'only the timer that already ran is left');
});
