// Fullscreen the document so dialogs and popovers outside <main> remain usable.
export function bindFullscreen(doc,button,status){
 const root=doc.documentElement;
 if(!doc.fullscreenEnabled||typeof root.requestFullscreen!=='function'||typeof doc.exitFullscreen!=='function')return null;

 const sync=()=>{
  const label=doc.fullscreenElement?'Exit Full Screen':'Enter Full Screen';
  button.setAttribute('aria-label',label);
  button.title=label;
  button.classList.toggle('is-fullscreen',Boolean(doc.fullscreenElement));
 };
 let pending=false;
 const toggle=async()=>{
  if(pending)return;
  pending=true;
  status.textContent='';
  try{
   // Call directly from the click, while the browser's user activation is available.
   if(doc.fullscreenElement)await doc.exitFullscreen();
   else await root.requestFullscreen();
  }catch{
   status.textContent='Full screen is unavailable right now. Try again from your browser tab.';
  }finally{
   pending=false;
   sync();
  }
 };

 sync();
 button.addEventListener('click',toggle);
 doc.addEventListener('fullscreenchange',sync);
 return ()=>{
  button.removeEventListener('click',toggle);
  doc.removeEventListener('fullscreenchange',sync);
 };
}
