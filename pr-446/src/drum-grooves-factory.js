import {DRUM_STEP_COUNT,defaultDrumSequence} from './drum-step-sequencer.js?v=0.162.1+20261218T152525370Z';
import {FACTORY_DRUM_KITS,findKit,kitPatch} from './drum-kits.js?v=0.162.1+20261218T152525370Z';
import {buildDrumGroove} from './drum-groove.js?v=0.162.1+20261218T152525370Z';

/**
 * Factory grooves (agents/factory-grooves-plan.md, G1): built-in patterns, each paired with a
 * factory kit and read-only, like the factory kits. A groove is built from its kit at load, so a
 * kit retune also changes its grooves. Sync on (follow the master tempo), Rate 1/16.
 *
 * Steps are 1–16 per lane. Closed and open hat share SID 6, so no step lists both.
 * Edward's listening pass (G2) rewrote eight of them. A definition can also change its kit for
 * that groove only: `lanes` (per lane, e.g. level), `sids` and `lfos` (by index, SID 4–6).
 */
export const FACTORY_GROOVE_DEFS=Object.freeze([
 {id:'factory-groove-default',name:'Default Beat',kit:'factory-6581',
  kick:[1,2,3,9,13,16],sn:[5,12],ch:[1,2,4,5,6,8,9,10,13,14,16],oh:[3,7,11,15]},
 {id:'factory-groove-four-floor',name:'Four on the Floor',kit:'electro',
  kick:[1,5,9,13],sn:[5,13],ch:[1,5,9,13],oh:[3,7,11,15]},
 {id:'factory-groove-backbeat',name:'Backbeat',kit:'clean-8580',
  kick:[1,9,11],sn:[5,13],ch:[1,3,5,7,9,11,13,15],oh:[6,14,16]},
 {id:'factory-groove-breakbeat',name:'Breakbeat',kit:'lofi-noise',
  kick:[1,3,11],sn:[5,8,13,16],ch:[1,3,5,7,9,11,13,15],oh:[8,10,14]},
 {id:'factory-groove-electro-funk',name:'Electro Funk',kit:'electro',
  kick:[1,7,11],sn:[5,13],ch:[1,2,3,4,5,6,7,9,10,11,12,13,14,15,16],oh:[8]},
 {id:'factory-groove-half-time',name:'Half-Time',kit:'boss-fight',
  kick:[1,8,11],sn:[9],ch:[1,3,5,7,9,11,13,15],oh:[6,14,16]},
 {id:'factory-groove-space-march',name:'Space March',kit:'space-march',
  kick:[1,9],sn:[5,7,8,13,15,16],ch:[2,3,4,10,11,13,14],oh:[12,15]},
 {id:'factory-groove-chip-gallop',name:'Chip Gallop',kit:'arcade-blaster',
  kick:[1,4,7,9,12,15],sn:[5,13],ch:[3,11],oh:[7,16]},
 {id:'factory-groove-factory-stomp',name:'Factory Stomp',kit:'factory-floor',
  kick:[1,4,9,12],sn:[5,13],ch:[2,3,6,10,11,14],oh:[7,15]},
 {id:'factory-groove-hand-drums',name:'Hand Drums',kit:'percussion',
  kick:[1,9,11,15,16],sn:[4,7,12,15],ch:[2,5,13],oh:[3,10,16],
  lanes:{sn:{level:63},oh:{level:30}}},
 {id:'factory-groove-glitch',name:'Glitch',kit:'glitch-bot',
  kick:[1,6,11,14,15,16],sn:[4,9,16],ch:[2,3,7,10,13],oh:[5,6,11,15,16],
  sids:[{filter:{cutoff:2315}}],lfos:[{sync:true,wave:'square',syncDivision:8,depth:0.42}]}
]);

const LANES=['kick','sn','ch','oh'];
const row=steps=>Array.from({length:DRUM_STEP_COUNT},(_,i)=>steps.includes(i+1));

function mergeLanes(lanes,changes={}){
 const out={...lanes};
 for(const [lane,change] of Object.entries(changes)){
  if(!out[lane])throw new RangeError('Factory groove lane '+lane+' is not in its kit');
  out[lane]={...out[lane],...change};
 }
 return out;
}
function mergeRows(rows,changes=[]){
 return rows.map((row,i)=>{
  const change=changes[i];
  if(!change)return row;
  return {...row,...change,...(change.filter?{filter:{...row.filter,...change.filter}}:{})};
 });
}

/** A factory groove definition as a groove with its id (validateDrumGroove shape). */
export function factoryGroove(def,kits=FACTORY_DRUM_KITS){
 const kit=findKit(def.kit,kits);
 if(!kit)throw new RangeError('Factory groove '+def.id+' names an unknown kit '+def.kit);
 const patch=kitPatch(kit);
 const groove=buildDrumGroove({
  name:def.name,
  drumSequence:{...defaultDrumSequence(),rate:4,sync:true,grid:LANES.map(lane=>row(def[lane]))},
  drumKit:{...patch.drumKit,lanes:mergeLanes(patch.drumKit.lanes,def.lanes)},
  drumLfos:mergeRows(patch.drumLfos,def.lfos),
  drumSids:mergeRows(patch.engines,def.sids)
 });
 return Object.freeze({...groove,id:def.id});
}

export const FACTORY_GROOVES=Object.freeze(FACTORY_GROOVE_DEFS.map(def=>factoryGroove(def)));
