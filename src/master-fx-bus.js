import {compressorAudioParams,validateMasterFx} from './master-fx.js?v=__BUILD_ID__';

function stereoGain(context){
 const gain=context.createGain();
 gain.channelCount=2;
 gain.channelCountMode='explicit';
 gain.channelInterpretation='speakers';
 return gain;
}

/**
 * SID node -> dry wire and compressor -> makeup -> wet, summed to one output.
 * The caller connects `output` to the speakers.
 */
export function createMasterFxBus(context,source){
 const dry=stereoGain(context);
 const wet=stereoGain(context);
 const makeup=stereoGain(context);
 const output=stereoGain(context);
 const compressor=context.createDynamicsCompressor();
 compressor.channelCount=2;
 compressor.channelCountMode='explicit';
 source.connect(dry);
 source.connect(compressor);
 compressor.connect(makeup);
 makeup.connect(wet);
 dry.connect(output);
 wet.connect(output);
 function apply(settings){
  const params=compressorAudioParams(validateMasterFx(settings).compressor);
  const now=context.currentTime||0;
  dry.gain.setValueAtTime(params.dry,now);
  wet.gain.setValueAtTime(params.wet,now);
  compressor.threshold.setValueAtTime(params.threshold,now);
  compressor.ratio.setValueAtTime(params.ratio,now);
  compressor.knee.setValueAtTime(params.knee,now);
  compressor.attack.setValueAtTime(params.attack,now);
  compressor.release.setValueAtTime(params.release,now);
  makeup.gain.setValueAtTime(params.makeup,now);
 }
 apply(null);
 return {output,apply,dry,wet,makeup,compressor};
}
