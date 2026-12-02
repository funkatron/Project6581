import {startSidStudio} from './sid-studio.js?v=0.40.1+20261202T164527506Z';
import {uiVersion,applyUiVersion,mountUiVersionPreference,ui2GalleryRequested} from './ui-version.js?v=0.40.1+20261202T164527506Z';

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
 if(version===2&&ui2GalleryRequested()){
  import('./ui2/gallery.js?v=0.40.1+20261202T164527506Z').then(module=>module.mountUi2Gallery(document));
 }
}
