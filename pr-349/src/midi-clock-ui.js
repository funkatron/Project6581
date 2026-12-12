// Prefs → MIDI controller → Tempo: the Tempo source choice (Internal / MIDI clock) and its
// status line. The choice is saved per machine (midi-clock-follow.js) and takes effect at
// once; the caller restarts running sequencers in onChange.

import {readClockPort,writeClockPort} from './midi-clock-port.js?v=0.105.1+20261212T123642685Z';
import {TEMPO_SOURCES,readTempoSource,writeTempoSource,readClockOffsetMs,writeClockOffsetMs,
 readClockTransport,writeClockTransport,formatBpm} from './midi-clock-follow.js?v=0.105.1+20261212T123642685Z';

/**
 * What the status line shows, from a follower snapshot:
 * 'internal' (master BPM), 'waiting' (MIDI clock chosen, none arriving: the last tempo or the
 * master BPM is used), 'following'.
 */
export function tempoSourceState(snapshot){
 if(snapshot?.source!=='midi-clock')return 'internal';
 return snapshot.present&&Number.isFinite(snapshot.bpm)?'following':'waiting';
}

export function tempoSourceStatus(snapshot){
 const state=tempoSourceState(snapshot);
 const bpm=Number.isFinite(snapshot?.bpm)?snapshot.bpm.toFixed(1)+' BPM':null;
 if(state==='following'){
  return 'Following MIDI clock: '+bpm+(snapshot.tempoOnly?' (tempo only: start and stop the sequencers yourself).':'.');
 }
 if(state==='waiting'){
  return 'Waiting for MIDI clock'+(bpm?'; holding '+bpm+'.':'; using the master BPM until it arrives.')
   +' Enable MIDI input and choose the port that sends the clock.';
 }
 return 'Internal: the master BPM sets the tempo.'+(snapshot?.present&&bpm?' A MIDI clock is arriving at '+bpm+'.':'');
}

/**
 * @param {(id:string)=>any} $
 * @param {object} [options]
 * @param {Storage} [options.storage]
 * @param {()=>object|null} [options.getSnapshot] the follower's snapshot(now)
 * @param {(source:'internal'|'midi-clock')=>void} [options.onChange] after the user changes it
 * @returns {{source:'internal'|'midi-clock', refresh:()=>void}}
 */
export function mountTempoSourcePref($,{storage=globalThis.localStorage,getSnapshot=()=>null,onChange=()=>{}}={}){
 const select=$('tempoSource');
 let source=readTempoSource(storage),shown=null;
 function refresh(){
  const status=$('tempoSourceStatus');
  if(!status)return;
  const snapshot=getSnapshot();
  const text=tempoSourceStatus(snapshot);
  if(text===shown)return;
  shown=text;
  status.textContent=text;
  status.dataset.state=tempoSourceState(snapshot);
 }
 if(select){
  select.value=source;
  select.addEventListener('change',()=>{
   source=writeTempoSource(storage,TEMPO_SOURCES.includes(select.value)?select.value:'internal');
   select.value=source;
   onChange(source);
   refresh();
  });
 }
 // The clock may have stopped or started since the line was last written.
 $('preferencesOpen')?.addEventListener('click',refresh);
 refresh();
 return {
  get source(){return source},
  refresh
 };
}

/**
 * Prefs → Tempo → Clock offset (−50 … 50 ms): moves every followed step earlier or later.
 * Saved per machine; the caller applies it (the follower reads it at each quarter note).
 * @returns {{readonly offsetMs:number}}
 */
export function mountClockOffsetPref($,{storage=globalThis.localStorage,onChange=()=>{}}={}){
 const input=$('clockOffset');
 let offsetMs=readClockOffsetMs(storage);
 function show(){
  const out=$('clockOffsetValue');
  if(!out)return;
  out.textContent=offsetMs+' ms';
  out.dataset.ms=String(offsetMs);
 }
 if(input){
  input.value=String(offsetMs);
  input.addEventListener('input',()=>{
   offsetMs=writeClockOffsetMs(storage,input.value);
   input.value=String(offsetMs);
   show();
   onChange(offsetMs);
  });
 }
 show();
 return {get offsetMs(){return offsetMs}};
}

/**
 * Prefs → Tempo → Follow start and stop. Off: MIDI start, continue and stop are ignored and
 * only the tempo is followed.
 * @returns {{readonly on:boolean}}
 */
export function mountClockTransportPref($,{storage=globalThis.localStorage,onChange=()=>{}}={}){
 const box=$('clockTransport');
 let on=readClockTransport(storage);
 if(box){
  box.checked=on;
  box.addEventListener('change',()=>{
   on=writeClockTransport(storage,box.checked);
   onChange(on);
  });
 }
 return {get on(){return on}};
}

/**
 * The master BPM while a MIDI clock sets the tempo (clockBpm a number): the slider is disabled
 * and keeps its value (the patch's); every readout shows the clock's tempo. With clockBpm null:
 * the slider is enabled and the readouts show its value.
 * The slider carries the state (data-tempo-source, data-display-bpm) and fires 'tempo-display',
 * so the other views (the ui2 top bar's BPM, the drum page's tempo note) repaint from it.
 */
export function paintMasterTempo($,clockBpm){
 const slider=$('masterBpm'),out=$('masterBpmValue');
 const following=Number.isFinite(clockBpm)&&clockBpm>0;
 const text=following?formatBpm(clockBpm):String(slider?.value??'');
 if(slider){
  slider.disabled=following;
  slider.dataset.tempoSource=following?'midi-clock':'internal';
  slider.dataset.displayBpm=text;
 }
 if(out){
  out.textContent=text;
  out.dataset.bpm=text;
 }
 if(slider&&typeof Event==='function')slider.dispatchEvent?.(new Event('tempo-display'));
}

/**
 * The Clock port status line's state, from a port filter snapshot (midi-clock-port.js):
 * 'off' (tempo source internal or MIDI input off), 'auto-waiting', 'auto-locked',
 * 'port-waiting', 'port-receiving'.
 */
export function clockPortState(snapshot,{active=true}={}){
 if(!active||!snapshot)return 'off';
 const base=snapshot.mode==='port'?'port':'auto';
 return base+(snapshot.source?(base==='port'?'-receiving':'-locked'):'-waiting');
}
export function clockPortStatus(snapshot,{active=true}={}){
 const state=clockPortState(snapshot,{active});
 const others=snapshot?.others?.length?' Also sending clock (ignored): '+snapshot.others.join(', ')+'.':'';
 if(state==='off')return 'Used when the tempo source is MIDI clock and MIDI input is on.';
 if(state==='auto-locked')return 'Clock from '+snapshot.source+'.'+others;
 if(state==='auto-waiting')return 'Waiting for clock on any input.'+others;
 if(state==='port-receiving')return 'Clock from '+snapshot.source+'.'+others;
 return 'Waiting for clock from '+snapshot.chosen+'.'+others;
}

/**
 * Prefs → Tempo → Clock port: Auto or one input. The saved choice is kept when its input is
 * not connected (listed, marked data-missing). Disabled while the tempo source is internal.
 * @param {(id:string)=>any} $
 * @param {object} [options]
 * @param {Storage} [options.storage]
 * @param {()=>object|null} [options.getSnapshot] the port filter's snapshot(now)
 * @param {()=>boolean} [options.active] true while the tempo source is MIDI clock and MIDI is on
 * @param {(choice:object)=>void} [options.onChange]
 * @param {Document} [options.doc]
 */
export function mountClockPortPref($,{storage=globalThis.localStorage,getSnapshot=()=>null,active=()=>false,
 onChange=()=>{},doc=globalThis.document}={}){
 const select=$('clockPort');
 let choice=readClockPort(storage),ports=[],shownText=null;
 function option(value,text,missing=false){
  const item=doc.createElement('option');
  item.value=value;
  item.textContent=text;
  if(missing)item.dataset.missing='true';
  return item;
 }
 function render(){
  if(!select||!doc)return;
  const items=[option('auto','Auto')];
  for(const port of ports)items.push(option(port.id,port.name));
  if(choice.mode==='port'&&!ports.some(port=>port.id===choice.id)){
   // The saved input may be there under a new id; else keep it listed as not connected.
   const renamed=ports.find(port=>choice.name&&port.name===choice.name);
   if(!renamed)items.push(option(choice.id,(choice.name||choice.id)+' (not connected)',true));
  }
  select.replaceChildren(...items);
  const renamed=choice.mode==='port'&&!ports.some(port=>port.id===choice.id)?ports.find(port=>choice.name&&port.name===choice.name):null;
  select.value=choice.mode==='auto'?'auto':renamed?.id??choice.id;
 }
 function refresh(){
  const on=active();
  if(select)select.disabled=!on;
  const status=$('clockPortStatus');
  if(!status)return;
  const snapshot=getSnapshot();
  const text=clockPortStatus(snapshot,{active:on});
  status.dataset.state=clockPortState(snapshot,{active:on});
  status.dataset.port=on&&snapshot?.source?snapshot.source:'';
  status.dataset.others=String(on?snapshot?.others?.length??0:0);
  if(text===shownText)return;
  shownText=text;
  status.textContent=text;
 }
 select?.addEventListener('change',()=>{
  const value=select.value;
  const port=ports.find(item=>item.id===value);
  if(value==='auto')choice=writeClockPort(storage,{mode:'auto'});
  else if(port)choice=writeClockPort(storage,{mode:'port',id:port.id,name:port.name});
  render();
  onChange(choice);
  refresh();
 });
 render();
 refresh();
 return {
  get choice(){return choice},
  /** The inputs there now: [{id, name}]. */
  setPorts(list){
   ports=Array.isArray(list)?list.map(port=>({id:String(port.id),name:String(port.name||port.id)})):[];
   render();
   refresh();
  },
  refresh
 };
}
