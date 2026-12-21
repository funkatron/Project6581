/**
 * Drum SIDs (4–6) take their volume as the engine's output level, not from the chip
 * (drumVolume in residfp-worklet.js), so it need not be cut to the $D418 nibble's 16 steps.
 * Register $19 (POTX, read-only on a real SID) carries where the volume sits inside its nibble
 * step: 0 is half a step under the nibble, 128 the nibble itself, 255 half a step over. The
 * worklet takes the byte for drum chips and never passes it to a chip.
 */
export const VOLUME_FINE_REGISTER = 0x19;
export const VOLUME_FINE_CENTRE = 128;

/** The volume nibble (0–15) and its fine byte (0–255) for a volume of 0–100 %. */
export function volumeRegisters(volumePct) {
  const exact = (Math.max(0, Math.min(100, Number(volumePct) || 0)) * 15) / 100;
  const volume = Math.round(exact);
  const fine = Math.round(VOLUME_FINE_CENTRE + (exact - volume) * 255);
  return {volume, volumeFine: Math.max(0, Math.min(255, fine))};
}

/** The output level (0–1) a volume nibble and its fine byte stand for. */
export function volumeLevel(nibble, fine = VOLUME_FINE_CENTRE) {
  return Math.max(0, Math.min(15, (nibble & 15) + (fine - VOLUME_FINE_CENTRE) / 255)) / 15;
}

/** Map UI filter fields (Hz, 0–100) to SidRegisters.setFilter units. */
export function filterRegistersFromUi(filter) {
  const hz = Number(filter.cutoff);
  const cutoff = Math.round(Math.max(0, Math.min(1, (hz - 50) / 9950)) * 2047);
  const resonancePct = Number(filter.resonance);
  const mode = filter.mode ?? 'lowpass';
  return {
    cutoff,
    resonance: Math.round((resonancePct * 15) / 100),
    mode,
    ...volumeRegisters(filter.volume),
  };
}
