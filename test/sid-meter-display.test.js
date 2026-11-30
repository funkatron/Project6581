import test from 'node:test';
import assert from 'node:assert/strict';
import {
 METER_LOG_FLOOR,
 METER_LOG_FLOOR_CHIP,
 METER_LOG_REFERENCE,
 METER_LOG_REFERENCE_MASTER,
 meterDisplayFraction,
 meterDisplayMasterFraction,
 meterDisplayHeight,
} from '../src/sid-meter-display.js';

test('log meter maps quiet and loud SID peaks across the strip', () => {
 assert.equal(meterDisplayFraction(0), 0);
 assert.equal(meterDisplayFraction(METER_LOG_FLOOR_CHIP), 0);
 assert.equal(meterDisplayHeight(METER_LOG_REFERENCE), '100.0%');
 assert.equal(meterDisplayHeight(1), '100.0%');

 const hiss = meterDisplayFraction(0.005);
 const quiet = meterDisplayFraction(0.03);
 const loud = meterDisplayFraction(0.12);
 assert.ok(hiss > 0.15 && hiss < 0.3, `hiss band ${hiss}`);
 assert.ok(quiet > 0.55 && quiet < 0.75, `quiet band ${quiet}`);
 assert.ok(loud > 0.88, `loud band ${loud}`);
 assert.ok(loud > quiet + 0.25);
 assert.ok(meterDisplayFraction(METER_LOG_FLOOR) > hiss);
});

test('reference constants match documented calibration', () => {
 assert.ok(METER_LOG_REFERENCE > METER_LOG_FLOOR);
 assert.ok(METER_LOG_FLOOR_CHIP < METER_LOG_FLOOR);
 assert.ok(METER_LOG_FLOOR_CHIP > 0.001);
 assert.ok(METER_LOG_REFERENCE_MASTER < METER_LOG_REFERENCE);
});

test('master meter reaches full on realistic loud PCM peaks', () => {
 assert.equal(meterDisplayMasterFraction(0), 0);
 assert.equal(meterDisplayMasterFraction(0.08), 1);
 assert.ok(meterDisplayMasterFraction(0.068) >= 0.98);
 assert.ok(meterDisplayMasterFraction(0.045) > 0.75 && meterDisplayMasterFraction(0.045) < 0.95);
 assert.ok(meterDisplayMasterFraction(0.028) > 0.5 && meterDisplayMasterFraction(0.028) < 0.7);
 assert.ok(meterDisplayMasterFraction(0.018) > 0.3);
});