// Launchkey [MK3] DAW mode: the second USB interface ("DAW In/Out") that lights
// the pads and reports the pad mode. Novation's Programmer's Reference Guide v1:
//  - 9F 0C 7F enters DAW mode, 9F 0C 00 leaves it (channel 16, note 12);
//  - BF 03 <mode> sets / reports the pad layout, BF 09 <mode> the pot mode;
//  - in DAW mode, non-performance buttons report on DAW In (same CCs as Standalone),
//    while keys and wheels stay on the MIDI port.
// Measured on Raiden (Launchkey 37 MK3, Linux, 2026-12-10):
//  - knobs send CC 21–28 on channel 16 on DAW In, even after BF 09 00 (the profile maps them);
//  - Drum-layout pads send notes on channel 10 on DAW In, not the MIDI port: they go to onDrum;
//  - pads ▲ ▼ send CC 106 / 107 plus CC 104 / 105 on channel 16, which are dropped here
//    so ▲ ▼ don't also fire the > / Stop-Solo-Mute buttons (those send channel 1 in DAW mode).
// Keys in DAW mode (Edward, 2026-12-10): they did not play while DAW In notes off the pad
// grid went only to the pad sequencer. Only Session / Device Select pad notes go to onPad
// now; every other note (keys, Drum-layout pads) takes the usual MIDI path, which ignores
// a note it already holds, so a key that also arrives on MIDI In plays once.

export const DAW_ENTER=Object.freeze([0x9f,0x0c,0x7f]);
export const DAW_EXIT=Object.freeze([0x9f,0x0c,0x00]);
export const POTS_CUSTOM_0=Object.freeze([0xbf,0x09,0x00]);
export const PAD_MODE_CC=0x03;
/** Pad layouts (CC 03 values) this app uses. */
export const PAD_MODES=Object.freeze({drum:1,session:2});
/** Channel-16 CCs that pads ▲ ▼ send alongside 106 / 107 in DAW mode. */
const ARROW_ECHO_CCS=new Set([104,105]);
const DRUM_CHANNEL=10;
/** Pad grid notes by layout (top row, bottom row; 8 each). */
const PAD_ROWS=Object.freeze({session:[96,112],'device-select':[64,80]});

/** Whether a DAW In channel-1 note is a pad of the current layout (else it is a key). */
export function isPadNote(note,padMode){
 const rows=PAD_ROWS[padMode];
 return Boolean(rows)&&rows.some(start=>note>=start&&note<start+8);
}
const PAD_MODE_NAMES=Object.freeze({0:'custom',1:'drum',2:'session',3:'scale-chords',4:'user-chords',5:'custom',
 6:'custom',7:'custom',8:'custom',9:'device-select',10:'navigation'});

export function padModeMessage(mode){return [0xbf,PAD_MODE_CC,PAD_MODES[mode]??PAD_MODES.drum]}
export function padModeName(value){return PAD_MODE_NAMES[value]??'unknown'}

const words=name=>String(name||'').toLowerCase();
// "Launchkey MK3 37 LKMK3 MIDI In" → "launchkey mk3 37 lkmk3"; Windows "MIDIIN2 (LKMK3 MIDI)" → "lkmk3".
function deviceStem(name){
 const text=words(name);
 const win=/^midi(?:in|out)\d*\s*\((.+?)(?:\s+midi)?\)$/.exec(text);
 if(win)return win[1].trim();
 return text.replace(/\b(midi|daw)\b.*$/,'').trim();
}
export function isDawName(name){
 const text=words(name);
 return /\bdaw\b/.test(text)||/^midi(in|out)2\b/.test(text);
}

/** The DAW In and DAW Out ports of the same device as `midiInputName`, or null. */
export function findDawPorts(access,midiInputName){
 const stem=deviceStem(midiInputName);
 if(!stem)return null;
 const pick=ports=>[...(ports?.values?.()??[])].find(port=>isDawName(port.name)&&deviceStem(port.name)===stem)??null;
 const input=pick(access?.inputs),output=pick(access?.outputs);
 return input&&output?{input,output}:null;
}

/**
 * Drive one Launchkey's DAW interface.
 * @param {object} options
 * @param {{send:(bytes:number[])=>void}} options.output DAW Out
 * @param {{onmidimessage:any}} options.input DAW In
 * @param {(event:{data:Uint8Array})=>void} options.onControl a control change (buttons, knobs) for the usual MIDI path
 * @param {(event:{data:Uint8Array})=>void} [options.onDrum] a note for the usual MIDI path: a Drum-layout pad
 *   (channel 10) or a key
 * @param {(note:number,velocity:number,channel:number)=>void} [options.onPad] a Session / Device Select pad
 * @param {(mode:string)=>void} [options.onPadMode] the pad layout changed (on the device or by us)
 */
export function createLaunchkeyDaw({output,input,onControl,onDrum=()=>{},onPad=()=>{},onPadMode=()=>{}}){
 let active=false,padMode='unknown';
 const send=bytes=>{try{output.send(bytes)}catch{/* port closed */}};
 function onMessage(event){
  const data=event?.data;
  if(!data||data.length<2)return;
  const kind=data[0]&0xf0,channel=(data[0]&0x0f)+1;
  // Channel aftertouch is the only two-byte message the Launchkey sends here.
  if(data.length<3&&kind!==0xd0)return;
  if(kind===0xb0&&channel===16&&data[1]===PAD_MODE_CC){
   padMode=padModeName(data[2]);
   onPadMode(padMode);
   return;
  }
  if(kind===0xb0){
   if(channel===16&&ARROW_ECHO_CCS.has(data[1]))return;
   onControl(event);
   return;
  }
  // Pad pressure (poly or channel aftertouch) takes the usual path, as in Standalone
  // (found by the Launchkey mock test, 2026-12-11: DAW mode dropped it).
  if(kind===0xa0||kind===0xd0){onDrum(event);return}
  if(kind!==0x90&&kind!==0x80)return;
  // Channel 16 notes are DAW-mode control (the device echoes 9F 0C 7F on entry; 0A/0B are
  // option switches), never keys or pads. Raiden 2026-12-11: the echo played a stuck low C.
  if(channel===16)return;
  if(channel===DRUM_CHANNEL||!isPadNote(data[1],padMode)){onDrum(event);return}
  onPad(data[1],kind===0x80?0:data[2],channel);
 }
 return {
  get active(){return active},
  get padMode(){return padMode},
  /** Enter DAW mode with the pots in Custom 0 and the pads in `mode` (Drum by default). */
  enter(mode='drum'){
   input.onmidimessage=onMessage;
   send([...DAW_ENTER]);
   send([...POTS_CUSTOM_0]);
   send(padModeMessage(mode));
   active=true;
   padMode=mode;
   onPadMode(padMode);
  },
  setPadMode(mode){if(active){send(padModeMessage(mode));padMode=mode;onPadMode(padMode)}},
  /** Raw message to DAW Out (LEDs); ignored unless in DAW mode. */
  send(bytes){if(active)send(bytes)},
  /** Back to Standalone; the Launchkey keeps the pad layout it had in Standalone. */
  exit(){
   if(input.onmidimessage===onMessage)input.onmidimessage=null;
   if(!active)return;
   send([...DAW_EXIT]);
   active=false;
   padMode='unknown';
   onPadMode(padMode);
  }
 };
}
