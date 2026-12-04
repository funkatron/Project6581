/**
 * An original repeating PAL pattern. libsidplayfp calls the play routine each
 * vertical blank. Every eighth call loads a step from three independent parts.
 */
export const MUSIC_STEPS = 16;
export const MUSIC_TICKS_PER_STEP = 8;
const LOAD = 0x1000;
const PAL_HZ = 985248;
const TICK = 0x02;
const STEP = 0x03;

const bassNotes = [36, 36, 43, 36, 39, 39, 34, 41, 36, 36, 43, 46, 39, 41, 43, 34];
const melodyNotes = [72, 75, 79, 77, 75, 70, 72, 67, 72, 75, 82, 79, 77, 75, 70, 67];

function sidFrequency(note) {
  return Math.round(440 * 2 ** ((note - 69) / 12) * 2 ** 24 / PAL_HZ);
}

export function createSidLabMusicFixture() {
  const code = [];
  const labels = new Map();
  const references = [];
  function emit(...bytes) { code.push(...bytes); }
  function label(name) { labels.set(name, code.length); }
  function reference(op, target, relative = false) {
    emit(op);
    references.push({ offset: code.length, target, relative });
    emit(0);
    if (!relative) emit(0);
  }
  function write(reg, value) { emit(0xa9, value, 0x8d, reg, 0xd4); }
  function indexed(reg, table) { reference(0xbd, table); emit(0x8d, reg, 0xd4); }

  label('init');
  emit(0xa9, 0, 0x85, TICK, 0x85, STEP);
  write(0x04, 0x40);
  write(0x0b, 0x10);
  write(0x12, 0x80);
  write(0x05, 0x05);
  write(0x06, 0xa4);
  write(0x0c, 0x24);
  write(0x0d, 0x83);
  write(0x13, 0x02);
  write(0x14, 0x05);
  write(0x03, 0x08);
  write(0x0a, 0x06);
  write(0x15, 0x04);
  write(0x17, 0x81); // Resonance and voice 1 through the shared filter.
  write(0x18, 0x1f); // Low-pass, master volume 15.
  emit(0x60);

  label('play');
  emit(0xa5, TICK);
  reference(0xd0, 'otherTick', true);
  emit(0xa6, STEP);
  indexed(0x00, 'bassLo');
  indexed(0x01, 'bassHi');
  indexed(0x02, 'bassWidth');
  indexed(0x07, 'melodyLo');
  indexed(0x08, 'melodyHi');
  indexed(0x09, 'melodyWidth');
  indexed(0x0e, 'noiseLo');
  indexed(0x0f, 'noiseHi');
  indexed(0x16, 'cutoff');
  write(0x04, 0x41);
  indexed(0x0b, 'melodyControl');
  indexed(0x12, 'noiseControl');
  emit(0xe8, 0x8a, 0x29, 0x0f, 0x85, STEP); // INX; wrap steps at 16.
  reference(0x4c, 'advance');

  label('otherTick');
  emit(0xc9, 1);
  reference(0xd0, 'longGates', true);
  write(0x12, 0x80);
  reference(0x4c, 'advance');

  label('longGates');
  emit(0xc9, 6);
  reference(0xd0, 'advance', true);
  write(0x04, 0x40);
  write(0x0b, 0x10);

  label('advance');
  emit(0xa5, TICK, 0x18, 0x69, 1, 0x29, 0x07, 0x85, TICK, 0x60);

  function table(name, values) { label(name); emit(...values); }
  const bass = bassNotes.map(sidFrequency);
  const melody = melodyNotes.map(sidFrequency);
  table('bassLo', bass.map(value => value & 255));
  table('bassHi', bass.map(value => value >> 8));
  table('bassWidth', bass.map((_, step) => step % 4 * 64));
  table('melodyLo', melody.map(value => value & 255));
  table('melodyHi', melody.map(value => value >> 8));
  table('melodyWidth', melody.map((_, step) => 224 - step % 4 * 48));
  table('melodyControl', melody.map((_, step) => step % 4 < 2 ? 0x11 : 0x41));
  table('noiseLo', bass.map(() => 0));
  table('noiseHi', bass.map((_, step) => step % 4 === 0 ? 0x29 : 0x63));
  table('noiseControl', bass.map((_, step) => step % 4 === 2 ? 0x80 : 0x81));
  table('cutoff', bass.map((_, step) => 0x36 + step % 4 * 0x12));

  for (const { offset, target, relative } of references) {
    const address = labels.get(target);
    if (relative) {
      const delta = address - offset - 1;
      if (delta < -128 || delta > 127) throw new Error('Fixture branch is out of range');
      code[offset] = delta & 255;
    } else {
      code[offset] = (LOAD + address) & 255;
      code[offset + 1] = (LOAD + address) >> 8;
    }
  }

  const sid = new Uint8Array(0x7c + code.length);
  const header = new DataView(sid.buffer);
  sid.set([0x50, 0x53, 0x49, 0x44]); // PSID
  header.setUint16(4, 2);
  header.setUint16(6, 0x7c);
  header.setUint16(8, LOAD);
  header.setUint16(10, LOAD + labels.get('init'));
  header.setUint16(12, LOAD + labels.get('play'));
  header.setUint16(14, 1);
  header.setUint16(16, 1);
  header.setUint16(0x76, 0x04); // PAL clock, either SID model.
  sid.set(new TextEncoder().encode('Project6581 three-voice fixture'), 22);
  sid.set(code, 0x7c);
  return sid;
}
