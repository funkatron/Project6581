import test from 'node:test';
import assert from 'node:assert/strict';
import {beginVisualMeasurement,endVisualMeasurement,timeVisualWork,setVisualPause,visualPaused,threadStatsWindow} from '../src/live-output-telemetry.js';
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

test('threaded render misses are reported for the measurement window, not since start',()=>{
 assert.deepEqual(threadStatsWindow({blocks:13696,missingBlocks:1012},{blocks:15744,missingBlocks:1015}),{blocks:2048,missingBlocks:3});
 assert.equal(threadStatsWindow(null,{blocks:10,missingBlocks:0}),null);
 assert.equal(threadStatsWindow({blocks:5000,missingBlocks:9},{blocks:300,missingBlocks:2}),null,'engine restart resets counters');
});
