import {HELP_CONTENT} from './ui-help-content.js?v=0.159.0+20261217T222312306Z';

let lastFocus=null;

export function openHelp(helpId,{leadIn=null,$=id=>document.getElementById(id)}={}){
 const dialog=$('studioHelp');
 const entry=HELP_CONTENT[helpId];
 if(!dialog||!entry)return;
 lastFocus=document.activeElement;
 $('studioHelpTitle').textContent=entry.title;
 const body=$('studioHelpBody');
 body.replaceChildren();
 const list=document.createElement('ul');
 for(const line of entry.bullets){
  const li=document.createElement('li');
  li.textContent=line;
  list.append(li);
 }
 body.append(list);
 const lead=$('studioHelpLead');
 if(leadIn){lead.textContent=leadIn;lead.hidden=false}
 else{lead.hidden=true;lead.textContent=''}
 // Help opens from the section it explains, so there is nowhere to go.
 const go=$('studioHelpGo');
 if(go)go.hidden=true;
 dialog.showModal();
}

export function mountHelpDialog($){
 const dialog=$('studioHelp');
 if(!dialog)return {openHelp:()=>{}};
 $('studioHelpClose')?.addEventListener('click',()=>dialog.close());
 dialog.addEventListener('close',()=>{
  if(lastFocus&&document.contains(lastFocus))lastFocus.focus({preventScroll:true});
  lastFocus=null;
 });
 dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close()});
 return {openHelp:id=>openHelp(id,{$})};
}

export function mountHelpTriggers($,{openHelp:open,root=null}={}){
 const show=open??(id=>openHelp(id,{$}));
 (root??document).querySelectorAll('[data-help]').forEach(node=>{
  if(node.dataset.helpBound==='1')return;
  node.dataset.helpBound='1';
  node.addEventListener('click',event=>{
   event.preventDefault();
   event.stopPropagation();
   show(node.dataset.help);
  });
 });
}