import {importPresetFile,exportPresetBank,mergeImportedPresets} from './preset-library.js?v=__BUILD_ID__';
import {DRUM_KIT_BANK_FORMAT,DRUM_KIT_FILE_FORMAT,serializeKitBank,parseKitFileText,mergeImportedKits} from './drum-kit-library.js?v=__BUILD_ID__';
import {DRUM_GROOVE_BANK_FORMAT,serializeGrooveBank,parseGrooveFileText,mergeImportedGrooves} from './drum-groove-library.js?v=__BUILD_ID__';
import {GAME_SEQUENCE_BANK_FORMAT,GAME_SEQUENCE_FORMAT,serializeSequenceBank,parseSequenceFileText,mergeImportedSequences} from './game-sequence-library.js?v=__BUILD_ID__';
import {DRUM_GROOVE_FORMAT} from './drum-groove.js?v=__BUILD_ID__';
import {DRAFT_KINDS,DRAFTS_VERSION,MAX_DRAFTS_PER_KIND,draftsOfKind,readDrafts} from './drafts.js?v=__BUILD_ID__';

/**
 * Every saved sound in one file: presets, drum kits, grooves, sequences and drafts, to move them to
 * another address, browser or device. No DOM, no storage.
 *
 * The file is {format, version, presets, kits, grooves, sequences, drafts}. The first four are the
 * bank files that each library's own Export all writes, and drafts is the stored drafts list, so
 * each part keeps its own version and is read, and brought up to date, by its own library.
 * Settings that belong to the device (MIDI ports, buffer size) are not in it.
 */
export const ALL_SOUNDS_FORMAT='project6581-all-sounds';
export const ALL_SOUNDS_VERSION=1;
export const LIBRARIES=Object.freeze(['presets','kits','grooves','sequences']);

const LIBRARY={
 presets:{serialize:exportPresetBank,parse:importPresetFile,merge:(mine,incoming)=>mergeImportedPresets(mine,incoming)},
 kits:{serialize:serializeKitBank,parse:text=>parseKitFileText(text).kits,merge:(mine,incoming)=>mergeImportedKits(mine,incoming).kits},
 grooves:{serialize:serializeGrooveBank,parse:text=>parseGrooveFileText(text).grooves,merge:(mine,incoming)=>mergeImportedGrooves(mine,incoming).grooves},
 sequences:{serialize:serializeSequenceBank,parse:text=>parseSequenceFileText(text).sequences,merge:(mine,incoming)=>mergeImportedSequences(mine,incoming).sequences}
};

/** What a library's own export says it is, and the library that reads it. */
const LIBRARY_OF_FILE=new Map([
 ['project6581-preset','presets'],['project6581-preset-bank','presets'],
 [DRUM_KIT_FILE_FORMAT,'kits'],[DRUM_KIT_BANK_FORMAT,'kits'],
 [DRUM_GROOVE_FORMAT,'grooves'],[DRUM_GROOVE_BANK_FORMAT,'grooves'],
 [GAME_SEQUENCE_FORMAT,'sequences'],[GAME_SEQUENCE_BANK_FORMAT,'sequences']
]);

export function countSounds(sounds){
 return [...LIBRARIES,'drafts'].reduce((sum,part)=>sum+sounds[part].length,0);
}

/** `sounds` is {presets, kits, grooves, sequences, drafts}, each a list as its library stores it. */
export function serializeAllSounds(sounds){
 const file={format:ALL_SOUNDS_FORMAT,version:ALL_SOUNDS_VERSION};
 for(const part of LIBRARIES)file[part]=JSON.parse(LIBRARY[part].serialize(sounds[part]));
 file.drafts={version:DRAFTS_VERSION,drafts:sounds.drafts};
 return JSON.stringify(file);
}

/**
 * The lists in a file, checked, plus `droppedDrafts`: drafts that could not be read. A part that is
 * missing reads as empty. A file that one library exported is read too, whichever library it is from,
 * so nobody has to know which Import… a file belongs to. Throws when a part is not valid.
 */
export function parseAllSounds(text){
 let file;
 try{file=JSON.parse(text)}
 catch{throw new SyntaxError('The file is not valid JSON')}
 const only=LIBRARY_OF_FILE.get(file?.format??file?.type);
 if(only)return {presets:[],kits:[],grooves:[],sequences:[],[only]:LIBRARY[only].parse(text),drafts:[],droppedDrafts:0};
 if(file?.format!==ALL_SOUNDS_FORMAT)throw new RangeError('Not a file with Project6581 sounds');
 if(file.version!==ALL_SOUNDS_VERSION)throw new RangeError('Unknown version '+file.version+' of the all-sounds file');
 const sounds={};
 for(const part of LIBRARIES)sounds[part]=file[part]===undefined?[]:LIBRARY[part].parse(JSON.stringify(file[part]));
 const stored=file.drafts===undefined?null:JSON.stringify(file.drafts);
 // readDrafts also brings older drafts up to date; what it writes back is not needed here.
 const {drafts,dropped}=readDrafts({getItem:()=>stored,setItem(){}});
 return {...sounds,drafts,droppedDrafts:dropped};
}

/** The content of a library row, without its id: the same sound imported twice compares equal. */
const content=({id:_id,...rest})=>JSON.stringify(rest);

function mergeDrafts(mine,incoming){
 const key=draft=>draft.kind+JSON.stringify(draft.data);
 const have=new Set(mine.map(key)),ids=new Set(mine.map(draft=>draft.id));
 const added=incoming.filter(draft=>!have.has(key(draft))&&!ids.has(draft.id));
 // Drafts already here stay; the newest incoming ones fill the places that are left.
 const kept=DRAFT_KINDS.flatMap(kind=>
  [...draftsOfKind(added,kind)].sort((a,b)=>b.savedAt-a.savedAt)
   .slice(0,Math.max(0,MAX_DRAFTS_PER_KIND-draftsOfKind(mine,kind).length)));
 return {drafts:[...mine,...kept],added:kept.length,leftOut:added.length-kept.length};
}

/**
 * `incoming` added to `mine` by each library's own import rules: a sound with the same name replaces
 * yours, one with a factory name is renamed. Returns the new lists as `next`, and counts:
 * `added`, `replaced` (yours, where the content differs), `unchanged`, `draftsLeftOut`.
 * Throws when a library would be over its limit.
 */
export function mergeAllSounds(mine,incoming){
 const next={};
 let added=0,replaced=0,unchanged=0;
 for(const part of LIBRARIES){
  next[part]=LIBRARY[part].merge(mine[part],incoming[part]);
  const before=new Map(mine[part].map(row=>[row.id,content(row)]));
  const fresh=next[part].filter(row=>!before.has(row.id)).length;
  const changed=next[part].filter(row=>before.has(row.id)&&before.get(row.id)!==content(row)).length;
  added+=fresh;replaced+=changed;unchanged+=incoming[part].length-fresh-changed;
 }
 const drafts=mergeDrafts(mine.drafts,incoming.drafts);
 next.drafts=drafts.drafts;
 return {next,added:added+drafts.added,replaced,unchanged:unchanged+incoming.drafts.length-drafts.added-drafts.leftOut,draftsLeftOut:drafts.leftOut};
}

/**
 * Saves the merged lists with `save` ({presets, kits, grooves, sequences, drafts}: list => void).
 * When one save fails, the lists saved before it are put back and the error is thrown.
 */
export function saveAllSounds(mine,next,save){
 const saved=[];
 try{
  // Drafts first: the preset library shows its drafts as soon as its presets are saved.
  for(const part of ['drafts',...LIBRARIES]){save[part](next[part]);saved.push(part)}
 }catch(error){
  for(const part of saved.reverse())save[part](mine[part]);
  throw error;
 }
}
