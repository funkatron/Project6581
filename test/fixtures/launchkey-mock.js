// A mock Novation Launchkey 37 MK3 for browser tests: replaces navigator.requestMIDIAccess
// with fake Web MIDI ports that behave like the hardware on Raiden (Linux, Chrome,
// measured 2026-12-10, claude/launchkey-raiden-results-2026-12-10.md):
//  - inputs "Launchkey MK3 37 LKMK3 MIDI In" and "… DAW In"; outputs with the same names;
//  - keys: note on/off, channel 1, MIDI In (no aftertouch: the MK3 keys have none);
//  - Standalone: Drum-layout pads on MIDI In, channel 10, notes 40–43 / 48–51 (top row),
//    36–39 / 44–47 (bottom); pad pressure is poly aftertouch on the same port and channel;
//  - DAW mode (host sends 9F 0C 7F on DAW Out, echoed on DAW In): pads arrive on DAW In
//    (Drum layout: channel 10; Session: channel 1, notes 96–103 / 112–119); knobs send
//    channel 16 CC 21–28 on DAW In; buttons send on DAW In; the host's LED and pad-mode
//    messages are recorded.
// Load it before the page's scripts (Playwright addInitScript). Drive it from the test
// through globalThis.__launchkey.
(()=>{
 // Browser only: Node's test runner also loads files under test/.
 if(typeof window==='undefined')return;
 const NAME='Launchkey MK3 37 LKMK3 ';
 const DRUM_PADS=[40,41,42,43,48,49,50,51,36,37,38,39,44,45,46,47];
 const SESSION_PADS=[96,97,98,99,100,101,102,103,112,113,114,115,116,117,118,119];
 const BUTTONS={trackPrev:[16,102],trackNext:[16,103],padUp:[16,106],padDown:[16,107],
  play:[16,115],stop:[16,116],record:[16,117],loop:[16,118],next:[1,104],shift:[1,108]};
 // In DAW mode the hardware sends Track ◀ as CC 103 and ▶ as CC 102 (Raiden, 2026-12-10).
 const DAW_BUTTONS={trackPrev:[16,103],trackNext:[16,102]};
 const sent={daw:[],midi:[]};// messages the app sent, per output
 const state={daw:false,padMode:'drum'};
 function input(id,name){
  const port={id,name,manufacturer:'Focusrite - Novation',type:'input',state:'connected',connection:'open',version:'1',
   onmidimessage:null,onstatechange:null,listeners:[],
   addEventListener(type,fn){if(type==='midimessage')this.listeners.push(fn)},
   removeEventListener(type,fn){this.listeners=this.listeners.filter(l=>l!==fn)},
   open:async()=>port,close:async()=>port,
   emit(bytes,timeStamp=performance.now()){
    const event={data:new Uint8Array(bytes),timeStamp,target:port};
    port.onmidimessage?.(event);
    for(const fn of port.listeners)fn(event);
   }};
  return port;
 }
 function output(id,name,log){
  const port={id,name,manufacturer:'Focusrite - Novation',type:'output',state:'connected',connection:'open',version:'1',
   open:async()=>port,close:async()=>port,clear(){},
   send(data){
    const bytes=[...data];
    log.push(bytes);
    if(log===sent.daw)dawOut(bytes);
   }};
  return port;
 }
 const midiIn=input('lk-midi-in',NAME+'MIDI In');
 const dawIn=input('lk-daw-in',NAME+'DAW In');
 const outputs=[output('lk-midi-out',NAME+'MIDI In',sent.midi),output('lk-daw-out',NAME+'DAW In',sent.daw)];
 function dawOut(bytes){
  // DAW mode on/off: the device echoes it on DAW In.
  if(bytes[0]===0x9f&&bytes[1]===0x0c){
   state.daw=bytes[2]===0x7f;
   if(!state.daw)state.padMode='drum';
   dawIn.emit(bytes);
  }
  // Pad mode select (CC 3 on channel 16): 1 Drum, 2 Session, 9 Device Select; reported back.
  if(bytes[0]===0xbf&&bytes[1]===0x03){
   state.padMode={1:'drum',2:'session',9:'device-select'}[bytes[2]]??state.padMode;
   if(state.daw)dawIn.emit(bytes);
  }
 }
 const padPort=()=>state.daw?dawIn:midiIn;
 const padNote=index=>{
  if(state.daw&&state.padMode==='session')return {channel:1,note:SESSION_PADS[index]};
  return {channel:10,note:DRUM_PADS[index]};
 };
 const clamp=v=>Math.max(0,Math.min(127,Math.round(v)));
 const access={
  inputs:new Map([[midiIn.id,midiIn],[dawIn.id,dawIn]]),
  outputs:new Map(outputs.map(o=>[o.id,o])),
  sysexEnabled:true,onstatechange:null,
  addEventListener(){},removeEventListener(){}
 };
 // MIDI clock runs, one per input ('midi': the Launchkey's MIDI In, 'aux': addClockPort()).
 const clockRuns=new Map();
 let auxIn=null;
 const clockPort=name=>{
  if(name==='aux'){if(!auxIn)throw new Error('call addClockPort() first');return auxIn}
  return midiIn;
 };
 const mock=globalThis.__launchkey={
  state,sent,
  requests:[],
  /** Key down/up on MIDI In, channel 1 (velocity 1–127). */
  keyDown(note,velocity=100){midiIn.emit([0x90,note,clamp(velocity)||1])},
  keyUp(note){midiIn.emit([0x80,note,0])},
  /** Pad 1–16 (top row 1–8): Drum layout channel 10, or Session pads in DAW mode. */
  padDown(pad,velocity=100){const {channel,note}=padNote(pad-1);padPort().emit([0x90|(channel-1),note,clamp(velocity)||1])},
  padUp(pad){const {channel,note}=padNote(pad-1);padPort().emit([0x80|(channel-1),note,0])},
  /** Pad pressure (poly aftertouch) 0–127, on the pad's port and channel. */
  padPressure(pad,value){const {channel,note}=padNote(pad-1);padPort().emit([0xa0|(channel-1),note,clamp(value)])},
  /** Knob 1–8: Custom mode CC 21–28 on channel 1 (MIDI In); in DAW mode channel 16 on DAW In. */
  knob(index,value){
   if(state.daw)dawIn.emit([0xbf,20+index,clamp(value)]);
   else midiIn.emit([0xb0,20+index,clamp(value)]);
  },
  /** Mod wheel (CC 1, channel 1, MIDI In). */
  modWheel(value){midiIn.emit([0xb0,1,clamp(value)])},
  /** A button press and release (127 then 0), on DAW In in DAW mode, else MIDI In. */
  button(name){
   const [channel,cc]=(state.daw&&DAW_BUTTONS[name])||BUTTONS[name]||[];
   if(!cc)throw new Error('No Launchkey button '+name);
   const port=state.daw?dawIn:midiIn;
   port.emit([0xb0|(channel-1),cc,127]);
   port.emit([0xb0|(channel-1),cc,0]);
  },
  /** LED messages the app sent to the pads (channel 10 static / 11 flashing; session ch 1–3). */
  ledMessages(){return sent.daw.filter(([status])=>[0x90,0x91,0x92,0x99,0x9a,0x9b].includes(status))},
  clearSent(){sent.daw.length=0;sent.midi.length=0},
  /** One real-time or song-position message on MIDI In (or port 'aux'), e.g. [0xfa] start, [0xf2, lsb, msb]. */
  realtime(bytes,port='midi'){clockPort(port).emit(bytes)},
  /** Adds a third input, "Clock Source" (a DAW's clock port), and reports it as a state change. */
  addClockPort(){
   if(auxIn)return;
   auxIn=input('aux-clock-in','Clock Source');
   access.inputs.set(auxIn.id,auxIn);
   access.onstatechange?.({port:auxIn});
  },
  /**
   * Sends MIDI clock (0xF8, 24 per quarter note) on MIDI In from a self-correcting timer,
   * as a DAW does. Each clock carries the time it was due as its timestamp, as Web MIDI
   * stamps a message when it reaches the computer, not when a busy page gets to it.
   * start: 0xFA first, then the first clock one clock later.
   * Calling it again while running changes the tempo in place.
   */
  clock({bpm=120,start=false,port='midi'}={}){
   const gap=60000/bpm/24,target=clockPort(port);
   const running=clockRuns.get(port);
   if(running){running.gap=gap;running.next=performance.now()+gap;return}
   const run={gap,next:performance.now()+(start?gap:0),sent:0};
   clockRuns.set(port,run);
   if(start)target.emit([0xfa]);
   const tick=()=>{
    if(clockRuns.get(port)!==run)return;
    // Catch up if the timer was late; a real source does not drop clocks.
    while(run.next<=performance.now()){target.emit([0xf8],run.next);run.sent++;run.next+=run.gap}
    setTimeout(tick,Math.max(0,run.next-performance.now()));
   };
   tick();
  },
  /** Stops the clock; stop: sends 0xFC first (many DAWs keep sending clock after it: use realtime([0xfc]) for that). */
  clockStop({stop=false,port='midi'}={}){
   if(stop)clockPort(port).emit([0xfc]);
   clockRuns.delete(port);
  },
  get clocksSent(){return clockRuns.get('midi')?.sent??0}
 };
 Object.defineProperty(navigator,'requestMIDIAccess',{configurable:true,value:async options=>{
  mock.requests.push({sysex:Boolean(options?.sysex)});
  return access;
 }});
})();
