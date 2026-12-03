import {startSidStudio} from './sid-studio.js?v=__BUILD_ID__';
import {uiVersion,applyUiVersion,mountUiVersionPreference,ui2GalleryRequested} from './ui-version.js?v=__BUILD_ID__';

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
 import('./ui2/shell.js?v=__BUILD_ID__')
  .then(module=>module.mountUi2Shell(document))
  .then(()=>import('./ui2/page-synth.js?v=__BUILD_ID__'))
  .then(module=>module.mountSynthPage(document))
  .then(()=>import('./ui2/page-seq.js?v=__BUILD_ID__'))
  .then(module=>module.mountSeqPage(document))
  .then(()=>import('./ui2/page-drums.js?v=__BUILD_ID__'))
  .then(module=>module.mountDrumsPage(document))
  .then(()=>import('./ui2/drum-pads.js?v=__BUILD_ID__'))
  .then(module=>module.mountDrumPads({doc:document,win:window}))
  .then(()=>import('./ui2/page-fx.js?v=__BUILD_ID__'))
  .then(module=>module.mountFxPage(document));
 if(ui2GalleryRequested()){
  import('./ui2/gallery.js?v=__BUILD_ID__').then(module=>module.mountUi2Gallery(document));
 }
}
