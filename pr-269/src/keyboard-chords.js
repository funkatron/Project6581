import {normalizeScaleState,resolvePerformanceNote,scaleIntervals,TONIC_NAMES} from './western-scales.js?v=0.62.1+20261204T170628882Z';

const SHAPES={
 major:[4,7,''],minor:[3,7,'m'],sus2:[2,7,'sus2'],sus4:[5,7,'sus4'],
 diminished:[3,6,'dim'],augmented:[4,8,'aug']
};

export function normalizeChordSettings(raw){
 return {
  enabled:raw?.enabled===true,
  shape:raw?.shape==='in-key'||Object.hasOwn(SHAPES,raw?.shape)?raw.shape:'major',
  inversion:raw?.inversion===1||raw?.inversion===2?raw.inversion:0
 };
}

export function supportsInKey(scale){
 return scaleIntervals(normalizeScaleState(scale).id).length===7;
}

export function keyboardChord(note,settings,rawScale,capacity=3){
 const {shape,inversion}=normalizeChordSettings(settings);
 const scale=normalizeScaleState(rawScale);
 const diatonic=shape==='in-key'&&supportsInKey(scale);
 const root=resolvePerformanceNote(note,{...scale,lock:diatonic||scale.lock});
 if(!capacity)return {notes:[],name:''};
 if(shape==='in-key'&&!diatonic)return {notes:[root],name:TONIC_NAMES[root%12]};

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
