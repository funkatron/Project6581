import {cleanPresetName, validateDrumEngineSlice, validateDrumLfos} from './preset-library.js?v=0.63.10+20261205T190942119Z';
import {
  defaultDrumKit,
  defaultDrumSequence,
  validateDrumEngineBoost,
  validateDrumKit,
  validateDrumSequence,
} from './drum-step-sequencer.js?v=0.63.10+20261205T190942119Z';

export const DRUM_GROOVE_FORMAT = '6581drum';
export const DRUM_GROOVE_VERSION = 1;

function object(v, name) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new TypeError(name + ' must be an object');
  return v;
}

/**
 * Drum LFOs, one per drum SID. A groove saved before E1 has one `drumLfo`,
 * which played on all three drum chips: it loads on all three. None: null.
 */
function validateOptionalDrumLfos(list, legacy) {
  if ((list === undefined || list === null) && (legacy === undefined || legacy === null)) return null;
  return validateDrumLfos(list, legacy);
}

/** Validate standalone groove file (pattern + kit + optional SID 4 slice). */
export function validateDrumGroove(value) {
  const root = object(value, 'groove');
  const format = root.format;
  if (format !== DRUM_GROOVE_FORMAT) throw new RangeError('Groove format must be ' + DRUM_GROOVE_FORMAT);
  const version = Number(root.version);
  if (version !== DRUM_GROOVE_VERSION) throw new RangeError('Unsupported groove version');
  const name = cleanPresetName(root.name ?? 'Drum groove');
  const drumSequence = validateDrumSequence(root.drumSequence ?? defaultDrumSequence());
  const drumKit = validateDrumKit(root.drumKit ?? defaultDrumKit());
  let drumEngine = null;
  if (root.drumEngine !== undefined && root.drumEngine !== null) {
    drumEngine = validateDrumEngineSlice({
      ...object(root.drumEngine, 'drumEngine'),
      outputBoostDb: validateDrumEngineBoost(root.drumEngine.outputBoostDb),
    });
  }
  const drumLfos = validateOptionalDrumLfos(root.drumLfos, root.drumLfo);
  return {format: DRUM_GROOVE_FORMAT, version: DRUM_GROOVE_VERSION, name, drumSequence, drumKit, drumEngine, drumLfos};
}

export function buildDrumGroove({name, drumSequence, drumKit, drumEngine, drumLfos}) {
  return validateDrumGroove({
    format: DRUM_GROOVE_FORMAT,
    version: DRUM_GROOVE_VERSION,
    name: name ?? drumKit?.name ?? 'Drum groove',
    drumSequence,
    drumKit,
    drumEngine,
    drumLfos,
  });
}

export function serializeDrumGroove(groove) {
  const v = validateDrumGroove(groove);
  const out = {
    format: v.format,
    version: v.version,
    name: v.name,
    drumSequence: v.drumSequence,
    drumKit: v.drumKit,
  };
  if (v.drumEngine) out.drumEngine = v.drumEngine;
  if (v.drumLfos) out.drumLfos = v.drumLfos;
  return JSON.stringify(out, null, 2);
}

export function parseDrumGrooveText(text) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SyntaxError('Groove file is not valid JSON');
  }
  return validateDrumGroove(raw);
}