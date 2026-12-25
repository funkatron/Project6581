import test from 'node:test';
import assert from 'node:assert/strict';
import {eqEngine,onEqEngine,setEqEngine} from '../src/fx-eq-engine.js';

test('EQ engine hand-over: null until set, the engine while set, null again after it goes',()=>{
 assert.equal(eqEngine(),null);
 const engine={createProbe(){},setListen(){},sampleRate:48000};
 setEqEngine(engine);
 assert.equal(eqEngine(),engine);
 setEqEngine(null);
 assert.equal(eqEngine(),null);
 setEqEngine(undefined);
 assert.equal(eqEngine(),null,'no engine is always null');
});

test('EQ engine hand-over: listeners hear each start and each end once, until they stop listening',()=>{
 const heard=[],stop=onEqEngine(engine=>heard.push(engine));
 const engine={createProbe(){},setListen(){},sampleRate:44100};
 setEqEngine(engine);
 setEqEngine(engine);
 setEqEngine(null);
 setEqEngine(null);
 assert.deepEqual(heard,[engine,null]);
 stop();
 setEqEngine(engine);
 assert.equal(heard.length,2);
 setEqEngine(null);
});
