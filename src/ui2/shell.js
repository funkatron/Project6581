// UI v2 app shell (U2): top bar with the centred page switch, the master meter
// under it, the page area, and the keyboard drawer bar. Every existing control
// is adopted (moved, same node, same id and listeners), never duplicated.
// Pages themselves are rebuilt in U3–U8; until then the v1 panels sit in the
// page area. Changing page or drawer state never touches audio or the patch.
import {createStatusFooter} from './status-footer.js?v=__BUILD_ID__';
import {setControlValue,setControlChecked} from '../ui-control.js?v=__BUILD_ID__';
import {openHelp} from '../ui-help-dialog.js?v=__BUILD_ID__';
import {onPresetState} from '../preset-library-ui.js?v=__BUILD_ID__';
import {onFxLevels} from '../fx-levels.js?v=__BUILD_ID__';
import {createGuardLight} from '../output-guard-light.js?v=__BUILD_ID__';
import {onMasterLevel} from '../master-loudness-meter-ui.js?v=__BUILD_ID__';
import {meterDisplayMasterFraction} from '../sid-meter-display.js?v=__BUILD_ID__';
import {bindFullscreen} from './fullscreen.js?v=__BUILD_ID__';
import {createMeter} from './meter.js?v=__BUILD_ID__';
import {mountFader} from './fader.js?v=__BUILD_ID__';
import {mountReadout} from './readout.js?v=__BUILD_ID__';
import {PAGE_LABELS,keyReadout,portraitNote,engineAlert,buildVersion} from './shell-logic.js?v=__BUILD_ID__';

export const SLIM_KEY='project6581.ui2-slim';
const WEBSITE_URL='https://project6581.com/';

function el(doc,tag,className='',text=''){
 const node=doc.createElement(tag);
 if(className)node.className=className;
 if(text)node.textContent=text;
 return node;
}

/** Bar button look for an adopted or new button: glyph over a small caption. */
function skinBarButton(doc,button,{glyph,label}){
 button.classList.add('ss-iconbtn','ss-shell-btn');
 const g=el(doc,'span','ss-shell-btn__glyph',glyph);
 g.setAttribute('aria-hidden','true');
 button.append(g);
 if(label){
  const l=el(doc,'span','ss-shell-btn__label',label);
  l.setAttribute('aria-hidden','true');
  button.append(l);
 }
 return button;
}

/** Studio menu row for an adopted or new button, or a link: glyph, then its name. */
function skinMenuItem(doc,button,{glyph,label}){
 button.classList.add('ss-shell-menuitem');
 const g=el(doc,'span','ss-shell-menuitem__glyph',glyph);
 g.setAttribute('aria-hidden','true');
 const l=el(doc,'span','ss-shell-menuitem__label',label);
 l.setAttribute('aria-hidden','true');
 button.append(g,l);
 return button;
}

/** Diagnostics glyph: an oscilloscope screen with a wave on it, drawn in the text colour. */
function scopeIcon(doc){
 const NS='http://www.w3.org/2000/svg';
 const make=(tag,attrs)=>{
  const node=doc.createElementNS?doc.createElementNS(NS,tag):doc.createElement(tag);
  for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
  return node;
 };
 const svg=make('svg',{viewBox:'0 0 20 16','class':'ss-shell-scope-icon','aria-hidden':'true'});
 svg.append(make('rect',{x:'1',y:'1',width:'18',height:'14',rx:'2'}),
  make('path',{d:'M3.5 8 C5.5 2.5 7.5 2.5 9 8 S12.5 13.5 14.5 8 S16 5 16.5 6'}));
 return svg;
}

/** Website glyph: an arrow out of the corner. Drawn, because iPad Safari shows the ↗ character as a blue emoji. */
function websiteIcon(doc){
 const NS='http://www.w3.org/2000/svg';
 const make=tag=>doc.createElementNS?doc.createElementNS(NS,tag):doc.createElement(tag);
 const svg=make('svg'),arrow=make('path');
 svg.setAttribute('viewBox','0 0 18 15');
 svg.setAttribute('class','ss-shell-scope-icon');
 arrow.setAttribute('d','M4.5 12.5L13.5 3.5M7 3.5H13.5V10');
 svg.append(arrow);
 return svg;
}

function separator(doc,className='ss-shell-sep'){
 const sep=el(doc,'span',className);
 sep.setAttribute('role','separator');
 sep.setAttribute('aria-orientation','vertical');
 return sep;
}

/** Anchored popover panel: opens under its trigger, closes on Esc or a tap outside. */
function bindPopover(doc,win,trigger,panel,{onOpen}={}){
 panel.hidden=true;
 trigger.setAttribute('aria-expanded','false');
 trigger.setAttribute('aria-haspopup','dialog');
 let removeOutside=null;
 const close=({focus=true}={})=>{
  if(panel.hidden)return;
  panel.hidden=true;
  trigger.setAttribute('aria-expanded','false');
  removeOutside?.();removeOutside=null;
  if(focus)trigger.focus();
 };
 const open=()=>{
  onOpen?.();
  panel.hidden=false;
  trigger.setAttribute('aria-expanded','true');
  const rect=trigger.getBoundingClientRect(),width=panel.getBoundingClientRect().width;
  const left=Math.max(8,Math.min(rect.left,(win.innerWidth||rect.right)-width-8));
  panel.style.left=left+'px';
  panel.style.top=(rect.bottom+6)+'px';
  const outside=event=>{if(!panel.contains(event.target)&&!trigger.contains(event.target))close({focus:false})};
  doc.addEventListener('pointerdown',outside,true);
  removeOutside=()=>doc.removeEventListener('pointerdown',outside,true);
  (panel.querySelector('[aria-checked="true"],button')??panel).focus?.();
 };
 trigger.addEventListener('click',()=>panel.hidden?open():close());
 panel.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();close()}});
 return {open,close};
}

/** Radio buttons that write an existing <select> through ui-control.js. */
function selectRadios(doc,select,{name,className,labels={}}){
 const group=el(doc,'div',className);
 group.setAttribute('role','radiogroup');
 group.setAttribute('aria-label',name);
 const buttons=[...select.options].map(option=>{
  const b=el(doc,'button','',labels[option.value]??option.textContent);
  b.type='button';
  b.setAttribute('role','radio');
  b.dataset.value=option.value;
  b.addEventListener('click',()=>{setControlValue(select,option.value);render()});
  return b;
 });
 group.append(...buttons);
 const render=()=>{for(const b of buttons)b.setAttribute('aria-checked',String(b.dataset.value===select.value))};
 select.addEventListener('change',render);
 render();
 return {element:group,render};
}

function prefsSection(doc,title,id){
 const section=el(doc,'section','preferences-section ss-shell-prefs-section');
 const h=el(doc,'h3','',title);
 h.id=id;
 section.setAttribute('aria-labelledby',id);
 section.append(h);
 return section;
}

export function mountUi2Shell(doc=globalThis.document,{win=globalThis.window,storage=globalThis.localStorage}={}){
 const $=id=>doc.getElementById(id);
 const main=doc.querySelector('main');
 if(!main||main.classList.contains('ss-shell'))return null;
 main.classList.add('ss-shell');
 const cleanups=[];

 // ── Top bar ──────────────────────────────────────────────────────────────
 // A div, not <header>: v1 styles every `main>header`.
 const bar=el(doc,'div','ss-topbar ss-shell-bar');
 bar.id='ui2TopBar';
 bar.setAttribute('role','banner');
 const left=el(doc,'div','ss-shell-group ss-shell-left');
 const right=el(doc,'div','ss-shell-group ss-shell-right');
 const center=el(doc,'div','ss-shell-center');

 // Studio menu: the buttons that aren't used while playing (Prefs, Help, MIDI map, Full screen,
 // the version), so the patch name has room and nothing reaches the page tabs.
 const menuBtn=skinBarButton(doc,el(doc,'button'),{glyph:'☰',label:'Studio'});
 menuBtn.type='button';menuBtn.id='ui2StudioMenu';menuBtn.setAttribute('aria-label','Studio menu');
 const menu=el(doc,'div','ss-popover ss-shell-pop ss-shell-menu');
 menu.id='ui2StudioMenuPanel';
 menu.setAttribute('role','dialog');
 menu.setAttribute('aria-label','Studio');
 const prefs=skinMenuItem(doc,$('preferencesOpen'),{glyph:'⚙',label:'Preferences'});
 const help=skinMenuItem(doc,el(doc,'button'),{glyph:'?',label:'Help'});
 help.type='button';help.id='ui2HelpOpen';help.setAttribute('aria-label','Help');
 help.addEventListener('click',()=>openHelp('studio'));
 const save=skinBarButton(doc,el(doc,'button'),{glyph:'⤓',label:'Save'});
 save.type='button';save.id='ui2PresetSave';save.setAttribute('aria-label','Save preset');
 save.addEventListener('click',()=>{
  const direct=$('presetSave');
  (direct&&!direct.disabled?direct:$('presetSaveAs'))?.click();
 });

 // Patch: the existing preset button, with a PATCH chip and an orange * when unsaved.
 const patch=$('presetOpen');
 patch.classList.add('ss-preset','ss-shell-patch');
 const bank=el(doc,'span','ss-preset__bank','Patch');
 bank.setAttribute('aria-hidden','true');
 const name=el(doc,'span','ss-preset__name');
 name.setAttribute('aria-hidden','true');
 const nameText=el(doc,'span','ss-shell-patch__text');
 const mark=el(doc,'span','ss-shell-patch__dirty','*');
 name.append(nameText,mark);
 patch.prepend(bank);
 patch.append(name);
 const renderPatch=({name:text,dirty})=>{nameText.textContent=text;mark.hidden=!dirty};
 const current=$('presetCurrent')?.textContent??'';
 renderPatch({name:current.replace(/ •$/,''),dirty:/ •$/.test(current)});
 const prev=skinBarButton(doc,$('presetPrev'),{glyph:'▲'});
 const next=skinBarButton(doc,$('presetNext'),{glyph:'▼'});
 prev.hidden=false;next.hidden=false;
 prev.classList.add('ss-shell-btn--small');next.classList.add('ss-shell-btn--small');
 // MIDI map mode (midi-map-mode.js): only where the browser has Web MIDI, so never on iPad Safari.
 const mapToggle=$('midiMapToggle');
 if(mapToggle){
  skinMenuItem(doc,mapToggle,{glyph:'⇄',label:'MIDI map'});
  mapToggle.hidden=!win?.navigator?.requestMIDIAccess;
 }
 menu.append(prefs,help,...(mapToggle?[mapToggle]:[]));
 const studioMenu=bindPopover(doc,win,menuBtn,menu);
 // A choice closes the menu; Prefs, Help and the map then take over.
 menu.addEventListener('click',event=>{if(event.target.closest('button,a'))studioMenu.close({focus:false})});
 left.append(menuBtn,save,patch,prev,next);

 // Centred page switch: the existing tablist and tab buttons.
 const tabbar=doc.querySelector('.tabbar');
 tabbar.classList.add('ss-pages');
 tabbar.setAttribute('aria-label','Pages');
 for(const [id,label] of Object.entries(PAGE_LABELS))$(id).textContent=label;
 // LFOs live on SYNTH: the LFO panel (a region since U11c, no tab of its own) goes under the sound controls.
 const lfoPanel=$('lfoPanel'),voicePanel=$('voicePanel');
 if(lfoPanel&&voicePanel)voicePanel.append(lfoPanel);
 center.append(separator(doc),tabbar,separator(doc));

 // KEY: key, scale and scale lock, written to the existing controls.
 const scaleKey=$('scaleKey'),scaleId=$('scaleId'),scaleLock=$('scaleLock');
 const keyBtn=el(doc,'button','ss-bar-readout ss-shell-key');
 keyBtn.type='button';keyBtn.id='ui2KeyReadout';
 const keyK=el(doc,'b'),keyS=el(doc,'b');
 keyBtn.append(doc.createTextNode('KEY '),keyK,doc.createTextNode(' '),keyS);
 const keyPop=el(doc,'div','ss-popover ss-shell-pop ss-shell-keypop');
 keyPop.setAttribute('role','dialog');
 keyPop.setAttribute('aria-label','Key and scale');
 const keyRadios=selectRadios(doc,scaleKey,{name:'Key',className:'ss-shell-keygrid'});
 const scaleRadios=selectRadios(doc,scaleId,{name:'Scale',className:'ss-shell-scalelist'});
 const lockBtn=el(doc,'button','ss-led','Lock');
 lockBtn.type='button';lockBtn.setAttribute('aria-label','Scale lock');
 lockBtn.addEventListener('click',()=>setControlChecked(scaleLock,!scaleLock.checked));
 keyPop.append(lockBtn,keyRadios.element,scaleRadios.element);
 const renderKey=()=>{
  const text=keyReadout({keyName:scaleKey.selectedOptions?.[0]?.textContent??scaleKey.value,
   scaleName:scaleId.selectedOptions?.[0]?.textContent??scaleId.value,lock:scaleLock.checked});
  keyK.textContent=text.key;keyS.textContent=text.scale;
  keyBtn.setAttribute('aria-label',text.label);
  lockBtn.setAttribute('aria-pressed',String(scaleLock.checked));
  keyRadios.render();scaleRadios.render();
 };
 for(const c of [scaleKey,scaleId,scaleLock])c.addEventListener('change',renderKey);
 bindPopover(doc,win,keyBtn,keyPop,{onOpen:renderKey});
 renderKey();

 // BPM: the existing tempo range, as a fader in a popover.
 const bpmInput=$('masterBpm');
 const bpmBtn=el(doc,'button','ss-bar-readout ss-shell-bpm');
 bpmBtn.type='button';bpmBtn.id='ui2BpmReadout';
 const bpmB=el(doc,'b');
 bpmBtn.append(doc.createTextNode('BPM '),bpmB);
 const bpmPop=el(doc,'div','ss-popover ss-shell-pop ss-shell-bpmpop');
 bpmPop.setAttribute('role','dialog');
 bpmPop.setAttribute('aria-label','Tempo');
 const bpmFader=mountFader(bpmInput,{label:'BPM',defaultValue:120,format:v=>String(v),track:200,doc});
 bpmPop.append(bpmFader.element);
 // While a MIDI clock sets the tempo the slider is disabled and data-display-bpm has the clock's tempo.
 const renderBpm=()=>{
  const shown=bpmInput.dataset.displayBpm||bpmInput.value;
  bpmB.textContent=shown;bpmBtn.setAttribute('aria-label','Tempo '+shown+' BPM');
  bpmBtn.dataset.tempoSource=bpmInput.dataset.tempoSource||'internal';
  bpmFader.setDisabled(bpmInput.disabled);
  bpmFader.refresh();
 };
 bpmInput.addEventListener('input',renderBpm);
 bpmInput.addEventListener('change',renderBpm);
 bpmInput.addEventListener('tempo-display',renderBpm);
 bindPopover(doc,win,bpmBtn,bpmPop,{onOpen:renderBpm});
 renderBpm();

 const rec=skinBarButton(doc,$('recordToggle'),{glyph:'●',label:'Rec'});
 rec.classList.add('ss-shell-rec');
 const panic=$('panic');
 panic.classList.add('ss-iconbtn','ss-shell-panic');
 const panicLabel=el(doc,'span','ss-shell-panic__label','Panic');
 panicLabel.setAttribute('aria-hidden','true');
 panic.append(panicLabel);
 $('sidStart')?.classList.add('ss-shell-textbtn');
 // Full screen uses the build version's slot. The version stays visible in Prefs.
 const fullscreen=skinMenuItem(doc,el(doc,'button','ss-shell-fullscreen'),{glyph:'',label:'Full screen'});
 fullscreen.type='button';
 fullscreen.id='ui2Fullscreen';
 const icon=fullscreen.querySelector('.ss-shell-menuitem__glyph');
 icon.classList.add('ss-shell-fullscreen__icon');
 for(let corner=0;corner<4;corner++)icon.append(el(doc,'span'));
 const fullscreenStatus=el(doc,'span');
 fullscreenStatus.id='ui2FullscreenStatus';
 fullscreenStatus.setAttribute('role','status');
 const unbindFullscreen=bindFullscreen(doc,fullscreen,fullscreenStatus);
 if(unbindFullscreen){
  menu.append(fullscreen);
  cleanups.push(unbindFullscreen);
 }
 // The website, in a new tab: following it in this one would stop the studio.
 const website=skinMenuItem(doc,el(doc,'a'),{glyph:'',label:'Website'});
 website.querySelector('.ss-shell-menuitem__glyph').append(websiteIcon(doc));
 website.id='ui2Website';
 website.href=WEBSITE_URL;website.target='_blank';website.rel='noopener';
 website.setAttribute('aria-label','Website (opens in a new tab)');
 menu.append(website);
 // Diagnostics: the v1 footer button (its listeners come along), now the last Studio menu row
 // instead of a link at the foot of Prefs (Edward, 2026-12-18). Its icon is a small
 // oscilloscope: something that takes measurements.
 const diagnostics=$('diagnosticsOpen');
 if(diagnostics){
  diagnostics.textContent='';
  diagnostics.classList.remove('footer-diagnostics-link');
  diagnostics.setAttribute('aria-label','Diagnostics');
  skinMenuItem(doc,diagnostics,{glyph:'',label:'Diagnostics'});
  diagnostics.querySelector('.ss-shell-menuitem__glyph').append(scopeIcon(doc));
  menu.append(diagnostics);
 }
 // Version: from the build footer (#buildInfo, which moves into Prefs below).
 const version=buildVersion($('buildInfo')?.textContent);
 if(version){
  const label=version==='dev'?'dev build':'v'+version;
  const tag=el(doc,'span','ss-shell-version',label);
  tag.id='ui2Version';
  tag.title=$('buildInfo').textContent;
  tag.setAttribute('aria-label','Version '+version);
  menu.append(tag);
  const title=$('preferencesDialogTitle');
  if(title)title.append(el(doc,'span','ss-shell-version ss-shell-version--title',' · '+label));
 }
 right.append($('sidStart'),keyBtn,bpmBtn,rec,panic);
 bar.append(left,center,right);

 // ── Master meter under the bar (mono: the engine reports one mixed peak) ─
 const meterStrip=el(doc,'div','ss-shell-meter');
 const master=createMeter({cells:64,channels:1,orientation:'horizontal',label:'Master output level',doc});
 meterStrip.append(master.element);
 // Output guard light at the meter's right end: on while the guard rounds off peaks. The meter itself
 // shows the engine's level before the effects, so it cannot tell.
 const guard=el(doc,'span','ss-led-indicator ss-shell-guard');
 guard.id='ui2GuardLight';
 guard.setAttribute('role','img');
 const showGuard=lit=>{
  guard.classList.toggle('is-lit',lit);
  guard.setAttribute('aria-label',lit?'Output guard: rounding off peaks':'Output guard: idle');
 };
 showGuard(false);
 meterStrip.append(guard);
 const guardLight=createGuardLight(showGuard);
 cleanups.push(onFxLevels(levels=>guardLight.push(levels)),()=>guardLight.stop());
 cleanups.push(onMasterLevel(peak=>master.set(meterDisplayMasterFraction(peak))));

 main.prepend(bar,meterStrip);
 doc.body.append(menu,keyPop,bpmPop);
 const v1Header=main.querySelector(':scope > header');
 if(v1Header)v1Header.hidden=true;

 // ── Prefs: engine status, recording format and the footer move in ───────
 const prefsDialog=$('preferencesDialog');
 const statusbar=doc.querySelector('.statusbar');
 // Status footer under the keyboard (status-footer.js): messages, plus recording and
 // full-screen status, which used to float in a toast at the top right.
 const statusFooter=createStatusFooter(doc);
 main.append(statusFooter.element);
 cleanups.push(()=>statusFooter.destroy());
 if(statusbar){
  statusFooter.adopt($('recordStatus'),$('recordDownload'));
  // Prefs has a slot for each of these in its own section (index.html, data-prefs-slot);
  // without one, a section of its own is added as before.
  const engineSlot=prefsDialog.querySelector('[data-prefs-slot="engine"]');
  if(engineSlot)engineSlot.append(statusbar);
  else{
   const engine=prefsSection(doc,'Engine','ui2EnginePrefsTitle');
   engine.append(statusbar);
   prefsDialog.querySelector('.preset-dialog-header').after(engine);
  }
 }
 const recordFormat=doc.querySelector('.record-format');
 const recordSlot=prefsDialog.querySelector('[data-prefs-slot="record-format"]');
 if(recordSlot&&$('recordFormat')){
  recordSlot.append($('recordFormat'));
  recordFormat?.remove();
 }else if(recordFormat){
  const recording=prefsSection(doc,'Recording','ui2RecordingPrefsTitle');
  const grid=el(doc,'div','preferences-grid');
  grid.append(recordFormat);
  recording.append(grid);
  prefsDialog.append(recording);
 }
 const footer=main.querySelector(':scope > footer');
 const aboutSlot=prefsDialog.querySelector('[data-prefs-slot="about"]');
 if(footer){
  if(aboutSlot)aboutSlot.append(footer);
  else{
   const about=prefsSection(doc,'About','ui2AboutPrefsTitle');
   about.append(footer);
   prefsDialog.append(about);
  }
 }
 statusFooter.adopt(fullscreenStatus);

 const renderAlert=()=>{
  const alert=engineAlert({ledState:$('sidLed')?.dataset.state,retryVisible:$('sidStart')?.hidden===false,
   statusText:$('sidEngineStatus')?.textContent??'',partsFailed:$('startupPartsStatus')?.hidden===false});
  prefs.classList.toggle('is-alert',alert);
  prefs.setAttribute('aria-label',alert?'System preferences, needs attention':'System preferences');
  menuBtn.classList.toggle('is-alert',alert);
  menuBtn.setAttribute('aria-label',alert?'Studio menu, Preferences needs attention':'Studio menu');
 };
 if(typeof MutationObserver==='function'){
  const observer=new MutationObserver(renderAlert);
  for(const node of [$('sidLed'),$('sidStart'),$('sidEngineStatus'),$('startupPartsStatus')].filter(Boolean))
   observer.observe(node,{attributes:true,childList:true,characterData:true,subtree:true});
  cleanups.push(()=>observer.disconnect());
 }
 renderAlert();

 // ── Keyboard drawer bar ─────────────────────────────────────────────────
 const drawer=$('keyboardPanel');
 drawer.classList.add('ss-shell-drawer');
 const head=el(doc,'div','ss-drawer__head ss-shell-drawer-head');
 const leds=$('generatorLeds');
 leds.classList.add('ss-shell-genleds');

 const fxBtn=el(doc,'button','ss-led ss-shell-fx','FX');
 fxBtn.type='button';fxBtn.id='ui2FxToggle';
 // Lit while the effects run; off is Bypass (#fxBypass, also on the FX page).
 const bypassBox=$('fxBypass');
 const renderFx=()=>{
  const on=bypassBox?.checked!==true;
  fxBtn.setAttribute('aria-pressed',String(on));
  fxBtn.disabled=!bypassBox;
  fxBtn.setAttribute('aria-label',on?'Effects on':'Effects bypassed');
 };
 fxBtn.addEventListener('click',()=>{
  if(!bypassBox)return;
  setControlChecked(bypassBox,!bypassBox.checked,{emitChange:true});
  renderFx();
 });
 bypassBox?.addEventListener('change',renderFx);
 renderFx();

 const playHost=el(doc,'div','ss-shell-play');
 mountReadout($('keyboardRoute'),{label:'Play',name:'Keyboard play target',host:playHost,hideNative:false,doc,win});

 const octave=el(doc,'div','ss-shell-octave');
 octave.setAttribute('role','group');
 octave.setAttribute('aria-label','Octave');
 const [octDown,octLabel,octUp]=['octaveDown','octaveLabel','octaveUp'].map($);
 octDown.classList.add('ss-shell-octbtn');octUp.classList.add('ss-shell-octbtn');
 octave.append(octDown,octLabel,octUp);

 const slim=el(doc,'button','ss-led ss-shell-slim','Slim');
 slim.type='button';slim.id='ui2SlimToggle';
 slim.setAttribute('aria-label','Slim keyboard: shorter keys, more room for the page');
 let slimOn=false;
 try{slimOn=storage?.getItem(SLIM_KEY)==='on'}catch{/* private mode */}
 const renderSlim=()=>{drawer.classList.toggle('is-slim',slimOn);slim.setAttribute('aria-pressed',String(slimOn))};
 slim.addEventListener('click',()=>{
  slimOn=!slimOn;
  try{if(slimOn)storage?.setItem(SLIM_KEY,'on');else storage?.removeItem(SLIM_KEY)}catch{/* private mode */}
  renderSlim();
 });
 renderSlim();

 const keyboardToggle=$('keyboardToggle');
 keyboardToggle.classList.add('ss-shell-textbtn');
 const kbHelp=drawer.querySelector('.keyboard-heading [data-help="keyboard"]');
 const spacer=el(doc,'span','ss-spacer');
 head.append(leds,separator(doc,'ss-shell-sep ss-shell-sep--drawer'),fxBtn,separator(doc,'ss-shell-sep ss-shell-sep--drawer'),
  playHost,spacer);
 if($('chordControls')){
  // Chord is an LED button like Slim and the generator LEDs (lit while chord mode is on).
  $('chordToggle')?.classList.add('ss-led');
  head.append($('chordControls'));
 }
 if($('chordSettings'))drawer.append($('chordSettings'));
 head.append(octave,slim,keyboardToggle);
 if(kbHelp){kbHelp.classList.add('ss-shell-help');head.append(kbHelp)}
 const oldHeading=drawer.querySelector('.keyboard-heading');
 if(oldHeading)oldHeading.hidden=true;
 drawer.prepend(head);

 // Enable audio covers the playing surface until the context runs. sid-studio.js
 // still owns the button's hidden state; the hatched cover follows it in CSS.
 const unlock=$('sidUnlock');
 if(unlock){
  const lock=el(doc,'div','ss-audio-lock');
  lock.append(unlock);
  drawer.append(lock);
  const placeLock=()=>{lock.style.top=head.offsetHeight+'px'};
  if(typeof win.ResizeObserver==='function'){
   const sizes=new win.ResizeObserver(placeLock);
   sizes.observe(head);
   cleanups.push(()=>sizes.disconnect());
  }
  placeLock();
 }

 // Preset loads write controls without events: refresh everything the shell mirrors.
 cleanups.push(onPresetState(state=>{renderPatch(state);renderKey();renderBpm();renderFx()}));

 // ── Portrait: scale to fit plus a note (no separate portrait layout) ──────
 const note=el(doc,'div','ss-shell-portrait');
 note.setAttribute('role','status');
 const noteText=el(doc,'span','','Best in landscape — turn your iPad');
 const dismiss=el(doc,'button','','Dismiss');
 dismiss.type='button';
 note.append(noteText,dismiss);
 doc.body.append(note);
 let dismissed=false;
 const renderNote=()=>{
  const width=win.innerWidth,height=win.innerHeight;
  if(width>=height)dismissed=false;
  const state=portraitNote({width,height,dismissed});
  note.hidden=!state.show;
  dismiss.hidden=!state.dismissible;
 };
 dismiss.addEventListener('click',()=>{dismissed=true;renderNote()});
 win.addEventListener('resize',renderNote);
 renderNote();

 return {bar,drawer,meter:master,destroy(){for(const fn of cleanups)fn()}};
}
