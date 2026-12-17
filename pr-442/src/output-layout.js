// Output layout (Prefs → Audio engine → Outputs): the stereo mix, or the synth on
// channels 1–2 and the drums on 3–4 of a multichannel interface.
// Plan: agents/separate-outputs-plan.md. The engine builds the stereo graph: the Synth and
// Drums chains meet in the master stage, then the output guard and the output stage. While
// split, this module takes the Drums chain out of the master stage (which becomes a plain
// wire) and gives it its own guard and output stage.

export const OUTPUT_LAYOUTS=['stereo','split'];
export const SPLIT_CHANNELS=4;

export function normalizeOutputLayout(value){
 return value==='split'?'split':'stereo';
}

/**
 * Why the split can't be used right now, or null when it can.
 * 'engine': no FX bus or output stage; 'stems': the SID engine has no separate keys and drums
 * signals; 'channels': the output device has fewer than four channels.
 */
export function splitUnavailableReason({hasBus=true,stems=false,maxChannels=2,}={}){
 if(!hasBus)return 'engine';
 if(!stems)return 'stems';
 if(!(Number(maxChannels)>=SPLIT_CHANNELS))return 'channels';
 return null;
}

/**
 * @param {object} deps
 * @param {BaseAudioContext} deps.context
 * @param {object} deps.drumsBus the Drums chain (its output feeds the master stage in stereo)
 * @param {object} deps.master the master stage ({input, setSkipped})
 * @param {AudioNode} deps.outputStage the engine's last output node, connected to the destination
 * @param {(output:AudioNode)=>AudioNode} deps.guard output guard for a chain output
 * @param {()=>AudioNode} deps.createOutputStage an output node like the engine's, for the drums
 * @param {AudioNode} [deps.recordRaw] what M4A recordings capture; the Drums chain output joins it while split
 * @param {AudioNode} [deps.recordGuarded] what WAV recordings capture; the guarded drums output joins it while split
 */
export function createOutputLayout({context,drumsBus,master,outputStage,guard,createOutputStage,recordRaw=null,recordGuarded=null}){
 const destination=context.destination;
 const stereoSettings={channelCount:destination.channelCount,channelCountMode:destination.channelCountMode,
  channelInterpretation:destination.channelInterpretation};
 let wanted='stereo',active='stereo',stems=false,closed=false;
 let drums=null;
 const reason=()=>splitUnavailableReason({hasBus:Boolean(drumsBus&&master&&outputStage&&outputStage!==destination),stems,
  maxChannels:destination.maxChannelCount});
 const setDestination=settings=>{
  // An OfflineAudioContext's destination is fixed; a live one accepts up to maxChannelCount.
  for(const key of ['channelCount','channelCountMode','channelInterpretation']){
   try{if(destination[key]!==settings[key])destination[key]=settings[key]}catch{}
  }
 };
 function buildDrums(){
  const guardIn=context.createGain();
  const guarded=guard(guardIn);
  const stage=createOutputStage();
  guarded.connect(stage);
  const merger=context.createChannelMerger(SPLIT_CHANNELS);
  const synthSplit=context.createChannelSplitter(2),drumSplit=context.createChannelSplitter(2);
  synthSplit.connect(merger,0,0);synthSplit.connect(merger,1,1);
  stage.connect(drumSplit);
  drumSplit.connect(merger,0,2);drumSplit.connect(merger,1,3);
  return {guardIn,guarded,stage,merger,synthSplit,drumSplit};
 }
 function enterSplit(){
  drums??=buildDrums();
  try{drumsBus.output.disconnect(master.input)}catch{}
  master.setSkipped(true);
  drumsBus.output.connect(drums.guardIn);
  if(recordRaw)drumsBus.output.connect(recordRaw);
  if(recordGuarded)drums.guarded.connect(recordGuarded);
  outputStage.disconnect(destination);
  outputStage.connect(drums.synthSplit);
  setDestination({channelCount:SPLIT_CHANNELS,channelCountMode:'explicit',channelInterpretation:'discrete'});
  drums.merger.connect(destination);
  active='split';
 }
 function leaveSplit(){
  try{drums.merger.disconnect(destination)}catch{}
  try{outputStage.disconnect(drums.synthSplit)}catch{}
  try{drumsBus.output.disconnect(drums.guardIn)}catch{}
  try{if(recordRaw)drumsBus.output.disconnect(recordRaw)}catch{}
  try{if(recordGuarded)drums.guarded.disconnect(recordGuarded)}catch{}
  setDestination(stereoSettings);
  drumsBus.output.connect(master.input);
  master.setSkipped(false);
  outputStage.connect(destination);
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
  /** Re-checks after the device or the stems changed. */
  refresh,
  state,
  setStems(available){stems=available===true;return refresh()},
  /** The drums side's guard and output stage while they exist (tests). */
  drums:()=>drums,
  dispose(){
   if(closed)return;
   if(active==='split')leaveSplit();
   closed=true;
   try{drums?.stage.disconnect()}catch{}
   try{drums?.merger.disconnect()}catch{}
   drums=null;
  }
 };
}
