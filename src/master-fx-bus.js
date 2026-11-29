import {compressorAudioParams,delayAudioParams,distortionAudioParams,distortionCurve,validateMasterFx} from './master-fx.js?v=__BUILD_ID__';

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

/**
 * SID node -> distortion dry/wet -> compressor dry/wet -> delay -> one output.
 * Distortion is first, so the compressor levels the driven mix, then the delay echoes it.
 * The caller connects `output` to the speakers.
 */
export function createMasterFxBus(context,source){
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
 pre.frequency.setValueAtTime(1400,context.currentTime||0);
 pre.Q.setValueAtTime(1,context.currentTime||0);
 const scoop=stereoProcessor(context.createBiquadFilter());
 scoop.type='peaking';
 scoop.frequency.setValueAtTime(700,context.currentTime||0);
 scoop.Q.setValueAtTime(0.8,context.currentTime||0);
 const presence=stereoProcessor(context.createBiquadFilter());
 presence.type='highshelf';
 presence.frequency.setValueAtTime(3200,context.currentTime||0);
 presence.Q.setValueAtTime(1,context.currentTime||0);
 const tone=stereoProcessor(context.createBiquadFilter());
 tone.type='lowpass';
 tone.Q.setValueAtTime(0.707,context.currentTime||0);
 const dry=stereoGain(context);
 const wet=stereoGain(context);
 const makeup=stereoGain(context);
 const post=stereoGain(context);
 const delayDry=stereoGain(context);
 const delayWet=stereoGain(context);
 const delaySend=stereoGain(context);
 const feedback=stereoGain(context);
 const output=stereoGain(context);
 const compressor=stereoProcessor(context.createDynamicsCompressor());
 const echo=stereoProcessor(context.createDelay(4));
 const delayTone=stereoProcessor(context.createBiquadFilter());
 delayTone.type='lowpass';
 delayTone.frequency.setValueAtTime(4000,context.currentTime||0);
 delayTone.Q.setValueAtTime(0.7,context.currentTime||0);
 source.connect(distDry);
 source.connect(drive);
 drive.connect(pre);
 pre.connect(shaper);
 shaper.connect(scoop);
 scoop.connect(presence);
 presence.connect(tone);
 tone.connect(level);
 level.connect(distWet);
 distDry.connect(sum);
 distWet.connect(sum);
 sum.connect(dry);
 sum.connect(compressor);
 compressor.connect(makeup);
 makeup.connect(wet);
 dry.connect(post);
 wet.connect(post);
 post.connect(delayDry);
 post.connect(delaySend);
 delaySend.connect(echo);
 echo.connect(delayWet);
 echo.connect(delayTone);
 delayTone.connect(feedback);
 feedback.connect(echo);
 delayDry.connect(output);
 delayWet.connect(output);
 function apply(settings,bpm){
  const fx=validateMasterFx(settings);
  const shaped=distortionAudioParams(fx.distortion);
  const params=compressorAudioParams(fx.compressor);
  const echoed=delayAudioParams(fx.delay,bpm);
  const now=context.currentTime||0;
  distDry.gain.setValueAtTime(shaped.dry,now);
  distWet.gain.setValueAtTime(shaped.wet,now);
  drive.gain.setValueAtTime(shaped.drive,now);
  pre.gain.setValueAtTime(shaped.edge,now);
  scoop.gain.setValueAtTime(shaped.scoop,now);
  presence.gain.setValueAtTime(shaped.presence,now);
  shaper.curve=distortionCurve(fx.distortion.drive,8193,fx.distortion.voice);
  level.gain.setValueAtTime(shaped.level,now);
  tone.frequency.setValueAtTime(shaped.tone,now);
  dry.gain.setValueAtTime(params.dry,now);
  wet.gain.setValueAtTime(params.wet,now);
  compressor.threshold.setValueAtTime(params.threshold,now);
  compressor.ratio.setValueAtTime(params.ratio,now);
  compressor.knee.setValueAtTime(params.knee,now);
  compressor.attack.setValueAtTime(params.attack,now);
  compressor.release.setValueAtTime(params.release,now);
  makeup.gain.setValueAtTime(params.makeup,now);
  delayDry.gain.setValueAtTime(echoed.dry,now);
  delayWet.gain.setValueAtTime(echoed.wet,now);
  delaySend.gain.setValueAtTime(echoed.send,now);
  feedback.gain.setValueAtTime(echoed.feedback,now);
  echo.delayTime.setValueAtTime(echoed.time,now);
 }
 apply(null);
 return {output,apply,distDry,distWet,drive,level,sum,shaper,pre,scoop,presence,tone,dry,wet,makeup,compressor,post,delayDry,delayWet,delaySend,feedback,echo};
}
