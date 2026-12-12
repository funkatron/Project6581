// Which MIDI input the clock is read from (audio output plan, step A3c2): Auto (the first
// input that sends clock) or one chosen input, independent of the notes port.
//
// Pure: no Web MIDI, no DOM. The page passes every real-time message from every input it
// listens to; accept() says whether it comes from the clock source.
//  - Auto locks to the first input that sends clock or transport (F8, FA, FB, FC, F2; a DAW
//    sends start just before its first clock; active sensing never locks), skipping a controller's DAW port
//    (it carries the controller's DAW-mode traffic; it can still be chosen by hand). The lock
//    is released when that input goes quiet for quietMs or disconnects; the next sender locks.
//  - A chosen input is matched by id, or by name when no input has that id (ids can change).
//  - Start, stop, continue and song position count only from the input the clock comes from.

import {isDawName} from './launchkey-daw.js?v=0.105.1+20261212T123642685Z';

export const CLOCK_PORT_KEY='project6581.midi-clock-port';
export const CLOCK_PORT_QUIET_MS=2000;
// Start, continue, stop, song position: these lock Auto too (a DAW sends start before its first clock).
const CLOCK_STATUSES=Object.freeze([0xfa,0xfb,0xfc,0xf2]);

/** {mode:'auto'} or {mode:'port', id, name}; anything unreadable is Auto. */
export function readClockPort(storage=globalThis.localStorage){
 try{
  const raw=storage?.getItem(CLOCK_PORT_KEY);
  if(!raw||raw==='auto')return {mode:'auto'};
  const saved=JSON.parse(raw);
  if(saved&&typeof saved.id==='string'&&saved.id)return {mode:'port',id:saved.id,name:String(saved.name??'')};
 }catch{/* unreadable: Auto */}
 return {mode:'auto'};
}
export function writeClockPort(storage=globalThis.localStorage,choice={mode:'auto'}){
 const value=choice?.mode==='port'&&choice.id?{mode:'port',id:String(choice.id),name:String(choice.name??'')}:{mode:'auto'};
 try{storage?.setItem(CLOCK_PORT_KEY,value.mode==='auto'?'auto':JSON.stringify({id:value.id,name:value.name}))}
 catch{/* private mode: not saved */}
 return value;
}

/**
 * @param {object} [options]
 * @param {()=>{mode:'auto'}|{mode:'port',id:string,name:string}} [options.choice]
 * @param {()=>string[]} [options.portIds] ids of the inputs there now (for the name fallback)
 * @param {number} [options.quietMs]
 * @param {(port:{id:string,name:string}|null)=>void} [options.onSwitch] the clock source changed
 */
export function createClockPortFilter({choice=()=>({mode:'auto'}),portIds=()=>[],quietMs=CLOCK_PORT_QUIET_MS,onSwitch=()=>{}}={}){
 const seen=new Map();// id → {name, lastAt}: inputs that sent a clock
 let locked=null;// {id, name} in Auto
 let current=null;// id of the input accepted last (any mode), for onSwitch
 function chosen(port){
  const want=choice();
  if(want.mode!=='port')return null;
  if(port.id===want.id)return true;
  return Boolean(want.name)&&port.name===want.name&&!portIds().includes(want.id);
 }
 function quiet(id,at){
  const entry=seen.get(id);
  return !entry||at-entry.lastAt>quietMs;
 }
 function take(port){
  if(current===port.id)return;
  current=port.id;
  onSwitch({id:port.id,name:port.name});
 }
 return {
  /** One real-time message from `port` ({id, name}); true when it is from the clock source. */
  accept(port,bytes,at){
   if(!port)return true;
   const status=bytes?.[0];
   const clock=status===0xf8,timing=clock||CLOCK_STATUSES.includes(status);
   if(clock)seen.set(port.id,{name:port.name||port.id,lastAt:at});
   const pick=chosen(port);
   if(pick!==null){
    if(pick&&timing)take(port);
    return pick;
   }
   if(locked&&locked.id!==port.id&&quiet(locked.id,at)&&(locked.at===undefined||at-locked.at>quietMs))locked=null;
   if(!locked&&timing&&!isDawName(port.name))locked={id:port.id,name:port.name||port.id,at};
   if(locked?.id!==port.id)return false;
   if(timing)take(port);
   return true;
  },
  /** An input went away. */
  drop(id){
   seen.delete(id);
   if(locked?.id===id)locked=null;
   if(current===id)current=null;
  },
  /** The choice changed: start over (the next clock source is taken afresh). */
  choiceChanged(){
   locked=null;
   if(current!==null){current=null;onSwitch(null)}
  },
  /** For the Prefs status line and diagnostics. */
  snapshot(now=0){
   const want=choice();
   const live=id=>!quiet(id,now);
   let source=null;
   if(want.mode==='port'){
    const id=seen.has(want.id)?want.id:[...seen].find(([,entry])=>entry.name===want.name)?.[0];
    if(id&&live(id))source=seen.get(id).name;
   }else if(locked&&live(locked.id))source=locked.name;
   const others=[...seen].filter(([id,entry])=>live(id)&&entry.name!==source).map(([,entry])=>entry.name);
   return {mode:want.mode,chosen:want.mode==='port'?want.name||want.id:null,source,others};
  }
 };
}
