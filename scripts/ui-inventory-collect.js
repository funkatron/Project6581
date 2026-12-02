// Browser-side collector for scripts/ui-inventory.mjs (UI redesign U0).
// Evaluated in the page with page.evaluate(source). Returns plain JSON only;
// it never changes the app (no clicks, no value writes).
(()=>{
 const REGIONS=[
  ['header','header'],
  ['tabbar','.tabbar'],
  ['statusbar','.statusbar'],
  ['voicePanel','#voicePanel'],
  ['playPanel','#playPanel'],
  ['drumPanel','#drumPanel'],
  ['lfoPanel','#lfoPanel'],
  ['fxPanel','#fxPanel'],
  ['diagPanel','#diagPanel'],
  ['keyboardPanel','#keyboardPanel'],
  ['presetDialog','#presetDialog'],
  ['preferencesDialog','#preferencesDialog'],
  ['studioHelp','#studioHelp']
 ];
 const regionOf=el=>{
  for(const [name,selector] of REGIONS){
   const root=document.querySelector(selector);
   if(root&&root.contains(el))return name;
  }
  return 'other';
 };
 const labelOf=el=>{
  const aria=el.getAttribute('aria-label');
  if(aria)return aria;
  const by=el.getAttribute('aria-labelledby');
  if(by){
   const text=by.split(/\s+/).map(id=>document.getElementById(id)?.textContent||'').join(' ').trim();
   if(text)return text;
  }
  if(el.id){
   const lab=document.querySelector('label[for="'+CSS.escape(el.id)+'"]');
   if(lab)return lab.textContent.trim();
  }
  const wrap=el.closest('label');
  if(wrap){
   // Label text without the text of the control itself (select options, etc.).
   const text=[...wrap.childNodes].filter(n=>n!==el&&!(n.nodeType===1&&n.contains(el)&&n!==wrap))
    .map(n=>n.textContent).join(' ').trim();
   if(text)return text;
  }
  if(el.tagName==='BUTTON')return el.textContent.trim();
  return '';
 };
 const dataAttrs=el=>Object.fromEntries([...el.attributes]
  .filter(a=>a.name.startsWith('data-')).map(a=>[a.name,a.value]));
 // Ancestor data attributes that say which SID, drum bus, LFO, lane or step a control belongs to.
 const SCOPE_KEYS=['engine','drumBus','chip','lfo','lane','step'];
 const scopeOf=el=>{
  const out={};
  for(let node=el.parentElement;node&&node!==document.body;node=node.parentElement){
   for(const key of SCOPE_KEYS){
    if(out[key]===undefined&&node.dataset&&node.dataset[key]!==undefined)out[key]=node.dataset[key];
   }
  }
  return out;
 };
 const controls=[...document.querySelectorAll('input,select,textarea,button,[role=slider],[role=switch]')];
 return controls.map(el=>{
  const row={
   region:regionOf(el),
   tag:el.tagName.toLowerCase(),
   type:el.tagName==='SELECT'?'select':(el.getAttribute('type')||el.type||''),
   id:el.id||'',
   cls:el.className&&typeof el.className==='string'?el.className.trim():'',
   role:el.getAttribute('role')||'',
   label:labelOf(el).replace(/\s+/g,' ').slice(0,80),
   data:dataAttrs(el),
   scope:scopeOf(el),
   name:el.getAttribute('name')||''
  };
  if(el.type==='range'||el.type==='number'){
   row.min=el.min;row.max=el.max;row.step=el.step;row.value=el.value;
  }
  if(el.tagName==='SELECT'){
   row.options=[...el.options].map(o=>o.value).slice(0,40);
   row.value=el.value;
  }
  if(el.type==='checkbox'||el.type==='radio')row.checked=el.checked;
  return row;
 });
})()
