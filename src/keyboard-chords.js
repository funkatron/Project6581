import {normalizeScaleState,resolvePerformanceNote,scaleIntervals,TONIC_NAMES} from './western-scales.js?v=__BUILD_ID__';
import {layerCapacity,layerShape} from './sid-engines.js?v=__BUILD_ID__';

const SHAPES={
 major:[4,7,''],minor:[3,7,'m'],sus2:[2,7,'sus2'],sus4:[5,7,'sus4'],
 diminished:[3,6,'dim'],augmented:[4,8,'aug']
};

export function normalizeChordSettings(raw){
 return {
  enabled:raw?.enabled===true,
  shape:raw?.shape==='in-key'||Object.hasOwn(SHAPES,raw?.shape)?raw.shape:'in-key',
  inversion:raw?.inversion===1||raw?.inversion===2?raw.inversion:0
 };
}

/**
 * The scale In Key builds its chords from. It needs seven notes: the scales with a minor third and fewer notes
 * lend the key's natural minor, the others its major (Edward, 2026-12-31).
 */
function inKeyScaleId(id){
 const steps=scaleIntervals(id);
 if(steps.length===7)return id;
 return steps.includes(3)&&!steps.includes(4)?'natural-minor':'major';
}

export function keyboardChord(note,settings,rawScale,capacity=3){
 const {shape,inversion}=normalizeChordSettings(settings);
 const diatonic=shape==='in-key',chosen=normalizeScaleState(rawScale);
 const scale=diatonic?{...chosen,id:inKeyScaleId(chosen.id)}:chosen;
 const root=resolvePerformanceNote(note,{...scale,lock:diatonic||scale.lock});
 if(!capacity)return {notes:[],name:''};

 let [third,fifth,suffix]=SHAPES[shape]??[];
 if(diatonic){
  const steps=scaleIntervals(scale.id);
  const degree=steps.indexOf((root-scale.tonic+12)%12);
  const offset=n=>steps[(degree+n)%7]-steps[degree]+(degree+n>=7?12:0);
  third=offset(2);
  fifth=offset(4);
  suffix=Object.values(SHAPES).find(([t,f])=>t===third&&f===fifth)?.[2]??'';
 }
 const rootPosition=[root,root+third,root+fifth];
 // With two slots, keep the altered fifth for diminished and augmented chords.
 const notes=capacity===1?[root]:capacity===2?[root,root+(fifth===6||fifth===8?fifth:third)]:
  [...rootPosition.slice(inversion),...rootPosition.slice(0,inversion).map(pitch=>pitch+12)];
 // An upper-edge MIDI root can still sound the whole voicing an octave below.
 if(notes.at(-1)>127)for(let i=0;i<notes.length;i++)notes[i]-=12;
 const bass=capacity>=3&&inversion?'/'+TONIC_NAMES[notes[0]%12]:'';
 return {notes,name:TONIC_NAMES[root%12]+suffix+bass};
}

/** Own the currently sounding block chord, releasing pitches by the tokens captured on attack. */
export function createBlockChord({play,describe,show,flush=()=>{}}){
 let pitches=[],release=[],name='';
 function clear(){
  release.forEach(stop=>stop());
  pitches=[];release=[];name='';
  show(pitches,name);
 }
 function sync(root,capacity){
  const chord=root===undefined?{notes:[],name:''}:describe(root,capacity);
  if(chord.notes.length===pitches.length&&chord.notes.every((note,i)=>note===pitches[i])){
   if(name!==chord.name){name=chord.name;show(pitches,name)}
   return;
  }
  clear();
  const sounding=[];
  for(const note of chord.notes){
   const stop=play(note);
   if(stop){release.push(stop);sounding.push(note)}
  }
  pitches=sounding;name=sounding.length?chord.name:'';
  if(sounding.length)flush();
  show(pitches,name);
 }
 return {sync,clear};
}

/** How many chord tones fit, mirroring UnisonSidController.capacityForRoute (no audio needed). */
export function chordCapacity({mode='mono',voices=1,unison=1,chips=[],layer=false}){
 if(!chips.length)return 0;
 // Layer: Unison and Voices count across SID 1–3 (layerShape).
 if(layer)return layerCapacity({mode,voices,unison});
 const slots=Math.min(voices,chips.length*3);
 if(!slots)return 0;
 const available=Math.floor(slots/Math.min(unison,slots));
 return mode==='mono'||mode==='legato'?1:mode==='duo'?Math.min(2,available):available;
}

const MODE_NAMES={mono:'Mono',legato:'Legato',duo:'Duo',poly:'Poly'};

/**
 * The settings that decide what chord mode plays, for the popover checklist.
 * state: 'ok' | 'warn' (fewer tones / no chord) | 'info' (changes how it plays).
 */
export function chordChecklist({mode,voices,unison,chips,layer,rootArp,gameArp,shape,scale}){
 const fit=Math.min(3,chordCapacity({mode,voices,unison,chips,layer}));
 const items=[];
 if(!chips.length)items.push({state:'warn',text:'Play target: turn on a SID it plays.'});
 items.push(mode==='poly'?{state:'ok',text:'Assign: Poly.'}:
  {state:'warn',text:'Assign: '+MODE_NAMES[mode]+' plays '+(mode==='duo'?'2 tones':'the root only')+'. Choose Poly.'});
 if(mode==='poly'&&chips.length){
  const where=layer?'the layer (SID 1–3)':chips.length===1?'one SID':chips.length+' SIDs';
  const perSid=layer?layerShape({voices,unison}).perSid:0;
  items.push(fit>=3?{state:'ok',text:'Voices '+voices+' ÷ Unison '+unison+' on '+where+': 3 tones fit.'}:
   {state:'warn',text:layer?'Layer: Unison '+unison+' plays '+perSid+' per SID; Voices '+voices+' leaves room for '+fit+' tone'+(fit===1?'':'s')+'. Need Voices 9 and Unison 5 or less.':
    'Voices '+voices+' ÷ Unison '+unison+' on '+where+': only '+fit+' tone'+(fit===1?' fits':'s fit')+'. Need Voices ≥ 3 × Unison'+(chips.length===1?' (one SID has 3 voices, so Unison 1).':'.')});
 }
 items.push(gameArp?{state:'warn',text:'Game Arp is on: chord mode is paused.'}:{state:'ok',text:'Game Arp off.'});
 items.push(rootArp?{state:'info',text:'Root Arp is on: it plays the chord one tone at a time.'}:{state:'ok',text:'Root Arp off: the chord sounds together.'});
 const {id}=normalizeScaleState(scale);
 if(shape==='in-key'&&inKeyScaleId(id)!==id)items.push({state:'info',text:inKeyScaleId(id)==='major'?
  'In Key uses the major scale of the key: the scale in KEY does not have seven notes.':
  'In Key uses the natural minor scale of the key: the scale in KEY does not have seven notes.'});
 return items;
}
