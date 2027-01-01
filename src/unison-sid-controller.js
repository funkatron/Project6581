import {SidRegisters} from './sid-registers.js?v=__BUILD_ID__';
import {SID_CHIP_COUNT,isDrumChip,layerShape} from './sid-engines.js?v=__BUILD_ID__';
import {glideMilliseconds,normalizePitchVibrato,vibratoCommand} from './pitch-vibrato.js?v=__BUILD_ID__';
import {clampVelocity,FULL_VELOCITY} from './velocity-curve.js?v=__BUILD_ID__';
import {velocityGain,createSlotLevels} from './velocity-level.js?v=__BUILD_ID__';
import {waveStepsCommand} from './drum-wave-steps.js?v=__BUILD_ID__';

/** Melodic SIDs whose volume follows velocity (drum chips take velocity per hit, as lane level). */
const MELODIC_CHIPS=3;

/** Sent with a pitch start when the voice has no envelope: holds the played pitch. */
const FLAT_PITCH_ENVELOPE=Object.freeze({enabled:false,interpolation:'linear',end:'hold',points:Object.freeze([Object.freeze({ms:0,semitones:0})])});

// Up to nine melodic oscillators on SID 1–3.
// SID 4–6 are monophonic drum chips (kick, snare, cymbals), each using voice 0.
// voiceCount is the melodic budget; unisonCount is the layers per sounding pitch.
export class UnisonSidController {
 constructor(write,{voiceCount=1,unisonCount=1,mode='mono',detune=0,velocityAmount=1,onPitchStart=()=>{},onPitchStop=()=>{},onPitchRetune=()=>{},onDrumNoteEvicted=()=>{},
  // Velocity plan V2: a melodic SID's level (0..1) changed at a note-on; the caller scales its volume.
  onChipLevel=()=>{}}={}){
  this.chips=Array.from({length:SID_CHIP_COUNT},(_,chip)=>new SidRegisters((reg,value)=>write(chip*0x20+reg,value)));
  this.onPitchStart=onPitchStart;this.onPitchStop=onPitchStop;this.onPitchRetune=onPitchRetune;
  this.slotPitchOffset=[];
  // Pitch bend (MIDI wheel) per melodic SID, in semitones; added to every sounding pitch on that SID.
  this.chipBend=[0,0,0];
  // Glide: last played pitch per SID (offset included), each slot's glide settings, and sounding slots.
  this.chipLastNote=[];this.slotGlide=[];this.sounding=new Set();
  this.onDrumNoteEvicted=onDrumNoteEvicted;
  this.onChipLevel=onChipLevel;
  // Velocity level per gated voice slot; the last level sent per melodic SID (null: none yet,
  // so the first note on a SID always sends one, whatever another controller left there).
  this.slotLevels=createSlotLevels();this.chipLevelSent=new Array(MELODIC_CHIPS).fill(null);
  this.velocityAmount=1;
  this.voiceCount=1;this.unisonCount=1;this.mode='mono';
  this.detune=0;this.liveDetune=0;this.held=[];this.monoTokens=new Map();
  this.current=null;this.currentToken=null;this.settings=null;this.currentSlotMap=null;
  this.polyNotes=new Map();this.sequence=0;
  this.layerStacks=Array.from({length:SID_CHIP_COUNT},()=>null);
  this.layerPoly=Array.from({length:SID_CHIP_COUNT},()=>new Map());
  this.configure({voiceCount,unisonCount,mode,detune,velocityAmount});
 }
 configure({voiceCount=this.voiceCount,unisonCount=this.unisonCount,mode=this.mode,detune=this.detune,velocityAmount=this.velocityAmount}={}){
  // Patch Velocity amount (0..1): applies from the next note-on.
  const amount=Number(velocityAmount);
  this.velocityAmount=Number.isFinite(amount)?Math.max(0,Math.min(1,amount)):1;
  const count=Math.max(1,Math.min(9,Math.round(Number(voiceCount)||1)));
  const layers=Math.max(1,Math.min(count,Math.round(Number(unisonCount)||1)));
  const assignment=['mono','legato','duo','poly'].includes(mode)?mode:'mono';
  const cents=Math.max(0,Math.min(100,Number(detune)||0));
  if(count===this.voiceCount&&layers===this.unisonCount&&assignment===this.mode){
   const changed=cents!==this.detune;
   this.detune=cents;
   if(changed)this.setLiveDetune(cents);
   return;
  }
  this.panic();
  this.voiceCount=count;this.unisonCount=layers;this.mode=assignment;
  this.detune=cents;this.liveDetune=cents;
 }
 buildSlotMap(chipMask){
  if(!Array.isArray(chipMask)||!chipMask.length)
   return Array.from({length:this.voiceCount},(_,slot)=>slot);
  const slots=[];
  for(const chip of [...chipMask].sort((a,b)=>a-b)){
   for(let voice=0;voice<3;voice++)slots.push(chip*3+voice);
   if(slots.length>=this.voiceCount)break;
  }
  return slots.slice(0,this.voiceCount);
 }
 stackSlots(index,slotMap,size=this.unisonCount){
  const map=slotMap??this.buildSlotMap(null);
  const start=index*size;
  return map.slice(start,Math.min(start+size,map.length));
 }
 /**
  * Layer (per SID) with the whole layer known (`group`, e.g. SID 1–3): Unison counts across
  * the layer and Voices is the total budget (`layerShape`). Null for any other route.
  * spread: this SID's place in the note's detune spread ({base, total}).
  */
 layerPlan(chip,group){
  if(!Array.isArray(group)||isDrumChip(chip))return null;
  const sids=[...new Set(group)].filter(c=>Number.isInteger(c)&&c>=0&&c<MELODIC_CHIPS).sort((a,b)=>a-b);
  const position=sids.indexOf(chip);
  if(sids.length<2||position<0)return null;
  const {perSid,budget}=layerShape({voices:this.voiceCount,unison:this.unisonCount,sids:sids.length});
  const slotMap=Array.from({length:budget},(_,voice)=>chip*3+voice);
  const available=Math.floor(budget/perSid);
  const capacity=this.mode==='mono'||this.mode==='legato'?1:this.mode==='duo'?Math.min(2,available):available;
  return {perSid,slotMap,capacity,spread:{base:position*perSid,total:sids.length*perSid}};
 }
 capacityFor(slotMap){
  const voices=slotMap.length;
  if(!voices)return 0;
  // Layer routes use at most three oscillators per chip even when the global unison budget is higher.
  const stackSpan=Math.min(this.unisonCount,voices);
  const available=Math.floor(voices/stackSpan);
  return this.mode==='mono'||this.mode==='legato'?1:
   this.mode==='duo'?Math.min(2,available):available;
 }
 capacityForRoute(chips,{layer=false}={}){
  if(!chips.length)return 0;
  // Layer (per SID) spans SID 1–3 (`routeMask('layer')`), whichever of them are on.
  if(layer)return this.layerPlan(0,[0,1,2]).capacity;
  return this.capacityFor(this.buildSlotMap(chips));
 }
 get capacity(){return this.capacityFor(this.buildSlotMap(null))}
  chip(slot){
   const index=Math.floor(slot/3);
   if(index<0||index>=SID_CHIP_COUNT)throw new RangeError('voice slot');
   return this.chips[index];
  }
 voice(slot){return slot%3}
 /** Detune of oscillator `index` of `total` (Unison 1: none). */
 offset(index,total=this.unisonCount){
  return this.unisonCount===1||total<=1?0:
   (index-(total-1)/2)*2*this.liveDetune/(total-1)/100;
 }
 /** spread: a layer note's detune place on this SID ({base, total}), see layerPlan. */
 trigger(slots,note,settings,velocity=FULL_VELOCITY,spread=null){
  const getter=typeof settings==='function'?settings:()=>settings;
  this.gateLevels(slots,velocity);
  // Unison layers of one note glide alike: read last pitch and sounding voices before any slot updates them.
  const lastBefore=[...this.chipLastNote],soundingBefore=new Set(this.sounding);
  slots.forEach((slot,i)=>{
   const parameters=typeof settings==='function'?getter(slot):getter(0);
   // Pitch offset (±24 st) is part of the played pitch; vibrato and LFO pitch run in the worklet.
   const pitch=isDrumChip(Math.floor(slot/3))?null:normalizePitchVibrato(parameters);
   const pitchOffset=pitch?.pitchOffset??0;
   this.slotPitchOffset[slot]=pitchOffset;
   const chip=Math.floor(slot/3);
   const tuned=note+(spread?this.offset(spread.base+i,spread.total):this.offset(i))+pitchOffset+(this.chipBend[chip]??0);
   const target=note+pitchOffset;
   // Glide from the SID's last pitch: Always, or Legato only while another note sounds on that SID.
   const previous=lastBefore[chip];
   const overlapping=this.glideOverlap||[...soundingBefore].some(other=>other!==slot&&Math.floor(other/3)===chip);
   const glideOn=pitch&&pitch.glideTime>0&&previous!==undefined&&(pitch.glideMode==='always'||overlapping);
   const glideSemitones=glideOn?previous-target:0;
   const glideMs=glideOn?glideMilliseconds(pitch,glideSemitones):0;
   this.slotGlide[slot]=pitch&&pitch.glideTime>0?pitch:null;
   this.chipLastNote[chip]=target;
   this.sounding.add(slot);
   this.onPitchStop(slot);
   // The gate opens at the glide's start pitch; the worklet then slides to `tuned`.
   this.chip(slot).noteOn(this.voice(slot),glideMs>0?tuned+glideSemitones:tuned,parameters);
   let envelope=parameters.pitchEnvelope?.enabled===true?parameters.pitchEnvelope:null;
   // Wave steps (drum-wave-steps.js) run with the pitch envelope in the worklet, on every SID:
   // drum lanes and, since 2026-12-18, SID 1–3 notes (they stop with the note's pitch-envelope-stop).
   const steps=waveStepsCommand(parameters.waveSteps,parameters);
   if(steps)envelope={...(envelope??FLAT_PITCH_ENVELOPE),steps};
   const wantsVibrato=pitch&&(pitch.vibratoDepth>0||parameters.pitchLfo===true);
   // Started only when something moves the pitch: an envelope, vibrato, glide or a pitch LFO (`pitchLfo`, set by the page).
   if(envelope||wantsVibrato||this.slotGlide[slot])this.onPitchStart(slot,tuned,envelope??FLAT_PITCH_ENVELOPE,
    wantsVibrato?vibratoCommand(pitch):null,glideMs>0?{semitones:glideSemitones,ms:glideMs}:null);
  });
  this.glideOverlap=false;
  return getter;
 }
 /**
  * Velocity level for slots about to gate: the SID's level becomes its loudest gated slot,
  * sent before any of the note's writes (velocity plan V2). Never called at note-off.
  */
 gateLevels(slots,velocity){
  const gain=velocityGain(velocity,this.velocityAmount);
  const chips=new Set();
  for(const slot of slots){
   const chip=Math.floor(slot/3);
   if(chip>=MELODIC_CHIPS)continue;
   this.slotLevels.gate(slot,gain);
   chips.add(chip);
  }
  for(const chip of chips){
   const level=this.slotLevels.level(chip);
   if(level===this.chipLevelSent[chip])continue;
   this.chipLevelSent[chip]=level;
   this.onChipLevel(chip,level);
  }
 }
 releaseSlots(slots){
  for(const slot of slots){
   this.slotLevels.release(slot);
   this.sounding.delete(slot);
   this.onPitchStop(slot);
   const voice=this.voice(slot);
   const chip=this.chip(slot);
   // Noise drums too: the gate closes and the release fades the hit out. Parking a noise
   // drum here (test bit) cut it mid-decay, a click at the end of every hat and snare
   // (2026-12-11). The audio worklet parks it once the release has ended (ReleaseSilencer).
   chip.noteOff(voice);
  }
 }
 releaseLayerPoly(chip,note){
  const entry=this.layerPoly[chip].get(note);
  if(!entry)return;
  this.releaseSlots(entry.slots);
  this.layerPoly[chip].delete(note);
 }
 releaseLayerStack(chip){
  const stack=this.layerStacks[chip];
  if(!stack)return;
  this.releaseSlots(stack.slots);
  this.layerStacks[chip]=null;
 }
 noteOnDrumLane(chip,note,getter,slotMap,poly,token,drumSlot,velocity=FULL_VELOCITY){
  const slotIndex=Math.max(0,Math.min(slotMap.length-1,drumSlot));
  const targetSlot=slotMap[slotIndex];
  for(const [pitched,entry] of [...poly.entries()]){
   if(!entry.slots.includes(targetSlot))continue;
   this.releaseLayerPoly(chip,pitched);
   this.onDrumNoteEvicted(pitched);
  }
  if(poly.has(note))this.releaseLayerPoly(chip,note);
  const slots=[targetSlot];
  poly.set(note,{token,index:slotIndex,slots,slotMap,velocity,getter:this.trigger(slots,note,getter,velocity)});
  return token;
 }
 noteOnLayer(chip,note,settings,chipMask,drumSlot=null,velocity=FULL_VELOCITY,layerGroup=null){
  if(!Number.isInteger(chip)||chip<0||chip>=SID_CHIP_COUNT)throw new RangeError('layer chip');
  const token=++this.sequence;
  const getter=typeof settings==='function'?settings:()=>settings;
  const mask=Array.isArray(chipMask)&&chipMask.length?chipMask:[chip];
  const drumLane=isDrumChip(chip);
  if(drumLane){
   return this.noteOnDrumLane(chip,note,getter,[chip*3],this.layerPoly[chip],token,0,velocity);
  }
  const plan=this.layerPlan(chip,layerGroup);
  const slotMap=plan?plan.slotMap:this.buildSlotMap(mask);
  const size=plan?plan.perSid:this.unisonCount;
  const spread=plan?plan.spread:null;
  const mode=this.mode;
  const capacity=plan?plan.capacity:this.capacityFor(slotMap);
  if(mode==='mono'||mode==='legato'){
   const prior=this.layerStacks[chip];
   if(mode==='legato'&&prior){
    prior.note=note;prior.token=token;prior.getter=getter;prior.velocity=velocity;
    this.retuneSlots(prior.slots,note,{legato:true,spread:prior.spread});
    return token;
   }
   // Mono: a new key while one is held counts as overlapping for Legato glide.
   if(prior){this.glideOverlap=true;this.releaseLayerStack(chip);}
   const slots=this.stackSlots(0,slotMap,size);
   const applied=this.trigger(slots,note,getter,velocity,spread);
   this.layerStacks[chip]={note,token,slotMap,slots,spread,velocity,getter:applied};
   return token;
  }
  const poly=this.layerPoly[chip];
  if(poly.has(note))this.releaseLayerPoly(chip,note);
  while(capacity>0&&poly.size>=capacity)this.releaseLayerPoly(chip,poly.keys().next().value);
  const used=new Set([...poly.values()].map(entry=>entry.index));
  let index=0;while(used.has(index))index++;
  const slots=this.stackSlots(index,slotMap,size);
  poly.set(note,{token,index,slots,slotMap,spread,velocity,getter:this.trigger(slots,note,getter,velocity,spread)});
  return token;
 }
 /**
  * The voices `noteOn` with these options would take once the note `releasingToken` is gone; changes
  * nothing. [] when other notes hold every place (the new note would cut one of them off).
  */
 previewSlots({chipMask=null,layerChip=null,layerGroup=null}={},releasingToken=null){
  // A route to one SID is a layer too, as in noteOn.
  const layer=Number.isInteger(layerChip),chip=layer?layerChip:chipMask?.length===1?chipMask[0]:null;
  if(isDrumChip(chip))return [];
  const plan=layer?this.layerPlan(chip,layerGroup):null;
  const slotMap=plan?plan.slotMap:this.buildSlotMap(chip!==null&&!chipMask?.length?[chip]:chipMask);
  const size=plan?plan.perSid:this.unisonCount;
  if(this.mode==='mono'||this.mode==='legato')return this.stackSlots(0,slotMap,size);
  const capacity=plan?plan.capacity:this.capacityFor(slotMap);
  const others=[...(chip===null?this.polyNotes:this.layerPoly[chip]).values()].filter(entry=>entry.token!==releasingToken);
  if(others.length>=capacity)return [];
  const used=new Set(others.map(entry=>entry.index));
  let index=0;while(used.has(index))index++;
  return this.stackSlots(index,slotMap,size);
 }
 noteOffLayer(chip,note,token){
  const stack=this.layerStacks[chip];
  if(stack&&stack.note===note&&(token===undefined||stack.token===token)){
   this.releaseLayerStack(chip);
   return true;
  }
  const entry=this.layerPoly[chip].get(note);
  if(entry&&(token===undefined||entry.token===token)){
   this.releaseLayerPoly(chip,note);
   return true;
  }
  return false;
 }
 /**
  * `legato`: a played note change (may glide); otherwise a detune or bend change (never glides).
  * `chips`: only retune slots on these SIDs (unison index still counts every slot).
  */
 retuneSlots(slots,note,{legato=false,chips=null,spread=null}={}){
  const lastBefore=[...this.chipLastNote];
  slots.forEach((slot,i)=>{
  const chip=Math.floor(slot/3);
  if(chips&&!chips.has(chip))return;
  const pitchOffset=this.slotPitchOffset[slot]??0;
  const tuned=note+(spread?this.offset(spread.base+i,spread.total):this.offset(i))+pitchOffset+(this.chipBend[chip]??0);
  const glide=legato?this.slotGlide[slot]:null;
  const previous=lastBefore[chip];
  const glideMs=glide&&previous!==undefined?glideMilliseconds(glide,previous-(note+pitchOffset)):0;
  if(legato)this.chipLastNote[chip]=note+pitchOffset;
  this.onPitchRetune(slot,tuned,glideMs>0?{ms:glideMs}:null);
  // A gliding voice is moved by the worklet; writing the target now would jump.
  if(!(glideMs>0))this.chip(slot).setFrequency(this.voice(slot),tuned);
 })}
 /**
  * velocity 1–127 (default 127). Kept with each held note (`velocity` on its entry, `velocityOf`);
  * no register uses it yet (velocity plan V1; V2 sets the chip volume from it).
  * layerGroup: with layerChip, the whole layer (route Layer: SID 1–3); Unison and Voices then
  * count across it (layerPlan). Without it, layerChip plays the full Unison on that SID.
  */
 noteOn(note,settings,{chipMask=null,layerChip=null,drumSlot=null,velocity=FULL_VELOCITY,layerGroup=null}={}){
  if(!Number.isFinite(note))throw new RangeError('MIDI note');
  velocity=clampVelocity(velocity);
  const isolated=Number.isInteger(layerChip)?layerChip:
   (Array.isArray(chipMask)&&chipMask.length===1?chipMask[0]:null);
  if(Number.isInteger(isolated)&&isolated>=0&&isolated<SID_CHIP_COUNT){
   return this.noteOnLayer(isolated,note,settings,chipMask,drumSlot,velocity,Number.isInteger(layerChip)?layerGroup:null);
  }
  const token=++this.sequence;
  const getter=typeof settings==='function'?settings:()=>settings;
  const slotMap=this.buildSlotMap(chipMask);
  const capacity=this.capacityFor(slotMap);
  if(this.mode==='mono'||this.mode==='legato'){
   this.held=this.held.filter(pitch=>pitch!==note);this.held.push(note);
   this.monoTokens.set(note,{token,getter,slotMap,velocity});
   if(this.mode==='legato'&&this.current!==null){
    this.current=note;this.currentToken=token;this.settings=getter;this.currentSlotMap=slotMap;
    this.retuneSlots(this.stackSlots(0,slotMap),note,{legato:true});
   }else{
    if(this.current!==null)this.glideOverlap=true;
    this.releaseVoices();
    this.current=note;this.currentToken=token;this.currentSlotMap=slotMap;
    this.settings=this.trigger(this.stackSlots(0,slotMap),note,getter,velocity);
   }
   return token;
  }
  if(this.polyNotes.has(note))this.releasePoly(note);
  while(capacity>0&&this.polyNotes.size>=capacity)this.releasePoly(this.polyNotes.keys().next().value);
  const used=new Set([...this.polyNotes.values()].map(entry=>entry.index));
  let index=0;while(used.has(index))index++;
  const slots=this.stackSlots(index,slotMap);
  this.polyNotes.set(note,{token,index,slots,slotMap,velocity,getter:this.trigger(slots,note,getter,velocity)});
  return token;
 }
 releaseVoices(){
  if(this.current===null)return;
  this.releaseSlots(this.stackSlots(0,this.currentSlotMap));
  this.current=null;this.currentToken=null;this.currentSlotMap=null;
 }
 releasePoly(note){
  const entry=this.polyNotes.get(note);if(!entry)return;
  this.releaseSlots(entry.slots);this.polyNotes.delete(note);
 }
 noteOff(note,token){
  for(let chip=0;chip<SID_CHIP_COUNT;chip++){
   if(this.noteOffLayer(chip,note,token))return;
  }
  if(this.mode==='mono'||this.mode==='legato'){
   const owner=this.monoTokens.get(note);
   if(!owner||(token!==undefined&&token!==owner.token))return;
   this.monoTokens.delete(note);this.held=this.held.filter(pitch=>pitch!==note);
   if(this.current!==note||this.currentToken!==owner.token)return;
   if(this.held.length){
    const fallback=this.held[this.held.length-1],next=this.monoTokens.get(fallback);
    this.currentSlotMap=next.slotMap;
    if(this.mode==='legato'){
     this.current=fallback;this.currentToken=next.token;this.settings=next.getter;
     this.retuneSlots(this.stackSlots(0,next.slotMap),fallback,{legato:true});
    }else{
     this.glideOverlap=true;this.releaseVoices();this.current=fallback;this.currentToken=next.token;
     this.settings=this.trigger(this.stackSlots(0,next.slotMap),fallback,next.getter,next.velocity);
    }
   }else this.releaseVoices();
   return;
  }
  const entry=this.polyNotes.get(note);
  if(!entry||(token!==undefined&&token!==entry.token))return;
  this.releasePoly(note);
 }
 /** The velocity a held note was played at (any mode or layer), or null if it isn't held. */
 velocityOf(note){
  const entry=this.polyNotes.get(note)??this.monoTokens.get(note)
   ??this.layerPoly.map(poly=>poly.get(note)).find(Boolean)
   ??this.layerStacks.find(stack=>stack?.note===note);
  return entry?.velocity??null;
 }
 panic(){
  this.releaseVoices();
  for(const note of [...this.polyNotes.keys()])this.releasePoly(note);
  for(let chip=0;chip<SID_CHIP_COUNT;chip++){
   if(this.layerStacks[chip])this.releaseLayerStack(chip);
   for(const note of [...this.layerPoly[chip].keys()])this.releaseLayerPoly(chip,note);
  }
  this.held=[];this.monoTokens.clear();this.settings=null;
  // Back to full level, so the next note starts from the patch volume. Only SIDs this
  // controller lowered: one that has sent nothing yet sends its level with its first note.
  this.slotLevels.clear();
  for(let chip=0;chip<MELODIC_CHIPS;chip++){
   if(this.chipLevelSent[chip]===null||this.chipLevelSent[chip]===1)continue;
   this.chipLevelSent[chip]=1;
   this.onChipLevel(chip,1);
  }
 }
 forceSilent(){this.panic();for(const chip of this.chips)chip.forceSilent()}
 setLiveDetune(cents){
  const next=Math.max(0,Math.min(100,Number(cents)||0));
  if(next===this.liveDetune)return;this.liveDetune=next;
  if(this.unisonCount<=1)return;
  if(this.current!==null)this.retuneSlots(this.stackSlots(0,this.currentSlotMap),this.current);
  for(const [note,entry] of this.polyNotes)this.retuneSlots(entry.slots,note);
  for(let chip=0;chip<3;chip++){
   const stack=this.layerStacks[chip];
   if(stack)this.retuneSlots(stack.slots,stack.note,{spread:stack.spread});
   for(const [note,entry] of this.layerPoly[chip])this.retuneSlots(entry.slots,note,{spread:entry.spread});
  }
 }
 /**
  * Bend every sounding pitch on the melodic SIDs in `chipMask` by `semitones` (±48);
  * melodic SIDs outside the mask return to 0. Drum SIDs are never bent.
  */
 setPitchBend(semitones,chipMask=[0]){
  const amount=Math.max(-48,Math.min(48,Number(semitones)||0));
  const mask=new Set(Array.isArray(chipMask)?chipMask:[]);
  const changed=new Set();
  for(let chip=0;chip<3;chip++){
   const next=mask.has(chip)?amount:0;
   if(next!==this.chipBend[chip]){this.chipBend[chip]=next;changed.add(chip)}
  }
  if(!changed.size)return;
  const opts={chips:changed};
  if(this.current!==null)this.retuneSlots(this.stackSlots(0,this.currentSlotMap),this.current,opts);
  for(const [note,entry] of this.polyNotes)this.retuneSlots(entry.slots,note,opts);
  for(const chip of changed){
   const stack=this.layerStacks[chip];
   if(stack)this.retuneSlots(stack.slots,stack.note,{...opts,spread:stack.spread});
   for(const [note,entry] of this.layerPoly[chip])this.retuneSlots(entry.slots,note,{...opts,spread:entry.spread});
  }
 }
 setEnvelope(settings,chipIndex){
  if(Number.isInteger(chipIndex)&&chipIndex>=0&&chipIndex<SID_CHIP_COUNT){
   for(let voice=0;voice<3;voice++)this.chips[chipIndex].setEnvelope(voice,settings);
   return;
  }
  const slots=this.current!==null?this.stackSlots(0,this.currentSlotMap):
   [...this.polyNotes.values()].flatMap(entry=>entry.slots);
  for(const slot of slots)this.chip(slot).setEnvelope(this.voice(slot),settings);
 }
 setFilter(settings,chipIndex){
  if(Number.isInteger(chipIndex)&&chipIndex>=0&&chipIndex<SID_CHIP_COUNT)this.chips[chipIndex].setFilter(settings);
  else for(const chip of this.chips)chip.setFilter(settings);
 }
 setPulse(_voice,percent,chipIndex){
  if(Number.isInteger(chipIndex)&&chipIndex>=0&&chipIndex<SID_CHIP_COUNT){
   for(let voice=0;voice<3;voice++)this.chips[chipIndex].setPulse(voice,percent);
   return;
  }
  const slots=this.current!==null?this.stackSlots(0,this.currentSlotMap):
   [...this.polyNotes.values()].flatMap(entry=>entry.slots);
  for(const slot of slots)this.chip(slot).setPulse(this.voice(slot),percent);
 }
}