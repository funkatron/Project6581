import {DEFAULT_DRUMS_TRIM_DB,DRUMS_TRIM_SHIFT_DB,FX_TRIM_MAX_DB,FX_TRIM_MIN_DB} from './fx-chains.js?v=__BUILD_ID__';
import {drumBusVolumeForLane,drumLaneLevelGain} from './drum-lane-trigger.js?v=__BUILD_ID__';

/**
 * Reading data saved with the old per-drum-SID Boost (agents/drum-boost-removal-plan.md).
 *
 * Until 0.169 each drum SID had a Boost of 0, 6, 12, 18 or 24 dB (default 24), applied to the
 * chip's output before the mix. The Boost is gone: the drum SIDs run at unity and the Drums trim
 * lifts the whole drum bus. Old data still carries `outputBoostDb` on its drum SID rows; new data
 * never does, so its presence is what marks data to convert. A conversion keeps the sound:
 *
 * - the Drums trim becomes the old trim (0 when it had none) plus the highest of the boosts;
 * - a drum SID that had a lower boost gets its bus volume (filter.volume, 0–100, in 0.1 steps)
 *   turned down by the difference. Bus volume only sets the level; a lane's level would also
 *   change its decay.
 * - The kick plays its SID's bus volume × 1.1, capped at 100 % (drumBusVolumeForLane). When the
 *   cap held the old kick down, the converted volume is worked out from the capped level, given
 *   the kick lane (SID 4 plays only the kick).
 */
export const OLD_DRUM_BOOSTS_DB=Object.freeze([0,6,12,18,24]);
const OLD_DEFAULT_BOOST_DB=24;

/** The old boosts of drum SID rows, or null when none of them has one (nothing to convert). */
export function oldDrumBoosts(rows){
 if(!Array.isArray(rows)||!rows.some(row=>row&&typeof row==='object'&&row.outputBoostDb!==undefined))return null;
 return rows.map(row=>{
  const value=row?.outputBoostDb===undefined||row?.outputBoostDb===null?OLD_DEFAULT_BOOST_DB:Number(row.outputBoostDb);
  if(!OLD_DRUM_BOOSTS_DB.includes(value))throw new RangeError('Drum outputBoostDb must be one of '+OLD_DRUM_BOOSTS_DB.join(', '));
  return value;
 });
}

const tenth=value=>Math.round(value*10)/10;

/**
 * A drum SID row without its boost; its filter volume turned down by (top − boost) dB.
 * `kickLane`: the kick lane, when the row is SID 4 (the kick's cap, above).
 */
export function convertDrumRow(row,boost,top,kickLane=null){
 const {outputBoostDb:_boost,...rest}=row;
 if(!rest.filter||typeof rest.filter!=='object'||boost===top)return rest;
 const volume=Number(rest.filter.volume);
 if(!Number.isFinite(volume))return rest;
 const ratio=10**((boost-top)/20);
 const kickGain=kickLane?drumLaneLevelGain(kickLane)*1.1:0;
 const next=kickGain>0?Math.min(100,drumBusVolumeForLane({volume},kickLane,'kick')*ratio/kickGain):volume*ratio;
 return {...rest,filter:{...rest.filter,volume:tenth(next)}};
}

/**
 * The Drums trim that replaces boosts topping at `top`, on a chain whose trim was `oldTrim`.
 * Boost data is always from before the level retune (agents/level-retune-plan.md), so the trim
 * also comes down by DRUMS_TRIM_SHIFT_DB here, and nowhere else for such data.
 */
export function convertedDrumsTrim(oldTrim,top){
 const base=oldTrim===undefined||oldTrim===null?0:Number(oldTrim);
 const next=(Number.isFinite(base)?base:0)+top-DRUMS_TRIM_SHIFT_DB;
 return Math.max(FX_TRIM_MIN_DB,Math.min(FX_TRIM_MAX_DB,tenth(next)));
}

/**
 * Converts drum SID rows (SID 4, 5, 6) that carry boosts. Returns {rows, top, boosts} (rows
 * without `outputBoostDb`, volumes scaled), or null when the rows hold no boost. `kickLane`:
 * the kit's kick lane, if known.
 */
export function convertDrumBoosts(rows,{kickLane=null}={}){
 const boosts=oldDrumBoosts(rows);
 if(!boosts)return null;
 const top=Math.max(...boosts);
 return {rows:rows.map((row,i)=>convertDrumRow(row,boosts[i],top,i===0?kickLane:null)),top,boosts};
}

export {DEFAULT_DRUMS_TRIM_DB};
