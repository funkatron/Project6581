import {announceStatus} from './status-messages.js?v=__BUILD_ID__';
import {exportJsonFile} from './export-file.js?v=__BUILD_ID__';
import {countSounds,mergeAllSounds,parseAllSounds,saveAllSounds,serializeAllSounds} from './all-sounds.js?v=__BUILD_ID__';

/** System preferences, Saved sounds: every saved sound to one file, and back (src/all-sounds.js). */

export const ALL_SOUNDS_FILENAME='project6581-all-sounds.json';
const MAX_FILE_BYTES=16*1024*1024;

// User-facing text, kept together for later localization.
const TEXT={
 nothing:'Nothing to export: no saved sounds or drafts in this browser.',
 confirmReplace:count=>count===1?'Replace 1 of your sounds that has the same name?':`Replace ${count} of your sounds that have the same names?`,
 canceled:'Import canceled. Nothing was changed.',
 imported:({added,replaced,unchanged})=>`Imported: ${added} added, ${replaced} replaced, ${unchanged} already here.`,
 leftOut:count=>` Drafts left out because the list is full: ${count}.`,
 dropped:count=>` Drafts that could not be read: ${count}.`,
 tooLarge:'The file is larger than 16 MB',
 error:message=>'Nothing was changed. '+message
};

/**
 * @param {object} deps $ (id lookup); read() → {presets, kits, grooves, sequences, drafts}, throws when
 *   a library can't be read; save: one function per list, which stores it and refreshes its library.
 */
export function mountAllSounds({$,read,save,win=globalThis.window}){
 const link=$('allSoundsLink'),input=$('allSoundsFile');
 if(!link||!input)return;
 function say(text){
  $('allSoundsStatus').textContent=text;
  announceStatus(text);
 }
 const fail=error=>say(TEXT.error(error.message||String(error)));

 $('allSoundsExport').addEventListener('click',()=>{
  try{
   const sounds=read();
   if(!countSounds(sounds)){say(TEXT.nothing);return}
   exportJsonFile({text:serializeAllSounds(sounds),filename:ALL_SOUNDS_FILENAME,anchor:link,say});
  }catch(error){fail(error)}
 });
 $('allSoundsImport').addEventListener('click',()=>input.click());
 input.addEventListener('change',async()=>{
  const file=input.files?.[0];
  if(!file)return;
  try{
   if(file.size>MAX_FILE_BYTES)throw new RangeError(TEXT.tooLarge);
   const incoming=parseAllSounds(await file.text());
   const mine=read();
   const merged=mergeAllSounds(mine,incoming);
   if(merged.replaced&&!win.confirm(TEXT.confirmReplace(merged.replaced))){say(TEXT.canceled);return}
   saveAllSounds(mine,merged.next,save);
   say(TEXT.imported(merged)+(merged.draftsLeftOut?TEXT.leftOut(merged.draftsLeftOut):'')+(incoming.droppedDrafts?TEXT.dropped(incoming.droppedDrafts):''));
  }catch(error){fail(error)}
  finally{input.value=''}
 });
}
