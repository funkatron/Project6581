// UI redesign flag (agents/ui2-architecture.md, A1). v1 stays the default until
// the owner signs off v2 on iPad. Switching applies on reload only.

export const UI_VERSION_KEY='project6581.ui-version';

/** The stylesheets v2 adds on top of the v1 ones, relative to index.html. */
export const UI2_STYLESHEETS=[
 './src/ui2/tokens.css?v=0.54.0+20261203T185858046Z',
 './src/ui2/components.css?v=0.54.0+20261203T185858046Z',
 './src/ui2/components-local.css?v=0.54.0+20261203T185858046Z',
 './src/ui2/shell.css?v=0.54.0+20261203T185858046Z',
 './src/ui2/pages.css?v=0.54.0+20261203T185858046Z'
];

/**
 * 1 or 2. `?ui=2` / `?ui=1` decide for this load only (handy for sharing a link);
 * otherwise the Prefs choice kept in this browser; otherwise 1.
 */
export function uiVersion({search=globalThis.location?.search??'',storage=globalThis.localStorage}={}){
 const param=new URLSearchParams(search).get('ui');
 if(param==='1'||param==='2')return Number(param);
 try{return storage?.getItem(UI_VERSION_KEY)==='2'?2:1}catch{return 1}
}

/** Whether `?gallery=1` asks for the v2 component gallery (only used when v2 is on). */
export function ui2GalleryRequested(search=globalThis.location?.search??''){
 return new URLSearchParams(search).get('gallery')==='1';
}

export function storeUiVersion(version,storage=globalThis.localStorage){
 try{
  if(version===2)storage?.setItem(UI_VERSION_KEY,'2');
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

/** Prefs checkbox "New interface (preview)": stores the choice and asks for a reload. */
export function mountUiVersionPreference($,{storage=globalThis.localStorage,active=uiVersion({storage})}={}){
 const box=$('uiVersion2'),status=$('uiVersionStatus');
 if(!box)return;
 let stored=1;
 try{stored=storage?.getItem(UI_VERSION_KEY)==='2'?2:1}catch{/* private mode */}
 box.checked=stored===2;
 const describe=()=>{
  if(!status)return;
  const wanted=box.checked?2:1;
  status.textContent=wanted===active?(active===2?'On: new interface preview.':'Off: current interface.'):'Reload to apply.';
 };
 describe();
 box.addEventListener('change',()=>{
  if(!storeUiVersion(box.checked?2:1,storage)&&status){status.textContent='Could not save (private browsing?).';return}
  describe();
 });
}
