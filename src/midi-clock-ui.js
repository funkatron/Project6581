// Prefs → MIDI controller → Tempo: the Tempo source choice (Internal / MIDI clock) and its
// status line. The choice is saved per machine (midi-clock-follow.js) and takes effect at
// once; the caller restarts running sequencers in onChange.

import {TEMPO_SOURCES,readTempoSource,writeTempoSource} from './midi-clock-follow.js?v=__BUILD_ID__';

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
