import test from 'node:test';
import assert from 'node:assert/strict';
import {createStepGrid} from '../src/step-grid.js';
import {createGridTimer} from '../src/grid-timer.js';
import {fakeClock} from './fixtures/fake-dom.mjs';

test('peek gives the first step that is not past, never one before step 0',()=>{
 const clock=fakeClock(1000),grid=createStepGrid(clock);
 grid.start({ms:125,delayMs:80});
 assert.deepEqual(grid.peek(),{n:0,at:1080});
 clock.advance(80);
 assert.deepEqual(grid.peek(),{n:0,at:1080},'exactly on the step');
 clock.advance(1);
 assert.deepEqual(grid.peek(),{n:1,at:1205});
 assert.equal(clock.pending,0,'nothing ticks');
});

test('delayToGrid: the next step at least the given delay away',()=>{
 const clock=fakeClock(),grid=createStepGrid(clock);
 grid.start({ms:125});
 clock.advance(310);
 assert.deepEqual([grid.delayToGrid(),grid.delayToGrid(50),grid.delayToGrid(70)],[65,65,190]);
 grid.start({ms:100,delayMs:80});
 assert.deepEqual([grid.delayToGrid(),grid.delayToGrid(90)],[80,180],'a delayed start: its first step, not one before it');
});

test('retime moves step 0 and sets the step length',()=>{
 const clock=fakeClock(),grid=createStepGrid(clock);
 grid.start({ms:125});
 clock.advance(260);
 assert.equal(grid.retime({ms:100,firstAt:-30}),true);
 assert.deepEqual([grid.ms,grid.peek()],[100,{n:3,at:270}]);
});

test('stopped: no step, no delay, nothing to retime; bad values are refused',()=>{
 const grid=createStepGrid(fakeClock());
 for(let i=0;i<2;i++){
  assert.deepEqual([grid.running,grid.ms,grid.peek(),grid.delayToGrid(),grid.retime({ms:100,firstAt:0})],[false,null,null,null,false]);
  grid.start({ms:100});assert.equal(grid.running,true);grid.stop();
 }
 assert.throws(()=>grid.start({ms:0}),RangeError);
 assert.throws(()=>grid.start({ms:100,delayMs:-1}),RangeError);
 assert.throws(()=>grid.retime({ms:100,firstAt:NaN}),RangeError);
});

test('agrees with the drums\' ticking grid on the next step and the delay to it, also after a small shift',()=>{
 const clock=fakeClock(),grid=createStepGrid(clock),timer=createGridTimer(clock);
 grid.start({ms:117.647,delayMs:50});
 timer.start({ms:117.647,delayMs:50,onStep(){}});
 for(let i=0;i<40;i++){
  clock.advance(61);
  if(i===20)for(const each of [grid,timer])each.retime({ms:117.647,firstAt:53});
  assert.deepEqual(grid.peek(),timer.peek());
  assert.equal(grid.delayToGrid(50),timer.delayToGrid(50));
 }
});
