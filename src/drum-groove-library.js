import {cleanPresetName} from './preset-library.js?v=__BUILD_ID__';
import {DRUM_GROOVE_FORMAT,DRUM_GROOVE_VERSION,serializeDrumGroove,validateDrumGroove} from './drum-groove.js?v=__BUILD_ID__';

/**
 * User grooves (drafts plan D5): storage and groove files. No DOM. Built like the user drum
 * kits (drum-kit-library.js). A user groove is a groove (validateDrumGroove: pattern, kit lanes,
 * SID 4–6 rows, drum LFOs) with an id. There are no factory grooves.
 *
 * localStorage['project6581.user-grooves.v1'] = {version:1, grooves:[{id, ...groove}]}.
 * Files: one groove is today's `.6581drum.json` (format "6581drum"); Export all writes a bank
 * (format "6581drum-bank"). Both import.
 */

export const USER_GROOVE_STORAGE_KEY='project6581.user-grooves.v1';
export const USER_GROOVE_VERSION=1;
export const MAX_USER_GROOVES=50;
export const DRUM_GROOVE_BANK_FORMAT='6581drum-bank';
const BANK_VERSION=1;

export function newUserGrooveId(){
 if(globalThis.crypto?.randomUUID)return 'groove-'+globalThis.crypto.randomUUID();
 return 'groove-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
}

/** {id, ...groove}: a checked groove with a user groove's id and name rule. */
export function validateUserGroove(row){
 if(!row||typeof row!=='object'||Array.isArray(row))throw new TypeError('Groove must be an object');
 if(typeof row.id!=='string'||!row.id)throw new TypeError('Groove id must be text');
 const groove=validateDrumGroove({...row,format:DRUM_GROOVE_FORMAT,version:DRUM_GROOVE_VERSION});
 return {...groove,id:row.id,name:cleanPresetName(groove.name)};
}

const nameKey=name=>name.toLowerCase();

/** Throws RangeError on a duplicate id or a duplicate name (any case). */
export function checkGrooveNames(grooves){
 const ids=new Set(),names=new Set();
 for(const groove of grooves){
  if(ids.has(groove.id))throw new RangeError('Two grooves share the id '+groove.id);
  if(names.has(nameKey(groove.name)))throw new RangeError('A groove named "'+groove.name+'" already exists. Choose a different name.');
  ids.add(groove.id);names.add(nameKey(groove.name));
 }
 return grooves;
}

function checkCount(grooves){
 if(grooves.length>MAX_USER_GROOVES)throw new RangeError('At most '+MAX_USER_GROOVES+' grooves can be kept');
 return grooves;
}

/** The stored user grooves ([] when none). An unknown format throws RangeError. */
export function readUserGrooves(storage){
 const raw=storage.getItem(USER_GROOVE_STORAGE_KEY);
 if(raw===null)return [];
 const bank=JSON.parse(raw);
 if(!bank||typeof bank!=='object'||bank.version!==USER_GROOVE_VERSION||!Array.isArray(bank.grooves))
  throw new RangeError('Stored grooves use an unknown format');
 return checkGrooveNames(checkCount(bank.grooves).map(validateUserGroove));
}

/** Checks every groove first, then stores them with one setItem; returns the checked list. */
export function writeUserGrooves(storage,grooves){
 const safe=checkGrooveNames(checkCount(grooves.map(validateUserGroove)));
 storage.setItem(USER_GROOVE_STORAGE_KEY,JSON.stringify({version:USER_GROOVE_VERSION,grooves:safe}));
 return safe;
}

/** A groove file, as Export groove… has always written it (no id). */
export function serializeGrooveFile(groove){
 const {id:_id,...rest}=groove;
 return serializeDrumGroove({...rest,format:DRUM_GROOVE_FORMAT,version:DRUM_GROOVE_VERSION});
}

export function serializeGrooveBank(grooves){
 const safe=checkCount(grooves.map(validateUserGroove));
 return JSON.stringify({format:DRUM_GROOVE_BANK_FORMAT,version:BANK_VERSION,
  grooves:safe.map(groove=>JSON.parse(serializeGrooveFile(groove)))},null,2);
}

/**
 * Grooves from a groove file or a bank: {grooves}, each with a new id. SyntaxError for bad JSON,
 * RangeError for an unknown format or version.
 */
export function parseGrooveFileText(text){
 let file;
 try{file=JSON.parse(text)}
 catch{throw new SyntaxError('Groove file is not valid JSON')}
 if(!file||typeof file!=='object'||Array.isArray(file))throw new RangeError('Not a groove file');
 let rows;
 if(file.format===DRUM_GROOVE_FORMAT)rows=[file];
 else if(file.format===DRUM_GROOVE_BANK_FORMAT){
  if(file.version!==BANK_VERSION)throw new RangeError('Unknown groove bank version '+file.version);
  if(!Array.isArray(file.grooves))throw new RangeError('Groove bank has no groove list');
  rows=checkCount(file.grooves);
 }
 else throw new RangeError('Not a groove file');
 return {grooves:rows.map(row=>{
  const groove=validateDrumGroove(row);
  return validateUserGroove({...groove,id:newUserGrooveId()});
 })};
}

/**
 * Imported grooves added to the user grooves. One with a user groove's name replaces it (keeping
 * that groove's id). Over 50 → RangeError. Returns {grooves, imported (as stored), replaced:[names]}.
 */
export function mergeImportedGrooves(existing,incoming){
 const grooves=[...existing];
 const imported=[],replaced=[];
 for(const groove of incoming){
  const index=grooves.findIndex(row=>nameKey(row.name)===nameKey(groove.name));
  if(index>=0){
   grooves[index]={...groove,id:grooves[index].id};
   imported.push(grooves[index]);
   replaced.push(groove.name);
  }else{
   grooves.push(groove);
   imported.push(groove);
  }
 }
 return {grooves:checkCount(grooves),imported,replaced};
}
