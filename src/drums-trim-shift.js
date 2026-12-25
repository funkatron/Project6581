import {lowerOldDrumsTrim} from './fx-chains.js?v=__BUILD_ID__';
import {DRUM_ENGINE_INDEX} from './sid-engines.js?v=__BUILD_ID__';

/**
 * Drums trims saved before the level retune (agents/level-retune-plan.md, L2.4), lowered by
 * DRUMS_TRIM_SHIFT_DB. For the storage and file readers only, on the raw data, before it is
 * validated: the validators run on data in memory many times and must never shift.
 *
 * Data saved with the old drum Boost (`outputBoostDb` on its drum SID rows, src/drum-boost.js)
 * is left alone here: converting the boosts lowers its trim (convertedDrumsTrim), and lowering
 * it here as well would shift it twice. Each `boosted…` check below mirrors the rows that
 * validator converts.
 *
 * Every function returns a copy. A trim that is missing stays missing: the validators give it
 * DEFAULT_DRUMS_TRIM_DB, which is already on the new scale.
 */

const isObject=value=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);

/** True when any of the rows carries an old drum Boost. */
export function hasBoost(rows){
 return Array.isArray(rows)&&rows.some(row=>isObject(row)&&row.outputBoostDb!==undefined);
}

/** `holder` with its `trim` lowered, when it has a numeric one. */
function lowerTrim(holder){
 return holder.trim===undefined?holder:{...holder,trim:lowerOldDrumsTrim(holder.trim)};
}

/** A kit (src/drum-kits.js) saved before the retune: `trim` and `fx.trim` lowered. */
export function lowerOldKit(kit){
 if(!isObject(kit)||hasBoost(kit.sids))return kit;
 const next=lowerTrim(kit);
 return isObject(kit.fx)?{...next,fx:lowerTrim(kit.fx)}:next;
}

/** A groove (src/drum-groove.js) saved before the retune: `drumFx.trim` and `drumTrim` lowered. */
export function lowerOldGroove(groove){
 if(!isObject(groove))return groove;
 // convertGrooveBoosts reads the three SID rows when the groove has them, else SID 4's slice.
 const sids=Array.isArray(groove.drumSids)&&groove.drumSids.length===3?groove.drumSids:null;
 if(sids?hasBoost(sids):hasBoost([groove.drumEngine]))return groove;
 const next={...groove};
 if(isObject(groove.drumFx))next.drumFx=lowerTrim(groove.drumFx);
 if(groove.drumTrim!==undefined)next.drumTrim=lowerOldDrumsTrim(groove.drumTrim);
 return next;
}

/**
 * Preset settings (src/preset-library.js) saved before the retune: `sound.fx.drums.trim`
 * lowered. An effects block from before v7 (one chain, no `drums` key) holds no Drums trim and
 * is left as it is.
 */
export function lowerOldPresetSettings(settings){
 const drums=settings?.sound?.fx?.drums;
 if(!isObject(drums))return settings;
 // convertPresetDrumBoosts reads SID 4–6, or the one drum engine of a four-engine preset.
 const engines=Array.isArray(settings.sound.engines)?settings.sound.engines:[];
 const drumRows=engines.slice(DRUM_ENGINE_INDEX,DRUM_ENGINE_INDEX+3);
 if((drumRows.length===1||drumRows.length===3)&&hasBoost(drumRows))return settings;
 return {...settings,sound:{...settings.sound,fx:{...settings.sound.fx,drums:lowerTrim(drums)}}};
}
