// UI redesign flag (agents/ui2-architecture.md, A1). U10: v2 is the default.
// The classic interface stays available for one release (`?ui=1` or Prefs),
// then U11 removes it. Switching applies on reload only.

export const UI_VERSION_KEY='project6581.ui-version';

/** The stylesheets v2 adds on top of the v1 ones, relative to index.html. */
export const UI2_STYLESHEETS=[
 './src/ui2/tokens.css?v=0.60.1+20261204T023211388Z',
 './src/ui2/components.css?v=0.60.1+20261204T023211388Z',
 './src/ui2/components-local.css?v=0.60.1+20261204T023211388Z',
 './src/ui2/shell.css?v=0.60.1+20261204T023211388Z',
 './src/ui2/pages.css?v=0.60.1+20261204T023211388Z'
];

/**
 * 1 or 2. `?ui=2` / `?ui=1` decide for this load only (handy for sharing a link);
 * otherwise the Prefs choice kept in this browser ('1' = classic); otherwise 2.
 * A '2' saved while v2 was a preview still reads as 2.
 */
export function uiVersion({search=globalThis.location?.search??'',storage=globalThis.localStorage}={}){
 const param=new URLSearchParams(search).get('ui');
 if(param==='1'||param==='2')return Number(param);
 return storedUiVersion(storage);
}

function storedUiVersion(storage){
 try{return storage?.getItem(UI_VERSION_KEY)==='1'?1:2}catch{return 2}
}

/** Whether `?gallery=1` asks for the v2 component gallery (only used when v2 is on). */
export function ui2GalleryRequested(search=globalThis.location?.search??''){
 return new URLSearchParams(search).get('gallery')==='1';
}

export function storeUiVersion(version,storage=globalThis.localStorage){
 try{
  if(version===1)storage?.setItem(UI_VERSION_KEY,'1');
  else storage?.removeItem(UI_VERSION_KEY);
  return true;
 }catch{return false}
}

/** Marks the document for v2 CSS and adds the v2 stylesheets. Call before the studio starts. */
export function applyUiVersion(version,doc=globalThis.document){
 if(version!==2||!doc)return false;
 doc.documentElement.dataset.ui='2';
 for(const href of UI2_STYLESHEETS){
  const link=doc.createElement('link');
  link.rel='stylesheet';
  link.href=href;
  doc.head.append(link);
 }
 return true;
}

/** Prefs checkbox "New interface" (on by default): stores the choice and asks for a reload. */
export function mountUiVersionPreference($,{storage=globalThis.localStorage,active=uiVersion({storage})}={}){
 const box=$('uiVersion2'),status=$('uiVersionStatus');
 if(!box)return;
 box.checked=storedUiVersion(storage)===2;
 const describe=()=>{
  if(!status)return;
  const wanted=box.checked?2:1;
  status.textContent=wanted===active?(active===2?'On: new interface.':'Off: classic interface (removed in the next release).'):'Reload to apply.';
 };
 describe();
 box.addEventListener('change',()=>{
  if(!storeUiVersion(box.checked?2:1,storage)&&status){status.textContent='Could not save (private browsing?).';return}
  describe();
 });
}
