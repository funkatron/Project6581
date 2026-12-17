import {parseMidiMessage} from './midi-message.js?v=0.157.3+20261217T190344310Z';
import {findDawPorts,createLaunchkeyDaw} from './launchkey-daw.js?v=0.157.3+20261217T190344310Z';
import {createLaunchkeyLcd,lcdModelByte} from './launchkey-lcd.js?v=0.157.3+20261217T190344310Z';
import {announceStatus} from './status-messages.js?v=0.157.3+20261217T190344310Z';
import {profileForPort,pickDefaultInput,performanceInputFor,pitchBendSemitones,PITCH_BEND_RANGES,drumLaneForNote,controlForCc} from './midi-controller-profiles.js?v=0.157.3+20261217T190344310Z';
import {createMidiSettings} from './midi-settings.js?v=0.157.3+20261217T190344310Z';
import {applyVelocityCurve,normalizeVelocityCurve,VELOCITY_CURVES} from './velocity-curve.js?v=0.157.3+20261217T190344310Z';
import {shapePressure} from './aftertouch.js?v=0.157.3+20261217T190344310Z';

/**
 * Aftertouch input (velocity plan V3): channel pressure and poly (per-key or per-pad)
 * pressure become one pressure, the highest held. Poly pressure ends with its note.
 * The Launchkey's keys send none; its pads send poly pressure on the drum channel.
 */
export function createPressureTracker({onPressure=()=>{}}={}){
 const poly=new Map();
 let channel=0,last=0;
 const key=(ch,note)=>ch+':'+note;
 function emit(){
  let raw=channel;
  for(const value of poly.values())if(value>raw)raw=value;
  if(raw===last)return;
  last=raw;
  onPressure(raw/127);
 }
 return {
  /** Handles pressure and note-off messages; true when the message was pressure. */
  onMessage(msg){
   if(msg.kind==='channel-aftertouch'){channel=msg.value;emit();return true}
   if(msg.kind==='poly-aftertouch'){
    if(msg.value>0)poly.set(key(msg.channel,msg.note),msg.value);else poly.delete(key(msg.channel,msg.note));
    emit();return true;
   }
   if(msg.kind==='note-off'&&poly.delete(key(msg.channel,msg.note)))emit();
   return false;
  },
  reset(){poly.clear();channel=0;emit()},
  get raw(){return last}
 };
}

function listInputs(access){
 const out=[];
 for(const input of access.inputs.values())out.push(input);
 out.sort((a,b)=>String(a.name||a.id).localeCompare(String(b.name||b.id)));
 return out;
}

export function midiOwnerKey(channel,note){
 return channel+':'+note;
}

/** MIDI note routing isolated for unit tests and mountMidiInput. */
export function createMidiInputController({
 traceInput,keyDown,keyUp,isBlocked=()=>false,pitchPhysicallyHeld=()=>false,sourceTag='midi',
 onPitchBend=()=>{},
 // The controller's velocity curve (Prefs; velocity-curve.js).
 velocityCurve=()=>'linear'
}={}){
 let bent=false;
 const midiKeys=new Set();
 const midiDroveDown=new Set();
 const sustainByChannel=new Map();
 function sustainFor(channel){
 let state=sustainByChannel.get(channel);
 if(!state){state={down:false,pending:new Set()};sustainByChannel.set(channel,state)}
 return state;
}
 function noteOn(channel,note,velocity){
  const key=midiOwnerKey(channel,note);
  if(midiKeys.has(key))return;
  midiKeys.add(key);
  const curved=applyVelocityCurve(velocity,velocityCurve());
  traceInput(note,sourceTag,'down',()=>{
   if(!pitchPhysicallyHeld(note)){
    keyDown(note,{velocity:curved});
    midiDroveDown.add(key);
   }
  });
 }
 function releaseMidiKey(key,note){
  const drove=midiDroveDown.delete(key);
  midiKeys.delete(key);
  if(drove)traceInput(note,sourceTag,'up',()=>keyUp(note));
 }
 function noteOff(channel,note){
  const key=midiOwnerKey(channel,note);
  const sustain=sustainFor(channel);
  if(sustain.down){
   if(midiKeys.has(key))sustain.pending.add(key);
   return;
  }
  if(!midiKeys.has(key))return;
  releaseMidiKey(key,note);
 }
 function flushSustainReleases(channel){
  const sustain=sustainFor(channel);
  for(const key of sustain.pending)releaseMidiKey(key,Number(key.split(':')[1]));
  sustain.pending.clear();
 }
 function onMidiMessage(event){
  const msg=parseMidiMessage(event.data);
  if(!msg)return;
  if(msg.kind==='note-on'){
   if(isBlocked())return;
   noteOn(msg.channel,msg.note,msg.velocity);
  }else if(msg.kind==='note-off')noteOff(msg.channel,msg.note);
  else if(msg.kind==='cc'&&msg.controller===64){
   const sustain=sustainFor(msg.channel);
   const down=msg.value>=64;
   if(sustain.down&&!down)flushSustainReleases(msg.channel);
   sustain.down=down;
  }else if(msg.kind==='pitch-bend'){
   bent=msg.value!==8192;
   onPitchBend(msg.value,msg.channel);
  }
  // Mapped controllers are handled by mountMidiInput; others and aftertouch are ignored.
 }
 function releaseAll(){
  for(const key of [...midiKeys]){
   const note=Number(key.split(':')[1]);
   releaseMidiKey(key,note);
  }
  sustainByChannel.clear();
  // A changed port or channel may never send the wheel's return to centre.
  if(bent){bent=false;onPitchBend(8192,null)}
 }
 function setSourceTag(tag){sourceTag=tag||'midi'}
 return {onMidiMessage,releaseAll,setSourceTag};
}

export function mountMidiInput({
 $,traceInput,keyDown,keyUp,isBlocked=()=>false,pitchPhysicallyHeld=()=>false,
 onPitchBend=()=>{},onDrumHit=()=>{},onControl=()=>{},onProfile=()=>{},onCc=()=>false,onDevice=()=>{},
 // Aftertouch 0..1 after the controller's threshold (Prefs); 0 when it ends or input stops.
 onPressure=()=>{},
 // Launchkey DAW mode: Session pads, and the DAW connection state ({active, padMode, message}).
 onDawPad=()=>{},onDawState=()=>{},
 // MIDI map mode and note mappings see notes before the keyboard and drum pads. True means handled.
 onNote=()=>false,
 // MIDI clock, start, continue, stop and song position: (bytes, timeStamp, port). From the notes
 // port; while clockListening() is true, from every input instead (port: {id, name}).
 onRealtime=null,
 // True while the clock may come from any input (Tempo source: MIDI clock). Only then are other
 // inputs listened to: on older Windows drivers an open input can be unavailable to other apps.
 clockListening=()=>false,
 // The inputs there now, [{id, name}] (the Clock port choice lists them); [] when MIDI is off.
 onPorts=null,
 settings=createMidiSettings(),permissions=globalThis.navigator?.permissions
}={}){
 const enable=$('midiEnable');
 const portSelect=$('midiPort');
 const channelSelect=$('midiChannel');
 const status=$('midiStatus');
 const bendSelect=$('midiPitchBendRange');
 const velocityCurveSelect=$('midiVelocityCurve');
 const aftertouchToggle=$('midiAftertouch');
 const aftertouchThresholdSelect=$('midiAftertouchThreshold');
 const drumSelect=$('midiDrumChannel');
 const dawToggle=$('midiDawMode');
 const lcdToggle=$('midiLcd');
 const pickupToggle=$('midiKnobPickup');
 if(!enable||!portSelect||!channelSelect||!status)return {releaseAll:()=>{},profile:null,settings};
 let access=null,accessSysex=false,activeInput=null,profile=profileForPort(''),wheelMoved=false,daw=null,lcd=null,dawMessage='';
 // Screen text needs sysex permission; asked for only when a controller's screen option is on.
 const wantsSysex=()=>Object.values(settings.state.profiles??{}).some(saved=>saved?.lcd===true);
 const bendRange=()=>settings.profileSettings(profile).pitchBendRange;
 const velocityCurve=()=>settings.profileSettings(profile).velocityCurve;
 let shapedPressure=0;
 const sendPressure=value=>{if(value===shapedPressure)return;shapedPressure=value;onPressure(value)};
 const pressure=createPressureTracker({onPressure:raw=>{
  const s=settings.profileSettings(profile);
  sendPressure(s.aftertouch?shapePressure(raw,s.aftertouchThreshold):0);
 }});
 const controller=createMidiInputController({traceInput,keyDown,keyUp,isBlocked,pitchPhysicallyHeld,
  onPitchBend:value=>onPitchBend(pitchBendSemitones(value,bendRange())),velocityCurve});
 function setStatus(text){status.textContent=text}
 const drumChannel=()=>settings.profileSettings(profile).drumChannel;
 function syncProfileControls(){
  if(bendSelect)bendSelect.value=String(bendRange());
  if(velocityCurveSelect)velocityCurveSelect.value=velocityCurve();
  const s=settings.profileSettings(profile);
  if(aftertouchToggle)aftertouchToggle.checked=s.aftertouch;
  if(aftertouchThresholdSelect)aftertouchThresholdSelect.value=String(Math.round(s.aftertouchThreshold*100));
  if(drumSelect)drumSelect.value=String(drumChannel());
  if(dawToggle){
   dawToggle.disabled=!profile.daw;
   dawToggle.checked=Boolean(profile.daw)&&settings.profileSettings(profile).dawMode;
  }
  if(lcdToggle){
   lcdToggle.disabled=!profile.daw||!settings.profileSettings(profile).dawMode;
   lcdToggle.checked=Boolean(profile.daw)&&settings.profileSettings(profile).lcd;
  }
 }
 function reportDaw(){onDawState({active:Boolean(daw?.active),padMode:daw?.padMode??'unknown',message:dawMessage})}
 // Launchkey DAW mode (launchkey-daw.js): on while MIDI is on, the profile has it and Prefs asks for it.
 function syncDaw(){
  const want=Boolean(enable.checked&&activeInput&&profile.daw&&settings.profileSettings(profile).dawMode);
  if(!want){
   if(daw){leaveDaw()}
   dawMessage=profile.daw&&activeInput&&enable.checked?'DAW mode off.':'';
   reportDaw();
   return;
  }
  if(daw){syncLcd();reportDaw();return}
  const ports=findDawPorts(access,activeInput.name);
  if(!ports){dawMessage='No DAW port found for '+(activeInput.name||'this controller')+'.';reportDaw();return}
  daw=createLaunchkeyDaw({...ports,
   // Buttons report on DAW In in DAW mode: the same control-change path as the MIDI port,
   // with the profile's DAW-only entries (port:'daw') first.
   onControl:event=>onMidiMessage(event,{daw:true}),
   // Drum-layout pads (channel 10) and keys that arrive on DAW In play as usual.
   onDrum:event=>onMidiMessage(event,{daw:true}),
   onPad:(note,velocity,channel)=>onDawPad(note,velocity,channel),
   onPadMode:()=>reportDaw()});
  daw.enter('drum');
  dawMessage='DAW mode on: pad LEDs via '+(ports.output.name||'DAW Out')+'.';
  syncLcd();
  reportDaw();
 }
 // The Launchkey screen (launchkey-lcd.js): with DAW mode, when Prefs asks and sysex is allowed.
 function syncLcd(){
  const want=Boolean(daw?.active&&settings.profileSettings(profile).lcd&&accessSysex);
  if(want&&!lcd){
   const output=findDawPorts(access,activeInput?.name)?.output;
   if(output)lcd=createLaunchkeyLcd({send:bytes=>{try{output.send(bytes)}catch{/* closed or no sysex */}},model:lcdModelByte(output.name)});
  }else if(!want&&lcd){lcd.clear();lcd=null}
 }
 function leaveDaw(){
  if(lcd){lcd.clear();lcd=null}
  daw?.exit();daw=null;
 }
 function channelMatches(channel){
  const filter=Number(channelSelect.value);
  return !filter||filter===channel;
 }
 function onMidiMessage(event,{daw:fromDaw=false}={}){
  if(!enable?.checked)return;
  // System real-time (0xF8 clock … 0xFF) and song position (0xF2) are not notes or controls.
  const status=event.data?.[0];
  if(status>=0xf8||status===0xf2){
   // While every input is listened to for clock (syncClockListeners), the notes port is too.
   if(!fromDaw&&!clockListeners.has(activeInput?.id))onRealtime?.(event.data,event.timeStamp,activeInput?{id:activeInput.id,name:activeInput.name||activeInput.id}:null);
   return;
  }
  const msg=parseMidiMessage(event.data);
  if(!msg)return;
  // MIDI map mode and its mappings see every control change first, on any channel
  // (a mapping keeps the channel it was learned on). True means handled.
  if(msg.kind==='cc'&&onCc(msg,profile))return;
  // curvedVelocity: after Prefs → Velocity curve, for notes mapped to drum pads.
  if((msg.kind==='note-on'||msg.kind==='note-off')&&onNote({...msg,curvedVelocity:applyVelocityCurve(msg.velocity,velocityCurve())},profile))return;
  const drums=drumChannel();
  // Aftertouch: pad pressure arrives on the drum channel (Launchkey), so the drum channel
  // counts too; other channels follow the channel filter. Note-offs end their poly pressure.
  if((msg.kind==='channel-aftertouch'||msg.kind==='poly-aftertouch')&&!(drums&&msg.channel===drums)&&!channelMatches(msg.channel))return;
  if(pressure.onMessage(msg))return;
  // The drum channel plays drum lanes and never the keyboard, whatever the channel filter.
  if(drums&&msg.channel===drums){
   if(msg.kind==='note-on'){
    const lane=drumLaneForNote(msg.note,profile);
    if(lane)onDrumHit(lane,applyVelocityCurve(msg.velocity,velocityCurve()));
   }
   return;
  }
  // Profile-mapped controls (knobs, mod wheel, buttons). A fixed-channel mapping
  // works whatever the channel filter, as the drum pads do.
  if(msg.kind==='cc'&&msg.controller!==64){
   const control=controlForCc(profile,msg.channel,msg.controller,{daw:fromDaw});
   if(control){
    if(!control.channel&&!channelMatches(msg.channel))return;
    if(control.action==='mod-wheel')wheelMoved=msg.value!==0;
    onControl(control,msg.value);
    return;
   }
  }
  if(!channelMatches(msg.channel))return;
  controller.onMidiMessage(event);
 }
 // Clock listeners on every input (step A3c2). addEventListener, never onmidimessage, so the
 // notes port's and the Launchkey DAW port's own handlers stay as they are. Never closes a port.
 const clockListeners=new Map();// id → {input, handler}
 function syncClockListeners(){
  const wanted=Boolean(enable?.checked&&access&&clockListening());
  const inputs=wanted?listInputs(access):[];
  for(const [id,entry] of clockListeners){
   if(inputs.some(input=>input.id===id&&input===entry.input))continue;
   entry.input.removeEventListener?.('midimessage',entry.handler);
   clockListeners.delete(id);
  }
  for(const input of inputs){
   if(clockListeners.has(input.id))continue;
   const port={id:input.id,name:input.name||input.id};
   const handler=event=>{
    if(!enable?.checked)return;
    const status=event.data?.[0];
    if(status>=0xf8||status===0xf2)onRealtime?.(event.data,event.timeStamp,port);
   };
   input.addEventListener?.('midimessage',handler);
   // addEventListener does not open a port as onmidimessage does.
   try{const opened=input.open?.();opened?.catch?.(()=>{})}catch{/* stays closed: no clock from it */}
   clockListeners.set(input.id,{input,handler});
  }
 }
 function releaseAll(){
  controller.releaseAll();
  pressure.reset();
  // A changed port or channel may never send the wheel back to zero.
  if(wheelMoved){wheelMoved=false;onControl({channel:0,cc:1,action:'mod-wheel'},0)}
 }
 function bindInput(input){
  const changed=input!==activeInput;
  if(activeInput)activeInput.onmidimessage=null;
  activeInput=input;
  profile=profileForPort(input?.name||'');
  syncProfileControls();
  onProfile(input?profile:null);
  controller.setSourceTag('midi:'+(input?.name||input?.id||'in'));
  if(activeInput)activeInput.onmidimessage=onMidiMessage;
  // A different controller (or none): leave DAW mode on the old one, then enter on the new one if asked.
  // (Port state changes rebind the same input: keep DAW mode as it is then.)
  if(changed&&daw)leaveDaw();
  syncDaw();
 }
 function fillPorts(selectedId){
  portSelect.replaceChildren();
  const blank=document.createElement('option');
  blank.value='';
  blank.textContent='— Select input —';
  portSelect.append(blank);
  // A known controller's DAW port is not offered while its MIDI port is present: notes never
  // arrive there, and DAW mode opens it itself (launchkey-daw.js).
  const all=access?listInputs(access):[];
  const inputs=all.filter(input=>performanceInputFor(all,input)===input);
  // Clock port lists every input, DAW ports too (they can be chosen as the clock source).
  onPorts?.(enable.checked?all.map(input=>({id:input.id,name:input.name||input.id})):[]);
  for(const input of inputs){
   const option=document.createElement('option');
   option.value=input.id;
   option.textContent=input.name||input.id;
   portSelect.append(option);
  }
  if(selectedId&&inputs.some(input=>input.id===selectedId))portSelect.value=selectedId;
  else{
   // Remembered port, else the controller's performance port (never a DAW or loopback port when another exists).
   const saved=settings.state;
   portSelect.value=pickDefaultInput(all,{rememberedId:saved.portId,rememberedName:saved.portName});
  }
 }
 async function connectPort(id){
  if(!access){bindInput(null);return}
  // Never bind a known controller's DAW port for notes when its MIDI port is there.
  const chosen=id?access.inputs.get(id):null;
  const input=chosen?performanceInputFor(listInputs(access),chosen):null;
  if(input&&input!==chosen)portSelect.value=input.id;
  if(!input||(activeInput&&activeInput!==input))releaseAll();
  const before=activeInput;
  bindInput(input||null);
  // Status footer: a new controller, or the one in use went away (port state changes rebind the same one).
  if(input&&input!==before&&input.name!==before?.name)announceStatus('MIDI: '+(input.name||input.id)+' connected ('+profile.name+' profile)');
  else if(!input&&before&&enable.checked)announceStatus('MIDI: '+(before.name||'controller')+' disconnected');
  if(input){
   settings.set({portId:input.id,portName:input.name||''});
   setStatus('Receiving from '+(input.name||input.id)+' · '+profile.name+' profile.');
  }else setStatus('Select a MIDI input port.');
 }
 function onStateChange(event){
  onDevice(event?.port??null);
  const prev=portSelect.value;
  if(activeInput&&!access.inputs.has(activeInput.id))releaseAll();
  fillPorts(prev);
  syncClockListeners();
  void connectPort(portSelect.value);
 }
 async function requestAccess(){
  if(!navigator.requestMIDIAccess){
   setStatus('This browser has no Web MIDI. Use desktop Chrome or Edge.');
   enable.checked=false;
   return;
  }
  try{
   const sysex=wantsSysex();
   access=await navigator.requestMIDIAccess({sysex});
   accessSysex=sysex;
   access.onstatechange=onStateChange;
   fillPorts(portSelect.value);
   await connectPort(portSelect.value);
   syncClockListeners();
  }catch{
   enable.checked=false;
   settings.set({enabled:false});
   setStatus('MIDI access was denied in the browser.');
  }
 }
 enable.addEventListener('change',()=>{
  settings.set({enabled:enable.checked});
  if(enable.checked)void requestAccess();
  else{
   releaseAll();
   bindInput(null);
   syncClockListeners();
   onPorts?.([]);
   setStatus('MIDI input off.');
   announceStatus('MIDI input off');
  }
 });
 portSelect.addEventListener('change',()=>{
  releaseAll();
  void connectPort(portSelect.value);
 });
 channelSelect.addEventListener('change',()=>{
  settings.set({channel:Number(channelSelect.value)||0});
  releaseAll();
 });
 drumSelect?.addEventListener('change',()=>{
  const channel=Number(drumSelect.value);
  if(!Number.isInteger(channel)||channel<0||channel>16){syncProfileControls();return}
  releaseAll();
  settings.setProfileSettings(profile,{drumChannel:channel});
 });
 dawToggle?.addEventListener('change',()=>{
  if(!profile.daw){syncProfileControls();return}
  settings.setProfileSettings(profile,{dawMode:dawToggle.checked});
  syncProfileControls();
  syncDaw();
 });
 lcdToggle?.addEventListener('change',async()=>{
  if(!profile.daw){syncProfileControls();return}
  settings.setProfileSettings(profile,{lcd:lcdToggle.checked});
  if(lcdToggle.checked&&!accessSysex&&enable.checked){
   // Ask again, with sysex: Chrome shows its own prompt. Ports are rebound from the new access.
   try{
    const next=await navigator.requestMIDIAccess({sysex:true});
    access.onstatechange=null;
    access=next;accessSysex=true;
    access.onstatechange=onStateChange;
    const prev=portSelect.value;
    if(activeInput)activeInput.onmidimessage=null;
    activeInput=null;
    if(daw)leaveDaw();
    for(const entry of clockListeners.values())entry.input.removeEventListener?.('midimessage',entry.handler);
    clockListeners.clear();
    fillPorts(prev);
    await connectPort(portSelect.value);
    syncClockListeners();
   }catch{
    settings.setProfileSettings(profile,{lcd:false});
    syncProfileControls();
    dawMessage='Parameter readout needs SysEx permission, which was not given.';
    reportDaw();
    return;
   }
  }
  syncLcd();
  reportDaw();
 });
 // Leave DAW mode when the page goes away, so the Launchkey is not left lit and in DAW mode.
 globalThis.addEventListener?.('pagehide',()=>{if(daw)leaveDaw()});
 // Knob pickup applies to every controller (knobs and mapped faders).
 if(pickupToggle){
  pickupToggle.checked=settings.state.knobPickup;
  pickupToggle.addEventListener('change',()=>settings.set({knobPickup:pickupToggle.checked}));
 }
 aftertouchToggle?.addEventListener('change',()=>{
  settings.setProfileSettings(profile,{aftertouch:aftertouchToggle.checked});
  if(!aftertouchToggle.checked)sendPressure(0);
 });
 aftertouchThresholdSelect?.addEventListener('change',()=>{
  settings.setProfileSettings(profile,{aftertouchThreshold:Number(aftertouchThresholdSelect.value)/100});
 });
 velocityCurveSelect?.addEventListener('change',()=>{
  const curve=velocityCurveSelect.value;
  if(!VELOCITY_CURVES.includes(curve)){syncProfileControls();return}
  settings.setProfileSettings(profile,{velocityCurve:normalizeVelocityCurve(curve)});
 });
 bendSelect?.addEventListener('change',()=>{
  const range=Number(bendSelect.value);
  if(!PITCH_BEND_RANGES.includes(range)){syncProfileControls();return}
  settings.setProfileSettings(profile,{pitchBendRange:range});
 });
 channelSelect.value=String(settings.state.channel);
 syncProfileControls();
 if(!navigator.requestMIDIAccess)setStatus('This browser has no Web MIDI. Use desktop Chrome or Edge.');
 else{
  setStatus('Turn on MIDI input, then allow access when the browser asks.');
  // Turn input back on after a reload only if the browser already allows MIDI,
  // so the page never prompts without a click.
  if(settings.state.enabled&&permissions?.query){
   permissions.query({name:'midi',sysex:wantsSysex()}).then(result=>{
    if(result?.state!=='granted'||enable.checked)return;
    enable.checked=true;
    void requestAccess();
   }).catch(()=>{});
  }
 }
 return {
  releaseAll,
  /** The active input's controller profile, or null when MIDI is off or no port is chosen. */
  get profile(){return enable.checked&&activeInput?profile:null},
  /** The Launchkey DAW connection (launchkey-daw.js) while it is on, else null. */
  get daw(){return daw?.active?daw:null},
  /** The Launchkey screen while it shows knob values (launchkey-lcd.js), else null. */
  get lcd(){return daw?.active?lcd:null},
  /** Call when clockListening() may have changed: adds or removes the clock listeners. */
  syncClockListeners,
  settings
 };
}
