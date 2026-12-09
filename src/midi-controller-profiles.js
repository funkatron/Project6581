// MIDI controller profiles: what a known controller sends, and its device
// settings. A profile is chosen from the input port's name; anything unknown
// uses the generic profile. Add a controller by adding an entry here.

export const GENERIC_PROFILE=Object.freeze({
 id:'generic',
 name:'Generic MIDI controller',
 pitchBendRange:12,
 // General MIDI drum channel; notes there play drums instead of the keyboard.
 drumChannel:10
});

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
  keyChannel:1,
  drumChannel:10,
  // Four pads, chosen by Edward on his Launchkey 37 MK3 in Drum mode (2026-12-09);
  // the other twelve pads stay silent.
  drumNotes:Object.freeze({40:'kick',41:'sn',42:'ch',43:'oh'})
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

/**
 * Default input when none is chosen: the remembered port if present, else the
 * best-ranked port (ties keep list order). Returns '' when nothing is usable.
 */
export function pickDefaultInput(inputs,{rememberedId='',rememberedName=''}={}){
 const list=Array.isArray(inputs)?inputs:[];
 const remembered=list.find(input=>rememberedId&&input.id===rememberedId)??
  list.find(input=>rememberedName&&input.name===rememberedName);
 if(remembered)return remembered.id;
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
