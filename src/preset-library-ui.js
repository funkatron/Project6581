import {announceStatus} from './status-messages.js?v=__BUILD_ID__';
import {exportJsonFile} from './export-file.js?v=__BUILD_ID__';
import {draftRowLabel} from './drafts.js?v=__BUILD_ID__';
import {FACTORY_PRESETS,FACTORY_GROUPS,factoryGroup,PRESET_VERSION,cleanPresetName,keepPlayingPhrase,presetComparableSettings,presetHasPart,PRESET_PARTS,presetPartsFor,presetPartsOf,stripPresetParts,withPresetParts,readUserPresets,writeUserPresets,exportPreset,exportPresetBank,importPresetFile,mergeImportedPresets,newUserPresetId} from "./preset-library.js?v=__BUILD_ID__";

/** Save as: the parts ticked the last time, as a JSON list. */
export const PRESET_SAVE_PARTS_KEY='project6581.preset-save-parts';
/** The one switch this replaced ('yes' / 'no'); still read once so the old choice carries over. */
export const PRESET_SAVE_DRUMS_KEY='project6581.preset-save-include-drums';
/** The parts to tick for a new save: all the first time, then as last used. Unreadable storage gives all. */
export function savePartsDefault(storage){
 try{
  const stored=JSON.parse(storage?.getItem(PRESET_SAVE_PARTS_KEY)??'null');
  if(Array.isArray(stored))return PRESET_PARTS.filter(part=>part==='sound'||stored.includes(part));
  if(storage?.getItem(PRESET_SAVE_DRUMS_KEY)==='no')return presetPartsFor({includeDrums:false});
 }catch{/* all parts */}
 return [...PRESET_PARTS];
}
/** Remembers the ticked parts; when storage can't be written they just aren't remembered. */
export function rememberSaveParts(storage,parts){
 try{storage?.setItem(PRESET_SAVE_PARTS_KEY,JSON.stringify(PRESET_PARTS.filter(part=>parts.includes(part))))}
 catch{/* not remembered */}
}
/** Library rows: the short mark and the spoken name of each optional part. */
export const PRESET_PART_MARKS=Object.freeze({effects:['FX','synth effects'],kit:['KIT','drum kit'],pattern:['PAT','drum pattern'],phrase:['PHR','phrase'],tempo:['BPM','tempo']});
function browserStorage(){
 try{return window.localStorage}
 catch{return null}
}

// Drafts strings (drafts plan D3), kept together for translation.
const TEXT={
 currentSound:'Current sound',
 noDrafts:'No drafts. Changes you make are kept here when you load another sound.',
 // Starts with the button's visible text, so speech input can say what it sees.
 saveDraft:name=>`Save… ${name} as a preset`,
 saveDraftButton:'Save…',
 draftNotKept:'Your changes can’t be kept as a draft (browser storage is full or unavailable). Load anyway and lose them?',
 confirmClear:count=>count===1?'Delete 1 draft? This cannot be undone.':`Delete ${count} drafts? This cannot be undone.`,
 cleared:'Drafts cleared',
 draftLoaded:name=>`Loaded draft ${name} · not saved yet`,
 draftSaved:name=>`Saved ${name} from drafts`
};

const presetStateListeners=new Set();
/** UI v2 top bar: called after every render with {name, dirty, kind}. Returns an unsubscribe. */
export function onPresetState(listener){
 presetStateListeners.add(listener);
 return ()=>presetStateListeners.delete(listener);
}

/** Presets in library order: factory by category group (as listed), then user presets. */
export function orderedPresetKeys(factory,user,groups=FACTORY_GROUPS){
 const rank=preset=>groups.indexOf(factoryGroup(preset.category));
 return [
  ...[...factory].sort((a,b)=>rank(a)-rank(b)).map(preset=>({kind:'factory',id:preset.id})),
  ...user.map(preset=>({kind:'user',id:preset.id}))
 ];
}

/** Previous (-1) or next (+1) preset, wrapping; with nothing selected, next is the first and previous the last. */
export function stepPresetKey(order,selected,delta){
 if(!order.length)return null;
 const at=selected?order.findIndex(key=>key.kind===selected.kind&&key.id===selected.id):-1;
 if(at<0)return delta<0?order[order.length-1]:order[0];
 return order[(at+delta+order.length)%order.length];
}

// Dialog, save, rename, import, and export. Applying a sound and switching
// the SID model stay with the studio, which owns the keyboard and the engine.
export function mountPresetLibrary({$,snapshotSettings,applySettings,setLoading,isLoading,drafts,keepOtherDrafts=()=>true}){
 const snapshotPresetSettings=snapshotSettings;
 const applyPresetSettings=applySettings;
 const setPresetLoading=setLoading;
 let draftName=null;
 // Loaded over a playing synth phrase (drafts plan D1): the phrase isn't part of this preset,
 // as drums aren't part of a no-drums preset. Its own phrase counts for changes and Save.
 let phraseKept=false;
 let userPresets=[],selectedPreset=null,presetDirty=false,presetStorageError=null;
 try{userPresets=readUserPresets(window.localStorage)}
 catch(error){presetStorageError=error.message||String(error)}
 function currentPreset(){
  if(selectedPreset?.kind==='factory')return FACTORY_PRESETS.find(preset=>preset.id===selectedPreset.id)||null;
  if(selectedPreset?.kind==='user')return userPresets.find(preset=>preset.id===selectedPreset.id)||null;
  return null;
 }
 function presetMessage(message,{announce=true}={}){
  $('presetStatus').textContent=message;
  // Also in the status footer under the keyboard (UI v2), where it is seen with the dialog closed.
  // Plain refreshes (current patch name, unsaved marker) stay in the dialog only.
  if(announce)announceStatus(message);
 }
 /** The five part marks of a library row: filled for a part the preset holds, outlined for one it leaves alone. */
 function partMarks(settings){
  const marks=document.createElement('span');marks.className='preset-parts';marks.setAttribute('role','img');
  const held=[];
  for(const [part,[mark,spoken]] of Object.entries(PRESET_PART_MARKS)){
   const on=presetHasPart(settings,part);
   const tag=document.createElement('span');tag.className='preset-part'+(on?'':' is-off');tag.textContent=mark;
   marks.append(tag);if(on)held.push(spoken);
  }
  marks.setAttribute('aria-label',held.length?', with '+held.join(', '):', synth sound only');
  return marks;
 }
 function renderPresetLibrary(message=null){
  const loading=isLoading();
  const selected=selectedPreset?selectedPreset.kind+':'+selectedPreset.id:null;
  for(const [kind,presets,listId] of [
   ['factory',FACTORY_PRESETS,'factoryPresetList'],['user',userPresets,'userPresetList']
  ]){
   const list=$(listId);
   // Stable category headings make the 30 factory sounds navigable without changing preset IDs.
   const ordered=kind==='factory'
    ?[...presets].sort((a,b)=>FACTORY_GROUPS.indexOf(factoryGroup(a.category))-FACTORY_GROUPS.indexOf(factoryGroup(b.category)))
    :presets;
   const items=[];
   let previousGroup=null;
   for(const preset of ordered){
    if(kind==='factory'){
     const group=factoryGroup(preset.category);
     if(group!==previousGroup){
      const heading=document.createElement('div');
      heading.className='preset-category-heading';
      heading.setAttribute('role','heading');
      heading.setAttribute('aria-level','4');
      heading.textContent=group;
      items.push(heading);
      previousGroup=group;
     }
    }
    const button=document.createElement('button');
    button.type='button';button.className='preset-item';
    button.dataset.kind=kind;button.dataset.id=preset.id;
    button.append(document.createTextNode(preset.name),partMarks(preset.settings));
    if(kind==='factory'){
     const category=document.createElement('span');
     category.className='preset-item-category';category.textContent=preset.category;
     button.append(category);
    }
    button.setAttribute('aria-current',String(selected===kind+':'+preset.id));
    items.push(button);
   }
   if(!items.length){
    const empty=document.createElement('div');empty.className='preset-empty';
    empty.textContent='No user presets yet. Use Save as… to create one.';
    items.push(empty);
   }
   list.replaceChildren(...items);
  }
  const editable=selectedPreset?.kind==='user';
  $('presetSave').disabled=loading||!editable;
  $('presetRename').disabled=loading||!editable;
  $('presetDelete').disabled=loading||!editable;
  $('presetExportBank').disabled=loading||!userPresets.length;
  for(const id of ['presetSaveAs','presetExport','presetImport'])$(id).disabled=loading;
  renderDrafts(loading);
  for(const id of ['factoryPresetList','userPresetList'])
   $(id).querySelectorAll('button').forEach(button=>button.disabled=loading);
  const p=currentPreset();
  const name=p?.name||draftName||'Current sound';
  $('presetCurrent').textContent=name+(presetDirty?' •':'');
  $('presetOpen').title=name+(presetDirty?' (unsaved changes)':'')+' · Open presets';
  $('presetOpen').setAttribute('aria-label','Open preset library. '+name+(presetDirty?', unsaved changes':''));
  const description=p?name+(presetDirty?' · unsaved changes':''):'Current sound';
  presetMessage(message??(presetStorageError?'Local preset storage unavailable: '+presetStorageError:description),{announce:message!=null});
  for(const listener of presetStateListeners)listener({name,dirty:presetDirty,kind:selectedPreset?.kind??null});
 }
 /** The current sound as `preset` would store it: drums only if it has them, its own phrase if one was kept. */
 function snapshotFor(preset){
  const current=snapshotPresetSettings({parts:presetPartsOf(preset.settings)});
  return phraseKept?keepPlayingPhrase(current,preset.settings):current;
 }
 /** True when the current sound differs from what loading `preset` would apply. */
 function differsFrom(preset){
  const current=snapshotFor(preset);
  return JSON.stringify(presetComparableSettings(current))!==JSON.stringify(presetComparableSettings(preset.settings));
 }
 function refreshDirty(){
  const preset=currentPreset();
  const changed=Boolean(!selectedPreset&&draftName)||(Boolean(preset)&&differsFrom(preset));
  if(changed!==presetDirty){presetDirty=changed;renderPresetLibrary();}
 }
 function renderDrafts(loading){
  const rows=drafts.list('preset');
  const now=Date.now();
  const items=rows.map(draft=>{
   const {name,time}=draftRowLabel(draft,now);
   const row=document.createElement('div');row.className='draft-row';
   const load=document.createElement('button');
   load.type='button';load.className='preset-item';load.dataset.draftId=draft.id;
   const when=document.createElement('span');when.className='preset-item-category';when.textContent=time;
   load.append(document.createTextNode(name),when);
   const save=document.createElement('button');
   save.type='button';save.className='draft-save';save.dataset.saveDraftId=draft.id;
   save.textContent=TEXT.saveDraftButton;save.setAttribute('aria-label',TEXT.saveDraft(name));
   for(const button of [load,save])button.disabled=loading;
   row.append(load,save);
   return row;
  });
  if(!items.length){
   const empty=document.createElement('div');empty.className='preset-empty';
   empty.textContent=TEXT.noDrafts;
   items.push(empty);
  }
  $('presetDraftList').replaceChildren(...items);
  $('presetDraftsClear').disabled=loading||!rows.length;
 }
 /**
  * Before a load replaces the current sound: keeps its unsaved changes as a draft. When they
  * can't be kept, asks; false means the person chose to keep the current sound.
  */
 function keepPresetDraftIfChanged(){
  if(!presetDirty)return true;
  const preset=currentPreset();
  try{
   drafts.keep({kind:'preset',name:preset?.name??draftName??TEXT.currentSound,
    data:{settings:snapshotPresetSettings(preset?{parts:presetPartsOf(preset.settings)}:{})}});
   return true;
  }catch{return window.confirm(TEXT.draftNotKept)}
 }
 /**
  * Every draft a load of `incoming` settings keeps: the preset's own, then (from the studio)
  * the kit when the preset draft doesn't hold it. False when the person chose to stay.
  */
 function keepDraftsBeforeLoad(incoming){
  const presetChanged=presetDirty;
  const current=currentPreset();
  const holds=part=>current?presetHasPart(current.settings,part):true;
  if(!keepPresetDraftIfChanged())return false;
  return keepOtherDrafts({presetChanged,presetHasKit:holds('kit'),presetHasPattern:holds('pattern'),
   replacesKit:presetHasPart(incoming,'kit'),replacesPattern:presetHasPart(incoming,'pattern')});
 }
 function findDraft(id){return drafts.list('preset').find(draft=>draft.id===id)||null}
 async function loadDraft(id){
  if(isLoading())return;
  const draft=findDraft(id);
  if(!draft){renderPresetLibrary();return}
  if(!keepDraftsBeforeLoad(draft.data.settings))return;
  setPresetLoading(true);
  try{
   await applyPresetSettings(draft.data.settings);
   selectedPreset=null;draftName=draft.name;presetDirty=true;phraseKept=false;
   try{drafts.remove(draft.id)}catch{/* stays in Drafts; loading it again does no harm */}
   renderPresetLibrary(TEXT.draftLoaded(draft.name));
   $('presetDialog').close();
  }catch(error){presetMessage('Could not load preset: '+(error.message||error))}
  finally{setPresetLoading(false)}
 }
 function savePresetList(next){
  if(presetStorageError)throw new Error('Local storage is unavailable. Export your sound as JSON instead.');
  userPresets=writeUserPresets(window.localStorage,next);
 }
 /** An import may have replaced the settings of the selected preset; the sound stays as it is. */
 function syncDirtyAfterImport(){
  const selected=currentPreset();
  if(selectedPreset||!draftName)
   presetDirty=Boolean(selected)&&differsFrom(selected);
 }
 function exportPresetFile(json,filename){
  exportJsonFile({text:json,filename,anchor:$('presetExportLink'),say:presetMessage});
 }
 function guardPresetAction(work){
  if(isLoading())return null;
  try{return work()}catch(error){presetMessage('Preset error: '+(error.message||error));return null}
 }
 $('presetOpen').addEventListener('click',()=>{
  if(!$('presetDialog').open)$('presetDialog').showModal();
 });
 $('presetClose').addEventListener('click',()=>$('presetDialog').close());
 $('presetDialog').addEventListener('click',event=>{
  if(event.target===$('presetDialog'))$('presetDialog').close();
 });
 async function loadSelectedPreset(kind,id){
  if(isLoading())return;
  const source=kind==='factory'?FACTORY_PRESETS:kind==='user'?userPresets:null;
  const preset=source?.find(item=>item.id===id);
  if(!preset){presetMessage('Preset not found');return}
  if(!keepDraftsBeforeLoad(preset.settings))return;
  setPresetLoading(true);
  try{
   const outcome=await applyPresetSettings(preset.settings);
   selectedPreset={kind,id};draftName=null;presetDirty=false;phraseKept=Boolean(outcome.phraseKept);renderPresetLibrary();
   presetMessage(outcome.silenced
    ?'Loaded '+preset.name+' · held notes stopped (routing or voices changed)'
    :'Loaded '+preset.name+' · held notes may continue');
   $('presetDialog').close();
  }catch(error){presetMessage('Could not load preset: '+(error.message||error))}
  finally{
   setPresetLoading(false);
  }
 }
 // UI v2 top bar ▲ ▼ (hidden in v1): step through the library in list order.
 function stepPreset(delta){
  const key=stepPresetKey(orderedPresetKeys(FACTORY_PRESETS,userPresets),selectedPreset,delta);
  if(key)void loadSelectedPreset(key.kind,key.id);
 }
 $('presetPrev')?.addEventListener('click',()=>stepPreset(-1));
 $('presetNext')?.addEventListener('click',()=>stepPreset(1));
 for(const listId of ['factoryPresetList','userPresetList']){
  $(listId).addEventListener('click',event=>{
   const button=event.target.closest('button.preset-item');
   if(button&&$(listId).contains(button))
    void loadSelectedPreset(button.dataset.kind,button.dataset.id);
  });
 }
 $('presetDraftList').addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button||!$('presetDraftList').contains(button))return;
  if(button.dataset.draftId)void loadDraft(button.dataset.draftId);
  else if(button.dataset.saveDraftId){
   const draft=findDraft(button.dataset.saveDraftId);
   if(draft)openSaveDialog(draft);else renderPresetLibrary();
  }
 });
 $('presetDraftsClear').addEventListener('click',()=>guardPresetAction(()=>{
  const count=drafts.list('preset').length;
  if(!count||!window.confirm(TEXT.confirmClear(count)))return;
  drafts.clear('preset');
  renderPresetLibrary(TEXT.cleared);
 }));
 $('presetSave').addEventListener('click',()=>guardPresetAction(()=>{
  if(selectedPreset?.kind!=='user')return;
  const index=userPresets.findIndex(preset=>preset.id===selectedPreset.id);
  if(index<0)throw new Error('User preset not found');
  const next=userPresets.slice();
  // Save keeps the preset's own choice of drums, and its own phrase if a playing one was kept.
  next[index]={...next[index],settings:snapshotFor(next[index])};
  savePresetList(next);presetDirty=false;renderPresetLibrary('Saved '+next[index].name);
 }));
 // Save as: a dialog over the library with the name and the parts to save.
 const saveDialog=$('presetSaveDialog');
 function showSaveError(message){
  $('presetSaveError').textContent=message;
  $('presetSaveName').setAttribute('aria-invalid',String(Boolean(message)));
 }
 const partBoxes=[...$('presetSaveParts').querySelectorAll('input[data-part]')];
 const tickedParts=()=>PRESET_PARTS.filter(part=>part==='sound'||partBoxes.some(box=>box.dataset.part===part&&box.checked&&!box.disabled));
 const tickAll=on=>{for(const box of partBoxes)if(!box.disabled)box.checked=on};
 $('presetSaveAll').addEventListener('click',()=>tickAll(true));
 $('presetSaveSoundOnly').addEventListener('click',()=>tickAll(false));
 // Save… on a draft row saves that draft's settings; the current sound is left as it is.
 let savingDraft=null;
 function openSaveDialog(draft=null){
  if(isLoading())return;
  savingDraft=draft;
  $('presetSaveName').value=draft?.name||currentPreset()?.name||draftName||'My SID Sound';
  // A draft offers only the parts it holds; saving over your own preset starts as that preset; a new save as last used.
  const loaded=selectedPreset?.kind==='user'?currentPreset():null;
  const start=draft?presetPartsOf(draft.data.settings):loaded?presetPartsOf(loaded.settings):savePartsDefault(browserStorage());
  for(const box of partBoxes){
   box.checked=start.includes(box.dataset.part);
   box.disabled=Boolean(draft)&&!box.checked;
  }
  showSaveError('');
  saveDialog.showModal();
  $('presetSaveName').select();
 }
 function closeSaveDialog(){if(saveDialog.open)saveDialog.close()}
 $('presetSaveAs').addEventListener('click',()=>openSaveDialog());
 $('presetSaveCancel').addEventListener('click',closeSaveDialog);
 // Cancel, Escape and a finished save all close here: back to Save as.
 saveDialog.addEventListener('close',()=>{
  savingDraft=null;for(const box of partBoxes)box.disabled=false;
  $('presetSaveAs').focus();
 });
 $('presetSaveForm').addEventListener('submit',event=>{
  event.preventDefault();
  if(isLoading())return;
  try{
   const name=cleanPresetName($('presetSaveName').value);
   if(userPresets.some(preset=>preset.name.toLowerCase()===name.toLowerCase()))
    throw new Error('That name already exists. Choose a different name or use Save.');
   const parts=tickedParts();
   if(savingDraft){
    const draft=savingDraft;
    const settings=stripPresetParts(withPresetParts(draft.data.settings,parts.filter(part=>presetHasPart(draft.data.settings,part))));
    savePresetList([...userPresets,{id:newUserPresetId(),name,settings}]);
    try{drafts.remove(draft.id)}catch{/* saved; the draft row stays until storage works */}
    renderPresetLibrary(TEXT.draftSaved(name));
    closeSaveDialog();
    return;
   }
   const preset={id:newUserPresetId(),name,settings:snapshotPresetSettings({parts})};
   savePresetList([...userPresets,preset]);
   rememberSaveParts(browserStorage(),parts);
   selectedPreset={kind:'user',id:preset.id};draftName=null;presetDirty=false;phraseKept=false;renderPresetLibrary('Saved '+name);
   closeSaveDialog();
  }catch(error){
   showSaveError(error.message||String(error));
   $('presetSaveName').focus();
  }
 });
 $('presetRename').addEventListener('click',()=>guardPresetAction(()=>{
  if(selectedPreset?.kind!=='user')return;
  const preset=currentPreset();if(!preset)return;
  const answer=window.prompt('Rename user preset',preset.name);
  if(answer===null)return;
  const name=cleanPresetName(answer);
  if(userPresets.some(item=>item.id!==preset.id&&item.name.toLowerCase()===name.toLowerCase()))
   throw new Error('A preset already uses that name');
  savePresetList(userPresets.map(item=>item.id===preset.id?{...item,name}:item));
  renderPresetLibrary('Renamed '+name);
 }));
 $('presetDelete').addEventListener('click',()=>guardPresetAction(()=>{
  if(selectedPreset?.kind!=='user')return;
  const preset=currentPreset();if(!preset||!window.confirm('Delete '+preset.name+'? This cannot be undone.'))return;
  savePresetList(userPresets.filter(item=>item.id!==preset.id));
  selectedPreset=null;presetDirty=false;renderPresetLibrary('Deleted preset; current sound remains loaded');
 }));
 $('presetExport').addEventListener('click',()=>guardPresetAction(()=>{
  const preset=currentPreset();
  const name=preset?.name||draftName||'Current sound';
  // A user preset exports with the parts it holds; anything else with the parts last ticked in Save as.
  const parts=selectedPreset?.kind==='user'&&preset?presetPartsOf(preset.settings):savePartsDefault(browserStorage());
  const data=exportPreset({name,settings:snapshotPresetSettings({parts})});
  exportPresetFile(data,'project6581-'+name.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'.json');
 }));
 $('presetExportBank').addEventListener('click',()=>guardPresetAction(()=>{
  if(!userPresets.length)throw new Error('Save a user preset before exporting a bank');
  exportPresetFile(exportPresetBank(userPresets),'project6581-preset-bank.json');
 }));
 $('presetImport').addEventListener('click',()=>{if(!isLoading())$('presetFile').click()});
 $('presetFile').addEventListener('change',async()=>{
  const input=$('presetFile'),file=input.files?.[0];
  if(!file)return;
  if(isLoading()){input.value='';return}
  setPresetLoading(true);
  try{
   if(file.size>2*1024*1024)throw new Error('Preset file is larger than 2 MB');
   const imported=importPresetFile(await file.text());
   const existing=new Set(userPresets.map(preset=>preset.name.toLowerCase()));
   const conflicts=imported.filter(preset=>existing.has(preset.name.toLowerCase()));
   if(conflicts.length&&!window.confirm('Replace '+conflicts.length+' existing user preset(s) with matching names?')){
    presetMessage('Import canceled');return;
   }
   savePresetList(mergeImportedPresets(userPresets,imported));
   syncDirtyAfterImport();
   const importedMessage='Imported '+imported.length+' preset(s).'+
    (presetDirty?' Selected preset has unsaved changes; Save will replace the imported settings.':
     ' Choose one from My presets.');
   renderPresetLibrary(importedMessage);
  }catch(error){presetMessage('Import failed: '+(error.message||error))}
  finally{input.value='';setPresetLoading(false)}
 });
 document.addEventListener('input',event=>{
  if(event.target.id==='presetFile')return;
  if(event.target.closest('#voicePanel')||event.target.closest('#playPanel')||event.target.id==='masterBpm')
   refreshDirty();
 });
 document.addEventListener('change',event=>{
  if(event.target.id==='presetFile')return;
  if(event.target.closest('#voicePanel')||event.target.closest('#playPanel')||event.target.id==='masterBpm')
   refreshDirty();
 });
 renderPresetLibrary();
 function selectFactoryPreset(id){
  if(!FACTORY_PRESETS.some(preset=>preset.id===id))return false;
  selectedPreset={kind:'factory',id};
  draftName=null;
  presetDirty=false;
  phraseKept=false;
  renderPresetLibrary();
  return true;
 }
 return {
  refreshDirty,
  async loadLabDraft(preset){
   if(isLoading())throw new Error('Wait for the current patch to finish loading.');
   if(!keepDraftsBeforeLoad(preset.settings))return false;
   setPresetLoading(true);
   try{
    await applyPresetSettings(preset.settings);
    selectedPreset=null;draftName=preset.name;presetDirty=true;phraseKept=false;
   }finally{
    setPresetLoading(false);
    renderPresetLibrary();
   }
   return true;
  },
  selectFactoryPreset,
  selectedKind(){return selectedPreset?.kind??null},
  userCount(){return userPresets.length},
  /** The user presets; throws when they could not be read, so an export is never missing them silently. */
  userPresets(){
   if(presetStorageError)throw new Error('Presets could not be read: '+presetStorageError);
   return userPresets;
  },
  /** Stores a whole new list of user presets (import of all sounds). The current sound stays. */
  replaceUserPresets(next){
   if(isLoading())throw new Error('Wait for the current patch to finish loading.');
   savePresetList(next);
   syncDirtyAfterImport();
   renderPresetLibrary();
  }
 };
}

void PRESET_VERSION;
