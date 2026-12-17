import {announceStatus} from './status-messages.js?v=0.157.0+20261217T184938981Z';
import {draftRowLabel} from './drafts.js?v=0.157.0+20261217T184938981Z';
import {serializeGrooveBank,serializeGrooveFile,suggestGrooveName} from './drum-groove-library.js?v=0.157.0+20261217T184938981Z';

/**
 * Groove library dialog (drafts plan D5): Factory grooves (read-only) and My grooves, with Save, Save as…, Rename, Delete,
 * Export, Export all and Import…, and Drafts (D6). Built like the Kit library (drum-kit-library-ui.js); names
 * come from window.prompt and deletes from window.confirm. The studio owns the grooves and does
 * every write and load; this module only shows them and asks.
 */

const MAX_GROOVE_FILE_BYTES=2*1024*1024;
export const GROOVE_BANK_FILENAME='project6581-grooves.6581drum.json';

// User-facing text, kept together for later localization.
const TEXT={
 emptyUserList:'No saved grooves yet. Use Save as… to keep the current pattern and kit.',
 promptSaveAs:'Save the current pattern and kit as a new groove',
 promptRename:'Rename groove',
 confirmDelete:name=>'Delete '+name+'? This cannot be undone.',
 saved:name=>'Saved '+name,
 renamed:name=>'Renamed to '+name,
 deleted:name=>'Deleted '+name+' · the pattern keeps playing as it is',
 loaded:name=>'Groove: '+name,
 imported:(count,replaced)=>'Imported '+count+' '+(count===1?'groove':'grooves')+(replaced?' ('+replaced+' replaced)':''),
 importedAndLoaded:name=>'Imported and loaded '+name,
 importedNotLoaded:name=>'Imported '+name+' · not loaded; the current pattern stays',
 fileTooLarge:'Groove file is larger than 2 MB',
 fileReady:'File ready · tap Download JSON if it did not download',
 downloadLink:'Download JSON',
 error:message=>'Groove error: '+message,
 storage:message=>'Saved grooves are unavailable: '+message,
 idle:'Choose a groove, or save the current pattern and kit as your own.',
 noDrafts:'No drafts. Pattern changes are kept here when you load another groove.',
 saveDraftButton:'Save…',
 saveDraft:name=>`Save… ${name} as a groove`,
 promptSaveDraft:'Save this draft as a groove',
 draftLoaded:name=>`Groove: ${name} · draft, not saved yet`,
 draftSaved:name=>`Saved ${name} from drafts`,
 confirmClear:count=>count===1?'Delete 1 groove draft? This cannot be undone.':`Delete ${count} groove drafts? This cannot be undone.`,
 cleared:'Groove drafts cleared'
};

/**
 * Which actions are enabled. `currentId` is the groove the current pattern came from (factory,
 * yours, or null); `changed` says whether the pattern or kit differs from it since. Only your own
 * grooves can be saved over, renamed or deleted; factory grooves are read-only.
 */
export function grooveActionState({currentId,changed,userGrooves,factoryGrooves=[]}){
 const selected=currentId&&userGrooves.some(groove=>groove.id===currentId)?currentId:null;
 const factory=currentId&&factoryGrooves.some(groove=>groove.id===currentId)?currentId:null;
 return {
  selectedId:selected,
  factoryId:factory,
  save:Boolean(selected&&changed),
  saveAs:true,
  rename:Boolean(selected),
  delete:Boolean(selected),
  export:true,
  exportAll:userGrooves.length>0,
  import:true
 };
}

/** "<name>.6581drum.json" with a file-safe name. */
export function grooveFilename(name){
 const slug=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||'groove';
 return slug+'.6581drum.json';
}

/**
 * @param {object} deps $ (id lookup); getFactoryGrooves, getUserGrooves, getCurrentId, isChanged, getCurrentGroove
 *   (the current pattern and kit as a groove), getStorageError; loadGroove(id), saveAs(name),
 *   saveOver(id), rename(id,name), remove(id), importText(text) → {imported, replaced, loaded}
 *   (each may throw; the message is shown). loadGroove and importText's load return false when
 *   the person chose to keep the current pattern.
 *   Drafts (drafts plan D6): getDrafts() → groove drafts, newest first; applyDraft(id) (false when
 *   canceled), saveDraft(id,name) → the saved groove, clearDrafts().
 */
export function mountDrumGrooveLibrary({$,getFactoryGrooves=()=>[],getUserGrooves,getCurrentId,isChanged,getCurrentGroove,getStorageError=()=>null,
 loadGroove,saveAs,saveOver,rename,remove,importText,
 getDrafts=()=>[],applyDraft,saveDraft,clearDrafts,doc=globalThis.document,win=globalThis.window}){
 const dialog=$('drumGrooveDialog'),opener=$('drumGroovesOpen');
 if(!dialog||!opener)return null;
 let downloadUrl=null;

 function message(text,{announce=true}={}){
  $('drumGrooveStatus').textContent=text;
  if(announce)announceStatus(text);
 }
 function state(){
  return grooveActionState({currentId:getCurrentId(),changed:isChanged(),userGrooves:getUserGrooves(),factoryGrooves:getFactoryGrooves()});
 }
 function grooveButton(groove,current){
  const button=doc.createElement('button');
  button.type='button';button.className='preset-item';
  button.dataset.id=groove.id;
  button.textContent=groove.name;
  button.setAttribute('aria-current',String(current));
  return button;
 }
 function render(text=null){
  const grooves=getUserGrooves(),actions=state();
  $('factoryGrooveList')?.replaceChildren(...getFactoryGrooves().map(groove=>grooveButton(groove,groove.id===actions.factoryId)));
  const items=grooves.map(groove=>grooveButton(groove,groove.id===actions.selectedId));
  if(!items.length){
   const empty=doc.createElement('div');
   empty.className='preset-empty';empty.textContent=TEXT.emptyUserList;
   items.push(empty);
  }
  $('userGrooveList').replaceChildren(...items);
  $('drumGrooveSave').disabled=!actions.save;
  $('drumGrooveSaveAs').disabled=!actions.saveAs;
  $('drumGrooveRename').disabled=!actions.rename;
  $('drumGrooveDelete').disabled=!actions.delete;
  $('drumGrooveExport').disabled=!actions.export;
  $('drumGrooveExportAll').disabled=!actions.exportAll;
  $('drumGrooveImport').disabled=!actions.import;
  renderDrafts();
  const storageError=getStorageError();
  if(text!==null)message(text);
  else message(storageError?TEXT.storage(storageError):TEXT.idle,{announce:false});
 }
 function renderDrafts(){
  const list=$('grooveDraftList');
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
  $('grooveDraftsClear').disabled=!drafts.length;
 }
 /** Runs an action; an error is shown in the status line instead of thrown. */
 function guard(work){
  try{work()}
  catch(error){message(TEXT.error(error.message||String(error)))}
 }
 function selectedGroove(){
  const id=state().selectedId;
  return id?getUserGrooves().find(groove=>groove.id===id)??null:null;
 }
 function exportFile(json,filename){
  if(downloadUrl)URL.revokeObjectURL(downloadUrl);
  downloadUrl=URL.createObjectURL(new Blob([json],{type:'application/json'}));
  const anchor=$('drumGrooveExportLink');
  anchor.href=downloadUrl;anchor.download=filename;anchor.hidden=false;
  anchor.textContent=TEXT.downloadLink;
  anchor.click();
  message(TEXT.fileReady);
 }

 opener.addEventListener('click',()=>{
  if(dialog.open)return;
  $('drumGrooveExportLink').hidden=true;
  render();
  dialog.showModal();
 });
 $('drumGrooveClose').addEventListener('click',()=>dialog.close());
 dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close()});
 dialog.addEventListener('close',()=>opener.focus());
 for(const listId of ['factoryGrooveList','userGrooveList']){
  $(listId)?.addEventListener('click',event=>{
   const button=event.target.closest?.('button.preset-item');
   if(!button||!$(listId).contains(button))return;
   guard(()=>{
    if(loadGroove(button.dataset.id)===false){render();return}
    render(TEXT.loaded(button.textContent));
   });
  });
 }
 const allGrooves=()=>[...getFactoryGrooves(),...getUserGrooves()];
 $('grooveDraftList')?.addEventListener('click',event=>{
  const button=event.target.closest?.('button');
  if(!button||!$('grooveDraftList').contains(button))return;
  const draft=getDrafts().find(row=>row.id===(button.dataset.draftId??button.dataset.saveDraftId));
  guard(()=>{
   if(!draft){render();return}
   if(button.dataset.draftId){
    if(applyDraft(draft.id)===false){render();return}
    render(TEXT.draftLoaded(draft.name));
    return;
   }
   const answer=win.prompt(TEXT.promptSaveDraft,suggestGrooveName(draft.name,allGrooves()));
   if(answer===null)return;
   const groove=saveDraft(draft.id,answer);
   render(TEXT.draftSaved(groove.name));
  });
 });
 $('grooveDraftsClear')?.addEventListener('click',()=>guard(()=>{
  const count=getDrafts().length;
  if(!count||!win.confirm(TEXT.confirmClear(count)))return;
  clearDrafts();
  render(TEXT.cleared);
 }));
 $('drumGrooveSave').addEventListener('click',()=>guard(()=>{
  const groove=selectedGroove();
  if(!groove)return;
  saveOver(groove.id);
  render(TEXT.saved(groove.name));
 }));
 $('drumGrooveSaveAs').addEventListener('click',()=>guard(()=>{
  const answer=win.prompt(TEXT.promptSaveAs,suggestGrooveName(getCurrentGroove().name,allGrooves()));
  if(answer===null)return;
  const groove=saveAs(answer);
  render(TEXT.saved(groove.name));
 }));
 $('drumGrooveRename').addEventListener('click',()=>guard(()=>{
  const groove=selectedGroove();
  if(!groove)return;
  const answer=win.prompt(TEXT.promptRename,groove.name);
  if(answer===null)return;
  const renamed=rename(groove.id,answer);
  render(TEXT.renamed(renamed.name));
 }));
 $('drumGrooveDelete').addEventListener('click',()=>guard(()=>{
  const groove=selectedGroove();
  if(!groove||!win.confirm(TEXT.confirmDelete(groove.name)))return;
  remove(groove.id);
  render(TEXT.deleted(groove.name));
 }));
 // Export: the pattern and kit playing now, as Export groove… always did.
 $('drumGrooveExport').addEventListener('click',()=>guard(()=>{
  const groove=getCurrentGroove();
  exportFile(serializeGrooveFile(groove),grooveFilename(groove.name));
 }));
 $('drumGrooveExportAll').addEventListener('click',()=>guard(()=>{
  const grooves=getUserGrooves();
  if(!grooves.length)return;
  exportFile(serializeGrooveBank(grooves),GROOVE_BANK_FILENAME);
 }));
 $('drumGrooveImport').addEventListener('click',()=>$('drumGrooveFile').click());
 $('drumGrooveFile').addEventListener('change',async()=>{
  const input=$('drumGrooveFile'),file=input.files?.[0];
  if(!file)return;
  try{
   if(file.size>MAX_GROOVE_FILE_BYTES)throw new Error(TEXT.fileTooLarge);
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
