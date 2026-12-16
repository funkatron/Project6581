// Output layout (Prefs → Audio engine → Outputs): the stereo mix, or the synth on
// channels 1–2 and the drums on 3–4 of a multichannel interface.
// Plan: agents/separate-outputs-plan.md. The stereo graph is the one the engine
// builds; this module only rewires the part after the safety limiter, and adds
// a second FX bus for the drums while the split is on.

export const OUTPUT_LAYOUTS=['stereo','split'];
export const SPLIT_CHANNELS=4;

export function normalizeOutputLayout(value){
 return value==='split'?'split':'stereo';
}

/**
 * Why the split can't be used right now, or null when it can.
 * 'engine': no FX bus or limiter; 'stems': the SID engine has no separate keys and drums
 * signals; 'channels': the output device has fewer than four channels; 'diagnostic': the
 * limiter-bypass comparison is running.
 */
export function splitUnavailableReason({hasBus=true,stems=false,maxChannels=2,diagnosticBypass=false}={}){
 if(!hasBus)return 'engine';
 if(diagnosticBypass)return 'diagnostic';
 if(!stems)return 'stems';
 if(!(Number(maxChannels)>=SPLIT_CHANNELS))return 'channels';
 return null;
}

/**
 * @param {object} deps
 * @param {BaseAudioContext} deps.context
 * @param {AudioNode} deps.node SID worklet node (output 2 is the drums stem)
 * @param {object} deps.bus the engine's FX bus (carries the synth while split)
 * @param {AudioNode} deps.safety the engine's safety limiter, connected to the destination
 * @param {(context:BaseAudioContext,node:AudioNode)=>object} deps.createBus
 * @param {(output:AudioNode)=>AudioNode} deps.guard output guard for a bus output
 * @param {()=>AudioNode} deps.createLimiter a safety limiter like the engine's
 * @param {AudioNode} [deps.recordRaw] what M4A recordings capture; the drums bus output joins it while split
 * @param {AudioNode} [deps.recordGuarded] what WAV recordings capture; the guarded drums output joins it while split
 * @param {()=>boolean} [deps.diagnosticBypass]
 */
export function createOutputLayout({context,node,bus,safety,createBus,guard,createLimiter,recordRaw=null,recordGuarded=null,diagnosticBypass=()=>false}){
 const destination=context.destination;
 const stereoSettings={channelCount:destination.channelCount,channelCountMode:destination.channelCountMode,
  channelInterpretation:destination.channelInterpretation};
 let wanted='stereo',active='stereo',stems=false,closed=false;
 let drums=null,lastFx=null,lastBpm,dcBlock,meter=null;
 // FX meters: the meter node has one input per synth-chain tap, then one per drums-chain
 // tap. The drums taps are connected while split, so each side is metered on its own.
 const tapMeter=on=>{
  if(!meter||!drums)return;
  const taps=drums.bus.meterTaps??[];
  taps.forEach((tap,index)=>{try{on?tap.connect(meter,0,taps.length+index):tap.disconnect(meter,0,taps.length+index)}catch{}});
 };
 const reason=()=>splitUnavailableReason({hasBus:Boolean(bus&&safety&&safety!==destination),stems,
  maxChannels:destination.maxChannelCount,diagnosticBypass:diagnosticBypass()});
 const setDestination=settings=>{
  // An OfflineAudioContext's destination is fixed; a live one accepts up to maxChannelCount.
  for(const key of ['channelCount','channelCountMode','channelInterpretation']){
   try{if(destination[key]!==settings[key])destination[key]=settings[key]}catch{}
  }
 };
 function buildDrums(){
  const drumBus=createBus(context,node);
  // This bus is fed by the drums stem alone; the mix would only run through silent gates.
  for(const gate of [drumBus.mixChain,drumBus.mixDry]){try{node.disconnect(gate)}catch{}}
  drumBus.setStemsAvailable(true);
  drumBus.setOnly('drums');
  const guarded=guard(drumBus.output);
  const limiter=createLimiter();
  guarded.connect(limiter);
  const merger=context.createChannelMerger(SPLIT_CHANNELS);
  const synthSplit=context.createChannelSplitter(2),drumSplit=context.createChannelSplitter(2);
  synthSplit.connect(merger,0,0);synthSplit.connect(merger,1,1);
  limiter.connect(drumSplit);
  drumSplit.connect(merger,0,2);drumSplit.connect(merger,1,3);
  return {bus:drumBus,guarded,limiter,merger,synthSplit,drumSplit};
 }
 function enterSplit(){
  drums??=buildDrums();
  if(dcBlock!==undefined)drums.bus.setDcBlock?.(dcBlock);
  drums.bus.apply(lastFx,lastBpm);
  node.connect(drums.bus.drumsInput,2);
  if(recordRaw)drums.bus.output.connect(recordRaw);
  if(recordGuarded)drums.guarded.connect(recordGuarded);
  bus.setOnly('keys');
  safety.disconnect(destination);
  safety.connect(drums.synthSplit);
  setDestination({channelCount:SPLIT_CHANNELS,channelCountMode:'explicit',channelInterpretation:'discrete'});
  drums.merger.connect(destination);
  tapMeter(true);
  active='split';
 }
 function leaveSplit(){
  tapMeter(false);
  try{drums.merger.disconnect(destination)}catch{}
  try{safety.disconnect(drums.synthSplit)}catch{}
  try{node.disconnect(drums.bus.drumsInput,2)}catch{}
  try{if(recordRaw)drums.bus.output.disconnect(recordRaw)}catch{}
  try{if(recordGuarded)drums.guarded.disconnect(recordGuarded)}catch{}
  setDestination(stereoSettings);
  bus.setOnly(null);
  safety.connect(destination);
  active='stereo';
 }
 function refresh(){
  if(closed)return state();
  const next=wanted==='split'&&reason()===null?'split':'stereo';
  if(next!==active){next==='split'?enterSplit():leaveSplit()}
  return state();
 }
 function state(){
  return {wanted,active,reason:reason(),maxChannels:Number(destination.maxChannelCount)||0};
 }
 return {
  /** Asks for a layout; plays the stereo mix while the split is unavailable. Returns the state. */
  set(layout){wanted=normalizeOutputLayout(layout);return refresh()},
  /** Re-checks after the device, the stems or the diagnostic bypass changed. */
  refresh,
  state,
  setStems(available){stems=available===true;return refresh()},
  applyFx(settings,bpm){lastFx=settings;lastBpm=bpm;drums?.bus.apply(settings,bpm)},
  setDcBlock(enabled){dcBlock=enabled;drums?.bus.setDcBlock?.(enabled)},
  /** The FX meter node: inputs 0…n-1 are the synth taps, n…2n-1 the drums taps (while split). */
  setMeter(node){
   if(active==='split')tapMeter(false);
   meter=node;
   if(active==='split')tapMeter(true);
  },
  /** Gain reduction of the drums chain while split, else null. */
  drumsReduction:()=>active==='split'?drums?.bus.reduction?.()??null:null,
  /** The drums chain while it exists (tests, meters). */
  drums:()=>drums,
  dispose(){
   if(closed)return;
   if(active==='split')leaveSplit();
   closed=true;
   try{drums?.bus.output.disconnect()}catch{}
   try{drums?.limiter.disconnect()}catch{}
   try{drums?.merger.disconnect()}catch{}
   drums=null;
  }
 };
}
