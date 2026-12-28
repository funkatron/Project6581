import {formatSidDiagnosticReport} from './sid-event-log.js?v=__BUILD_ID__';
import {formatPlaybackLatencyStatus} from './sid-engine-status-ui.js?v=__BUILD_ID__';
import {formatChipRenderDiagnosticLines} from './sid-chip-render-diagnostic.js?v=__BUILD_ID__';
import {formatSequencerMirror} from './sequencer-mirror.js?v=__BUILD_ID__';
import {formatDrumShadow} from './sequencer-shadow.js?v=__BUILD_ID__';
import {formatMidiClock} from './midi-clock-follow.js?v=__BUILD_ID__';

const CLOCK_REASONS={starting:'the audio engine has not started','not-loaded':'the sequencer modules did not load',
 'self-test':'the sequencer self-test failed','old-version':'the sequencer modules are too old'};
const pageTimer=reason=>'page timer'+(reason?' ('+(CLOCK_REASONS[reason]??reason)+')':'');
/** Who plays the drums. */
export function formatDrumClock(report){
 return 'Drum timing: '+(report?.active?'audio clock':pageTimer(report?.reason));
}
/** Steps G3 and G5b: who plays the arps, and how the worklet's runs went. */
export function formatWorkletGameArp(report){
 if(!report?.active)return 'Arp timing: not available ('+(CLOCK_REASONS[report?.reason]??report?.reason??CLOCK_REASONS.starting)+')';
 let line='Arp timing: audio clock'+(report.playing?' (playing)':'')+' · '+(report.steps??0)+' steps, '+(report.notes??0)+' notes';
 if(Number.isFinite(report.leadMs))line+=' · start lead '+(report.leadMs>=0?'+':'')+report.leadMs.toFixed(1)+' ms';
 const skipped=Object.entries(report.skipped??{});
 if(skipped.length)line+=' · skipped '+skipped.map(([reason,count])=>reason+' '+count).join(', ');
 if(report.syncs)line+=' · re-synced to the page clock '+report.syncs+'× (largest '+report.shiftMaxMs.toFixed(1)+' ms'
  +(report.syncSkipped?', '+report.syncSkipped+' steps skipped':'')+')';
 if(report.dropped)line+=' · '+report.dropped+' report entries dropped';
 if(report.error)line+=' · error: '+report.error;
 return line;
}
/** Step G2: who turns note calls into register writes. */
export function formatNoteController(report){
 if(report?.active){
  const counts=(report.ops??0)+' ops, '+(report.writes??0)+' writes';
  const problems=(report.errors?', '+report.errors+' errors'+(report.lastError?' (last: '+report.lastError+')':''):'')
   +(report.missing?', '+report.missing+' ops dropped (no worklet controller)':'');
  return 'Note writes: worklet note controller ('+counts+problems+')';
 }
 return 'Note writes: page';
}
/** One diagnostics line for the worklet sequencer probe (step 3). */
export function formatSequencerSupport(support){
 if(!support)return 'Worklet sequencer modules: not reported yet';
 if(support.loadError)return 'Worklet sequencer modules: failed to load ('+support.loadError+')';
 if(!support.available)return 'Worklet sequencer modules: not available in the audio worklet';
 if(support.selfTest?.ok)return 'Worklet sequencer modules: ready (self-test passed)';
 return 'Worklet sequencer modules: self-test failed ('+(support.selfTest?.error??'no result')+')';
}

/** The timing text is rewritten at most this often: notes and engine reports ask for it many times a second. */
export const TIMING_REPORT_INTERVAL_MS=500;
/** Runs `run` now, then at most once per interval; a call in between runs it when the interval is over. */
export function atMostEvery(intervalMs,run,{setTimer=(fn,ms)=>setTimeout(fn,ms)}={}){
 let waiting=false,again=false;
 const start=()=>{
  waiting=true;again=false;
  setTimer(()=>{waiting=false;if(again)start()},intervalMs);
  run();
 };
 return ()=>{if(waiting)again=true;else start()};
}

export function mountAudioTimingPanel({
 $,sidEventLog,audioTiming,sidStartupLog,getSidAudio,getSidContext,getReportContext
}={}){
 if(!$||!sidEventLog||!audioTiming)throw new TypeError('mountAudioTimingPanel requires $, sidEventLog, and audioTiming');
 function renderAudioTimingReport(){
  const show=value=>Number.isFinite(value)?value.toFixed(1)+' ms':'not reported';
  const keyLine=audioTiming.keyEnergyMissed
   ?'Key → loud PCM in worklet: no loud sample within 16 render blocks.'
   :'Key → loud PCM in worklet: '+show(audioTiming.keyEnergyMs)+'.';
  const outputLine=audioTiming.keyEnergyMissed||!Number.isFinite(audioTiming.keyToOutputEstimateMs)
   ?null
   :'Estimated key → device output: '+show(audioTiming.keyToOutputEstimateMs)
    +' (includes '+show(audioTiming.keyBufferRemainderMs)+' in current block + '+show(audioTiming.outputMs)+' output buffer).';
  const lines=[
   keyLine,
   ...(outputLine?[outputLine]:[]),
   'Main thread ↔ worklet control ping (not note audio): '+show(audioTiming.roundTripMs)
    +(audioTiming.source?' ('+audioTiming.source+')':'')
  ];
  if(audioTiming.probeSkipped)lines.push('This note kept the previous acknowledgment. The probe runs at most twice a second.');
  lines.push(
   'WASM render per block: '+show(audioTiming.renderAvgMs)+' average / '+show(audioTiming.renderMaxMs)+' max',
   'Audio render block budget: '+show(audioTiming.renderBudgetMs),
   ...formatChipRenderDiagnosticLines({
    renderAvgMs:audioTiming.renderAvgMs,
    renderMaxMs:audioTiming.renderMaxMs,
    renderBudgetMs:audioTiming.renderBudgetMs,
   }),
   'Browser base/output latency: '+show(audioTiming.baseMs)+' / '+show(audioTiming.outputMs),
   formatSequencerSupport(audioTiming.sequencerModules),
   formatSequencerMirror(audioTiming.sequencerMirror),
   formatDrumShadow(audioTiming.drumShadow),
   formatDrumClock(audioTiming.workletDrumTiming),
   formatMidiClock(audioTiming.midiClock),
   formatNoteController(audioTiming.noteController),
   formatWorkletGameArp(audioTiming.workletGameArp),
   'Device output line is an estimate from loud PCM + AudioContext.outputLatency; not a DAC measurement. Screen recording A/V sync can differ.',
   ...sidStartupLog
  );
  $('audioTimingSummary').textContent=lines.join('\n');
  $('sidLatencyStatus').textContent=formatPlaybackLatencyStatus(audioTiming);
 }
 const updateAudioTimingReport=atMostEvery(TIMING_REPORT_INTERVAL_MS,renderAudioTimingReport);
 updateAudioTimingReport();
 const sidAudio=()=>getSidAudio?.()??null;
 const sidContext=()=>getSidContext?.()??null;
 $('audioTimingDetails').addEventListener('toggle',()=>{
  sidAudio()?.setTimingEnabled?.($('audioTimingDetails').open);
  if($('audioTimingDetails').open)renderAudioTimingReport();
 });
 $('sidEventLogging').addEventListener('change',()=>{
  sidEventLog.setEnabled($('sidEventLogging').checked);
  sidAudio()?.setEventLogging(sidEventLog.enabled);
  sidEventLog.add('logging-enabled',{contextState:sidContext()?.state??'unavailable'});
  $('sidCopyStatus').textContent=sidEventLog.enabled?'Logging recent note events locally.':'Logging paused; captured events remain available.';
 });
 $('sidClearLog').addEventListener('click',()=>{
  sidEventLog.clear();sidAudio()?.setEventLogging(sidEventLog.enabled);
  $('sidReportFallback').hidden=true;$('sidReportFallback').value='';
  $('sidCopyStatus').textContent='Event log cleared.';
 });
 $('sidCopyReport').addEventListener('click',async()=>{
  const report=formatSidDiagnosticReport(sidEventLog,getReportContext());
  try{
   await navigator.clipboard.writeText(report);
   $('sidReportFallback').hidden=true;$('sidReportFallback').value='';
   $('sidCopyStatus').textContent='Diagnostic report copied.';
  }catch{
   const field=$('sidReportFallback');field.value=report;field.hidden=false;field.focus();field.select();
   $('sidCopyStatus').textContent='Clipboard unavailable. Select and copy the report below.';
  }
 });
 return {updateAudioTimingReport};
}