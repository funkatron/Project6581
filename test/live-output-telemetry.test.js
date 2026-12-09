import test from 'node:test';
import assert from 'node:assert/strict';
import {beginVisualMeasurement,endVisualMeasurement,timeVisualWork,setVisualPause,visualPaused} from '../src/live-output-telemetry.js';
test('visual measurement records calls only when enabled and pause is reversible',()=>{
 const stats=beginVisualMeasurement();
 try{
  assert.equal(timeVisualWork('meter',()=>42),42);
  timeVisualWork('meter',()=>{});
  assert.equal(stats.meter.calls,2);
  assert.ok(stats.meter.totalMs>=0);
  setVisualPause(true);assert.equal(visualPaused(),true);
 }finally{endVisualMeasurement();setVisualPause(false)}
 timeVisualWork('meter',()=>{});
 assert.equal(stats.meter.calls,2);assert.equal(visualPaused(),false);
});
