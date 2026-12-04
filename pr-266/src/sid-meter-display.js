/**
 * Logarithmic rainbow meter mapping for per-chip peaks from WASM (0–1 normalized).
 * Each peak is that chip's share of the mix. A loud voice still fills the strip
 * near 0.13. The chip floor is lower than the header so a quiet share is visible.
 */
const DB = (level) => 20 * Math.log10(level);

/** ~−42 dBFS: header meter bottom. */
export const METER_LOG_FLOOR = 0.008;

/**
 * ~−54 dBFS. Chip peaks are each chip's share of the mix, so a hiss the
 * header meter already shows can sit under the header floor on every strip.
 */
export const METER_LOG_FLOOR_CHIP = 0.002;

/** ~−18 dBFS: per-chip strip calibration (WASM chip peaks). */
export const METER_LOG_REFERENCE = 0.13;

/** Master PCM peaks ~0.04–0.12; reference above typical mix so the bar keeps headroom. */
export const METER_LOG_REFERENCE_MASTER = 0.072;
export const METER_MASTER_INPUT_GAIN = 1.05;

function logMeterFraction(level, reference, floor) {
 const value = Number(level);
 if (!Number.isFinite(value) || value <= floor) return 0;
 const clamped = Math.min(1, value);
 if (clamped >= reference) return 1;
 const dbFloor = DB(floor);
 const dbSpan = DB(reference) - dbFloor;
 return Math.max(0, Math.min(1, (DB(clamped) - dbFloor) / dbSpan));
}

/** @param {number} level Normalized peak 0–1. Chip share of the mix. */
export function meterDisplayFraction(level) {
 return logMeterFraction(level, METER_LOG_REFERENCE, METER_LOG_FLOOR_CHIP);
}

/** Header master loudness from mixed PCM (hotter mapping than chip telemetry). */
export function meterDisplayMasterFraction(level) {
 const boosted = Math.min(1, Math.max(0, Number(level) || 0) * METER_MASTER_INPUT_GAIN);
 return logMeterFraction(boosted, METER_LOG_REFERENCE_MASTER, METER_LOG_FLOOR);
}

export function meterDisplayHeight(level) {
 return `${(meterDisplayFraction(level) * 100).toFixed(1)}%`;
}

export function meterDisplayWidth(level) {
 return meterDisplayHeight(level);
}

/** Split a mono chip peak (post-pan bus telemetry) into L/R for meter display. */
export function chipPanStereoPeaks(monoPeak, panPercent) {
 const peak = Math.max(0, Number(monoPeak) || 0);
 const clamped = Math.max(-1, Math.min(1, (Number(panPercent) || 0) / 100));
 const angle = (clamped + 1) * 0.25 * Math.PI;
 const leftGain = Math.cos(angle);
 const rightGain = Math.sin(angle);
 const dominant = Math.max(leftGain, rightGain, 1e-6);
 const scale = peak / dominant;
 return {left: scale * leftGain, right: scale * rightGain};
}

export function meterDisplayMasterWidth(level) {
 return `${(meterDisplayMasterFraction(level) * 100).toFixed(1)}%`;
}