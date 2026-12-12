// UI v2 DRUMS page (U5): pure rules for display state. No DOM, no sound.
// Mute/solo state is the drum transport's (lane M/S buttons); the drum SID
// M/S buttons on the page are a view of the same lane flags.
import {DRUM_LANE_IDS} from '../drum-step-sequencer.js?v=0.105.1+20261212T123642685Z';
import {chooseHatLane} from '../drum-voice-policy.js?v=0.105.1+20261212T123642685Z';
import {drumLaneAudible} from '../transport-state.js?v=0.105.1+20261212T123642685Z';

/** Drum SIDs on the page: chip index (0-based engine), SID number, lanes it plays, tint. */
export const DRUM_SIDS=Object.freeze([
 Object.freeze({bus:0,chip:3,sid:4,name:'Kick',lanes:Object.freeze(['kick']),tint:'kick'}),
 Object.freeze({bus:1,chip:4,sid:5,name:'Snare',lanes:Object.freeze(['sn']),tint:'snare'}),
 Object.freeze({bus:2,chip:5,sid:6,name:'Cymbals',lanes:Object.freeze(['ch','oh']),tint:'hat'})
]);

/** Page names for the lanes (v1 shows Kick, Sn, CH, OH). */
export const LANE_NAMES=Object.freeze({kick:'Kick',sn:'Snare',ch:'Closed hat',oh:'Open hat'});
export const LANE_SHORT=Object.freeze({kick:'Kick',sn:'Snare',ch:'CH',oh:'OH'});
export const LANE_TINT=Object.freeze({kick:'kick',sn:'snare',ch:'hat',oh:'hat'});

function flags(source){
 const out={};
 for(const lane of DRUM_LANE_IDS)out[lane]=source?.[lane]===true;
 return out;
}
/** {mute,solo} with a boolean per lane. */
export function normalizeMix(mix){
 return {mute:flags(mix?.mute),solo:flags(mix?.solo)};
}

/** Same rule as playback (transport-state.js drumLaneAudible). */
export function laneAudible(mix,lane){
 return drumLaneAudible({drum:normalizeMix(mix)},lane);
}

/** A SID's M or S is lit only when every lane it plays has that flag (SID 6: both hats). */
export function sidFlag(mix,lanes,kind){
 const set=normalizeMix(mix)[kind];
 return lanes.length>0&&lanes.every(lane=>set[lane]);
}

/**
 * Lanes whose flag must flip when a SID's M or S is tapped: lit → clear all,
 * else set all. Returns only the lanes that change.
 */
export function sidToggleLanes(mix,lanes,kind){
 const set=normalizeMix(mix)[kind];
 const target=!sidFlag(mix,lanes,kind);
 return lanes.filter(lane=>set[lane]!==target);
}

/**
 * Open hat steps that are on but will not sound: the closed hat is on the
 * same step and audible, so it takes the shared hat slot. Uses the playback
 * rule: drop inaudible lanes, then chooseHatLane. grid rows follow DRUM_LANE_IDS.
 * @returns {number[]} step indexes
 */
export function silentOpenHatSteps(grid,mix){
 const ch=DRUM_LANE_IDS.indexOf('ch'),oh=DRUM_LANE_IDS.indexOf('oh');
 const out=[];
 const steps=Math.max(grid?.[ch]?.length??0,grid?.[oh]?.length??0);
 for(let step=0;step<steps;step++){
  if(!grid[oh]?.[step]||!laneAudible(mix,'oh'))continue;
  const lanes=new Set();
  if(grid[ch]?.[step]&&laneAudible(mix,'ch'))lanes.add('ch');
  lanes.add('oh');
  if(chooseHatLane(lanes)!=='oh')out.push(step);
 }
 return out;
}

/** Accessible name for a pattern cell. */
export function cellLabel(lane,step,{hit,silentHat=false}={}){
 if(lane==='oh'&&silentHat)return 'Open hat step '+(step+1)+', silent: closed hat plays';
 return LANE_NAMES[lane]+' step '+(step+1)+(hit?', hit':', rest');
}

/** Tempo note beside the transport. */
export function tempoNote({sync,masterBpm}){
 return sync?'Follows master tempo, '+masterBpm+' BPM':'Own tempo';
}

// ── U6 drum sound editor ─────────────────────────────────────────────────────

/** Fader text and short labels for the drum voice ranges, keyed by the v1 row label. */
export const DRUM_VOICE_FADERS=Object.freeze({
 Attack:{label:'A',name:'Attack',format:v=>Number(v).toFixed(2)+'s'},
 Decay:{label:'D',name:'Decay',format:v=>Number(v).toFixed(2)+'s'},
 Sustain:{label:'S',name:'Sustain',format:v=>Math.round(Number(v)*100)+'%'},
 Release:{label:'R',name:'Release',format:v=>Number(v).toFixed(2)+'s'},
 'Pulse width':{label:'PW',name:'Pulse width',format:v=>Math.round(Number(v))+'%'},
 'PWM depth':{label:'PWM',name:'PWM depth',format:v=>Math.round(Number(v))+'%'},
 'PWM rate (Hz)':{label:'Rate',name:'PWM rate',format:v=>Number(v).toFixed(1)+' Hz'}
});

/** Level shown for a drum SID: its chip peak, else the drum bus peak (as the v1 card meter). */
export function drumSidPeak(spec,levels,busLevels){
 const chipPeak=Number(levels?.[spec.chip]);
 const busPeak=Number(busLevels?.[spec.bus]);
 if(Number.isFinite(chipPeak)&&chipPeak>0)return chipPeak;
 return Number.isFinite(busPeak)?busPeak:0;
}

/** Lanes the editor's Play buttons audition: one per SID, CH and OH on SID 6. */
export function drumPlayLanes(bus){
 return bus===2?[['ch','Play CH'],['oh','Play OH']]:[[bus===1?'sn':'kick','Play']];
}

/** Elements to make inert while the modal is open: everything under root except the keep path. */
export function inertSiblings(root,keep){
 const out=[];
 if(!root||!keep||!root.contains?.(keep)||root===keep)return out;
 for(const child of root.children){
  if(child===keep)continue;
  if(child.contains?.(keep))out.push(...inertSiblings(child,keep));
  else out.push(child);
 }
 return out;
}
