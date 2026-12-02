import {SWEEP_FLANGER_BASE,SWEEP_PHASER_CENTER,compressorAudioParams,delayAudioParams,distortionAudioParams,distortionCurve,insertBusActive,phaserAudioParams,sweepScreamCurve,validateMasterFx} from './master-fx.js?v=0.40.1+20261202T164527506Z';

function stereoGain(context){
 const gain=context.createGain();
 gain.channelCount=2;
 gain.channelCountMode='explicit';
 gain.channelInterpretation='speakers';
 return gain;
}

function stereoProcessor(node){
 node.channelCount=2;
 node.channelCountMode='explicit';
 return node;
}

function monoNode(node){
 node.channelCount=1;
 node.channelCountMode='explicit';
 return node;
}

function monoGain(context){
 return monoNode(context.createGain());
}

function linkOutput(output,destination){
 let live=false;
 return function set(next){
  if(next===live)return;
  live=next;
  if(next)output.connect(destination);
  else output.disconnect(destination);
 };
}

/**
 * Distortion, then the phaser, then the delay. The chain stays out of the
 * graph until `chainOut` is connected, so a bypassed split bus does not run it.
 */
function createInsert(context){
 const now0=context.currentTime||0;
 const distDry=stereoGain(context);
 const distWet=stereoGain(context);
 const drive=stereoGain(context);
 const level=stereoGain(context);
 const sum=stereoGain(context);
 const shaper=stereoProcessor(context.createWaveShaper());
 shaper.curve=distortionCurve(12);
 shaper.oversample='2x';
 const pre=stereoProcessor(context.createBiquadFilter());
 pre.type='highshelf';
 pre.frequency.setValueAtTime(1400,now0);
 pre.Q.setValueAtTime(1,now0);
 const scoop=stereoProcessor(context.createBiquadFilter());
 scoop.type='peaking';
 scoop.frequency.setValueAtTime(700,now0);
 scoop.Q.setValueAtTime(0.8,now0);
 const presence=stereoProcessor(context.createBiquadFilter());
 presence.type='highshelf';
 presence.frequency.setValueAtTime(3200,now0);
 presence.Q.setValueAtTime(1,now0);
 const tone=stereoProcessor(context.createBiquadFilter());
 tone.type='lowpass';
 tone.Q.setValueAtTime(0.707,now0);
 const modDry=stereoGain(context);
 const modWet=stereoGain(context);
 const post=stereoGain(context);
 const delayDry=stereoGain(context);
 const delayWet=stereoGain(context);
 const delaySend=stereoGain(context);
 const feedback=stereoGain(context);
 const echo=stereoProcessor(context.createDelay(4));
 const delayTone=stereoProcessor(context.createBiquadFilter());
 delayTone.type='lowpass';
 delayTone.frequency.setValueAtTime(4000,now0);
 delayTone.Q.setValueAtTime(0.7,now0);
 const splitter=context.createChannelSplitter(2);
 const merger=context.createChannelMerger(2);
 const lfo=context.createOscillator();
 lfo.type='sine';
 const rightSign=monoGain(context);
 const phaseDepthL=monoGain(context);
 const phaseDepthR=monoGain(context);
 const flangeDepthL=monoGain(context);
 const flangeDepthR=monoGain(context);
 lfo.connect(phaseDepthL);
 lfo.connect(flangeDepthL);
 lfo.connect(rightSign);
 rightSign.connect(phaseDepthR);
 rightSign.connect(flangeDepthR);
 lfo.start(now0);
 function scream(){
  const clip=monoNode(context.createWaveShaper());
  clip.curve=sweepScreamCurve();
  clip.oversample='none';
  return clip;
 }
 // Positive feedback holds a DC latch after the input stops. Metal distortion
 // feeds that latch a positive offset, and the master then sits above full scale.
 function dcBlock(){
  const filter=monoNode(context.createBiquadFilter());
  filter.type='highpass';
  filter.frequency.setValueAtTime(20,now0);
  filter.Q.setValueAtTime(0.707,now0);
  return filter;
 }
 function allpass(){
  const filter=monoNode(context.createBiquadFilter());
  filter.type='allpass';
  filter.Q.setValueAtTime(0.5,now0);
  filter.frequency.setValueAtTime(SWEEP_PHASER_CENTER,now0);
  return filter;
 }
 function sweepChannel(outputIndex,phaseDepth,flangeDepth){
  const phaserSend=monoGain(context);
  const phaserSum=monoGain(context);
  const phaserFb=monoGain(context);
  const phaserFollow=monoGain(context);
  phaserFollow.gain.setValueAtTime(0,now0);
  const phaserClip=scream();
  const phaserDc=dcBlock();
  const stages=[];
  let stage=phaserSum;
  for(let i=0;i<4;i++){
   const filter=allpass();
   phaseDepth.connect(filter.frequency);
   stage.connect(filter);
   stage=filter;
   stages.push(filter);
  }
  stage.connect(merger,0,outputIndex);
  stage.connect(phaserFb);
  phaserFb.connect(phaserFollow);
  phaserFollow.connect(phaserClip);
  phaserClip.connect(phaserDc);
  phaserDc.connect(phaserSum);
  const flangerSend=monoGain(context);
  const flangerSum=monoGain(context);
  const flangerFb=monoGain(context);
  const flangerFollow=monoGain(context);
  flangerFollow.gain.setValueAtTime(0,now0);
  const flangerClip=scream();
  const flangerDc=dcBlock();
  const delay=monoNode(context.createDelay(0.02));
  delay.delayTime.setValueAtTime(SWEEP_FLANGER_BASE,now0);
  flangeDepth.connect(delay.delayTime);
  flangerSum.connect(delay);
  delay.connect(merger,0,outputIndex);
  delay.connect(flangerFb);
  flangerFb.connect(flangerFollow);
  flangerFollow.connect(flangerClip);
  flangerClip.connect(flangerDc);
  flangerDc.connect(flangerSum);
  splitter.connect(phaserSend,outputIndex);
  splitter.connect(flangerSend,outputIndex);
  phaserSend.connect(phaserSum);
  flangerSend.connect(flangerSum);
  return {phaserSend,phaserFb,phaserFollow,phaserDc,stages,flangerSend,flangerFb,flangerFollow,flangerDc,delay};
 }
 const left=sweepChannel(0,phaseDepthL,flangeDepthL);
 const right=sweepChannel(1,phaseDepthR,flangeDepthR);
 // Last stop for offset from the clipper. 20 Hz leaves kicks alone and lets a latch drain.
 const chainOut=stereoProcessor(context.createBiquadFilter());
 chainOut.type='highpass';
 chainOut.frequency.setValueAtTime(20,now0);
 chainOut.Q.setValueAtTime(0.707,now0);
 drive.connect(pre);
 pre.connect(shaper);
 shaper.connect(scoop);
 scoop.connect(presence);
 presence.connect(tone);
 tone.connect(level);
 level.connect(distWet);
 distDry.connect(sum);
 distWet.connect(sum);
 sum.connect(modDry);
 sum.connect(splitter);
 // The scream follows the dry sound. When the notes stop, this envelope closes
 // the loop so the feedback cannot keep singing on its own.
 const envTap=monoGain(context);
 const envRect=monoNode(context.createWaveShaper());
 const envShape=new Float32Array(257);
 for(let i=0;i<envShape.length;i++){
  const x=(i/(envShape.length-1))*2-1;
  envShape[i]=Math.abs(x);
 }
 envRect.curve=envShape;
 envRect.oversample='none';
 const envDrive=monoGain(context);
 envDrive.gain.setValueAtTime(8,now0);
 const envOpen=monoNode(context.createWaveShaper());
 envOpen.curve=envShape;
 envOpen.oversample='none';
 const envSmooth=monoNode(context.createBiquadFilter());
 envSmooth.type='lowpass';
 envSmooth.frequency.setValueAtTime(4,now0);
 envSmooth.Q.setValueAtTime(0.5,now0);
 sum.connect(envTap);
 envTap.connect(envRect);
 envRect.connect(envDrive);
 envDrive.connect(envOpen);
 envOpen.connect(envSmooth);
 envSmooth.connect(left.phaserFollow.gain);
 envSmooth.connect(right.phaserFollow.gain);
 envSmooth.connect(left.flangerFollow.gain);
 envSmooth.connect(right.flangerFollow.gain);
 modDry.connect(post);
 merger.connect(modWet);
 modWet.connect(post);
 post.connect(delayDry);
 post.connect(delaySend);
 delaySend.connect(echo);
 echo.connect(delayWet);
 echo.connect(delayTone);
 delayTone.connect(feedback);
 feedback.connect(echo);
 delayDry.connect(chainOut);
 delayWet.connect(chainOut);
 function apply(block,bpm){
  const shaped=distortionAudioParams(block.distortion);
  const swept=phaserAudioParams(block.phaser);
  const echoed=delayAudioParams(block.delay,bpm);
  const now=context.currentTime||0;
  distDry.gain.setValueAtTime(shaped.dry,now);
  distWet.gain.setValueAtTime(shaped.wet,now);
  drive.gain.setValueAtTime(shaped.drive,now);
  pre.gain.setValueAtTime(shaped.edge,now);
  scoop.gain.setValueAtTime(shaped.scoop,now);
  presence.gain.setValueAtTime(shaped.presence,now);
  shaper.curve=distortionCurve(block.distortion.drive,8193,block.distortion.voice);
  level.gain.setValueAtTime(shaped.level,now);
  tone.frequency.setValueAtTime(shaped.tone,now);
  modDry.gain.setValueAtTime(swept.dry,now);
  modWet.gain.setValueAtTime(swept.wet,now);
  left.phaserSend.gain.setValueAtTime(swept.phaser,now);
  right.phaserSend.gain.setValueAtTime(swept.phaser,now);
  left.flangerSend.gain.setValueAtTime(swept.flanger,now);
  right.flangerSend.gain.setValueAtTime(swept.flanger,now);
  left.phaserFb.gain.setValueAtTime(swept.phaser?swept.feedback:0,now);
  right.phaserFb.gain.setValueAtTime(swept.phaser?swept.feedback:0,now);
  left.flangerFb.gain.setValueAtTime(swept.flanger?swept.feedback:0,now);
  right.flangerFb.gain.setValueAtTime(swept.flanger?swept.feedback:0,now);
  lfo.frequency.setValueAtTime(swept.rate,now);
  phaseDepthL.gain.setValueAtTime(swept.phaseDepth,now);
  phaseDepthR.gain.setValueAtTime(swept.phaseDepth,now);
  flangeDepthL.gain.setValueAtTime(swept.flangeDepth,now);
  flangeDepthR.gain.setValueAtTime(swept.flangeDepth,now);
  rightSign.gain.setValueAtTime(swept.rightSign,now);
  delayDry.gain.setValueAtTime(echoed.dry,now);
  delayWet.gain.setValueAtTime(echoed.wet,now);
  delaySend.gain.setValueAtTime(echoed.send,now);
  feedback.gain.setValueAtTime(echoed.feedback,now);
  echo.delayTime.setValueAtTime(echoed.time,now);
 }
 return {
  apply,distDry,distWet,drive,level,sum,shaper,pre,scoop,presence,tone,
  modDry,modWet,post,lfo,rightSign,phaseDepthL,flangeDepthL,
  phaserSendL:left.phaserSend,phaserFbL:left.phaserFb,phaserFollowL:left.phaserFollow,phaserDcL:left.phaserDc,phaserStagesL:left.stages,
  flangerSendL:left.flangerSend,flangerFbL:left.flangerFb,flangerDcL:left.flangerDc,flangerL:left.delay,
  delayDry,delayWet,delaySend,feedback,echo,chainOut
 };
}

/**
 * Both: the mixed SID output runs through one insert chain, then the compressor.
 * Split: keys (SID 1–3) and drums (SID 4–6) each have that chain, then one compressor.
 * The caller connects `output` to the speakers and the stem inputs when they exist.
 */
export function createMasterFxBus(context,source){
 const both=createInsert(context);
 const keys=createInsert(context);
 const drums=createInsert(context);
 const keysInput=stereoGain(context);
 const drumsInput=stereoGain(context);
 const keysWire=stereoGain(context);
 const drumsWire=stereoGain(context);
 const compIn=stereoGain(context);
 const dry=stereoGain(context);
 const wet=stereoGain(context);
 const makeup=stereoGain(context);
 const output=stereoGain(context);
 const compressor=stereoProcessor(context.createDynamicsCompressor());
 const joinBoth=linkOutput(both.chainOut,compIn);
 const joinKeys=linkOutput(keys.chainOut,compIn);
 const joinDrums=linkOutput(drums.chainOut,compIn);
 source.connect(both.distDry);
 source.connect(both.drive);
 keysInput.connect(keys.distDry);
 keysInput.connect(keys.drive);
 keysInput.connect(keysWire);
 drumsInput.connect(drums.distDry);
 drumsInput.connect(drums.drive);
 drumsInput.connect(drumsWire);
 keysWire.connect(compIn);
 drumsWire.connect(compIn);
 compIn.connect(dry);
 compIn.connect(compressor);
 compressor.connect(makeup);
 makeup.connect(wet);
 dry.connect(output);
 wet.connect(output);
 let stemsAvailable=false;
 let lastSettings=null;
 let lastBpm;
 function apply(settings,bpm){
  lastSettings=settings;
  lastBpm=bpm;
  const fx=validateMasterFx(settings);
  const params=compressorAudioParams(fx.compressor);
  const now=context.currentTime||0;
  const split=fx.bus==='split'&&stemsAvailable;
  const keysBlock=fx.keys||{distortion:fx.distortion,delay:fx.delay,phaser:fx.phaser};
  const drumsBlock=fx.drums||{distortion:fx.distortion,delay:fx.delay,phaser:fx.phaser};
  both.apply(fx,bpm);
  keys.apply(keysBlock,bpm);
  drums.apply(drumsBlock,bpm);
  joinBoth(!split);
  const keysLive=split&&insertBusActive(keysBlock);
  const drumsLive=split&&insertBusActive(drumsBlock);
  joinKeys(keysLive);
  joinDrums(drumsLive);
  keysWire.gain.setValueAtTime(split&&!keysLive?1:0,now);
  drumsWire.gain.setValueAtTime(split&&!drumsLive?1:0,now);
  dry.gain.setValueAtTime(params.dry,now);
  wet.gain.setValueAtTime(params.wet,now);
  compressor.threshold.setValueAtTime(params.threshold,now);
  compressor.ratio.setValueAtTime(params.ratio,now);
  compressor.knee.setValueAtTime(params.knee,now);
  compressor.attack.setValueAtTime(params.attack,now);
  compressor.release.setValueAtTime(params.release,now);
  makeup.gain.setValueAtTime(params.makeup,now);
 }
 function setStemsAvailable(available){
  const next=available===true;
  if(next===stemsAvailable)return;
  stemsAvailable=next;
  apply(lastSettings,lastBpm);
 }
 apply(null);
 return {
  output,apply,setStemsAvailable,keysInput,drumsInput,keysWire,drumsWire,keys,drums,
  compIn,dry,wet,makeup,compressor,chainOut:both.chainOut,
  distDry:both.distDry,distWet:both.distWet,drive:both.drive,level:both.level,sum:both.sum,
  shaper:both.shaper,pre:both.pre,scoop:both.scoop,presence:both.presence,tone:both.tone,
  modDry:both.modDry,modWet:both.modWet,post:both.post,lfo:both.lfo,rightSign:both.rightSign,
  phaseDepthL:both.phaseDepthL,flangeDepthL:both.flangeDepthL,
  phaserSendL:both.phaserSendL,phaserFbL:both.phaserFbL,phaserFollowL:both.phaserFollowL,phaserDcL:both.phaserDcL,phaserStagesL:both.phaserStagesL,
  flangerSendL:both.flangerSendL,flangerFbL:both.flangerFbL,flangerDcL:both.flangerDcL,flangerL:both.flangerL,
  delayDry:both.delayDry,delayWet:both.delayWet,delaySend:both.delaySend,feedback:both.feedback,echo:both.echo
 };
}
