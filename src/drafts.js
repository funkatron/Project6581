import {cleanPresetName,validatePresetSettings} from './preset-library.js?v=__BUILD_ID__';
import {validateKitDefinition} from './drum-kits.js?v=__BUILD_ID__';
import {validateDrumGroove} from './drum-groove.js?v=__BUILD_ID__';
import {validateGameSequence} from './game-sequence-library.js?v=__BUILD_ID__';
import {lowerOldKit,lowerOldPresetSettings} from './drums-trim-shift.js?v=__BUILD_ID__';

/**
 * Drafts (agents/drafts-plan.md, D2): a changed preset, kit, groove or Game Arp sequence kept when loading another
 * one would replace it. No DOM: the caller passes the storage (localStorage, or a fake in tests).
 *
 * localStorage['project6581.drafts.v1'] = {version:2, drafts:[{id, kind, name, savedAt, data}]},
 * newest first, at most MAX_DRAFTS_PER_KIND of each kind. data is {settings} for a preset,
 * {kit} for a kit, {groove} for a groove and {sequence} for a Game Arp sequence, each checked
 * by that kind's own validator.
 */

export const DRAFTS_STORAGE_KEY='project6581.drafts.v1';
/**
 * 2 since the level retune (agents/level-retune-plan.md, L2.4). Version 1 drafts hold Drums trims
 * on the old scale: they are lowered as the list is read, and the list is written back as 2.
 */
export const DRAFTS_VERSION=2;
const OLD_TRIM_VERSION=1;
export const MAX_DRAFTS_PER_KIND=20;
export const DRAFT_KINDS=Object.freeze(['preset','kit','groove','sequence']);

const VALIDATE_DATA={
 preset:data=>({settings:validatePresetSettings(data?.settings)}),
 kit:data=>({kit:validateKitDefinition(data?.kit)}),
 groove:data=>({groove:validateDrumGroove(data?.groove)}),
 sequence:data=>({sequence:validateGameSequence(data?.sequence)})
};

export function newDraftId(){
 if(globalThis.crypto?.randomUUID)return 'draft-'+globalThis.crypto.randomUUID();
 return 'draft-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
}

/**
 * A row of a version 1 list with its Drums trims lowered, before it is validated. A groove is
 * read as a version 1 groove, which lowers it (validateDrumGroove).
 */
function lowerOldDraft(row){
 const data=row?.data;
 if(!data||typeof data!=='object')return row;
 if(row.kind==='preset'&&data.settings)return {...row,data:{...data,settings:lowerOldPresetSettings(data.settings)}};
 if(row.kind==='kit'&&data.kit)return {...row,data:{...data,kit:lowerOldKit(data.kit)}};
 if(row.kind==='groove'&&data.groove&&typeof data.groove==='object')return {...row,data:{...data,groove:{...data.groove,version:OLD_TRIM_VERSION}}};
 return row;
}

/** A checked draft row; throws TypeError or RangeError like the other validators. */
export function validateDraft(row){
 if(!row||typeof row!=='object'||Array.isArray(row))throw new TypeError('Draft must be an object');
 if(typeof row.id!=='string'||!row.id)throw new TypeError('Draft id must be text');
 if(!DRAFT_KINDS.includes(row.kind))throw new RangeError('Unknown draft kind');
 if(!Number.isFinite(row.savedAt)||row.savedAt<0)throw new RangeError('Draft time must be a number');
 return {id:row.id,kind:row.kind,name:cleanPresetName(row.name),savedAt:row.savedAt,data:VALIDATE_DATA[row.kind](row.data)};
}

export function draftsOfKind(drafts,kind){
 return drafts.filter(draft=>draft.kind===kind);
}

/** Keeps the newest MAX_DRAFTS_PER_KIND of each kind, in list order. */
function trimPerKind(drafts){
 const counts=Object.fromEntries(DRAFT_KINDS.map(kind=>[kind,0]));
 return drafts.filter(draft=>++counts[draft.kind]<=MAX_DRAFTS_PER_KIND);
}

const newestFirst=drafts=>[...drafts].sort((a,b)=>b.savedAt-a.savedAt);

/**
 * The stored drafts, newest first: {drafts, dropped}. A missing key reads as no drafts. A row
 * that no longer validates is dropped (one bad draft mustn't hide the others); a stored list
 * of an unknown version or shape throws RangeError.
 */
export function readDrafts(storage){
 const raw=storage.getItem(DRAFTS_STORAGE_KEY);
 if(raw===null)return {drafts:[],dropped:0};
 let bank;
 try{bank=JSON.parse(raw)}
 catch{throw new RangeError('Stored drafts are not valid JSON')}
 if(!bank||typeof bank!=='object'||![OLD_TRIM_VERSION,DRAFTS_VERSION].includes(bank.version)||!Array.isArray(bank.drafts))
  throw new RangeError('Stored drafts use an unknown format');
 const old=bank.version===OLD_TRIM_VERSION;
 const drafts=[];
 let dropped=0;
 for(const row of bank.drafts){
  try{drafts.push(validateDraft(old?lowerOldDraft(row):row))}
  catch{dropped++}
 }
 const safe=trimPerKind(newestFirst(drafts));
 // Written back as this version. A failed write (storage full) loses nothing: the next read
 // starts from the same version 1 list and lowers it once again.
 if(old){
  try{storage.setItem(DRAFTS_STORAGE_KEY,JSON.stringify({version:DRAFTS_VERSION,drafts:safe}))}
  catch{/* the drafts are still read */}
 }
 return {drafts:safe,dropped};
}

/** Checks every draft, then stores them with one setItem. A storage error is thrown unchanged. */
export function writeDrafts(storage,drafts){
 const safe=trimPerKind(newestFirst(drafts.map(validateDraft)));
 storage.setItem(DRAFTS_STORAGE_KEY,JSON.stringify({version:DRAFTS_VERSION,drafts:safe}));
 return safe;
}

/**
 * Adds {kind, name, data} at the top. When the newest draft of that kind holds the same data,
 * that draft moves to the top with the new time and name instead (no duplicate row).
 */
export function addDraft(drafts,{kind,name,data},now){
 const draft=validateDraft({id:newDraftId(),kind,name,savedAt:now,data});
 const newest=draftsOfKind(drafts,kind)[0];
 const same=newest&&JSON.stringify(newest.data)===JSON.stringify(draft.data);
 const rest=same?drafts.filter(row=>row.id!==newest.id):drafts;
 const row=same?{...newest,name:draft.name,savedAt:now}:draft;
 return trimPerKind([row,...rest]);
}

export function removeDraft(drafts,id){
 return drafts.filter(draft=>draft.id!==id);
}

export function clearDrafts(drafts,kind){
 return drafts.filter(draft=>draft.kind!==kind);
}

/**
 * Reads the stored drafts fresh (a second tab's drafts are kept), adds the entry and writes.
 * Returns the stored list. Throws when storage can't be read or written, so the caller can ask
 * before a load loses changes (drafts plan, decision 11).
 */
export function keepDraft(storage,entry,now=Date.now()){
 const {drafts}=readDrafts(storage);
 return writeDrafts(storage,addDraft(drafts,entry,now));
}

/**
 * The drafts as the library UIs use them, with storage at the edge. `getStorage` is called on
 * every use (localStorage can throw when read in private mode). `list` reads as no drafts when
 * storage can't be read; `keep`, `remove` and `clear` throw, so the caller can tell the person.
 */
export function createDraftStore(getStorage,clock=Date.now){
 const stored=()=>readDrafts(getStorage()).drafts;
 return {
  keep:entry=>{keepDraft(getStorage(),entry,clock())},
  list:kind=>{
   try{return draftsOfKind(stored(),kind)}
   catch{return []}
  },
  remove:id=>{writeDrafts(getStorage(),removeDraft(stored(),id))},
  clear:kind=>{writeDrafts(getStorage(),clearDrafts(stored(),kind))}
 };
}

/** {name, time} for a draft row: the time it was kept, with the date when not `now`'s day. */
export function draftRowLabel(draft,now,locale){
 const kept=new Date(draft.savedAt),today=new Date(now);
 const sameDay=kept.getFullYear()===today.getFullYear()&&kept.getMonth()===today.getMonth()&&kept.getDate()===today.getDate();
 const options=sameDay?{hour:'numeric',minute:'2-digit'}:{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'};
 return {name:draft.name,time:new Intl.DateTimeFormat(locale,options).format(kept)};
}

/**
 * Which drafts a load keeps (decision 3): each changed item it replaces, unless a wider draft
 * from the same load holds it. A preset draft holds the kit and the pattern when its preset holds those parts
 * (`presetHasKit`, `presetHasPattern`, or `presetHasDrums` for both); a groove draft holds the kit. `replaces` lists the kinds the load replaces.
 */
export function draftsForLoad({presetChanged=false,presetHasDrums=false,presetHasKit=presetHasDrums,presetHasPattern=presetHasDrums,
 kitChanged=false,grooveChanged=false,replaces=[]}){
 const preset=replaces.includes('preset')&&presetChanged;
 const groove=replaces.includes('groove')&&grooveChanged&&!(preset&&presetHasKit&&presetHasPattern);
 const kit=replaces.includes('kit')&&kitChanged&&!(preset&&presetHasKit)&&!groove;
 return DRAFT_KINDS.filter(kind=>({preset,kit,groove})[kind]);
}
