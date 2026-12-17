import {announceStatus} from './status-messages.js?v=0.159.0+20261217T222312306Z';
import {draftRowLabel} from './drafts.js?v=0.159.0+20261217T222312306Z';
import {serializeSequenceBank,serializeSequenceFile,suggestSequenceName} from './game-sequence-library.js?v=0.159.0+20261217T222312306Z';

/**
 * Sequence library dialog (agents/game-sequences-plan.md, G2 and G3): Factory sequences
 * (read-only) and My sequences, with Save, Save as…, Rename, Delete, Export, Export all and
 * Import…, and Drafts (G4). Built like the Groove library (drum-groove-library-ui.js); names come from
 * window.prompt and deletes from window.confirm. The studio owns the sequences and does every
 * write and load; this module only shows them and asks.
 */

const MAX_SEQUENCE_FILE_BYTES=2*1024*1024;
export const SEQUENCE_BANK_FILENAME='project6581-sequences.6581seq.json';

// User-facing text, kept together for later localization.
const TEXT={
 emptyUserList:'No saved sequences yet. Use Save as… to keep the current steps.',
 promptSaveAs:'Save the current steps, length and rate as a new sequence',
 promptRename:'Rename sequence',
 confirmDelete:name=>'Delete '+name+'? This cannot be undone.',
 saved:name=>'Saved '+name,
 renamed:name=>'Renamed to '+name,
 deleted:name=>'Deleted '+name+' · the steps on the page stay as they are',
 loaded:name=>'Sequence: '+name,
 imported:(count,replaced)=>'Imported '+count+' '+(count===1?'sequence':'sequences')+(replaced?' ('+replaced+' replaced)':''),
 importedAndLoaded:name=>'Imported and loaded '+name,
 importedNotLoaded:name=>'Imported '+name+' · not loaded; the current steps stay',
 fileTooLarge:'Sequence file is larger than 2 MB',
 fileReady:'File ready · tap Download JSON if it did not download',
 downloadLink:'Download JSON',
 error:message=>'Sequence error: '+message,
 storage:message=>'Saved sequences are unavailable: '+message,
 idle:'Choose a sequence, or save the current steps as your own.',
 noDrafts:'No drafts. Step changes are kept here when you load another sequence.',
 saveDraftButton:'Save…',
 saveDraft:name=>`Save… ${name} as a sequence`,
 promptSaveDraft:'Save this draft as a sequence',
 draftLoaded:name=>`Sequence: ${name} · draft, not saved yet`,
 draftSaved:name=>`Saved ${name} from drafts`,
 confirmClear:count=>count===1?'Delete 1 sequence draft? This cannot be undone.':`Delete ${count} sequence drafts? This cannot be undone.`,
 cleared:'Sequence drafts cleared'
};

/**
 * Which actions are enabled. `currentId` is the sequence the steps came from (factory, yours,
 * or null); `changed` says whether the steps or rate differ from it since. Only your own
 * sequences can be saved over, renamed or deleted; factory sequences are read-only.
 */
export function sequenceActionState({currentId,changed,userSequences,factorySequences=[]}){
 const selected=currentId&&userSequences.some(sequence=>sequence.id===currentId)?currentId:null;
 const factory=currentId&&factorySequences.some(sequence=>sequence.id===currentId)?currentId:null;
 return {
  selectedId:selected,
  factoryId:factory,
  save:Boolean(selected&&changed),
  saveAs:true,
  rename:Boolean(selected),
  delete:Boolean(selected),
  export:true,
  exportAll:userSequences.length>0,
  import:true
 };
}

/** "<name>.6581seq.json" with a file-safe name. */
export function sequenceFilename(name){
 const slug=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||'sequence';
 return slug+'.6581seq.json';
}

/**
 * @param {object} deps $ (id lookup); getFactorySequences, getUserSequences, getCurrentId, isChanged, getCurrentSequence
 *   (the current steps, length and rate as a sequence), getStorageError; loadSequence(id), saveAs(name),
 *   saveOver(id), rename(id,name), remove(id), importText(text) → {imported, replaced, loaded}
 *   (each may throw; the message is shown). loadSequence and importText's load return false when
 *   the person chose to keep the current steps.
 */
export function mountGameSequenceLibrary({$,getFactorySequences=()=>[],getUserSequences,getCurrentId,isChanged,getCurrentSequence,getStorageError=()=>null,
 loadSequence,saveAs,saveOver,rename,remove,importText,
 getDrafts=()=>[],applyDraft,saveDraft,clearDrafts,
 doc=globalThis.document,win=globalThis.window}){
 const dialog=$('gameSequenceDialog'),opener=$('gameSequencesOpen');
 if(!dialog||!opener)return null;
 let downloadUrl=null;

 function message(text,{announce=true}={}){
  $('gameSequenceStatus').textContent=text;
  if(announce)announceStatus(text);
 }
 function state(){
  return sequenceActionState({currentId:getCurrentId(),changed:isChanged(),userSequences:getUserSequences(),factorySequences:getFactorySequences()});
 }
 function sequenceButton(sequence,current){
  const button=doc.createElement('button');
  button.type='button';button.className='preset-item';
  button.dataset.id=sequence.id;
  button.textContent=sequence.name;
  button.setAttribute('aria-current',String(current));
  return button;
 }
 function render(text=null){
  const sequences=getUserSequences(),actions=state();
  $('factorySequenceList')?.replaceChildren(...getFactorySequences().map(sequence=>sequenceButton(sequence,sequence.id===actions.factoryId)));
  const items=sequences.map(sequence=>sequenceButton(sequence,sequence.id===actions.selectedId));
  if(!items.length){
   const empty=doc.createElement('div');
   empty.className='preset-empty';empty.textContent=TEXT.emptyUserList;
   items.push(empty);
  }
  $('userSequenceList').replaceChildren(...items);
  $('gameSequenceSave').disabled=!actions.save;
  $('gameSequenceSaveAs').disabled=!actions.saveAs;
  $('gameSequenceRename').disabled=!actions.rename;
  $('gameSequenceDelete').disabled=!actions.delete;
  $('gameSequenceExport').disabled=!actions.export;
  $('gameSequenceExportAll').disabled=!actions.exportAll;
  $('gameSequenceImport').disabled=!actions.import;
  renderDrafts();
  const storageError=getStorageError();
  if(text!==null)message(text);
  else message(storageError?TEXT.storage(storageError):TEXT.idle,{announce:false});
 }
 function renderDrafts(){
  const list=$('sequenceDraftList');
  if(!list)return;
  const drafts=getDrafts(),now=Date.now();
  const items=drafts.map(draft=>{
   const {name,time}=draftRowLabel(draft,now);
   const row=doc.createElement('div');row.className='draft-row';
   const load=doc.createElement('button');
   load.type='button';load.className='preset-item';load.dataset.draftId=draft.id;
   const when=doc.createElement('span');when.className='preset-item-category';when.textContent=time;
   load.append(doc.createTextNode(name),when);
   const save=doc.createElement('button');
   save.type='button';save.className='draft-save';save.dataset.saveDraftId=draft.id;
   save.textContent=TEXT.saveDraftButton;save.setAttribute('aria-label',TEXT.saveDraft(name));
   row.append(load,save);
   return row;
  });
  if(!items.length){
   const empty=doc.createElement('div');empty.className='preset-empty';empty.textContent=TEXT.noDrafts;
   items.push(empty);
  }
  list.replaceChildren(...items);
  $('sequenceDraftsClear').disabled=!drafts.length;
 }
 /** Runs an action; an error is shown in the status line instead of thrown. */
 function guard(work){
  try{work()}
  catch(error){message(TEXT.error(error.message||String(error)))}
 }
 function selectedSequence(){
  const id=state().selectedId;
  return id?getUserSequences().find(sequence=>sequence.id===id)??null:null;
 }
 function exportFile(json,filename){
  if(downloadUrl)URL.revokeObjectURL(downloadUrl);
  downloadUrl=URL.createObjectURL(new Blob([json],{type:'application/json'}));
  const anchor=$('gameSequenceExportLink');
  anchor.href=downloadUrl;anchor.download=filename;anchor.hidden=false;
  anchor.textContent=TEXT.downloadLink;
  anchor.click();
  message(TEXT.fileReady);
 }

 opener.addEventListener('click',()=>{
  if(dialog.open)return;
  $('gameSequenceExportLink').hidden=true;
  render();
  dialog.showModal();
 });
 $('gameSequenceClose').addEventListener('click',()=>dialog.close());
 dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close()});
 dialog.addEventListener('close',()=>opener.focus());
 for(const listId of ['factorySequenceList','userSequenceList']){
  $(listId)?.addEventListener('click',event=>{
   const button=event.target.closest?.('button.preset-item');
   if(!button||!$(listId).contains(button))return;
   guard(()=>{
    if(loadSequence(button.dataset.id)===false){render();return}
    render(TEXT.loaded(button.textContent));
   });
  });
 }
 const allSequences=()=>[...getFactorySequences(),...getUserSequences()];
 $('sequenceDraftList')?.addEventListener('click',event=>{
  const button=event.target.closest?.('button');
  if(!button||!$('sequenceDraftList').contains(button))return;
  const draft=getDrafts().find(row=>row.id===(button.dataset.draftId??button.dataset.saveDraftId));
  guard(()=>{
   if(!draft){render();return}
   if(button.dataset.draftId){
    if(applyDraft(draft.id)===false){render();return}
    render(TEXT.draftLoaded(draft.name));
    return;
   }
   const answer=win.prompt(TEXT.promptSaveDraft,suggestSequenceName(draft.name,allSequences()));
   if(answer===null)return;
   const sequence=saveDraft(draft.id,answer);
   render(TEXT.draftSaved(sequence.name));
  });
 });
 $('sequenceDraftsClear')?.addEventListener('click',()=>guard(()=>{
  const count=getDrafts().length;
  if(!count||!win.confirm(TEXT.confirmClear(count)))return;
  clearDrafts();
  render(TEXT.cleared);
 }));
 $('gameSequenceSave').addEventListener('click',()=>guard(()=>{
  const sequence=selectedSequence();
  if(!sequence)return;
  saveOver(sequence.id);
  render(TEXT.saved(sequence.name));
 }));
 $('gameSequenceSaveAs').addEventListener('click',()=>guard(()=>{
  const answer=win.prompt(TEXT.promptSaveAs,suggestSequenceName(getCurrentSequence().name,allSequences()));
  if(answer===null)return;
  const sequence=saveAs(answer);
  render(TEXT.saved(sequence.name));
 }));
 $('gameSequenceRename').addEventListener('click',()=>guard(()=>{
  const sequence=selectedSequence();
  if(!sequence)return;
  const answer=win.prompt(TEXT.promptRename,sequence.name);
  if(answer===null)return;
  const renamed=rename(sequence.id,answer);
  render(TEXT.renamed(renamed.name));
 }));
 $('gameSequenceDelete').addEventListener('click',()=>guard(()=>{
  const sequence=selectedSequence();
  if(!sequence||!win.confirm(TEXT.confirmDelete(sequence.name)))return;
  remove(sequence.id);
  render(TEXT.deleted(sequence.name));
 }));
 // Export: the steps on the page now, saved or not.
 $('gameSequenceExport').addEventListener('click',()=>guard(()=>{
  const sequence=getCurrentSequence();
  exportFile(serializeSequenceFile(sequence),sequenceFilename(sequence.name));
 }));
 $('gameSequenceExportAll').addEventListener('click',()=>guard(()=>{
  const sequences=getUserSequences();
  if(!sequences.length)return;
  exportFile(serializeSequenceBank(sequences),SEQUENCE_BANK_FILENAME);
 }));
 $('gameSequenceImport').addEventListener('click',()=>$('gameSequenceFile').click());
 $('gameSequenceFile').addEventListener('change',async()=>{
  const input=$('gameSequenceFile'),file=input.files?.[0];
  if(!file)return;
  try{
   if(file.size>MAX_SEQUENCE_FILE_BYTES)throw new Error(TEXT.fileTooLarge);
   const {imported,replaced,loaded}=importText(await file.text());
   if(loaded===false)render(TEXT.importedNotLoaded(imported[0].name));
   else if(loaded)render(TEXT.importedAndLoaded(imported[0].name));
   else render(TEXT.imported(imported.length,replaced.length));
  }
  catch(error){message(TEXT.error(error.message||String(error)))}
  finally{input.value=''}
 });
 return {render,open:()=>opener.click(),get isOpen(){return dialog.open}};
}
