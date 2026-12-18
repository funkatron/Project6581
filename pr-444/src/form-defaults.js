// Safari can put saved form state back onto controls when it reloads a tab,
// sometimes onto the wrong control after the page's markup has changed. The
// studio restores its own state from storage, so start from the markup.
export function resetControlsToMarkup(doc){
 for(const control of doc.querySelectorAll('input,select,textarea')){
  if(control.tagName==='SELECT'){
   let chosen=null;
   for(const option of control.options){
    option.selected=option.defaultSelected;
    if(option.defaultSelected&&!chosen)chosen=option;
   }
   if(!control.multiple)control.selectedIndex=chosen?chosen.index:(control.options.length?0:-1);
  }else if(control.type==='checkbox'||control.type==='radio'){
   control.checked=control.defaultChecked;
  }else if(control.type==='file'){
   control.value='';
  }else{
   control.value=control.defaultValue;
  }
 }
}
