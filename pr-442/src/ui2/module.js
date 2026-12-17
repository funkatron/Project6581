// UI v2 Module, Group, engine tint and hatch helpers (design system Module / SID group).

export const ENGINE_TINTS={sid1:'--sid1',sid2:'--sid2',sid3:'--sid3',kick:'--drum-kick',snare:'--drum-snare',hat:'--drum-hat'};

/** CSS background for an engine column (18 %) or a drum lane (22 %). */
export function tintBackground(engine,{lane=false}={}){
 const token=ENGINE_TINTS[engine];
 if(!token)return '';
 return 'color-mix(in srgb, var('+token+') '+(lane?22:18)+'%, transparent)';
}

/**
 * Outlined module with a full-width orange header. The (?) button calls
 * onHelp(helpKey); pages pass openHelp from ui-help-dialog.js.
 */
export function createModule({title,helpKey=null,onHelp=null,doc=globalThis.document}={}){
 const root=doc.createElement('section');
 root.className='ss-module';
 root.setAttribute('aria-label',title);
 const head=doc.createElement('div');
 head.className='ss-module__head';
 const name=doc.createElement('span');
 name.className='ss-module__title';
 name.textContent=title;
 head.append(name);
 if(helpKey&&onHelp){
  const help=doc.createElement('button');
  help.type='button';
  help.className='ss-module__help';
  help.textContent='?';
  help.setAttribute('aria-label','Help: '+title);
  help.addEventListener('click',()=>onHelp(helpKey));
  head.append(help);
 }
 const body=doc.createElement('div');
 body.className='ss-module__body';
 root.append(head,body);
 return {element:root,head,body,
  /** Hatched body (FX effect off or bypassed). The header is never hatched. */
  setHatched(on){body.classList.toggle('is-hatched',Boolean(on))}};
}

/** Group heading with a 3 px colour bar; engine groups get their tint. */
export function createGroup({title='',engine=null,mark=engine,lane=false,doc=globalThis.document}={}){
 const root=doc.createElement('div');
 root.className='ss-group';
 const tint=tintBackground(engine,{lane});
 if(tint)root.style.setProperty('background',tint);
 if(title){
  const h=doc.createElement('div');
  const marks={sid1:'sid1',sid2:'sid2',sid3:'sid3',global:'glob'};
  h.className='ss-group__h'+(marks[mark]?' ss-group__h--'+marks[mark]:'');
  h.textContent=title;
  root.append(h);
 }
 const body=doc.createElement('div');
 body.className='ss-run';
 root.append(body);
 return {element:root,body};
}
