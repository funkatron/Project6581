import {cleanPresetName, validateDrumEngineSlice, validateDrumLfos} from './preset-library.js?v=__BUILD_ID__';
import {
  defaultDrumKit,
  defaultDrumSequence,
  validateDrumKit,
  validateDrumSequence,
} from './drum-step-sequencer.js?v=__BUILD_ID__';
import {validateDrumsFxChain,validateFxTrim} from './fx-chains.js?v=__BUILD_ID__';
import {convertDrumBoosts,convertDrumRow,convertedDrumsTrim} from './drum-boost.js?v=__BUILD_ID__';
import {lowerOldGroove} from './drums-trim-shift.js?v=__BUILD_ID__';

export const DRUM_GROOVE_FORMAT = '6581drum';
/**
 * 2 since the level retune (agents/level-retune-plan.md, L2.4). A version 1 groove holds Drums
 * trims on the old scale: validateDrumGroove lowers them and returns the groove as this version,
 * so validating it again changes nothing.
 */
export const DRUM_GROOVE_VERSION = 2;
export const OLD_TRIM_GROOVE_VERSION = 1;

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

/**
 * SID 4–6 model and bus filter (the kit's per-SID fields, src/drum-kits.js), so a groove
 * brings back the whole kit. Optional: grooves saved before it have only `drumEngine` (SID 4).
 */
function validateOptionalDrumSids(list) {
  if (list === undefined || list === null) return null;
  if (!Array.isArray(list) || list.length !== 3) throw new RangeError('Groove drumSids must list SID 4, 5 and 6');
  return list.map((row, i) => {
    const sid = object(row, 'Groove SID ' + (i + 4));
    const engine = validateDrumEngineSlice({
      model: sid.model,
      filter: object(sid.filter, 'Groove SID ' + (i + 4) + ' filter'),
    });
    return {model: engine.model, filter: {...engine.filter}};
  });
}

/**
 * A groove saved with the old drum Boost (src/drum-boost.js): its SID rows lose their boosts and
 * the Drums trim takes them, on `drumFx` when the groove has one, else as `drumTrim`.
 */
function convertGrooveBoosts(root) {
  const sids = Array.isArray(root.drumSids) && root.drumSids.length === 3 ? root.drumSids.map((row, i) => object(row, 'Groove SID ' + (i + 4))) : null;
  const engine = root.drumEngine === undefined || root.drumEngine === null ? null : object(root.drumEngine, 'drumEngine');
  // The kick lane, for the kick's cap (drum-boost.js): the groove's kit, else the default kit's.
  const kickLane = root.drumKit?.lanes?.kick ?? defaultDrumKit().lanes.kick;
  const converted = sids ? convertDrumBoosts(sids, {kickLane}) : engine ? convertDrumBoosts([engine], {kickLane}) : null;
  if (!converted) return root;
  const {top} = converted;
  const next = {...root};
  if (sids) next.drumSids = converted.rows;
  if (engine) next.drumEngine = convertDrumRow(engine, Number(engine.outputBoostDb ?? 24), top, kickLane);
  if (root.drumFx !== undefined && root.drumFx !== null) next.drumFx = {...object(root.drumFx, 'drumFx'), trim: convertedDrumsTrim(root.drumFx.trim, top)};
  else next.drumTrim = convertedDrumsTrim(undefined, top);
  return next;
}

/** Validate standalone groove file (pattern + kit + optional SID 4 slice + optional SID 4–6 rows). */
export function validateDrumGroove(value) {
  const raw = object(value, 'groove');
  const format = raw.format;
  if (format !== DRUM_GROOVE_FORMAT) throw new RangeError('Groove format must be ' + DRUM_GROOVE_FORMAT);
  const version = Number(raw.version);
  if (version !== DRUM_GROOVE_VERSION && version !== OLD_TRIM_GROOVE_VERSION) throw new RangeError('Unsupported groove version');
  // Lower the raw trims first: the boost check needs the rows as they were saved.
  const root = convertGrooveBoosts(version === OLD_TRIM_GROOVE_VERSION ? lowerOldGroove(raw) : raw);
  const name = cleanPresetName(root.name ?? 'Drum groove');
  const drumSequence = validateDrumSequence(root.drumSequence ?? defaultDrumSequence());
  const drumKit = validateDrumKit(root.drumKit ?? defaultDrumKit());
  let drumEngine = null;
  if (root.drumEngine !== undefined && root.drumEngine !== null) {
    const {outputBoostDb: _boost, ...engine} = object(root.drumEngine, 'drumEngine');
    drumEngine = validateDrumEngineSlice(engine);
  }
  const drumLfos = validateOptionalDrumLfos(root.drumLfos, root.drumLfo);
  const drumSids = validateOptionalDrumSids(root.drumSids);
  // The kit's Drums effect chain (fx-chains plan X1b). None: loading leaves the chain as it is.
  const drumFx = root.drumFx === undefined || root.drumFx === null ? null : validateDrumsFxChain(root.drumFx);
  // The Drums trim of a groove with no Drums chain: a factory groove's kit trim, or an old groove's
  // converted boosts. Null: leave it.
  const drumTrim = drumFx || root.drumTrim === undefined || root.drumTrim === null ? null : validateFxTrim(root.drumTrim);
  return {format: DRUM_GROOVE_FORMAT, version: DRUM_GROOVE_VERSION, name, drumSequence, drumKit, drumEngine, drumLfos, drumSids, drumFx, drumTrim};
}

export function buildDrumGroove({name, drumSequence, drumKit, drumEngine, drumLfos, drumSids, drumFx, drumTrim}) {
  return validateDrumGroove({
    format: DRUM_GROOVE_FORMAT,
    version: DRUM_GROOVE_VERSION,
    name: name ?? drumKit?.name ?? 'Drum groove',
    drumSequence,
    drumKit,
    drumEngine,
    drumLfos,
    drumSids,
    drumFx,
    drumTrim,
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
  if (v.drumSids) out.drumSids = v.drumSids;
  if (v.drumFx) out.drumFx = v.drumFx;
  if (v.drumTrim !== null) out.drumTrim = v.drumTrim;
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