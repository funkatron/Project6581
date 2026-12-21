import {DEFAULT_DRUMS_TRIM_DB,FX_TRIM_MAX_DB,FX_TRIM_MIN_DB} from './fx-chains.js?v=__BUILD_ID__';

/**
 * Reading data saved with the old per-drum-SID Boost (agents/drum-boost-removal-plan.md).
 *
 * Until 0.169 each drum SID had a Boost of 0, 6, 12, 18 or 24 dB (default 24), applied to the
 * chip's output before the mix. The Boost is gone: the drum SIDs run at unity and the Drums trim
 * lifts the whole drum bus. Old data still carries `outputBoostDb` on its drum SID rows; new data
 * never does, so its presence is what marks data to convert. A conversion keeps the sound:
 *
 * - the Drums trim becomes the old trim (0 when it had none) plus the highest of the boosts;
 * - a drum SID that had a lower boost gets its bus volume (filter.volume, 0–100) turned down by
 *   the difference. Bus volume only sets the level; a lane's level would also change its decay.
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

/** A drum SID row without its boost; its filter volume turned down by (top − boost) dB. */
export function convertDrumRow(row,boost,top){
 const {outputBoostDb:_boost,...rest}=row;
 if(!rest.filter||typeof rest.filter!=='object'||boost===top)return rest;
 const volume=Number(rest.filter.volume);
 if(!Number.isFinite(volume))return rest;
 return {...rest,filter:{...rest.filter,volume:Math.round(volume*10**((boost-top)/20))}};
}

/** The Drums trim that replaces boosts topping at `top`, on a chain whose trim was `oldTrim`. */
export function convertedDrumsTrim(oldTrim,top){
 const base=oldTrim===undefined||oldTrim===null?0:Number(oldTrim);
 return Math.max(FX_TRIM_MIN_DB,Math.min(FX_TRIM_MAX_DB,(Number.isFinite(base)?base:0)+top));
}

/**
 * Converts drum SID rows that carry boosts. Returns {rows, top} (rows without `outputBoostDb`,
 * volumes scaled), or null when the rows hold no boost.
 */
export function convertDrumBoosts(rows){
 const boosts=oldDrumBoosts(rows);
 if(!boosts)return null;
 const top=Math.max(...boosts);
 return {rows:rows.map((row,i)=>convertDrumRow(row,boosts[i],top)),top};
}

export {DEFAULT_DRUMS_TRIM_DB};
