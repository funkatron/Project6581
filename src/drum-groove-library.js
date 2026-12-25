import {cleanPresetName} from './preset-library.js?v=__BUILD_ID__';
import {DRUM_GROOVE_FORMAT,DRUM_GROOVE_VERSION,OLD_TRIM_GROOVE_VERSION,serializeDrumGroove,validateDrumGroove} from './drum-groove.js?v=__BUILD_ID__';
import {FACTORY_GROOVES} from './drum-grooves-factory.js?v=__BUILD_ID__';

/**
 * User grooves (drafts plan D5): storage and groove files. No DOM. Built like the user drum
 * kits (drum-kit-library.js). A user groove is a groove (validateDrumGroove: pattern, kit lanes,
 * SID 4–6 rows, drum LFOs) with an id. Factory grooves (drum-grooves-factory.js) are read-only;
 * their names are kept for them, as factory kit names are.
 *
 * localStorage['project6581.user-grooves.v1'] = {version:2, grooves:[{id, ...groove}]}. Version 1
 * (before the level retune, agents/level-retune-plan.md L2.4) holds Drums trims on the old scale:
 * its grooves are read as version 1 grooves, which lowers them, and the bank is written back as 2.
 * Files: one groove is today's `.6581drum.json` (format "6581drum"); Export all writes a bank
 * (format "6581drum-bank"). Both import.
 */

export const USER_GROOVE_STORAGE_KEY='project6581.user-grooves.v1';
export const USER_GROOVE_VERSION=2;
const OLD_TRIM_VERSION=1;
export const MAX_USER_GROOVES=50;
export const DRUM_GROOVE_BANK_FORMAT='6581drum-bank';
const BANK_VERSION=2;
const MINE='mine';
const IMPORTED='imported';

export function newUserGrooveId(){
 if(globalThis.crypto?.randomUUID)return 'groove-'+globalThis.crypto.randomUUID();
 return 'groove-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
}

/**
 * {id, ...groove}: a checked groove with a user groove's id and name rule. `version` is the
 * groove version its trims are read as: the current one, except for a row of a version 1 bank.
 */
function userGroove(row,version){
 if(!row||typeof row!=='object'||Array.isArray(row))throw new TypeError('Groove must be an object');
 if(typeof row.id!=='string'||!row.id)throw new TypeError('Groove id must be text');
 const groove=validateDrumGroove({...row,format:DRUM_GROOVE_FORMAT,version});
 return {...groove,id:row.id,name:cleanPresetName(groove.name)};
}
export function validateUserGroove(row){
 return userGroove(row,DRUM_GROOVE_VERSION);
}

const nameKey=name=>name.toLowerCase();

const factoryNameKeys=factory=>new Set(factory.map(groove=>nameKey(groove.name)));

/** "<name> (word)", then "(word 2)" …, not in `taken` (lower-case names), within 64 characters. */
function uniqueName(name,word,taken){
 for(let n=1;;n++){
  const suffix=' ('+word+(n>1?' '+n:'')+')';
  const candidate=name.slice(0,64-suffix.length).trimEnd()+suffix;
  if(!taken.has(nameKey(candidate)))return candidate;
 }
}

/** `name` when no groove in `grooves` (factory and yours) has it, else "<name> (mine)" and so on. */
export function suggestGrooveName(name,grooves){
 const taken=new Set(grooves.map(groove=>nameKey(groove.name)));
 return taken.has(nameKey(name))?uniqueName(name,MINE,taken):name;
}

/** Throws RangeError on a duplicate id, a duplicate name (any case), or a factory groove's name. */
export function checkGrooveNames(grooves,factory=FACTORY_GROOVES){
 const ids=new Set(),names=new Set(),factoryNames=factoryNameKeys(factory);
 for(const groove of grooves){
  if(ids.has(groove.id))throw new RangeError('Two grooves share the id '+groove.id);
  if(factoryNames.has(nameKey(groove.name)))throw new RangeError('"'+groove.name+'" is a factory groove name. Choose a different name.');
  if(names.has(nameKey(groove.name)))throw new RangeError('A groove named "'+groove.name+'" already exists. Choose a different name.');
  ids.add(groove.id);names.add(nameKey(groove.name));
 }
 return grooves;
}

function checkCount(grooves){
 if(grooves.length>MAX_USER_GROOVES)throw new RangeError('At most '+MAX_USER_GROOVES+' grooves can be kept');
 return grooves;
}

/**
 * The stored user grooves ([] when none). An unknown format throws RangeError. A groove named
 * like a factory groove (saved before that one shipped) is renamed "<name> (mine)" and the bank
 * is written back once. A version 1 bank is written back as this version.
 */
export function readUserGrooves(storage,factory=FACTORY_GROOVES){
 const raw=storage.getItem(USER_GROOVE_STORAGE_KEY);
 if(raw===null)return [];
 const bank=JSON.parse(raw);
 if(!bank||typeof bank!=='object'||![OLD_TRIM_VERSION,USER_GROOVE_VERSION].includes(bank.version)||!Array.isArray(bank.grooves))
  throw new RangeError('Stored grooves use an unknown format');
 const old=bank.version===OLD_TRIM_VERSION;
 const grooves=checkCount(bank.grooves).map(row=>userGroove(row,old?OLD_TRIM_GROOVE_VERSION:DRUM_GROOVE_VERSION));
 const factoryNames=factoryNameKeys(factory);
 const taken=new Set([...factoryNames,...grooves.map(groove=>nameKey(groove.name))]);
 let renamed=false;
 const safe=grooves.map(groove=>{
  if(!factoryNames.has(nameKey(groove.name)))return groove;
  renamed=true;
  const name=uniqueName(groove.name,MINE,taken);
  taken.add(nameKey(name));
  return {...groove,name};
 });
 checkGrooveNames(safe,factory);
 if(renamed||old)storage.setItem(USER_GROOVE_STORAGE_KEY,JSON.stringify({version:USER_GROOVE_VERSION,grooves:safe}));
 return safe;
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
  if(![OLD_TRIM_VERSION,BANK_VERSION].includes(file.version))throw new RangeError('Unknown groove bank version '+file.version);
  if(!Array.isArray(file.grooves))throw new RangeError('Groove bank has no groove list');
  // A row without a version of its own takes the bank's (a version 1 bank holds old trims).
  const bankGrooveVersion=file.version===OLD_TRIM_VERSION?OLD_TRIM_GROOVE_VERSION:DRUM_GROOVE_VERSION;
  rows=checkCount(file.grooves).map(row=>row&&typeof row==='object'&&!Array.isArray(row)&&row.version===undefined?{...row,version:bankGrooveVersion}:row);
 }
 else throw new RangeError('Not a groove file');
 return {grooves:rows.map(row=>{
  const groove=validateDrumGroove(row);
  return validateUserGroove({...groove,id:newUserGrooveId()});
 })};
}

/**
 * Imported grooves added to the user grooves. One with a user groove's name replaces it (keeping
 * that groove's id); one with a factory groove's name is renamed "<name> (imported)". Over 50 →
 * RangeError. Returns {grooves, imported (as stored), replaced:[names]}.
 */
export function mergeImportedGrooves(existing,incoming,factory=FACTORY_GROOVES){
 const grooves=[...existing];
 const imported=[],replaced=[];
 const factoryNames=factoryNameKeys(factory);
 for(const original of incoming){
  let groove=original;
  if(factoryNames.has(nameKey(groove.name))){
   const name=uniqueName(groove.name,IMPORTED,new Set([...factoryNames,...grooves.map(row=>nameKey(row.name))]));
   groove={...groove,name};
  }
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
