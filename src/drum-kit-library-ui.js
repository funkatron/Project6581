import {announceStatus} from './status-messages.js?v=__BUILD_ID__';
import {parseKitFileText,serializeKitFile,serializeKitBank} from './drum-kit-library.js?v=__BUILD_ID__';

/**
 * Kit library dialog (drum kits plan, section 7, K10): Factory kits (read-only) and My kits,
 * with Save, Save as…, Rename, Delete, Export, Export all and Import…. Built like the Preset
 * library (#presetDialog); names come from window.prompt and deletes from window.confirm.
 * The studio owns the kits and does every write; this module only shows them and asks.
 */

const MAX_KIT_FILE_BYTES=2*1024*1024;
export const KIT_BANK_FILENAME='project6581-drum-kits.6581kit.json';

// User-facing text, kept together for later localization.
const TEXT={
 emptyUserList:'No saved kits yet. Use Save as… to keep the current drums.',
 promptSaveAs:'Save the current drums as a new kit',
 promptRename:'Rename kit',
 confirmDelete:name=>'Delete '+name+'? This cannot be undone.',
 confirmReplace:count=>'Replace '+count+' of your kits with the same name?',
 saved:name=>'Saved '+name,
 renamed:name=>'Renamed to '+name,
 deleted:name=>'Deleted '+name+' · the current drums stay as they are',
 applied:name=>'Kit: '+name,
 imported:(added,replaced)=>'Imported '+(added+replaced)+' '+(added+replaced===1?'kit':'kits')+(replaced?' ('+replaced+' replaced)':''),
 importRenamed:names=>' · renamed '+names.join(', '),
 importCanceled:'Import canceled',
 fileTooLarge:'Kit file is larger than 2 MB',
 fileReady:'File ready · tap Download JSON if it did not download',
 downloadLink:'Download JSON',
 error:message=>'Kit error: '+message,
 storage:message=>'Saved kits are unavailable: '+message,
 idle:'Choose a kit, or save the current drums as your own.'
};

/**
 * Which actions are enabled. `match` is {id, edited} for the current drums (or null);
 * the selected kit is the current one when it is a user kit.
 */
export function kitActionState({match,userKits}){
 const selected=match&&userKits.some(kit=>kit.id===match.id)?match.id:null;
 return {
  selectedId:selected,
  save:Boolean(selected&&match.edited),
  saveAs:true,
  rename:Boolean(selected),
  delete:Boolean(selected),
  export:Boolean(selected),
  exportAll:userKits.length>0,
  import:true
 };
}

/** The name Save as… suggests: the current name, or "<name> copy" when a kit already has it. */
export function suggestKitName(currentName,kits){
 const taken=kits.some(kit=>kit.name.toLowerCase()===currentName.toLowerCase());
 const suffix=' copy';
 return taken?currentName.slice(0,64-suffix.length).trimEnd()+suffix:currentName;
}

/** "<name>.6581kit.json" with a file-safe name. */
export function kitFilename(name){
 const slug=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||'drum-kit';
 return slug+'.6581kit.json';
}

/**
 * @param {object} deps $ (id lookup); getFactoryKits, getUserKits, getMatch, getCurrentName,
 *   getStorageError; applyKit(id), saveAs(name), saveOver(id), rename(id,name), remove(id),
 *   importText(text) → {added,replaced,renamed} (each may throw; the message is shown).
 */
export function mountDrumKitLibrary({$,getFactoryKits,getUserKits,getMatch,getCurrentName,getStorageError=()=>null,
 applyKit,saveAs,saveOver,rename,remove,importText,doc=globalThis.document,win=globalThis.window}){
 const dialog=$('drumKitDialog'),opener=$('drumKitsOpen');
 if(!dialog||!opener)return null;
 let downloadUrl=null;

 function message(text,{announce=true}={}){
  $('drumKitStatus').textContent=text;
  if(announce)announceStatus(text);
 }
 function kitButton(kit,currentId){
  const button=doc.createElement('button');
  button.type='button';button.className='preset-item';
  button.dataset.id=kit.id;
  button.textContent=kit.name;
  button.setAttribute('aria-current',String(kit.id===currentId));
  return button;
 }
 function render(text=null){
  const factory=getFactoryKits(),user=getUserKits(),match=getMatch();
  const state=kitActionState({match,userKits:user});
  const currentId=match&&!match.edited?match.id:state.selectedId;
  $('factoryKitList').replaceChildren(...factory.map(kit=>kitButton(kit,currentId)));
  const userItems=user.map(kit=>kitButton(kit,currentId));
  if(!userItems.length){
   const empty=doc.createElement('div');
   empty.className='preset-empty';empty.textContent=TEXT.emptyUserList;
   userItems.push(empty);
  }
  $('userKitList').replaceChildren(...userItems);
  $('drumKitSave').disabled=!state.save;
  $('drumKitSaveAs').disabled=!state.saveAs;
  $('drumKitRename').disabled=!state.rename;
  $('drumKitDelete').disabled=!state.delete;
  $('drumKitExport').disabled=!state.export;
  $('drumKitExportAll').disabled=!state.exportAll;
  $('drumKitImport').disabled=!state.import;
  const storageError=getStorageError();
  if(text!==null)message(text);
  else message(storageError?TEXT.storage(storageError):TEXT.idle,{announce:false});
 }
 /** Runs an action; an error is shown in the status line instead of thrown. */
 function guard(work){
  try{work()}
  catch(error){message(TEXT.error(error.message||String(error)))}
 }
 function selectedUserKit(){
  const id=kitActionState({match:getMatch(),userKits:getUserKits()}).selectedId;
  return id?getUserKits().find(kit=>kit.id===id)??null:null;
 }
 function exportFile(json,filename){
  if(downloadUrl)URL.revokeObjectURL(downloadUrl);
  downloadUrl=URL.createObjectURL(new Blob([json],{type:'application/json'}));
  const anchor=$('drumKitExportLink');
  anchor.href=downloadUrl;anchor.download=filename;anchor.hidden=false;
  anchor.textContent=TEXT.downloadLink;
  anchor.click();
  message(TEXT.fileReady);
 }

 opener.addEventListener('click',()=>{
  if(dialog.open)return;
  $('drumKitExportLink').hidden=true;
  render();
  dialog.showModal();
 });
 $('drumKitClose').addEventListener('click',()=>dialog.close());
 dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close()});
 dialog.addEventListener('close',()=>opener.focus());
 for(const listId of ['factoryKitList','userKitList']){
  $(listId).addEventListener('click',event=>{
   const button=event.target.closest?.('button.preset-item');
   if(!button||!$(listId).contains(button))return;
   guard(()=>{
    applyKit(button.dataset.id);
    render(TEXT.applied(button.textContent));
   });
  });
 }
 $('drumKitSave').addEventListener('click',()=>guard(()=>{
  const kit=selectedUserKit();
  if(!kit)return;
  saveOver(kit.id);
  render(TEXT.saved(kit.name));
 }));
 $('drumKitSaveAs').addEventListener('click',()=>guard(()=>{
  const answer=win.prompt(TEXT.promptSaveAs,suggestKitName(getCurrentName(),[...getFactoryKits(),...getUserKits()]));
  if(answer===null)return;
  const kit=saveAs(answer);
  render(TEXT.saved(kit.name));
 }));
 $('drumKitRename').addEventListener('click',()=>guard(()=>{
  const kit=selectedUserKit();
  if(!kit)return;
  const answer=win.prompt(TEXT.promptRename,kit.name);
  if(answer===null)return;
  const renamed=rename(kit.id,answer);
  render(TEXT.renamed(renamed.name));
 }));
 $('drumKitDelete').addEventListener('click',()=>guard(()=>{
  const kit=selectedUserKit();
  if(!kit||!win.confirm(TEXT.confirmDelete(kit.name)))return;
  remove(kit.id);
  render(TEXT.deleted(kit.name));
 }));
 $('drumKitExport').addEventListener('click',()=>guard(()=>{
  const kit=selectedUserKit();
  if(!kit)return;
  exportFile(serializeKitFile(kit),kitFilename(kit.name));
 }));
 $('drumKitExportAll').addEventListener('click',()=>guard(()=>{
  const kits=getUserKits();
  if(!kits.length)return;
  exportFile(serializeKitBank(kits),KIT_BANK_FILENAME);
 }));
 $('drumKitImport').addEventListener('click',()=>$('drumKitFile').click());
 $('drumKitFile').addEventListener('change',async()=>{
  const input=$('drumKitFile'),file=input.files?.[0];
  if(!file)return;
  try{
   if(file.size>MAX_KIT_FILE_BYTES)throw new Error(TEXT.fileTooLarge);
   const text=await file.text();
   // Parse here first, only to ask about name clashes; the studio parses again when it imports.
   const names=new Set(getUserKits().map(kit=>kit.name.toLowerCase()));
   const clashes=parseKitFileText(text).kits.filter(kit=>names.has(kit.name.toLowerCase())).length;
   if(clashes&&!win.confirm(TEXT.confirmReplace(clashes))){message(TEXT.importCanceled);return}
   const {added,replaced,renamed}=importText(text);
   render(TEXT.imported(added,replaced.length)+(renamed.length?TEXT.importRenamed(renamed):''));
  }
  catch(error){message(TEXT.error(error.message||String(error)))}
  finally{input.value=''}
 });
 return {render,open:()=>opener.click(),get isOpen(){return dialog.open}};
}
