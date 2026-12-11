// MIDI controller profiles: what a known controller sends, and its device
// settings. A profile is chosen from the input port's name; anything unknown
// uses the generic profile. Add a controller by adding an entry here.

/**
 * Knob parameters, in the order a row of eight knobs usually maps them. Each
 * names the per-SID slider it moves (see midi-knob-control.js).
 */
export const KNOB_PARAMS=Object.freeze(['cutoff','resonance','pulse','attack','decay','sustain','release','volume']);

/**
 * A profile's `controls` list maps control changes to studio actions:
 * {channel, cc, action, param?}. Channel 0 means any channel the Channel filter
 * lets through; a fixed channel works whatever the filter (like the drum pads).
 * Actions: `knob` (moves `param` on the focused SID), `mod-wheel` (vibrato depth),
 * and buttons, which act on press only: `focus-prev` / `focus-next` (step the
 * focused SID), `transport-play` / `transport-stop`, `record`, `latch`,
 * `patch-prev` / `patch-next` and `next-tab` (see midi-buttons.js), and `lane-prev` /
 * `lane-next` (the pad sequencer's drum lane; see sid-studio.js).
 * `port:'daw'` marks an entry for messages from the DAW In port only (DAW mode); it
 * wins over an entry for the same channel and CC there, and is ignored on the MIDI port.
 */
const GENERIC_CONTROLS=Object.freeze([
 Object.freeze({channel:0,cc:1,action:'mod-wheel',label:'Mod wheel',short:'Mod'})
]);

export const GENERIC_PROFILE=Object.freeze({
 id:'generic',
 name:'Generic MIDI controller',
 pitchBendRange:12,
 // General MIDI drum channel; notes there play drums instead of the keyboard.
 drumChannel:10,
 // CC1, the General MIDI modulation wheel.
 controls:GENERIC_CONTROLS
});

const LAUNCHKEY_MK3_CONTROLS=Object.freeze([
 // Knobs 1–8: Cutoff, Resonance, Pulse width, Attack, Decay, Sustain, Release, Volume (Edward, 2026-12-09).
 ...KNOB_PARAMS.map((param,i)=>Object.freeze({channel:1,cc:21+i,action:'knob',param,label:'Knob '+(i+1),short:'K'+(i+1)})),
 // In DAW mode the knobs send the same CCs on channel 16 from DAW In (measured on Raiden, 2026-12-10).
 // `daw` entries are not tagged separately in map mode: they are the same knobs and buttons.
 ...KNOB_PARAMS.map((param,i)=>Object.freeze({channel:16,cc:21+i,action:'knob',param,label:'Knob '+(i+1),short:'K'+(i+1),daw:true})),
 Object.freeze({channel:1,cc:1,action:'mod-wheel',label:'Mod wheel',short:'Mod'}),
 // Track ◀ ▶ choose which SID the knobs move: SID 1 → 2 → 3 → All.
 Object.freeze({channel:16,cc:102,action:'focus-prev',label:'Track ◀',short:'Trk◀'}),
 Object.freeze({channel:16,cc:103,action:'focus-next',label:'Track ▶',short:'Trk▶'}),
 // In DAW mode Track ◀ ▶ stepped the wrong way (Edward, 2026-12-10): there 103 is ◀ and 102 is ▶.
 Object.freeze({channel:16,cc:103,action:'focus-prev',label:'Track ◀',short:'Trk◀',daw:true,port:'daw'}),
 Object.freeze({channel:16,cc:102,action:'focus-next',label:'Track ▶',short:'Trk▶',daw:true,port:'daw'}),
 // Buttons (Edward, 2026-12-09): Play / Stop the sequencer and drums, Record = REC,
 // Loop = Arp Latch, pads ▶ = next editor tab (SYNTH → SEQ → DRUMS → FX).
 // Pads ▲ ▼ select the drum lane the Session-layout pads edit, and do nothing else:
 // the Launchkey never changes the patch (Edward, 2026-12-10).
 Object.freeze({channel:16,cc:115,action:'transport-play',label:'Play',short:'Play'}),
 Object.freeze({channel:16,cc:116,action:'transport-stop',label:'Stop',short:'Stop'}),
 Object.freeze({channel:16,cc:117,action:'record',label:'Record',short:'Rec'}),
 Object.freeze({channel:16,cc:118,action:'latch',label:'Loop',short:'Loop'}),
 Object.freeze({channel:16,cc:106,action:'lane-prev',label:'Pads ▲',short:'Pad▲'}),
 Object.freeze({channel:16,cc:107,action:'lane-next',label:'Pads ▼',short:'Pad▼'}),
 Object.freeze({channel:16,cc:104,action:'next-tab',label:'Pads ▶',short:'Pad▶'}),
 // In DAW mode pads ▶ sends CC 104 on channel 1 (measured on Raiden, 2026-12-10).
 Object.freeze({channel:1,cc:104,action:'next-tab',label:'Pads ▶',short:'Pad▶',daw:true})
]);

export const MIDI_CONTROLLER_PROFILES=Object.freeze([
 Object.freeze({
  id:'launchkey-mk3',
  name:'Novation Launchkey MK3',
  // Chrome on Linux: "Launchkey MK3 37 LKMK3 MIDI In" / "… DAW In".
  matches:name=>/launchkey\s*mk3/i.test(name),
  // Keys, wheels, pads and knobs come from the MIDI port; the DAW port is for DAW control.
  isPerformancePort:name=>/\bmidi\b/i.test(name)&&!/\bdaw\b/i.test(name),
  pitchBendRange:12,
  // Measured on a Launchkey 37 MK3 (2026-12-09): keys ch1, pads ch10 notes 36–51,
  // knobs CC21–28 ch1, mod wheel CC1 ch1, buttons CC102–118 ch16.
  // In DAW mode (2026-12-10): knobs CC21–28 ch16 and Drum pads ch10, both on DAW In.
  keyChannel:1,
  drumChannel:10,
  // Four pads, chosen by Edward on his Launchkey 37 MK3 in Drum mode (2026-12-09);
  // the other twelve pads stay silent.
  drumNotes:Object.freeze({40:'kick',41:'sn',42:'ch',43:'oh'}),
  // Drum-layout pad notes in pad order (map mode names them): pads 1–8 top row,
  // 9–16 bottom row, left to right — the numbering of the Session step pads.
  drumPadNotes:Object.freeze([40,41,42,43,48,49,50,51,36,37,38,39,44,45,46,47]),
  controls:LAUNCHKEY_MK3_CONTROLS,
  // Has a DAW interface for pad lights and pad mode (launchkey-daw.js).
  daw:true
 })
]);

const DAW_PORT=/\bdaw\b/i;
// Linux ALSA's loopback port; never a controller.
const LOOPBACK_PORT=/midi through/i;

export function profileForPort(name){
 const text=String(name||'');
 return MIDI_CONTROLLER_PROFILES.find(profile=>profile.matches(text))??GENERIC_PROFILE;
}

/** Higher is a better default input: a known performance port, then ordinary ports. */
export function rankInputPort(name){
 const text=String(name||'');
 if(LOOPBACK_PORT.test(text))return 0;
 const profile=profileForPort(text);
 if(profile.isPerformancePort)return profile.isPerformancePort(text)?3:0;
 return DAW_PORT.test(text)?1:2;
}

// "Launchkey MK3 37 LKMK3 DAW In" → "launchkey mk3 37 lkmk3": the device part of a port name.
const portStem=name=>String(name||'').toLowerCase().replace(/\b(midi|daw)\b.*$/,'').trim();

/**
 * The port to read notes from when `input` is chosen: `input` itself, unless it is a known
 * controller's DAW port and the same device's performance port is present. Keys and wheels
 * never arrive on a Launchkey's DAW port, in DAW mode or out of it (Raiden, 2026-12-11:
 * with DAW In as the input, no key played).
 */
export function performanceInputFor(inputs,input){
 if(!input)return input;
 const name=String(input.name||'');
 const profile=profileForPort(name);
 if(!profile.isPerformancePort||profile.isPerformancePort(name))return input;
 const stem=portStem(name);
 return (Array.isArray(inputs)?inputs:[]).find(other=>{
  const otherName=String(other.name||'');
  return profile.matches(otherName)&&profile.isPerformancePort(otherName)&&portStem(otherName)===stem;
 })??input;
}

/**
 * Default input when none is chosen: the remembered port if present (its device's
 * performance port, if a DAW port was remembered), else the best-ranked port
 * (ties keep list order). Returns '' when nothing is usable.
 */
export function pickDefaultInput(inputs,{rememberedId='',rememberedName=''}={}){
 const list=Array.isArray(inputs)?inputs:[];
 const remembered=list.find(input=>rememberedId&&input.id===rememberedId)??
  list.find(input=>rememberedName&&input.name===rememberedName);
 if(remembered)return performanceInputFor(list,remembered).id;
 let best=null,bestRank=0;
 for(const input of list){
  const rank=rankInputPort(input.name||input.id);
  if(rank>bestRank){best=input;bestRank=rank}
 }
 return best?.id??'';
}

export const PITCH_BEND_RANGES=Object.freeze([2,7,12,24]);

export function normalizePitchBendRange(value,fallback=GENERIC_PROFILE.pitchBendRange){
 const n=Number(value);
 return PITCH_BEND_RANGES.includes(n)?n:fallback;
}

/** 14-bit pitch-bend value (0..16383, centre 8192) to semitones at ±range. */
export function pitchBendSemitones(value,range){
 const v=Math.max(0,Math.min(16383,Math.round(Number(value))));
 if(!Number.isFinite(v)||v===8192)return 0;
 return v<8192?(v-8192)/8192*range:(v-8192)/8191*range;
}

/** Drum channel: 0 is off (drum notes play as keys), else 1–16. */
export function normalizeDrumChannel(value,fallback=GENERIC_PROFILE.drumChannel){
 const n=Number(value);
 return Number.isInteger(n)&&n>=0&&n<=16?n:fallback;
}

/**
 * General MIDI drum notes to the studio's four drum lanes (kick, snare, closed
 * and open hat), for controllers whose profile has no `drumNotes` of its own.
 * Other notes, such as toms and cymbals, have no lane and are ignored.
 */
export const GM_DRUM_LANES=Object.freeze({
 35:'kick',36:'kick',
 37:'sn',38:'sn',39:'sn',40:'sn',
 42:'ch',44:'ch',
 46:'oh'
});

/** Drum lane for a note: the profile's own pad map if it has one, else General MIDI. */
export function drumLaneForNote(note,profile=GENERIC_PROFILE){
 const map=profile?.drumNotes??GM_DRUM_LANES;
 return map[note]??null;
}

/**
 * The mapped control for a control change, or null. From DAW In (`daw`), a `port:'daw'`
 * entry wins; otherwise those are skipped. A fixed-channel entry wins over an any-channel one.
 */
export function controlForCc(profile,channel,cc,{daw=false}={}){
 const list=(profile?.controls??GENERIC_PROFILE.controls).filter(entry=>entry.port!=='daw'||daw);
 const match=entry=>entry.cc===cc&&entry.channel===channel;
 return (daw?list.find(entry=>entry.port==='daw'&&match(entry)):null)
  ??list.find(match)
  ??list.find(entry=>entry.cc===cc&&entry.channel===0)??null;
}

/** Whether a profile maps any knobs (and so shows which SID they move). */
export function profileHasKnobs(profile){
 return (profile?.controls??[]).some(entry=>entry.action==='knob');
}

const NOTE_LETTERS=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
/** "C4" for 60, as the on-screen keyboard names notes (ASCII #, for tags and the Launchkey screen). */
export function midiNoteName(note){return NOTE_LETTERS[note%12]+(Math.floor(note/12)-1)}

/**
 * A physical control's name for display: the profile's label, else "ch 1 CC 74"
 * (short "1/74"); for a note (msg 'note'), "ch 10 note E2" (short "10/E2").
 */
/** Drum lane names for map mode (the drum grid's row names). */
export const DRUM_LANE_NAMES=Object.freeze({kick:'Kick',sn:'Snare',ch:'Closed hat',oh:'Open hat'});

/**
 * A controller's drum pad for a note on its drum channel: {pad (1-based), lane} or null.
 * Profiles list their pads in `drumPadNotes`; the lane comes from `drumNotes`.
 */
export function drumPadForNote(profile,channel,note){
 const pads=profile?.drumPadNotes;
 if(!pads||channel!==(profile.drumChannel??10))return null;
 const index=pads.indexOf(note);
 return index<0?null:{pad:index+1,lane:drumLaneForNote(note,profile)};
}

export function ccName(profile,channel,cc,{short=false,msg='cc'}={}){
 if(msg==='note'){
  // Launchkey Drum-layout pads: "Drum pad 1 (Kick)", short "Pad 1".
  const pad=drumPadForNote(profile,channel,cc);
  if(pad)return short?'Pad '+pad.pad:'Drum pad '+pad.pad+(pad.lane?' ('+DRUM_LANE_NAMES[pad.lane]+')':'');
  return short?channel+'/'+midiNoteName(cc):'ch '+channel+' note '+midiNoteName(cc);
 }
 const entry=(profile?.controls??[]).find(item=>item.cc===cc&&(item.channel===channel||item.channel===0));
 if(entry?.label)return short?(entry.short??entry.label):entry.label;
 return short?channel+'/'+cc:'ch '+channel+' CC '+cc;
}
