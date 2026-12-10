// Launchkey [MK3] DAW mode: the second USB interface ("DAW In/Out") that lights
// the pads and reports the pad mode. Novation's Programmer's Reference Guide v1:
//  - 9F 0C 7F enters DAW mode, 9F 0C 00 leaves it (channel 16, note 12);
//  - BF 03 <mode> sets / reports the pad layout, BF 09 <mode> the pot mode;
//  - in DAW mode, non-performance buttons report on DAW In (same CCs as Standalone),
//    while keys, wheels and the Drum / Chord pad layouts stay on the MIDI port.
// Pots are put back in Custom Mode 0, so knobs 1–8 keep sending CC 21–28 on
// channel 1 to the MIDI port, as in Standalone.

export const DAW_ENTER=Object.freeze([0x9f,0x0c,0x7f]);
export const DAW_EXIT=Object.freeze([0x9f,0x0c,0x00]);
export const POTS_CUSTOM_0=Object.freeze([0xbf,0x09,0x00]);
export const PAD_MODE_CC=0x03;
/** Pad layouts (CC 03 values) this app uses. */
export const PAD_MODES=Object.freeze({drum:1,session:2});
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
function isDawName(name){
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
 * @param {(event:{data:Uint8Array})=>void} options.onControl a control change (buttons) for the usual MIDI path
 * @param {(note:number,velocity:number,channel:number)=>void} [options.onPad] a Session / Device Select pad
 * @param {(mode:string)=>void} [options.onPadMode] the pad layout changed (on the device or by us)
 */
export function createLaunchkeyDaw({output,input,onControl,onPad=()=>{},onPadMode=()=>{}}){
 let active=false,padMode='unknown';
 const send=bytes=>{try{output.send(bytes)}catch{/* port closed */}};
 function onMessage(event){
  const data=event?.data;
  if(!data||data.length<3)return;
  const kind=data[0]&0xf0,channel=(data[0]&0x0f)+1;
  if(kind===0xb0&&channel===16&&data[1]===PAD_MODE_CC){
   padMode=padModeName(data[2]);
   onPadMode(padMode);
   return;
  }
  if(kind===0xb0){onControl(event);return}
  if(kind===0x90||kind===0x80)onPad(data[1],kind===0x80?0:data[2],channel);
 }
 return {
  get active(){return active},
  get padMode(){return padMode},
  /** Enter DAW mode with knobs as in Standalone and the pads in `mode` (Drum by default). */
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
