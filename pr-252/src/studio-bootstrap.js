import {startSidStudio} from './sid-studio.js?v=0.51.0+20261203T172436728Z';
import {uiVersion,applyUiVersion,mountUiVersionPreference,ui2GalleryRequested} from './ui-version.js?v=0.51.0+20261203T172436728Z';

export function bootSidStudio(){
 const version=uiVersion();
 applyUiVersion(version);
 try{startSidStudio();}
 catch(error){
  document.getElementById('sidSpinner').hidden=true;
  let detail='unknown error';
  if(error&&error.message)detail=error.message;
  else if(error)detail=String(error);
  document.getElementById('sidEngineStatus').textContent='SID failed to start: '+detail;
 }
 mountUiVersionPreference(id=>document.getElementById(id),{active:version});
 if(version!==2)return;
 import('./ui2/shell.js?v=0.51.0+20261203T172436728Z')
  .then(module=>module.mountUi2Shell(document))
  .then(()=>import('./ui2/page-synth.js?v=0.51.0+20261203T172436728Z'))
  .then(module=>module.mountSynthPage(document))
  .then(()=>import('./ui2/page-seq.js?v=0.51.0+20261203T172436728Z'))
  .then(module=>module.mountSeqPage(document))
  .then(()=>import('./ui2/page-drums.js?v=0.51.0+20261203T172436728Z'))
  .then(module=>module.mountDrumsPage(document));
 if(ui2GalleryRequested()){
  import('./ui2/gallery.js?v=0.51.0+20261203T172436728Z').then(module=>module.mountUi2Gallery(document));
 }
}
