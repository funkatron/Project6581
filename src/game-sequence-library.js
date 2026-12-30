import {cleanPresetName} from './preset-library.js?v=__BUILD_ID__';
import {SWEEP_RIFF_RATE,sequenceForStyle,sweepRiffSequence,validateSequence} from './game-step-sequencer.js?v=__BUILD_ID__';
import {GAME_PATTERNS} from './arp-composition.js?v=__BUILD_ID__';
import {SYNCED_LFO_DIVISIONS} from './lfo-modulation.js?v=__BUILD_ID__';

/**
 * Game Arp sequences of your own (agents/game-sequences-plan.md, G1): storage and files. No DOM.
 * Built like the groove library (drum-groove-library.js). A sequence is the phrase and its
 * speed: {name, length, steps[16], rate}. Presets keep their own copy of a sequence; nothing
 * here links to them. The built-in phrases are read-only factory entries and their
 * names are kept for them.
 *
 * localStorage['project6581.user-sequences.v1'] = {version:1, sequences:[{id, ...sequence}]}.
 * Files: one sequence is `.6581seq.json` (format "6581seq"); Export all writes a bank
 * (format "6581seq-bank"). Both import.
 */

export const USER_SEQUENCE_STORAGE_KEY='project6581.user-sequences.v1';
export const USER_SEQUENCE_VERSION=1;
export const MAX_USER_SEQUENCES=50;
export const GAME_SEQUENCE_FORMAT='6581seq';
export const GAME_SEQUENCE_VERSION=1;
export const GAME_SEQUENCE_BANK_FORMAT='6581seq-bank';
export const DEFAULT_SEQUENCE_RATE=4;
const BANK_VERSION=1;
const MINE='mine';
const IMPORTED='imported';

function rateChoice(value){
 const n=typeof value==='number'?value:Number(value);
 const match=Number.isFinite(n)?SYNCED_LFO_DIVISIONS.find(d=>Math.abs(d-n)<1e-9):undefined;
 if(match===undefined)throw new RangeError('Invalid sequence rate');
 return match;
}

/** {name, length, steps, rate}, checked. TypeError or RangeError like the other validators. */
export function validateGameSequence(value){
 if(!value||typeof value!=='object'||Array.isArray(value))throw new TypeError('Sequence must be an object');
 const {length,steps}=validateSequence({length:value.length,steps:value.steps});
 return {name:cleanPresetName(value.name),length,steps,rate:rateChoice(value.rate)};
}

const title=word=>word[0].toUpperCase()+word.slice(1);

/**
 * Action, Adventure and Arcade, as the Pattern picker plays them, then the phrases of their own, which
 * the picker shows as Custom and which set their Rate too. Read-only.
 */
export const FACTORY_SEQUENCES=Object.freeze([
 ...Object.keys(GAME_PATTERNS).map(style=>({
  id:'factory-'+style,style,...validateGameSequence({name:title(style),...sequenceForStyle(style),rate:DEFAULT_SEQUENCE_RATE})
 })),
 {id:'factory-sweep-riff',style:'custom',...validateGameSequence({name:'Sweep Riff',...sweepRiffSequence(),rate:SWEEP_RIFF_RATE})}
].map(Object.freeze));

export function newUserSequenceId(){
 if(globalThis.crypto?.randomUUID)return 'sequence-'+globalThis.crypto.randomUUID();
 return 'sequence-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
}

/** {id, ...sequence}: a checked sequence with a user sequence's id. */
export function validateUserSequence(row){
 if(!row||typeof row!=='object'||Array.isArray(row))throw new TypeError('Sequence must be an object');
 if(typeof row.id!=='string'||!row.id)throw new TypeError('Sequence id must be text');
 return {id:row.id,...validateGameSequence(row)};
}

const nameKey=name=>name.toLowerCase();
const factoryNameKeys=factory=>new Set(factory.map(sequence=>nameKey(sequence.name)));

/** "<name> (word)", then "(word 2)" …, not in `taken` (lower-case names), within 64 characters. */
function uniqueName(name,word,taken){
 for(let n=1;;n++){
  const suffix=' ('+word+(n>1?' '+n:'')+')';
  const candidate=name.slice(0,64-suffix.length).trimEnd()+suffix;
  if(!taken.has(nameKey(candidate)))return candidate;
 }
}

/** `name` when no sequence in `sequences` (factory and yours) has it, else "<name> (mine)" and so on. */
export function suggestSequenceName(name,sequences){
 const taken=new Set(sequences.map(sequence=>nameKey(sequence.name)));
 return taken.has(nameKey(name))?uniqueName(name,MINE,taken):name;
}

/** Throws RangeError on a duplicate id, a duplicate name (any case), or a factory sequence's name. */
export function checkSequenceNames(sequences,factory=FACTORY_SEQUENCES){
 const ids=new Set(),names=new Set(),factoryNames=factoryNameKeys(factory);
 for(const sequence of sequences){
  if(ids.has(sequence.id))throw new RangeError('Two sequences share the id '+sequence.id);
  if(factoryNames.has(nameKey(sequence.name)))throw new RangeError('"'+sequence.name+'" is a factory sequence name. Choose a different name.');
  if(names.has(nameKey(sequence.name)))throw new RangeError('A sequence named "'+sequence.name+'" already exists. Choose a different name.');
  ids.add(sequence.id);names.add(nameKey(sequence.name));
 }
 return sequences;
}

function checkCount(sequences){
 if(sequences.length>MAX_USER_SEQUENCES)throw new RangeError('At most '+MAX_USER_SEQUENCES+' sequences can be kept');
 return sequences;
}

/** The stored user sequences ([] when none). Bad JSON throws SyntaxError; an unknown format RangeError. */
export function readUserSequences(storage,factory=FACTORY_SEQUENCES){
 const raw=storage.getItem(USER_SEQUENCE_STORAGE_KEY);
 if(raw===null)return [];
 const bank=JSON.parse(raw);
 if(!bank||typeof bank!=='object'||bank.version!==USER_SEQUENCE_VERSION||!Array.isArray(bank.sequences))
  throw new RangeError('Stored sequences use an unknown format');
 return checkSequenceNames(checkCount(bank.sequences).map(validateUserSequence),factory);
}

/** Checks every sequence first, then stores them with one setItem; returns the checked list. */
export function writeUserSequences(storage,sequences,factory=FACTORY_SEQUENCES){
 const safe=checkSequenceNames(checkCount(sequences.map(validateUserSequence)),factory);
 storage.setItem(USER_SEQUENCE_STORAGE_KEY,JSON.stringify({version:USER_SEQUENCE_VERSION,sequences:safe}));
 return safe;
}

const fileRow=sequence=>{
 const {name,length,steps,rate}=validateGameSequence(sequence);
 return {format:GAME_SEQUENCE_FORMAT,version:GAME_SEQUENCE_VERSION,name,length,steps,rate};
};

/** One sequence as a file (no id). */
export function serializeSequenceFile(sequence){
 return JSON.stringify(fileRow(sequence),null,2);
}

export function serializeSequenceBank(sequences){
 return JSON.stringify({format:GAME_SEQUENCE_BANK_FORMAT,version:BANK_VERSION,sequences:checkCount(sequences).map(fileRow)},null,2);
}

/**
 * Sequences from a sequence file or a bank: {sequences}, each with a new id. SyntaxError for
 * bad JSON, RangeError for an unknown format or version.
 */
export function parseSequenceFileText(text){
 let file;
 try{file=JSON.parse(text)}
 catch{throw new SyntaxError('Sequence file is not valid JSON')}
 if(!file||typeof file!=='object'||Array.isArray(file))throw new RangeError('Not a sequence file');
 let rows;
 if(file.format===GAME_SEQUENCE_FORMAT)rows=[file];
 else if(file.format===GAME_SEQUENCE_BANK_FORMAT){
  if(file.version!==BANK_VERSION)throw new RangeError('Unknown sequence bank version '+file.version);
  if(!Array.isArray(file.sequences))throw new RangeError('Sequence bank has no sequence list');
  rows=checkCount(file.sequences);
 }
 else throw new RangeError('Not a sequence file');
 return {sequences:rows.map(row=>{
  if(row?.version!==GAME_SEQUENCE_VERSION)throw new RangeError('Unknown sequence version '+row?.version);
  return {id:newUserSequenceId(),...validateGameSequence(row)};
 })};
}

/**
 * Imported sequences added to the user sequences. One with a user sequence's name replaces it
 * (keeping that sequence's id); one with a factory name is renamed "<name> (imported)". Over
 * 50 → RangeError. Returns {sequences, imported (as stored), replaced:[names]}.
 */
export function mergeImportedSequences(existing,incoming,factory=FACTORY_SEQUENCES){
 const sequences=[...existing];
 const imported=[],replaced=[];
 const factoryNames=factoryNameKeys(factory);
 for(const original of incoming){
  let sequence=original;
  if(factoryNames.has(nameKey(sequence.name))){
   const name=uniqueName(sequence.name,IMPORTED,new Set([...factoryNames,...sequences.map(row=>nameKey(row.name))]));
   sequence={...sequence,name};
  }
  const index=sequences.findIndex(row=>nameKey(row.name)===nameKey(sequence.name));
  if(index>=0){
   sequences[index]={...sequence,id:sequences[index].id};
   imported.push(sequences[index]);
   replaced.push(sequence.name);
  }else{
   sequences.push(sequence);
   imported.push(sequence);
  }
 }
 return {sequences:checkCount(sequences),imported,replaced};
}
