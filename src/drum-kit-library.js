import {FACTORY_DRUM_KITS,validateKitDefinition} from './drum-kits.js?v=__BUILD_ID__';
import {validateDrumKit} from './drum-step-sequencer.js?v=__BUILD_ID__';
import {cleanPresetName,DRUM_LFO_SIDS} from './preset-library.js?v=__BUILD_ID__';
import {DRUM_ENGINE_INDEX} from './sid-engines.js?v=__BUILD_ID__';

/**
 * User drum kits (drum kits plan, section 7, K8): storage and kit files. No DOM.
 * A user kit has the same shape as a factory kit (validateKitDefinition): four lanes and,
 * per drum SID, model, boost, bus filter and drum LFO, plus the Drums effect chain (`fx`) for
 * kits saved since fx-chains plan X1b. Not pan, not the pattern.
 */

export const USER_DRUM_KIT_STORAGE_KEY='project6581.user-drum-kits.v1';
export const USER_DRUM_KIT_VERSION=1;
export const MAX_USER_DRUM_KITS=50;
export const DRUM_KIT_FILE_FORMAT='6581kit';
export const DRUM_KIT_BANK_FORMAT='6581kit-bank';
const KIT_FILE_VERSION=1;
const MINE='mine';
const IMPORTED='imported';

/** A new user kit id; kebab-case, so validateKitDefinition accepts it. */
export function newUserKitId(){
 if(globalThis.crypto?.randomUUID)return 'user-'+globalThis.crypto.randomUUID();
 return 'user-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
}

/** A kit definition with a user kit's name rule (1–64 characters, cleanPresetName). */
function validateUserKit(kit){
 const safe=validateKitDefinition(kit);
 return {...safe,name:cleanPresetName(safe.name)};
}

/**
 * A kit from the current drums: lanes, SID 4–6 model, filter and drum LFO, the Drums trim
 * (`trim`, else the chain's), and the Drums chain when `fx` is given.
 */
export function kitFromCurrent({id,name,drumKit,engines,drumLfos,fx=null,trim=fx?.trim}){
 const lanes=validateDrumKit(drumKit).lanes;
 const sids=DRUM_LFO_SIDS.map((_sid,i)=>{
  const engine=engines[DRUM_ENGINE_INDEX+i];
  return {model:engine.model,filter:{...engine.filter},lfo:drumLfos[i]};
 });
 return validateUserKit({id,name:cleanPresetName(name),lanes,sids,...(trim==null?{}:{trim}),...(fx?{fx:{...fx,...(trim==null?{}:{trim})}}:{})});
}

const nameKey=name=>name.toLowerCase();

/** Throws RangeError on a duplicate id, a duplicate name (any case), or a factory kit's name. */
export function checkKitNames(kits,factory=FACTORY_DRUM_KITS){
 const factoryNames=new Set(factory.map(kit=>nameKey(kit.name)));
 const ids=new Set(),names=new Set();
 for(const kit of kits){
  if(ids.has(kit.id))throw new RangeError('Two drum kits share the id '+kit.id);
  if(factoryNames.has(nameKey(kit.name)))throw new RangeError('"'+kit.name+'" is a factory kit name. Choose a different name.');
  if(names.has(nameKey(kit.name)))throw new RangeError('A drum kit named "'+kit.name+'" already exists. Choose a different name.');
  ids.add(kit.id);names.add(nameKey(kit.name));
 }
 return kits;
}

/** "<name> (word)", then "(word 2)" …, not in `taken` (lower-case names), within 64 characters. */
function uniqueName(name,word,taken){
 for(let n=1;;n++){
  const suffix=' ('+word+(n>1?' '+n:'')+')';
  const candidate=name.slice(0,64-suffix.length).trimEnd()+suffix;
  if(!taken.has(nameKey(candidate)))return candidate;
 }
}

function checkCount(kits){
 if(kits.length>MAX_USER_DRUM_KITS)throw new RangeError('At most '+MAX_USER_DRUM_KITS+' drum kits can be kept');
 return kits;
}

/**
 * The stored user kits ([] when none). A kit named like a factory kit (one added after it was
 * saved) is renamed "<name> (mine)" and the bank is written back once.
 */
export function readUserKits(storage){
 const raw=storage.getItem(USER_DRUM_KIT_STORAGE_KEY);
 if(raw===null)return [];
 const bank=JSON.parse(raw);
 if(!bank||typeof bank!=='object'||bank.version!==USER_DRUM_KIT_VERSION||!Array.isArray(bank.kits))
  throw new RangeError('Stored drum kits use an unknown format');
 const kits=checkCount(bank.kits).map(validateUserKit);
 const factoryNames=new Set(FACTORY_DRUM_KITS.map(kit=>nameKey(kit.name)));
 const taken=new Set([...factoryNames,...kits.map(kit=>nameKey(kit.name))]);
 let renamed=false;
 const safe=kits.map(kit=>{
  if(!factoryNames.has(nameKey(kit.name)))return kit;
  renamed=true;
  const name=uniqueName(kit.name,MINE,taken);
  taken.add(nameKey(name));
  return {...kit,name};
 });
 checkKitNames(safe);
 if(renamed)storage.setItem(USER_DRUM_KIT_STORAGE_KEY,JSON.stringify({version:USER_DRUM_KIT_VERSION,kits:safe}));
 return safe;
}

/** Checks every kit first, then stores them with one setItem; returns the checked list. */
export function writeUserKits(storage,kits){
 const safe=checkKitNames(checkCount(kits.map(validateUserKit)));
 storage.setItem(USER_DRUM_KIT_STORAGE_KEY,JSON.stringify({version:USER_DRUM_KIT_VERSION,kits:safe}));
 return safe;
}

export function serializeKitFile(kit){
 return JSON.stringify({format:DRUM_KIT_FILE_FORMAT,version:KIT_FILE_VERSION,kit:validateUserKit(kit)},null,2);
}

export function serializeKitBank(kits){
 const safe=checkCount(kits.map(validateUserKit));
 return JSON.stringify({format:DRUM_KIT_BANK_FORMAT,version:KIT_FILE_VERSION,kits:safe},null,2);
}

/**
 * Kits from a kit file or a bank file: {kits}. SyntaxError for bad JSON, RangeError for an
 * unknown format or version. Every kit gets a new id, so an import never reuses a stored id.
 */
export function parseKitFileText(text){
 const file=JSON.parse(text);
 if(!file||typeof file!=='object'||Array.isArray(file))throw new RangeError('Not a drum kit file');
 let kits;
 if(file.format===DRUM_KIT_FILE_FORMAT)kits=[file.kit];
 else if(file.format===DRUM_KIT_BANK_FORMAT){
  if(!Array.isArray(file.kits))throw new RangeError('Drum kit bank has no kit list');
  kits=checkCount(file.kits);
 }
 else throw new RangeError('Not a drum kit file');
 if(file.version!==KIT_FILE_VERSION)throw new RangeError('Unknown drum kit file version '+file.version);
 return {kits:kits.map(kit=>{
  if(!kit||typeof kit!=='object'||Array.isArray(kit))throw new TypeError('Drum kit definition must be an object');
  return validateUserKit({...kit,id:newUserKitId()});
 })};
}

/**
 * Imported kits added to the user kits. A kit with a user kit's name replaces it (keeping that
 * kit's id); a kit with a factory kit's name is renamed "<name> (imported)". Over 50 → RangeError.
 * Returns {kits,replaced:[names],renamed:[new names]}.
 */
export function mergeImportedKits(existing,imported){
 const factoryNames=new Set(FACTORY_DRUM_KITS.map(kit=>nameKey(kit.name)));
 const kits=[...existing];
 const replaced=[],renamed=[];
 for(const incoming of imported){
  let kit=incoming;
  if(factoryNames.has(nameKey(kit.name))){
   const name=uniqueName(kit.name,IMPORTED,new Set([...factoryNames,...kits.map(k=>nameKey(k.name))]));
   kit={...kit,name};
   renamed.push(name);
  }
  const index=kits.findIndex(k=>nameKey(k.name)===nameKey(kit.name));
  if(index>=0){
   kits[index]={...kit,id:kits[index].id};
   replaced.push(kit.name);
  }
  else kits.push(kit);
 }
 return {kits:checkCount(kits),replaced,renamed};
}
