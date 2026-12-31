import {deviceInfo,deviceSummary} from "./device-info.js?v=__BUILD_ID__";
import {distortionPresenceDefault} from './master-fx.js?v=__BUILD_ID__';
import {synthSidMute} from './synth-sid-mute.js?v=__BUILD_ID__';
import {createSidEventLog} from './sid-event-log.js?v=__BUILD_ID__';
import {createStudioTraceLog} from './studio-trace-log.js?v=__BUILD_ID__';
import {mountDiagnosticsPanel} from './diagnostics-panel.js?v=__BUILD_ID__';
import {mountFxProbe} from './fx-probe-ui.js?v=__BUILD_ID__';
import {formatActiveSidStatus,formatSidProgressMessage,shouldShowSidUnlock,sidLedAriaLabel,sidLedState} from './sid-engine-status-ui.js?v=__BUILD_ID__';
import {canDispatchNote,needsAudioResume,shouldBlockMusicalInput} from './sid-note-gate.js?v=__BUILD_ID__';
import {closeSidContext} from './sid-audio-lifecycle.js?v=__BUILD_ID__';
import {createArpKeyVisual} from "./arp-key-visual.js?v=__BUILD_ID__";
import {modulationTrack,formatControlValue,SLIDER_TARGETS} from "./modulation-track.js?v=__BUILD_ID__";
import {lfosForEngine,LFO_TARGET_ORDER,LFO_TARGET_LABELS,SYNCED_DIVISION_OPTIONS,LFO_TARGETS} from "./lfo-modulation.js?v=__BUILD_ID__";
import {normalizeAftertouch,pressureOffsets,routesMovePitch,AFTERTOUCH_TARGETS,AFTERTOUCH_WORKLET_TARGETS,AFTERTOUCH_PITCH_TARGETS} from "./aftertouch.js?v=__BUILD_ID__";
import {createSidRecorder,prepareRecordingDownload} from "./sid-recorder.js?v=__BUILD_ID__";
import {RECORD_LIMIT_SECONDS,createRecordButtonFace,startRecordClock} from "./recording-limit.js?v=__BUILD_ID__";
import {startRecordingSaveLog} from "./recording-save-log.js?v=__BUILD_ID__";
import {validateSequence} from "./game-step-sequencer.js?v=__BUILD_ID__";
import {mountPerformance} from "./performance-play.js?v=__BUILD_ID__";
import {cleanPresetName,FACTORY_PRESETS,keepPlayingPhrase,PRESET_DRUM_ENGINE_START,presetLoadRequiresSilence,presetHasPart,keepUnheldParts,presetPartsFor,PRESET_PARTS,STARTUP_FACTORY_PRESET_ID,defaultPresetSettings,stripPresetParts,validateDrumLfos,validatePresetSettings} from "./preset-library.js?v=__BUILD_ID__";
import {mountPresetLibrary} from "./preset-library-ui.js?v=__BUILD_ID__";
import {createDraftStore,draftsForLoad,readDrafts,writeDrafts} from "./drafts.js?v=__BUILD_ID__";
import {mountAllSounds} from "./all-sounds-ui.js?v=__BUILD_ID__";
import {chordChecklist,createBlockChord,keyboardChord,normalizeChordSettings,supportsInKey} from "./keyboard-chords.js?v=__BUILD_ID__";
import {mountKeyboardChordUi} from "./keyboard-chord-ui.js?v=__BUILD_ID__";
import {mountKeyboard} from "./keyboard-input.js?v=__BUILD_ID__";
import {createLabAuditionKeyboard,createLabSamplePlayer} from './lab-audition-keyboard.js?v=__BUILD_ID__';
import {isPitchInScale} from "./western-scales.js?v=__BUILD_ID__";
import {mountEditorTabs,activateEditorTab} from "./editor-tabs.js?v=__BUILD_ID__";
import {mountDrumPanel} from "./drum-panel-ui.js?v=__BUILD_ID__";
import {createPerformanceDrumState} from "./performance-drum-state.js?v=__BUILD_ID__";
import {mountDrumPerformance,WORKLET_DRUM_LEAD_MS} from "./drum-performance.js?v=__BUILD_ID__";
import {buildDrumGroove} from "./drum-groove.js?v=__BUILD_ID__";
import {readUserGrooves,writeUserGrooves,newUserGrooveId,parseGrooveFileText,mergeImportedGrooves} from "./drum-groove-library.js?v=__BUILD_ID__";
import {mountDrumGrooveLibrary} from "./drum-groove-library-ui.js?v=__BUILD_ID__";
import {FACTORY_SEQUENCES,readUserSequences,writeUserSequences,newUserSequenceId,parseSequenceFileText,mergeImportedSequences} from "./game-sequence-library.js?v=__BUILD_ID__";
import {mountGameSequenceLibrary} from "./game-sequence-library-ui.js?v=__BUILD_ID__";
import {mountDrumLfoPanel} from "./drum-lfo-panel-ui.js?v=__BUILD_ID__";
import {mountDrumSlotVoicePanels,effectiveLaneTimbre} from "./drum-slot-voice-ui.js?v=__BUILD_ID__";
import {drumLfoTargetsForKit} from "./drum-voice-ui-policy.js?v=__BUILD_ID__";
import {DRUM_LANE_IDS,defaultDrumKit,validateDrumKit,validateDrumSequence} from "./drum-step-sequencer.js?v=__BUILD_ID__";
import {drumChipForBus,isDrumChip} from "./sid-engines.js?v=__BUILD_ID__";
import {FACTORY_DRUM_KITS,findKit,kitPatch,matchKit} from "./drum-kits.js?v=__BUILD_ID__";
import {readUserKits,writeUserKits,kitFromCurrent,newUserKitId,parseKitFileText,mergeImportedKits} from "./drum-kit-library.js?v=__BUILD_ID__";
import {mountDrumKitLibrary} from "./drum-kit-library-ui.js?v=__BUILD_ID__";
import {resolveDrumHitsOnStep} from "./drum-voice-policy.js?v=__BUILD_ID__";
import {drumBusVolumeForLane,drumLaneLevelGain,drumOwnerKey,drumLaneTimbre,drumReleaseMilliseconds,isDrumOwner} from "./drum-lane-trigger.js?v=__BUILD_ID__";
import {drumBusIndexForLane,validateDrumBusEngines,defaultDrumBusEngines} from "./drum-bus-engines.js?v=__BUILD_ID__";
import {drumSlotFilterRegisters} from "./drum-slot-filter.js?v=__BUILD_ID__";
import {filterRegistersFromUi} from "./sid-filter-ui.js?v=__BUILD_ID__";
import {projectedChipRenderMs} from "./sid-chip-render-diagnostic.js?v=__BUILD_ID__";
import {mountGeneratorLeds} from "./generator-led-ui.js?v=__BUILD_ID__";
import {createPerformanceArpState} from "./performance-arp-state.js?v=__BUILD_ID__";
import {createTransportState,activeNotes as transportActiveNotes,phaseLocked} from "./transport-state.js?v=__BUILD_ID__";
import {bindTransportDom} from "./transport-dom.js?v=__BUILD_ID__";
import {createPerformanceRoutingState} from "./performance-routing-state.js?v=__BUILD_ID__";
import {createPerformanceInstrumentState} from "./performance-instrument-state.js?v=__BUILD_ID__";
import {setControlChecked,setControlValue} from "./ui-control.js?v=__BUILD_ID__";
import {createThreadedRenderPref,threadedRenderStatus,threadedRenderHeldUpByPage,threadedLeadMs} from "./threaded-render-pref.js?v=__BUILD_ID__";
import {mountThreadedSuggest} from "./threaded-suggest.js?v=__BUILD_ID__";
import {mountAudioOutputPref} from "./audio-output-ui.js?v=__BUILD_ID__";
import {mountOutputLayoutPref} from "./output-layout-pref.js?v=__BUILD_ID__";
import {mountAudioBufferPref} from "./audio-buffer-ui.js?v=__BUILD_ID__";
import {mountAudioSampleRatePref} from "./audio-sample-rate-ui.js?v=__BUILD_ID__";
import {beginVisualMeasurement,endVisualMeasurement,timeVisualWork,setVisualPause,visualPaused,threadStatsWindow} from './live-output-telemetry.js?v=__BUILD_ID__';
import {publishFxLevels} from './fx-levels.js?v=__BUILD_ID__';
import {setEqEngine} from './fx-eq-engine.js?v=__BUILD_ID__';
import {DEFAULT_DRUMS_TRIM_DB,PATCH_TRIM_HOLD_DB,bypassFxChains,defaultFxChains,validateDrumsFxChain,validateFxTrim,validateFxChains,validatePresetFxChains} from "./fx-chains.js?v=__BUILD_ID__";
import {FX_BYPASS_ID,FX_TRIM_ID,ensureFxCopies,fxControlIds,fxVoiceIds,readFxChainsDom,readFxMutesDom,writeFxPartDom} from "./fx-chains-dom.js?v=__BUILD_ID__";
import {repairWithDefaults} from './repair-with-defaults.js?v=__BUILD_ID__';
import {createElementLookup,createStartupGuard,reportStartupFailures} from './startup-guard.js?v=__BUILD_ID__';
import {mountLfoPanel} from "./lfo-panel-ui.js?v=__BUILD_ID__";
import {mountAudioTimingPanel} from "./audio-timing-panel.js?v=__BUILD_ID__";
import {applyFirstEnergyTiming} from "./audio-timing-metrics.js?v=__BUILD_ID__";
import {createDefaultEngines,clampVoiceCount,maxVoicesForEngines,routeMask,routingKeyForSource,dispatchUsesLayer,layerCapacity} from "./sid-engines.js?v=__BUILD_ID__";
import {mountSidEnginePanels,publishChipLevels,publishVoiceGates,querySidEngineCard} from "./sid-engine-panels-ui.js?v=__BUILD_ID__";
import {publishMasterLevel} from "./master-loudness-meter-ui.js?v=__BUILD_ID__";
import {mountHelpDialog,mountHelpTriggers} from "./ui-help-dialog.js?v=__BUILD_ID__";
import {mountMidiInput} from "./midi-input.js?v=__BUILD_ID__";
import {fxDiagnostics,storageUsage,storedSettings,traceStorageFailures} from "./diagnostic-context.js?v=__BUILD_ID__";
import {createDropoutWatch,dropoutRecentEvents} from "./dropout-watch.js?v=__BUILD_ID__";
import {createPageStalls} from "./page-stalls.js?v=__BUILD_ID__";
import {createControlEditLog} from "./control-edit-log.js?v=__BUILD_ID__";
import {createMissedBlocksLog} from "./missed-blocks-log.js?v=__BUILD_ID__";
import {createMidiClockFollower,readTempoSource,readClockOffsetMs,readClockTransport,ticksPerStep,effectiveMasterBpm} from "./midi-clock-follow.js?v=__BUILD_ID__";
import {mountTempoSourcePref,mountClockOffsetPref,mountClockTransportPref,mountClockPortPref,paintMasterTempo} from "./midi-clock-ui.js?v=__BUILD_ID__";
import {createClockPortFilter,readClockPort} from "./midi-clock-port.js?v=__BUILD_ID__";
import {createMidiKnobControl,findKnobSlider,handleMidiControl,paintMidiFocus,knobStatusText} from "./midi-knob-control.js?v=__BUILD_ID__";
import {profileHasKnobs} from "./midi-controller-profiles.js?v=__BUILD_ID__";
import {createMidiButtonActions} from "./midi-buttons.js?v=__BUILD_ID__";
import {createMidiMapMode} from "./midi-map-mode.js?v=__BUILD_ID__";
import {createPadSequencer,LANE_LABELS} from "./launchkey-pad-sequencer.js?v=__BUILD_ID__";
import {createDrumPadLights} from "./launchkey-drum-pad-lights.js?v=__BUILD_ID__";
import {clampVelocity,FULL_VELOCITY} from "./velocity-curve.js?v=__BUILD_ID__";
import {lcdKnobLabel} from "./launchkey-lcd.js?v=__BUILD_ID__";
import {announceStatus} from "./status-messages.js?v=__BUILD_ID__";
import {stepLibraryId} from "./library-step.js?v=__BUILD_ID__";
import {FACTORY_GROOVES} from "./drum-grooves-factory.js?v=__BUILD_ID__";
import {applyMapping} from "./midi-map-targets.js?v=__BUILD_ID__";
import {ccName,KNOB_PARAMS} from "./midi-controller-profiles.js?v=__BUILD_ID__";
import {mountPreferencesDialog,mountFxDcBlockPref,mountFxAlignPref,mountForce8580Pref,mountReleaseSilencePref} from "./studio-preferences-ui.js?v=__BUILD_ID__";
import {bindHelpGesture} from "./ui-help-gesture.js?v=__BUILD_ID__";
import {testHooksEnabled,mountStudioTestHooks} from "./studio-test-hooks.js?v=__BUILD_ID__";
import {createMirrorSender,compareMirrorStatus,MIRROR_DRUM_LANES,MIRROR_DRUM_BUSES,MIRROR_MELODIC_CHIPS} from "./sequencer-mirror.js?v=__BUILD_ID__";
import {arpsUnavailableReason,drumsPageClockReason} from "./worklet-clock.js?v=__BUILD_ID__";
import {createShadowComparator,workletDrumTraceEntries} from "./sequencer-shadow.js?v=__BUILD_ID__";

export function startSidStudio({loadingSheet,studioTrace=createStudioTraceLog(),
 guard=createStartupGuard({trace:(type,details)=>studioTrace.add(type,details)}),
 $=createElementLookup(document)}={}){
// Before anything reads the chains: the loaded kit is noted long before the effects are first sent.
ensureFxCopies(document);
const sidStartupLog=[];
const liveOutputHistory=[];
function rememberOutputDiagnostic(entry){
 liveOutputHistory.push({atMs:performance.now(),...entry});
 if(liveOutputHistory.length>64)liveOutputHistory.shift();
}
const sidEventLog=createSidEventLog();
let sidInputEvent=null;
const audioTiming={source:null,roundTripMs:null,renderAvgMs:null,renderMaxMs:null,renderBudgetMs:null,baseMs:null,outputMs:null,
 keyAt:null,keyEnergyMs:null,keyBufferRemainderMs:null,keyToOutputEstimateMs:null,keyEnergyMissed:false,probeSkipped:false,
 sequencerModules:null};
function diagnosticTimingSnapshot(){
 return {
  ...audioTiming,
  liveOutputHistory:[...liveOutputHistory],
  chipRenderProjection:projectedChipRenderMs({
   renderAvgMs:audioTiming.renderAvgMs,
   renderMaxMs:audioTiming.renderMaxMs,
  }),
 };
}
// Step 3a: the worklet keeps a copy of the sequencing state (no playback change).
const workletMirror=createMirrorSender(message=>sidAudio?.sendSequencerMirror?.(message));
// Step 3b: the worklet counts drum steps alongside the page timer (no playback change).
// MIDI clock as the tempo source (audio output plan, step A3b). Off unless Prefs → MIDI
// controller → Tempo source is MIDI clock (saved per machine). Offset and Follow start and stop
// (step A3c) are in the same Prefs group.
let clockOffsetMs=readClockOffsetMs(),clockTransport=readClockTransport();
let tempoSource=readTempoSource(),clockMessages=0;
const arpsPlaying=()=>(gameEnabled()||arpEnabled())&&(transport.activeNotes().length>0||seqPreview);
const clockFollow=createMidiClockFollower({
 enabled:()=>tempoSource==='midi-clock',
 offsetMs:()=>clockOffsetMs,
 transport:()=>clockTransport,
 // MIDI start: drums from step 1 and running arps from their first step, on this clock.
 onStart({count}){
  if(sidMusicalInputBlocked())return;
  const delayMs=Math.max(0,clockOffsetMs);
  drumStart({delayMs});
  if(arpsPlaying())restartGenerators({delayMs});
  for(const key of ['drum','arp','game'])clockFollow.pin(key,count);
 },
 // MIDI continue: drums resume at the song position, on its next step boundary.
 onContinue({count,tick,tickMs}){
  if(sidMusicalInputBlocked())return;
  const perStep=ticksPerStep(transport.drumSequence.rate);
  const step=Math.ceil(tick/perStep-1e-9),ahead=step*perStep-tick;
  drumStart({step,delayMs:ahead*(tickMs??60000/transport.masterBpm/24)+Math.max(0,clockOffsetMs)});
  clockFollow.pin('drum',count+ahead);
  if(arpsPlaying())restartGenerators();
 },
 onStop(){drumStop()}
});
// A change takes effect at once: running sequencers restart on the new tempo source.
const tempoSourcePref=mountTempoSourcePref($,{
 getSnapshot:()=>clockFollow.snapshot(performance.now()),
 onChange:source=>{
  tempoSource=source;
  traceStudio('tempo-source',{source});
  drumRestartIfRunning();
  if(arpsPlaying())restartGenerators();
  syncMasterTempo();
  // Other inputs are listened to for clock only while the tempo source is MIDI clock.
  midiInput.syncClockListeners();
  clockPortPref.refresh();
 }
});
// Clock port (step A3c2): Auto or one input. A new clock source resets the follower, so two
// sources are never mixed (the held tempo stays).
let clockPortIds=new Set();
// Assigned just below; the filter may ask for the choice while the Prefs control mounts.
let clockPortPref=null;
const clockPorts=createClockPortFilter({
 choice:()=>clockPortPref?.choice??readClockPort(),
 portIds:()=>[...clockPortIds],
 onSwitch:port=>{traceStudio('clock-port',{port:port?.name??null});clockFollow.reset()}
});
clockPortPref=mountClockPortPref($,{
 getSnapshot:()=>clockPorts.snapshot(performance.now()),
 active:()=>tempoSource==='midi-clock'&&$('midiEnable')?.checked===true,
 onChange:()=>clockPorts.choiceChanged()
});
paintMasterTempo($,null);
mountClockOffsetPref($,{onChange:ms=>{clockOffsetMs=ms;traceStudio('clock-offset',{ms});tempoSourcePref.refresh()}});
mountClockTransportPref($,{onChange:on=>{clockTransport=on;traceStudio('clock-transport',{on})}});
/** The tempo LFOs and the delay follow: the MIDI clock's while it sets one, else the master BPM. */
function masterTempoBpm(){return effectiveMasterBpm(Number($('masterBpm').value),clockFollow.bpm())}
// The header shows the clock's tempo while following; LFOs and the delay take a new one only
// when it moved by 0.1 BPM or more (each push resets the LFO phase). Never restarts sequencers,
// and the slider (the patch's master BPM) is left as it is.
let appliedClockBpm=null;
function syncMasterTempo(){
 const bpm=clockFollow.bpm();
 if(bpm===appliedClockBpm||(bpm!==null&&appliedClockBpm!==null&&Math.abs(bpm-appliedClockBpm)<0.1))return;
 appliedClockBpm=bpm;
 paintMasterTempo($,bpm);
 updateModulation();
 publishFxFromDom();
}
// Read when the Audio timing panel or a diagnostics export is built.
Object.defineProperty(audioTiming,'midiClock',{enumerable:true,get:()=>{
 const now=performance.now();
 return {...clockFollow.snapshot(now),port:clockPorts.snapshot(now).source};
}});
const drumShadow=createShadowComparator({now:()=>sidAudio?.context.currentTime??0,post:message=>sidAudio?.sendSequencerMirror?.(message)});
// MIDI mod wheel (cents, live) and whether it has moved; read by updateModulation, so declared early.
let midiModWheel=0,modWheelArmed=false;
// Aftertouch (velocity plan V3): the patch's two routes, and the pressure (0..1, after the
// controller's threshold). Live, never saved; pressureArmed works like modWheelArmed.
let aftertouchState=normalizeAftertouch(null);
let midiPressure=0,pressureArmed=false,pressureFrame=null;
/** Routes the page applies (pulse, PWM, ADSR, detune…); the worklet does filter and pitch. */
const PAGE_AFTERTOUCH_TARGETS=AFTERTOUCH_TARGETS.filter(target=>!AFTERTOUCH_WORKLET_TARGETS.includes(target)&&!AFTERTOUCH_PITCH_TARGETS.includes(target));
// Launchkey pad step sequencer (created with MIDI input); the drum clock lights its playhead.
let midiPadSequencer=null;
// Launchkey Drum-layout pads in DAW mode: lane colours, a white blink on every hit.
let midiDrumPadLights=null;
let sidController=null,sidAudio=null,sidContext=null,sidStarting=false;let sidKeys=0;let modulation=null;let lfoStarted=performance.now();let sidRecorder=null,recordTimer=null,stopRecordClock=null,recordBusy=false,recordDownloadUrl=null,activeSidModel=null;
const {updateAudioTimingReport,renderAudioTimingReport}=mountAudioTimingPanel({
 $,sidEventLog,audioTiming,sidStartupLog,
 getSidAudio:()=>sidAudio,getSidContext:()=>sidContext,
 getReportContext:()=>({
  build:$('buildInfo').textContent,browser:navigator.userAgent,device:deviceInfo(),route:location.pathname,
  selectedSidModel:Number($('chip').value),activeSidModel,
  contextState:sidContext?.state??'unavailable',sampleRate:sidContext?.sampleRate??null,
  baseLatencyMs:Number.isFinite(sidContext?.baseLatency)?sidContext.baseLatency*1000:null,
  outputLatencyMs:Number.isFinite(sidContext?.outputLatency)?sidContext.outputLatency*1000:null,
  timing:diagnosticTimingSnapshot(),startup:[...sidStartupLog]
 })
});
const diagnosticsUi=guard.part('Diagnostics',()=>mountDiagnosticsPanel({
 $,getDevice:()=>deviceSummary(deviceInfo()),studioTrace,sidEventLog,getReportContext:()=>({
  build:$('buildInfo').textContent,browser:navigator.userAgent,device:deviceInfo(),route:location.pathname,
  selectedSidModel:Number($('chip').value),activeSidModel,forcedSidModel:force8580.model,audioOutput:audioOutput.snapshot(),outputLayout:outputLayout.snapshot(),audioBuffer:audioBuffer.snapshot(),audioSampleRate:audioSampleRate.snapshot(),
  threadedRender:sidAudio?.threadInfo??null,
  contextState:sidContext?.state??'unavailable',sampleRate:sidContext?.sampleRate??null,
  baseLatencyMs:Number.isFinite(sidContext?.baseLatency)?sidContext.baseLatency*1000:null,
  outputLatencyMs:Number.isFinite(sidContext?.outputLatency)?sidContext.outputLatency*1000:null,
  timing:diagnosticTimingSnapshot(),startup:[...sidStartupLog],
  fx:(()=>{try{return fxDiagnostics(readFxChainsDom($),readFxMutesDom($),{align:fxAlign.enabled,bypassed:$(FX_BYPASS_ID).checked})}catch(error){return {error:String(error?.message??error)}}})(),
  preferences:storedSettings(globalThis.localStorage),storage:storageUsage(globalThis.localStorage),
  startupFailures:guard.failed(),dropouts:dropoutWatch.stats(),missedBlocks:missedBlocksLog.stats(),effectsCost:fxProbeUi?.last?.()??null
 }),renderAudioTimingReport
}),{refresh(){},isVisible:()=>false,afterNoteEvent(){}});
// Setup: current measures the FX page's effects as they are, with Align chains.
const fxProbeUi=guard.part('Effects cost',()=>mountFxProbe({$,getContext:()=>sidContext,trace:(type,details)=>studioTrace.add(type,details),getDevice:()=>deviceSummary(deviceInfo()),
 getCurrent:()=>{try{return {chains:readFxChainsDom($),align:fxAlign.enabled}}catch{return null}}}),null);
function traceStudio(type,details={}){
 studioTrace.add(type,details);
 if(diagnosticsUi.isVisible?.())diagnosticsUi.refresh();
}
// A storage write that fails (storage full, private browsing) goes in the activity log.
// Dropout watch (Diagnostics): the audio clock against real time, once a second, while playing.
let dropoutContext=null;
// When the audio keeps falling behind, offer threaded render (only the player turns it on).
const threadedSuggest=guard.part('Threaded render suggestion',()=>mountThreadedSuggest({
 isThreaded:()=>threadedRenderPref.state.enabled,
 isBusy:()=>sidEngineBusy()||recordBusy||Boolean(sidRecorder?.recording),
 leadMs:()=>threadedLeadMs(threadedRenderPref.state),
 accept:()=>requestThreadedRender({enabled:true}),
 trace:(type,details)=>studioTrace.add(type,details)
}));
// Page stalls: whether the whole page was held up at the same time as a dropout.
const pageStalls=createPageStalls();
pageStalls.start();
// Control edits: whether a control was being moved at the time of a dropout.
const controlEditLog=createControlEditLog({trace:(type,details)=>studioTrace.add(type,details)});
controlEditLog.watch(document);
const dropoutWatch=createDropoutWatch({
 stalls:(fromMs,toMs)=>pageStalls.between(fromMs,toMs),
 edits:(fromMs,toMs)=>controlEditLog.between(fromMs,toMs),
 trace:(type,details)=>studioTrace.add(type,details),
 onShort:run=>threadedSuggest?.offer(run),
 read:()=>{
  if(sidContext!==dropoutContext){dropoutContext=sidContext;dropoutWatch.reset()}
  return sidContext?{audioSeconds:sidContext.currentTime,running:sidContext.state==='running',visible:document.visibilityState==='visible'}:null;
 },
 details:()=>({chips:sidAudio?.getDiagnosticChipCount?.()??null,threaded:sidAudio?.threadInfo?.workers??0,visualsPaused:visualPaused(),fx:dropoutFxContext(),
  page:$('workspace')?.dataset.tab??null,playing:dropoutPlaying(),measuringEffects:fxProbeUi?.measuring?.()===true}),
 recent:sinceMs=>dropoutRecentEvents(studioTrace.snapshot().entries,sinceMs,performance.now())
});
dropoutWatch.start();
// Threaded render's missed blocks: pops that the dropout watch cannot see.
const missedBlocksLog=createMissedBlocksLog({
 page:()=>$('workspace')?.dataset.tab??null,
 trace:(type,details)=>studioTrace.add(type,details),
 context:(fromMs,toMs)=>({stalls:pageStalls.between(fromMs,toMs),controlEdits:controlEditLog.between(fromMs,toMs),
  threads:sidAudio?.threadInfo??null,visualsPaused:visualPaused(),fx:dropoutFxContext(),playing:dropoutPlaying()})
});
// What was playing at the time of a dropout.
function dropoutPlaying(){
 return {drums:drum.running===true,arp:performanceArp.gameOn===true,phrase:Boolean(synthPhrasePlaying())};
}
// The effects at the time of a dropout: what is on in each chain and the delay it adds.
function dropoutFxContext(){
 try{
  const fx=fxDiagnostics(readFxChainsDom($),readFxMutesDom($),{align:fxAlign.enabled,bypassed:$(FX_BYPASS_ID).checked});
  return {bypassed:fx.bypassed,synth:fx.synth.on.length,drums:fx.drums.on.length,master:fx.master.on.length,latencyMs:Math.max(fx.synth.latencyMs,fx.drums.latencyMs)};
 }catch{return null}
}
if(typeof globalThis.Storage!=='undefined')traceStorageFailures(globalThis.Storage.prototype,(type,details)=>studioTrace.add(type,details));
// The studio reads its own controls leniently (repair-with-defaults.js): a bad value falls back
// to its default, noted in the trace, instead of stopping the studio. Imports stay strict.
const PAGE_STATE={'fx-chains':[defaultFxChains,validateFxChains],preset:[defaultPresetSettings,validatePresetSettings]};
function readPageState(kind,raw){
 const [defaults,validate]=PAGE_STATE[kind];
 const {value,repaired}=repairWithDefaults(raw,defaults(),validate);
 if(repaired.length)traceStudio('page-state-repaired',{kind,fields:repaired});
 return value;
}
function traceInput(note,source,action,run){
 traceStudio('input',{note,source,action});
 if(!sidEventLog.enabled)return run();
 const previous=sidInputEvent;
 sidInputEvent=sidEventLog.begin('input',{note,source,action,contextState:sidContext?.state??'unavailable'});
 try{return run()}finally{sidInputEvent=previous;diagnosticsUi.afterNoteEvent?.()}
}
// Lab audition keyboard on: only the audition keyboard sounds; arps, drums, sequencer and MIDI stay silent.
let labAuditionActive=false;
function sidMusicalInputBlocked(){
 return labAuditionActive||sidEngineBusy();
}
function sidEngineBusy(){
 return shouldBlockMusicalInput({
  pendingStartup:Boolean(pendingSidStartup),
  pendingClose:Boolean(pendingSidClose),
  presetLoading,
  starting:sidStarting,
  cleanupBlocked:sidCleanupBlocked
 });
}
let sidOutputMuted=false;
function silenceSidOutput(){
 panic();
 sidController?.forceSilent();
 sidAudio?.noteDispatched?.('silence');
 sidOutputMuted=true;
}
function restoreSidOutput(){
 if(!sidOutputMuted)return;
 sidOutputMuted=false;
 updateSidFilter();
}
// Let the browser release export URLs on unload. Safari may still be resolving a download at pagehide.
const engines=createDefaultEngines(6581);
const settings=[engines[0].voice];
let currentSidSettings={...settings[0]};
const engineLiveSettings=[null,null,null,null];
const useAudioClockLfo=true;
let enginePanelsUi=null;
let chipPeakLevels=[0,0,0,0,0,0];
/** Every drum hit passes here (page drums, worklet drums, taps, pads): blink the Launchkey pad. */
function showDrumHit(laneId){midiDrumPadLights?.hit(laneId)}
function updateMasterLoudnessFromLevels(masterPeak,chipPeaks){
 if(Number.isFinite(masterPeak))publishMasterLevel(masterPeak);
 else if(Array.isArray(chipPeaks)&&chipPeaks.length){
  publishMasterLevel(Math.max(...chipPeaks.map(level=>Number(level)||0)));
 }
}
function syncLegacyFilterInputs(){
 const filter=engines[0].filter;
 $('chip').value=String(engines[0].model);
 $('volume').value=String(filter.volume);
 $('cutoff').value=String(filter.cutoff);
 $('resonance').value=String(filter.resonance);
 $('mode').value=filter.mode;
}
function syncVoiceCountOptions(){
 const max=maxVoicesForEngines();
 const select=$('voiceCount');
 const value=clampVoiceCount(select.value);
 select.replaceChildren();
 for(let option=1;option<=max;option++){
  const el=document.createElement('option');
  el.value=String(option);el.textContent=String(option);
  select.append(el);
 }
 select.value=String(value);
}
function syncUnisonCountOptions(){
 const voices=clampVoiceCount($('voiceCount')?.value??1);
 const select=$('unisonCount');
 if(!select)return;
 const max=maxVoicesForEngines();
 if(select.options.length!==max){
  select.replaceChildren();
  for(let option=1;option<=max;option++){
   const el=document.createElement('option');
   el.value=String(option);el.textContent=String(option);
   select.append(el);
  }
 }
 // Only which choices are open: the value belongs to the instrument slice, which clamps
 // Unison to Voices and writes it with a change event (a silent write here left the
 // VOICES Unison readout showing a stale value, 2026-12-11).
 for(const option of select.options)option.disabled=Number(option.value)>voices;
}
let unisonUpdating=false;
let pendingUnisonFrame=null;
function scheduleUnisonFollowUp(run){
 if(pendingUnisonFrame!=null)cancelAnimationFrame(pendingUnisonFrame);
 pendingUnisonFrame=requestAnimationFrame(()=>{
  pendingUnisonFrame=null;
  run();
 });
}
// Last pan sent to each chip, so modulated pan is posted only when it changes.
const sentChipPan=[];
function sendChipPan(chip,pan){
 const value=Math.round(pan);
 if(sentChipPan[chip]===value)return;
 sentChipPan[chip]=value;
 sidAudio?.setPan?.(chip,value);
}
function syncEnginePans(){
 sentChipPan.length=0;
 for(let chip=0;chip<engines.length;chip++)sendChipPan(chip,engines[chip].pan);
}
/** Synth SID mute/solo (live state, not in presets) → engine. Re-sent when audio starts. */
function syncSynthSidMutes(silenced=synthSidMute.get().silenced){
 // Lab audition plays a recording: every chip is muted.
 silenced.forEach((muted,chip)=>sidAudio?.setChipMute?.(chip,labAuditionActive||muted));
}
synthSidMute.subscribe(({silenced})=>syncSynthSidMutes(silenced));
async function syncEngineChipModels(){
 if(!sidAudio?.setChipModel)return;
 // createReSidFpAudio tracks one in-flight setChipModel at a time.
 for(let chip=0;chip<engines.length;chip++)await sidAudio.setChipModel(chip,engines[chip].model);
}
const ranges=[['attack','Attack',0,2,.01],['decay','Decay',0,3,.01],['sustain','Sustain',0,1,.01],['release','Release',.01,4,.01],['pulse','Pulse width',5,95,1],['pwmDepth','PWM depth',0,45,1],['pwmRate','PWM rate (Hz)',.1,12,.1]];
let drumKit=validateDrumKit(defaultDrumKit());
let drumBuses=validateDrumBusEngines(defaultDrumBusEngines());
let activeDrumBusIndex=0;
function drumBusFilterForIndex(busIndex){
 const bus=drumBuses[busIndex];
 return bus?.filter??drumBuses[0].filter;
}
enginePanelsUi=mountSidEnginePanels({
 $,engines,getEngines:()=>engines,ranges,formatControlValue,
 getActiveDrumBusIndex:()=>activeDrumBusIndex,
 getDrumBusFilter:busIndex=>drumBusFilterForIndex(busIndex),
 setDrumBusFilterField:(busIndex,key,value)=>{
  if(!drumBuses[busIndex]?.filter)return;
  drumBuses[busIndex].filter[key]=value;
  const chip=drumChipForBus(busIndex);
  if(engines[chip]?.filter)engines[chip].filter[key]=value;
  enginePanelsUi?.refreshDrumBusControls?.(busIndex);
  refreshPresetDirty();
 },
 onEngineChange:(_index,kind)=>{
  syncLegacyFilterInputs();
  syncEnginePans();
  if(kind==='model'){
   if(_index===0){
    $('chip').value=String(engines[0].model);
    void ensureSidModel(engines[0].model);
   }else if(sidAudio){
    sidAudio.setChipModel(_index,engines[_index].model).catch(()=>{});
   }
  }
  if(isDrumChip(_index)&&kind!=='model'){
   applyDrumChipFilter(_index);
  }
  refreshPresetDirty();
  updateModulation();
 }
});
syncVoiceCountOptions();
syncUnisonCountOptions();
const PITCH_LFO_TARGETS=['pitchOffset','vibratoDepth','vibratoRate'];
const lfoState=Array.from({length:3},(_,i)=>({enabled:false,sync:false,wave:'sine',rate:1,syncDivision:4,depth:0,target:'cutoff',engines:'all',phase:0,seed:i}));
const syncedRates=SYNCED_DIVISION_OPTIONS;
// One LFO per drum SID (index 0–2 = SID 4–6). E1.
const drumLfoStates=validateDrumLfos(null);
function refreshDrumTuningUi(){
 renderDrumLfo?.();
 drumSlotVoiceUi?.render();
 enginePanelsUi?.renderDrumBusPanels?.();
}
/** Waves of the lanes a drum SID plays (SID 6: both hats), for its LFO target list. */
function drumSidWaveforms(index){
 const lanes=[['kick'],['sn'],['ch','oh']][index]??DRUM_LANE_IDS;
 return lanes.map(laneId=>effectiveLaneTimbre(FACTORY_PRESETS,drumKit.lanes[laneId]).voice.wave);
}
const {renderLfos}=mountLfoPanel({$,lfoState,lfoTargets:LFO_TARGET_ORDER,lfoTargetNames:LFO_TARGET_LABELS,syncedRates,onChange:()=>{updateModulation();syncModulationUiLoop()}});
guard.part('Editor tabs',()=>mountEditorTabs({$}));
const helpUi=guard.part('Help',()=>mountHelpDialog($),{openHelp(){}});
guard.part('Help buttons',()=>mountHelpTriggers($,{openHelp:helpUi.openHelp}));
let renderDrumLfo=()=>{};
let drumSlotVoiceUi={render:()=>{}};
const performanceArp=createPerformanceArpState($);
// Bound before any clock-restarting listener on the same controls (see transport-dom.js).
const transport=createTransportState();
const transportDom=bindTransportDom($,transport);
// Latch lives in the arp-state slice (bound to its checkbox); the transport mirrors it.
performanceArp.subscribe(state=>transport.set({arp:{latch:state.latchOn}}));
transport.subscribe(state=>{if(sidAudio)workletMirror.syncTransport(state)});
const performanceDrum=createPerformanceDrumState();
const performanceRouting=createPerformanceRoutingState($,{onChange:()=>{refreshPresetDirty();renderVoiceCapacity()}});
const performanceInstrument=createPerformanceInstrumentState($,{
 onChange:()=>{refreshPresetDirty();updateUnison()},
 formatDetune:value=>formatControlValue('detune',value)
});
for(const [id,helpId] of [['drumSeqRun','drum-transport'],['drumSeqStop','drum-transport']]){
 const el=$(id);
 if(el)bindHelpGesture(el,{helpId,$});
}
const activeOwners=new Map();
function voiceSettingsForSlot(slot){
 const chip=Math.floor(slot/3);
 const live=engineLiveSettings[chip];
 if(live)return live;
 if(chip===0)return currentSidSettings;
 const voice=engines[chip].voice;
 return {...voice,pitchEnvelope:voice.pitchEnvelope};
}
function routingSelectForSource(source){
 const key=routingKeyForSource(source);
 return performanceRouting.getState()[key];
}
function clearDrumReleaseTimer(ownerKey){
 const pending=drumReleaseTimers.get(ownerKey);
 if(pending===undefined)return;
 clearTimeout(pending);
 drumReleaseTimers.delete(ownerKey);
}
function stopDrumOwner(ownerKey){
 clearDrumReleaseTimer(ownerKey);
 const owner=activeOwners.get(ownerKey);
 if(!owner)return;
 activeOwners.delete(ownerKey);
 sidController?.noteOff(owner.note,owner.token);
 traceStudio('note-off',{note:owner.note,source:ownerKey});
}
function clearDrumOwnersForMidiNote(midiNote,{reason='slot-evict'}={}){
 for(const key of [...activeOwners.keys()]){
  if(!isDrumOwner(key))continue;
  const owner=activeOwners.get(key);
  if(owner?.note!==midiNote)continue;
  clearDrumReleaseTimer(key);
  activeOwners.delete(key);
  traceStudio('note-off',{note:midiNote,source:key,reason});
 }
}
function stopDrumVoices(){
 for(const key of [...activeOwners.keys()])if(isDrumOwner(key))stopDrumOwner(key);
}
function drumTimbreForLane(laneId){
 const kit=validateDrumKit(drumKit);
 const lane=kit.lanes[laneId];
 if(!lane)return null;
 const factory=FACTORY_PRESETS.find(preset=>preset.id===lane.presetId);
 if(!factory)return null;
 return drumLaneTimbre(factory.settings,lane);
}
/** Sends whatever changed to the worklet's mirror. Base settings only; LFOs stay on the audio clock. */
function syncWorkletMirror(){
 if(!sidAudio)return;
 workletMirror.syncTransport(transport.getState());
 for(let chip=0;chip<MIRROR_MELODIC_CHIPS;chip++)workletMirror.syncVoice(chip,{...engines[chip].voice});
 workletMirror.syncInstrument(performanceInstrument.getState());
 const lanes=validateDrumKit(drumKit).lanes;
 for(const laneId of MIRROR_DRUM_LANES){
  const lane=lanes[laneId],timbre=drumTimbreForLane(laneId);
  if(!lane||!timbre)continue;
  const note=Math.max(0,Math.min(127,lane.midiNote+(lane.pitchOffsetSemitones??0)));
  workletMirror.syncDrumLane(laneId,{note,level:lane.level,voice:timbre.voice,filter:timbre.filter});
 }
 for(let bus=0;bus<MIRROR_DRUM_BUSES;bus++){
  const engine=engines[drumChipForBus(bus)];
  workletMirror.syncDrumBus(bus,{filter:{...engine.filter},enabled:Boolean(engine.voice.enabled)});
 }
}
const drumChipFilterStamp=['','','','','',''];
// Drum LFO offsets (cutoff, resonance, volume) per drum chip, from the frame loop. The
// worklet skips drum chips, so the main thread adds these on top of the bus/lane filter.
const drumLfoFilterDelta=[];
// Volume the last lane hit chose for each drum chip (lane level), so LFO volume rides on it.
const drumLaneVolume=[];
function applyDrumChipFilter(chip,overrides={}){
 if(!sidController||!isDrumChip(chip))return false;
 const filter={...engines[chip].filter,...overrides};
 const delta=drumLfoFilterDelta[chip];
 if(delta){
  filter.cutoff=Math.max(50,Math.min(10000,Number(filter.cutoff)+delta.cutoff));
  filter.resonance=Math.max(0,Math.min(100,Number(filter.resonance)+delta.resonance));
  filter.volume=Math.max(0,Math.min(100,Number(filter.volume)+delta.volume));
 }
 // Stamp the registers, not the floats, so a slow LFO only writes when the chip value changes.
 const registers=drumSlotFilterRegisters(filterRegistersFromUi(filter),0);
 const stamp=JSON.stringify(registers);
 if(drumChipFilterStamp[chip]===stamp)return false;
 drumChipFilterStamp[chip]=stamp;
 sidController.setFilter(registers,chip);
 return true;
}
// The lane's own level sets the drum SID volume; velocity is the chip's output level (triggerDrumLane).
function applyDrumEngineFilterForLane(laneId){
 const lane=validateDrumKit(drumKit).lanes[laneId];
 if(!lane)return;
 const busIndex=drumBusIndexForLane(laneId);
 const chip=drumChipForBus(busIndex);
 const volume=drumBusVolumeForLane(engines[chip].filter,lane,laneId);
 const filter={...engines[chip].filter,volume};
 if(!sidController)return;
 drumLaneVolume[chip]=volume;
 const wrote=applyDrumChipFilter(chip,{volume});
 if(!wrote)return;
 traceStudio('drum-bus-apply',{lane:laneId,bus:busIndex,chip,volume:filter.volume,cutoff:filter.cutoff,mode:filter.mode});
}
function triggerDrumStep(rawHits){
 if(!sidController||!rawHits?.length)return;
 // Mute/solo first, so a muted open hat cannot choke the closed hat.
 const hits=resolveDrumHitsOnStep(rawHits.filter(hit=>transport.drumLaneAudible(hit.lane)));
 if(!hits.length)return;
 // The worklet plays this step on the audio clock; the page only shows it.
 if(drum.worklet){for(const hit of hits)showDrumHit(hit.lane);return}
 for(const hit of hits)triggerDrumLane(hit.lane,{drumSlot:hit.slot,skipFilter:true});
}
/**
 * Grid-cell tap: whoever plays the drums plays the tap, so SID 4–6 have one writer.
 * While the transport runs that is its player; when stopped, whoever would play it.
 */
function auditionDrumLane(laneId,{velocity=FULL_VELOCITY}={}){
 const worklet=drum.running?drum.worklet:drumsOnAudioClock();
 if(sidAudio&&worklet){
  // velocity: MIDI drum pads as struck; scales the hit level (velocity plan V2).
  sidAudio.sendSequencerMirror?.({type:'sequencer-drums',action:'audition',lane:laneId,velocity});
  showDrumHit(laneId);
  return;
 }
 triggerDrumLane(laneId,{velocity});
}
// velocity (MIDI pads): the drum SID's output level for the hit, not its $D418 volume
// (Raiden 2026-12-11: a volume change stepped the chip's DC, so pad hits clicked).
function triggerDrumLane(laneId,{drumSlot,skipFilter=false,velocity=FULL_VELOCITY}={}){
 if(!sidController)return;
 const laneRow=validateDrumKit(drumKit).lanes[laneId];
 if(!laneRow||drumLaneLevelGain(laneRow)<=0)return;
 const timbre=drumTimbreForLane(laneId);
 if(!timbre)return;
 restoreSidOutput();
 const {voice}=timbre;
 const ownerKey=drumOwnerKey(laneId);
 const offset=laneRow.pitchOffsetSemitones??0;
 const note=Math.max(0,Math.min(127,laneRow.midiNote+offset));
 const gate=canDispatchNote({
  blocked:sidMusicalInputBlocked(),
  hasController:Boolean(sidController),
  voiceEnabled:Boolean(engines[drumChipForBus(drumBusIndexForLane(laneId))]?.voice?.enabled),
  contextState:sidContext?.state??null
 });
 if(!gate.ok){
  traceStudio('note-skipped',{note,source:ownerKey,reason:gate.reason});
  return;
 }
 stopDrumOwner(ownerKey);
 const busIndex=drumBusIndexForLane(laneId);
 const chip=drumChipForBus(busIndex);
 // Gate off any other lane still held on this chip before touching its filter.
 for(const key of [...activeOwners.keys()]){
  if(!isDrumOwner(key))continue;
  const owner=activeOwners.get(key);
  if(owner?.chip!==chip)continue;
  stopDrumOwner(key);
 }
 applyDrumEngineFilterForLane(laneId);
 sidAudio?.setChipLevel?.(chip,clampVelocity(velocity)/FULL_VELOCITY);
 const busFilter=engines[chip].filter;
 const settings={...voice,pitchEnvelope:voice.pitchEnvelope};
 const traceStart=sidAudio?.beginNoteTrace();
 const token=sidController.noteOn(note,()=>settings,{
  chipMask:[chip],
  layerChip:chip,
  drumSlot:0,
 });
 sidAudio?.endNoteTrace(null,traceStart);
 sidAudio?.noteDispatched?.('drum');
 activeOwners.set(ownerKey,{note,token,drumSlot:0,chip});
 showDrumHit(laneId);
 traceStudio('note-on',{note,source:ownerKey,chipMask:[chip],drumBus:busIndex,
  drumFilter:{cutoff:busFilter.cutoff,resonance:busFilter.resonance,mode:busFilter.mode,volume:busFilter.volume},
  drumSlot:0,chip,activeDrumOwners:activeOwners.size});
 diagnosticsUi.afterNoteEvent?.();
 const releaseMs=drumReleaseMilliseconds(voice);
 clearDrumReleaseTimer(ownerKey);
 drumReleaseTimers.set(ownerKey,setTimeout(()=>{
  if(activeOwners.get(ownerKey)?.token!==token)return;
  stopDrumOwner(ownerKey);
  diagnosticsUi.afterNoteEvent?.();
 },releaseMs));
}
// layerGroup: route Layer's chips (SID 1–3), so Unison and Voices count across the layer.
function playOne(note,ownerKey,chipMask,{layer=false,flush=true,velocity=FULL_VELOCITY,layerGroup=null}={}){
 const eventId=sidEventLog.enabled?sidEventLog.begin('note-command',{note,source:ownerKey,action:'on',inputEventId:sidInputEvent,stepIndex:ownerKey==='game'&&activeSeqStep>=0?activeSeqStep:null,contextState:sidContext?.state??'unavailable',chipMask}):null;
 const gate=canDispatchNote({
  blocked:sidMusicalInputBlocked(),
  hasController:Boolean(sidController),
  voiceEnabled:chipMask.some(chip=>engines[chip]?.voice?.enabled),
  contextState:sidContext?.state??null
 });
 if(!gate.ok){
  traceStudio('note-skipped',{note,source:ownerKey,reason:gate.reason});
  if(eventId!==null)sidEventLog.add('note-skipped',{eventId,reason:gate.reason,contextState:sidContext?.state??'unavailable'});
  diagnosticsUi.afterNoteEvent?.();
  return;
 }
 const traceStart=sidAudio?.beginNoteTrace();
 const prior=activeOwners.get(ownerKey);
 if(prior)sidController.noteOff(prior.note,prior.token);
 const layerChip=layer&&chipMask.length===1?chipMask[0]:null;
 const token=sidController.noteOn(note,voiceSettingsForSlot,{chipMask,layerChip,velocity,layerGroup:layerChip!==null?layerGroup:null});
 sidAudio?.endNoteTrace(eventId,traceStart);
 if(flush)sidAudio?.noteDispatched?.(ownerKey.startsWith('key:')?'keyboard':ownerKey.split('@')[0]);
 activeOwners.set(ownerKey,{note,token});
 traceStudio('note-on',{note,source:ownerKey,chipMask});
 diagnosticsUi.afterNoteEvent?.();
 return token;
}
// velocity 1–127: keys and pads as struck; arps and sequencers play at full velocity.
function play(note,source='key:'+note,{resolved=false,velocity=FULL_VELOCITY}={}){
 if(!resolved)note=transport.resolveNote(note);
 restoreSidOutput();
 const route=routingSelectForSource(source);
 const chips=routeMask(route);
 if(dispatchUsesLayer(route,source,chips)){
  const root=typeof source==='string'&&source.includes('@')?source.slice(0,source.lastIndexOf('@')):source;
  const layerGroup=route==='layer'?chips:null;
  for(const chip of chips)playOne(note,root+'@'+chip,[chip],{layer:true,velocity,layerGroup});
  return;
 }
 playOne(note,source,chips,{velocity});
}
function stop(note,source='key:'+note,{resolved=false}={}){
 if(!resolved)note=transport.resolveNote(note);
 const eventId=sidEventLog.enabled?sidEventLog.begin('note-command',{note,source,action:'off',inputEventId:sidInputEvent}):null;
 const route=routingSelectForSource(source);
 const chips=routeMask(route);
 if(dispatchUsesLayer(route,source,chips)){
  const root=typeof source==='string'&&source.includes('@')?source.slice(0,source.lastIndexOf('@')):source;
  let stopped=false;
  for(const chip of chips){
   const key=root+'@'+chip;
   const owner=activeOwners.get(key);
   if(!owner||owner.note!==note)continue;
   const traceStart=sidAudio?.beginNoteTrace();
   activeOwners.delete(key);
   sidController?.noteOff(note,owner.token);
   sidAudio?.endNoteTrace(eventId,traceStart);
   traceStudio('note-off',{note,source:key});
   stopped=true;
  }
  if(!stopped){
   traceStudio('note-skipped',{note,source,reason:'no matching owner'});
   if(eventId!==null)sidEventLog.add('note-skipped',{eventId,reason:'no matching owner'});
  }
  diagnosticsUi.afterNoteEvent?.();
  return;
 }
 const owner=activeOwners.get(source);
 if(!owner||owner.note!==note){
  traceStudio('note-skipped',{note,source,reason:'no matching owner'});
  if(eventId!==null)sidEventLog.add('note-skipped',{eventId,reason:'no matching owner'});
  diagnosticsUi.afterNoteEvent?.();
  return;
 }
 const traceStart=sidAudio?.beginNoteTrace();
 activeOwners.delete(source);
 sidController?.noteOff(note,owner.token);
 sidAudio?.endNoteTrace(eventId,traceStart);
 traceStudio('note-off',{note,source});
 diagnosticsUi.afterNoteEvent?.();
}
// "Up to N notes": Layer counts Unison and Voices across SID 1–3 (layerCapacity).
function renderVoiceCapacity(){
 const out=$('voiceCapacity');
 if(!out)return;
 const {voiceCount:voices,unisonCount:layers,mode}=performanceInstrument.getState();
 const max=performanceRouting.keyboard==='layer'?layerCapacity({mode,voices,unison:layers}):
  mode==='mono'||mode==='legato'?1:mode==='duo'?Math.min(2,Math.floor(voices/layers)):Math.floor(voices/layers);
 out.textContent='Up to '+max+' '+(max===1?'note':'notes')+' · '+voices+' '+(voices===1?'oscillator':'oscillators');
}
function updateUnison(){
 if(unisonUpdating)return;
 unisonUpdating=true;
 try{
 const {voiceCount:voices,unisonCount:layers,mode,detune,velocity}=performanceInstrument.getState();
 if(sidController&&(sidController.voiceCount!==voices||sidController.unisonCount!==layers||sidController.mode!==mode)){
  // Assignments change only after releasing owned notes and running generators.
  traceStudio('unison-change',{voices,layers,mode,route:performanceRouting.keyboard});
  panic('unison-config');transport.clearNotes();
 }else traceStudio('unison-update',{voices,layers,mode,detune});
 sidController?.configure({voiceCount:voices,unisonCount:layers,mode,detune,velocityAmount:velocity/100});
 $('detune').disabled=layers===1;
 performanceInstrument.syncDetuneDisplay();
 renderVoiceCapacity();
 // Defer modulation and option.disabled so Safari/iPad can finish closing the native <select> picker.
 scheduleUnisonFollowUp(()=>{
  syncUnisonCountOptions();
  updateModulation();
 });
 }finally{unisonUpdating=false}
}
updateUnison();
function panic(reason=''){
 drumChipFilterStamp.fill('');
 traceStudio('panic',{reason});
 blockChord.clear();
 if(chordSettings.enabled)transport.clearHeld();
 releaseMidiNotes();
 gameStop();drumStop();stopArpClock();clearRootHighlight();directOwned.clear();activeOwners.clear();arpKeyVisual.clear();sidController?.panic()}
$('panic').addEventListener('click',()=>{
 sidEventLog.add('stop-all',{contextId:sidAudio?sidAttempt:null,model:activeSidModel});
 if(chordSettings.enabled)transport.clearHeld();
 performanceArp.set({rootOn:false,gameOn:false});
 lfoState.forEach(lfo=>{lfo.enabled=false});renderLfos();updateModulation();stopModulationUiLoop();
 clearQueuedKeys();panic();transport.clearNotes();arp.step=0;game.step=0;seqPreview=false;setSeqTransportLabel();
 sidController?.panic();
 $('arpStatus').textContent='Arps and LFOs off';
});window.addEventListener('blur',()=>{
 // Native pickers can blur the window without meaning navigation away.
 if(document.activeElement?.tagName==='SELECT')return;
 clearQueuedKeys();panic('window-blur');transport.clearHeld();seqPreview=false;setSeqTransportLabel();
});
const names=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
// Each arp's next step, from the worklet's reports: a load while it plays carries on from it.
const arp={step:0},game={step:0};
const directOwned=new Map(); // Physical keys sounding independently of either generator, each with its pitch.
const drum={timer:null,step:0,running:false,worklet:false};
const drumReleaseTimers=new Map();
let drumStop=()=>{};
let drumStart=()=>{};
let drumRestartIfRunning=()=>{};
// Arps ↔ drums phase lock: each side's running grid timer, or null.
let drumGrid=()=>null,generatorGrid=()=>null;
let drumPanelUi={setActiveStep:()=>{},render:()=>{}};
let seqPreview=false,activeSeqStep=-1;
let gameStop=()=>{};
let clearRootHighlight=()=>{};
let restartGenerators=()=>{};
let stopGenerators=()=>{};
let stopArpClock=()=>{};
let gameRestart=()=>{};
let setSeqTransportLabel=()=>{};
let renderSequenceSteps=()=>{};let loadSequenceSteps=()=>{};
let loadBuiltInPhrase=()=>false;
let applyWorkletReport=()=>{};
let workletRunning=()=>false,generatorsRunning=()=>false,syncToDrums=()=>{};
let flushQueuedKeys=()=>{},clearQueuedKeys=()=>{};
let keyDown=()=>{},keyUp=()=>{};
// Prefs → Sound → On-screen keyboard velocity (pointer and computer keys); 127 plays as before.
const KEYBOARD_VELOCITY_KEY='project6581.keyboard-velocity';
let onScreenVelocity=FULL_VELOCITY;
try{const saved=localStorage.getItem(KEYBOARD_VELOCITY_KEY);if(saved!==null)onScreenVelocity=clampVelocity(saved)}catch{/* private mode */}
{
 const slider=$('keyboardVelocity');
 if(slider){
  slider.value=String(onScreenVelocity);
  slider.addEventListener('input',()=>{
   onScreenVelocity=clampVelocity(slider.value);
   try{localStorage.setItem(KEYBOARD_VELOCITY_KEY,String(onScreenVelocity))}catch{/* private mode */}
  });
 }
}
let releaseMidiNotes=()=>{};
const gameEnabled=()=>performanceArp.gameOn;
const arpEnabled=()=>performanceArp.rootOn;
const latchOn=()=>performanceArp.latchOn;
const activeNotes=()=>transportActiveNotes(transport.getState());
const keyboardState={octave:3};
const keys=new Map();
const arpKeyVisual=createArpKeyVisual({getKey:note=>keys.get(note)});
const performanceNote=note=>transport.resolveNote(note);
let chordSettings=normalizeChordSettings();
let chordDisplay={notes:[],name:''};
const arpChord=()=>{
 if(!chordSettings.enabled||!arpEnabled()||gameEnabled())return null;
 const root=activeNotes().at(-1);
 return root===undefined?{notes:[],name:''}:keyboardChord(root,chordSettings,transport.scale);
};
function chordRoute(){
 const route=performanceRouting.keyboard;
 const chips=routeMask(route).filter(chip=>engines[chip].voice.enabled);
 return {chips,layer:route==='layer'};
}
function renderChord(){
 const paused=chordSettings.enabled&&gameEnabled();
 const inKeyUnavailable=chordSettings.shape==='in-key'&&!supportsInKey(transport.scale);
 const current=arpChord()??chordDisplay;
 const short=current.name&&current.notes.length<3&&current.notes.length>0;
 const status=paused?'Paused':current.name+(short?' · '+current.notes.length+'/3':'');
 let detail='Press a key to play a chord.';
 if(!chordSettings.enabled)detail='Turn on Chord to play a chord with one key.';
 else if(paused)detail='Chord paused while Game Arp is on.';
 else if(inKeyUnavailable)detail='Choose a seven-note scale in KEY to use In Key.';
 else if(arpEnabled())detail='Root Arp steps through the chord tones.';
 else if(short)detail='Fewer tones than the chord: see below.';
 else if(!chordRoute().chips.length)detail='Enable a SID on the keyboard play target.';
 const {chips,layer}=chordRoute();
 const checklist=chordChecklist({mode:$('voiceAssign').value,voices:Number($('voiceCount').value),unison:Number($('unisonCount').value),
  chips,layer,rootArp:arpEnabled(),gameArp:gameEnabled(),shape:chordSettings.shape,scaleHasSeven:supportsInKey(transport.scale)});
 renderChordUi(chordSettings,{status:chordSettings.enabled?status:'',detail,gameOn:paused,checklist});
}
const renderChordUi=guard.part('Chord panel',()=>mountKeyboardChordUi($,{
 onChange(patch){
  chordSettings=normalizeChordSettings({...chordSettings,...patch});
  if(!gameEnabled()&&(chordSettings.enabled||patch.enabled!==undefined))restartGenerators();
  renderChord();refreshPresetDirty();
 },
 turnOffGame:()=>performanceArp.set({gameOn:false})
}),()=>{});
// Chord mode plays every chord note at the velocity of the key that set the chord
// (the last key down; found by the Launchkey mock test, 2026-12-11).
let chordVelocity=FULL_VELOCITY;
const blockChord=createBlockChord({
 describe:(root,capacity)=>keyboardChord(root,chordSettings,transport.scale,capacity),
 play(note){
  restoreSidOutput();
  const {chips,layer}=chordRoute();
  const source='key:chord:'+note;
  const targets=layer?chips.map(chip=>({mask:[chip],owner:source+'@'+chip})):[{mask:chips,owner:source}];
  const dispatched=targets.flatMap(({mask,owner})=>{
   const token=playOne(note,owner,mask,{layer,flush:false,velocity:chordVelocity,layerGroup:layer?routeMask('layer'):null});
   return token===undefined?[]:[{owner,token}];
  });
  if(!dispatched.length)return null;
  const controller=sidController;
  return ()=>{
   for(const {owner,token} of dispatched){
    if(activeOwners.get(owner)?.token===token)activeOwners.delete(owner);
    controller.noteOff(note,token);
   }
  };
 },
 flush:()=>sidAudio?.noteDispatched?.('keyboard'),
 show(notes,name){
  for(const note of chordDisplay.notes)keys.get(note)?.classList.remove('chord-playing');
  for(const note of notes)keys.get(note)?.classList.add('chord-playing');
  chordDisplay={notes,name};
  renderChord();
 }
});
function syncChord(releaseDirectNotes,{velocity}={}){
 if(!chordSettings.enabled)return false;
 if(velocity!==undefined)chordVelocity=clampVelocity(velocity);
 releaseDirectNotes?.();
 const {chips,layer}=chordRoute();
 blockChord.sync(transport.held.at(-1),sidController?.capacityForRoute(chips,{layer})??0);
 return true;
}
performanceArp.subscribe(renderChord);
// The checklist follows the voice settings, play target and SID on switches.
for(const id of ['voiceAssign','voiceCount','unisonCount','keyboardRoute'])$(id)?.addEventListener('change',()=>renderChord());
$('sidEngines')?.addEventListener('change',()=>renderChord());
transport.subscribe(()=>{
 if(chordSettings.enabled&&arpEnabled()&&!gameEnabled())renderChord();
});

// Steps G3 and G5b: the worklet plays the Game Arp and the Root Arp on the audio clock.
// Control messages go after queued note ops.
let generatorRun=0,generatorConfigStamp=null;
function sendGenerators(message){if(labAuditionActive&&message.action!=='stop')return;sidAudio?.sendGenerators?.({type:'sequencer-generators',...message})}
function generatorConfig(){
 return {seqPreview,previewRootMidi:(keyboardState.octave+1)*12,route:performanceRouting.getState().game,arpRoute:performanceRouting.getState().arp,chord:{...chordSettings},
  voiceEnabled:[0,1,2].map(chip=>Boolean(engines[chip].voice.enabled))};
}
const workletGenerators={
 leadMs:WORKLET_DRUM_LEAD_MS,
 unavailable(){
  const reason=sidAudio?arpsUnavailableReason(audioTiming.sequencerModules):'starting';
  return reason??(sidController?.worklet?null:'starting');
 },
 run({rootOn,gameOn,seqPreview:preview,delayMs,rootStepMs,gameStepMs:gameStepLength}){
  if(!sidAudio)return null;
  restoreSidOutput();
  sidController?.syncLive?.();
  const config=generatorConfig();
  generatorConfigStamp=JSON.stringify(config);
  sendGenerators({action:'run',run:++generatorRun,firstAt:sidAudio.context.currentTime+delayMs/1000,
   rootOn,gameOn,...config,seqPreview:preview,rootStep:arp.step,gameStep:game.step,
   // Step lengths at the MIDI clock's tempo; left out at the internal tempo.
   ...(rootStepMs>0?{rootStepMs}:{}),...(gameStepLength>0?{gameStepMs:gameStepLength}:{})});
  traceStudio('worklet-game-arp-run',{run:generatorRun,rootOn,gameOn});
  syncWorkletGameArpReport();
  return generatorRun;
 },
 sync({clock,n,delayMs,stepMs}){
  if(sidAudio)sendGenerators({action:'sync',run:generatorRun,clock,n,at:sidAudio.context.currentTime+delayMs/1000,...(stepMs>0?{stepMs}:{})});
 },
 /** When an audio frame was, or is, due on the performance.now() clock; null without the engine. */
 pageTimeOf:frame=>sidAudio?performance.now()-(sidAudio.context.currentTime-frame/sidAudio.context.sampleRate)*1000:null,
 stop(){sendGenerators({action:'stop'});syncWorkletGameArpReport()}
};
const ARPS_UNAVAILABLE_TEXT="Arps can't play: part of the audio engine did not load. Studio menu (☰) → Diagnostics → Restart engine.";
const ARPS_UNAVAILABLE_MS=10000;
let arpsUnavailableSaidAt=-Infinity;
/** Says that the arps cannot play; not again for each key while it shows. While the engine starts, they only wait. */
function announceArpsUnavailable(reason){
 if(reason==='starting'||performance.now()-arpsUnavailableSaidAt<ARPS_UNAVAILABLE_MS)return;
 arpsUnavailableSaidAt=performance.now();
 announceStatus(ARPS_UNAVAILABLE_TEXT,{ms:ARPS_UNAVAILABLE_MS});
}
/** Routes, voices on/off, preview root, chord: sent when they change while the worklet plays the arps. */
function syncGeneratorConfig(){
 if(!workletRunning())return;
 const config=generatorConfig(),stamp=JSON.stringify(config);
 if(stamp===generatorConfigStamp)return;
 generatorConfigStamp=stamp;
 sendGenerators({action:'config',...config});
}
({gameStop,clearRootHighlight,stopArpClock,restartGenerators,stopGenerators,gameRestart,setSeqTransportLabel,renderSequenceSteps,loadBuiltInPhrase,loadSequence:loadSequenceSteps,applyWorkletReport,generatorGrid,generatorsRunning,syncToDrums,workletRunning}=mountPerformance({
 $,names,keyboardState,arp,game,directOwned,play,stop,silenceSidOutput,refreshPresetDirty,
 getArpKeyVisual:()=>arpKeyVisual,performanceNote,syncChord,clearChord:blockChord.clear,
 gameEnabled,arpEnabled,activeNotes,
 transport,
 latchOn,
 isSeqPreview:()=>seqPreview,
 setSeqPreview:value=>{seqPreview=value},
 getActiveSeqStep:()=>activeSeqStep,
 setActiveSeqStep:value=>{activeSeqStep=value},
 performanceArp,
 workletGenerators,
 onUnavailable:announceArpsUnavailable,
 tempoClock:clockFollow,
 drumGrid:()=>phaseLocked(transport.getState())?drumGrid():null,
 alignDrumTransport:()=>{
  if(!drum.running)return;
  drumStop({resetStep:true});
  drumStart();
 }
}));
function applyDrumKit(value){
 drumKit=validateDrumKit(value);
 refreshDrumTuningUi();
}
function setDrumKitState(value){
 drumKit=validateDrumKit(value);
 refreshPresetDirty();
}
/** SID 4–6 model and bus filter (kit or groove rows): engines and drum buses together, sent to the chips. */
function applyDrumSidRows(rows){
 rows.forEach((sid,bus)=>{
  const chip=drumChipForBus(bus);
  const modelChanged=engines[chip].model!==sid.model;
  engines[chip].model=sid.model;
  engines[chip].filter={...sid.filter};
  drumBuses[bus].filter={...sid.filter};
  if(modelChanged&&sidAudio?.setChipModel)sidAudio.setChipModel(chip,sid.model).catch(()=>{});
  drumChipFilterStamp[chip]='';
  applyDrumChipFilter(chip);
 });
}
// User kits (drum kits plan K9): kept in localStorage next to the factory kits. A read
// error keeps an empty list and is remembered, so later saves fail loudly instead of
// overwriting a bank that could not be read.
let userDrumKits=[],userKitStorageError=null;
try{userDrumKits=readUserKits(localStorage)}
catch(error){userKitStorageError=error.message||String(error)}
function allDrumKits(){
 return [...FACTORY_DRUM_KITS,...userDrumKits];
}
/** Every user kit write goes here; throws (nothing changes) when storage can't be used. */
function saveUserKits(next){
 if(userKitStorageError)throw new Error('Drum kits can\'t be saved: local storage is unavailable ('+userKitStorageError+')');
 let storage;
 try{storage=localStorage}
 catch{throw new Error('Drum kits can\'t be saved: local storage is unavailable')}
 try{userDrumKits=writeUserKits(storage,next)}
 catch(error){
  // Name and count problems (RangeError, TypeError) speak for themselves; anything else is the browser refusing the write.
  if(error instanceof RangeError||error instanceof TypeError)throw error;
  throw new Error('Drum kits can\'t be saved: local storage is full or blocked ('+(error.message||String(error))+')');
 }
 fillDrumKitOptions();
 syncDrumKitPicker();
 return userDrumKits;
}
function userKitIndex(id){
 const index=userDrumKits.findIndex(kit=>kit.id===id);
 if(index<0)throw new RangeError('Unknown user drum kit '+id);
 return index;
}
/** The Drums chain as the FX controls hold it. It belongs to the kit (fx-chains plan X1b). */
function currentDrumsFx(){return readFxChainsFromDom().drums}
/** Sets the Drums chain from a kit, groove or draft that holds one; null leaves it as it is. */
function applyDrumsFx(fx){
 if(!fx)return;
 const chain=validateDrumsFxChain(fx);
 writeFxPartDom($,'drums',chain);
 publishFxFromDom();
 // The controls were written without events: tell the FX page to repaint.
 $('fxPanel')?.dispatchEvent(new Event('change'));
}
/** Sets the Drums trim (the pre-FX gain of the Drums chain) from a kit or groove. */
function applyDrumsTrim(trim){
 const value=validateFxTrim(trim,DEFAULT_DRUMS_TRIM_DB);
 if(Number($(FX_TRIM_ID.drums).value)===value)return;
 $(FX_TRIM_ID.drums).value=String(value);
 publishFxFromDom();
 $('fxPanel')?.dispatchEvent(new Event('change'));
}
function currentKitDefinition(id,name){
 return kitFromCurrent({id,name,drumKit,engines,drumLfos:drumLfoStates,fx:currentDrumsFx()});
}
/** Saves the current lanes, SID 4–6 settings and drum LFOs as a new user kit; returns it. */
function saveCurrentKitAs(name){
 const kit=currentKitDefinition(newUserKitId(),name);
 saveUserKits([...userDrumKits,kit]);
 drumKit=validateDrumKit({...drumKit,name:kit.name});
 markKitLoaded();
 refreshPresetDirty();
 return kit;
}
/** Saves the current settings over a user kit, keeping its id and name. */
function saveCurrentKitOver(id){
 const index=userKitIndex(id);
 const kit=currentKitDefinition(id,userDrumKits[index].name);
 saveUserKits(userDrumKits.map((old,i)=>i===index?kit:old));
 drumKit=validateDrumKit({...drumKit,name:kit.name});
 markKitLoaded();
 refreshPresetDirty();
 return kit;
}
function renameUserKit(id,name){
 const index=userKitIndex(id);
 const oldName=userDrumKits[index].name;
 const next=saveUserKits(userDrumKits.map((old,i)=>i===index?{...old,name:cleanPresetName(name)}:old));
 const kit=next[index];
 if(drumKit.name===oldName){drumKit=validateDrumKit({...drumKit,name:kit.name});refreshPresetDirty()}
 return kit;
}
/** Removes a user kit. The current drums stay as they are (the readout then shows "<name> *"). */
function deleteUserKit(id){
 const index=userKitIndex(id);
 saveUserKits(userDrumKits.filter((_,i)=>i!==index));
 refreshPresetDirty();
}
/** Adds the kits in a kit or bank file; applies none. Returns {added,replaced,renamed}. */
function importUserKits(text){
 const {kits:imported}=parseKitFileText(text);
 const {kits,replaced,renamed}=mergeImportedKits(userDrumKits,imported);
 saveUserKits(kits);
 return {added:imported.length-replaced.length,replaced,renamed};
}
/**
 * Applies a factory or user drum kit (src/drum-kits.js): lanes, SID 4–6 model and bus
 * filter, the drum LFOs and the Drums trim. Pan stays. Same fields a preset load writes;
 * no transport restart, so a running pattern keeps its place.
 */
function applyKitById(id){
 const kit=findKit(id,allDrumKits());
 if(!kit)throw new RangeError('Unknown drum kit '+id);
 if(!keepDraftsForLoad({replaces:['kit']})){syncDrumKitPicker();return false}
 applyKitDefinition(kit);
 markKitLoaded();
 traceStudio('drum-kit',{id});
 return true;
}
function applyKitDefinition(kit){
 const patch=kitPatch(kit);
 drumKit=validateDrumKit(patch.drumKit);
 applyDrumSidRows(patch.engines);
 patch.drumLfos.forEach((row,i)=>Object.assign(drumLfoStates[i],row));
 applyDrumsFx(patch.fx);
 applyDrumsTrim(patch.trim);
 enginePanelsUi?.render();
 refreshDrumTuningUi();
 drumPanelUi.render();
 updateModulation();
 refreshPresetDirty();
}
/** {id, edited} for the current drum kit, or null when its name matches no factory or user kit. */
function currentDrumKitMatch(){
 return matchKit(drumKit,engines,drumLfoStates,allDrumKits(),currentDrumsFx());
}
// Drafts (drafts plan D3, D4): one store for the Preset and Kit libraries.
const draftStore=createDraftStore(()=>window.localStorage);
const DRAFT_TEXT={
 kitNotKept:'Your kit changes can’t be kept as a draft (browser storage is full or unavailable). Load anyway and lose them?',
 grooveNotKept:'Your pattern changes can’t be kept as a draft (browser storage is full or unavailable). Load anyway and lose them?',
 sequenceNotKept:'Your step changes can’t be kept as a draft (browser storage is full or unavailable). Load anyway and lose them?',
 draftGone:'That draft is no longer kept'
};
// The drums as last loaded or saved, to tell whether they changed since (drafts plan D4).
// null after loading a kit draft: that kit counts as changed until it is saved or replaced.
let kitBaseline=null;
const kitContent=()=>JSON.stringify(currentKitDefinition('current','current'));
function markKitLoaded(){kitBaseline=kitContent()}
function kitChanged(){return kitBaseline===null||kitContent()!==kitBaseline}
/**
 * Before a load replaces `replaces` (kinds): keeps a groove draft when the pattern or kit
 * changed, else a kit draft when the drums changed, unless a wider draft from the same load
 * holds them (decision 3). The Preset library keeps its own draft and passes whether it
 * changed. False when a draft couldn't be kept and the person chose to keep what they have.
 */
function keepDraftsForLoad({replaces,presetChanged=false,presetHasKit=false,presetHasPattern=false}){
 const kinds=draftsForLoad({replaces,presetChanged,presetHasKit,presetHasPattern,kitChanged:kitChanged(),grooveChanged:grooveChanged()});
 if(kinds.includes('groove')){
  try{
   const groove=currentGroove();
   draftStore.keep({kind:'groove',name:groove.name,data:{groove}});
   return true;
  }catch{return window.confirm(DRAFT_TEXT.grooveNotKept)}
 }
 if(!kinds.includes('kit'))return true;
 try{
  draftStore.keep({kind:'kit',name:drumKit.name,data:{kit:currentKitDefinition(newUserKitId(),drumKit.name)}});
  return true;
 }catch{return window.confirm(DRAFT_TEXT.kitNotKept)}
}
function kitDraft(id){
 const draft=draftStore.list('kit').find(row=>row.id===id);
 if(!draft)throw new RangeError(DRAFT_TEXT.draftGone);
 return draft;
}
/** Loads a kit draft as the current, unsaved drums; it leaves Drafts. False when canceled. */
function applyKitDraft(id){
 const draft=kitDraft(id);
 if(!keepDraftsForLoad({replaces:['kit']}))return false;
 applyKitDefinition(draft.data.kit);
 kitBaseline=null;
 try{draftStore.remove(id)}catch{/* stays in Drafts; loading it again does no harm */}
 traceStudio('drum-kit-draft',{id});
 return true;
}
/** Saves a kit draft as a user kit named `name`; the current drums stay as they are. */
function saveKitDraft(id,name){
 const draft=kitDraft(id);
 const kit={...draft.data.kit,id:newUserKitId(),name:cleanPresetName(name)};
 saveUserKits([...userDrumKits,kit]);
 try{draftStore.remove(id)}catch{/* saved; the draft row stays until storage works */}
 return userDrumKits.find(saved=>saved.id===kit.id)??kit;
}
// Kit picker (K3, K9): factory kits, then My kits. An edited or unknown kit shows as a
// disabled "<name> *" option, so choosing any listed kit (even the same one) applies it.
const CURRENT_KIT_OPTION='__current';
const drumKitSelect=$('drumKit');
// Group labels: strings kept together for later localization.
const KIT_GROUP_LABELS={factory:'Factory kits',user:'My kits'};
function kitOptionGroup(label,kits){
 const group=document.createElement('optgroup');
 group.label=label;
 group.append(...kits.map(kit=>{
  const option=document.createElement('option');
  option.value=kit.id;option.textContent=kit.name;
  return option;
 }));
 return group;
}
/** Factory kits, then "My kits" when there are any. syncDrumKitPicker adds the "<name> *" option. */
function fillDrumKitOptions(){
 if(!drumKitSelect)return;
 const groups=[kitOptionGroup(KIT_GROUP_LABELS.factory,FACTORY_DRUM_KITS)];
 if(userDrumKits.length)groups.push(kitOptionGroup(KIT_GROUP_LABELS.user,userDrumKits));
 drumKitSelect.replaceChildren(...groups);
}
function syncDrumKitPicker(){
 if(!drumKitSelect)return;
 const match=currentDrumKitMatch();
 let current=drumKitSelect.querySelector('option[value="'+CURRENT_KIT_OPTION+'"]');
 if(match&&!match.edited){
  current?.remove();
  drumKitSelect.value=match.id;
 }else{
  if(!current){
   current=document.createElement('option');
   current.value=CURRENT_KIT_OPTION;current.disabled=true;
   drumKitSelect.prepend(current);
  }
  current.textContent=drumKit.name+' *';
  drumKitSelect.value=CURRENT_KIT_OPTION;
 }
 drumKitSelect.dispatchEvent(new Event('drum-kit-state'));
}
fillDrumKitOptions();
// Kit library dialog (K10): the Kits… button next to the Kit readout.
guard.part('Drum kit library',()=>mountDrumKitLibrary({
 $,
 getFactoryKits:()=>FACTORY_DRUM_KITS,
 getUserKits:()=>userDrumKits,
 getMatch:currentDrumKitMatch,
 getCurrentName:()=>drumKit.name,
 getStorageError:()=>userKitStorageError,
 applyKit:applyKitById,
 saveAs:saveCurrentKitAs,
 saveOver:saveCurrentKitOver,
 rename:renameUserKit,
 remove:deleteUserKit,
 importText:importUserKits,
 getDrafts:()=>draftStore.list('kit'),
 applyDraft:applyKitDraft,
 saveDraft:saveKitDraft,
 clearDrafts:()=>draftStore.clear('kit')
}));
markKitLoaded();
drumKitSelect?.addEventListener('change',()=>{
 if(drumKitSelect.value!==CURRENT_KIT_OPTION&&findKit(drumKitSelect.value,allDrumKits()))applyKitById(drumKitSelect.value);
});
// ▲ ▼ next to the Kit readout: step through factory then user kits to audition them; a
// running pattern keeps its place. From an edited kit, the step starts at the kit it came from.
function stepDrumKit(delta){
 const id=stepLibraryId(allDrumKits().map(kit=>kit.id),currentDrumKitMatch()?.id,delta);
 if(id)applyKitById(id);
}
$('drumKitPrev')?.addEventListener('click',()=>stepDrumKit(-1));
$('drumKitNext')?.addEventListener('click',()=>stepDrumKit(1));
drumSlotVoiceUi=guard.part('Drum sound panels',()=>mountDrumSlotVoicePanels({
 $,
 getDrumKit:()=>drumKit,
 setDrumKit:setDrumKitState,
 factoryPresets:FACTORY_PRESETS,
 formatControlValue,
 onKitStructureChange:refreshDrumTuningUi,
 onActiveBusChange:busIndex=>{
  const changed=busIndex!==activeDrumBusIndex;
  activeDrumBusIndex=busIndex;
  // The drum LFO panel shows the selected SID's LFO.
  if(changed)renderDrumLfo?.();
 },
 onAfterRender:()=>enginePanelsUi?.renderDrumBusPanels?.(),
 bindHelp:root=>mountHelpTriggers($,{openHelp:helpUi.openHelp,root}),
}),{render(){},syncFromKit(){},selectBus(){},getActiveBusIndex:()=>0,getHatEditLane:()=>'ch',setHatEditLane(){}});
({renderDrumLfo}=mountDrumLfoPanel({
 $,drumLfoStates,getActiveIndex:()=>activeDrumBusIndex,lfoTargetNames:LFO_TARGET_LABELS,syncedRates,
 getLfoTargets:index=>drumLfoTargetsForKit(drumSidWaveforms(index)),
 onChange:()=>{updateModulation();syncModulationUiLoop();refreshPresetDirty()},
 bindHelp:root=>mountHelpTriggers($,{openHelp:helpUi.openHelp,root})
}));
drumPanelUi=guard.part('Drum pattern',()=>mountDrumPanel({
 $,
 help$: $,
 getDrumSequence:()=>transport.drumSequence,
 setDrumSequence:value=>{transport.setDrumGrid(validateDrumSequence(value).grid)},
 getDrumKit:()=>drumKit,
 setDrumKit:setDrumKitState,
 triggerDrumLane:auditionDrumLane,
 getDrumMix:()=>{const {mute,solo}=transport.drum;return {mute,solo}},
 isLaneAudible:lane=>transport.drumLaneAudible(lane),
 setDrumMute:(lane,on)=>transport.setDrumMute(lane,on),
 setDrumSolo:(lane,on)=>transport.setDrumSolo(lane,on),
 onPatternChange:()=>refreshPresetDirty()
}),{render(){},setActiveStep(){},syncMix(){}});
// UI v2 drum pads in the keyboard drawer (src/ui2/drum-pads.js).
$('drumPanel')?.addEventListener('drum-audition',event=>{
 const lane=event.detail?.lane;
 if(['kick','sn','ch','oh'].includes(lane))auditionDrumLane(lane);
});
const fxDcBlock=mountFxDcBlockPref($,{onChange:enabled=>sidAudio?.setDcBlock?.(enabled)});
const fxAlign=mountFxAlignPref($,{onChange:enabled=>sidAudio?.setFxAlign?.(enabled)});
// Prefs: play every SID as an 8580. Re-initializes the chips, so notes stop and
// per-chip gains and mutes are re-sent.
const force8580=mountForce8580Pref($,{onChange:async enabled=>{
 const audio=sidAudio;
 traceStudio('force-8580',{enabled});
 if(!audio?.setForceModel||sidEngineBusy())return;
 try{
  clearQueuedKeys();panic('force-8580');transport.clearNotes();
  await audio.setForceModel(enabled?8580:null);
  if(audio!==sidAudio)return;
  syncEnginePans();syncSynthSidMutes();
 }catch(error){$('force8580Status').textContent='Could not apply: '+String(error.message||error)+'. Restart audio to apply.'}
}});
function forcedSidModel(){return force8580.model}
// Prefs → Audio engine → Output device: setSinkId on the engine's context (no restart).
// Prefs → Audio engine → Outputs: stereo mix, or synth on 1–2 and drums on 3–4 (re-checked when the device changes).
const outputLayout=mountOutputLayoutPref($,{getEngine:()=>sidAudio,onChange:snapshot=>traceStudio('output-layout',snapshot)});
const audioOutput=mountAudioOutputPref($,{onChange:snapshot=>{traceStudio('audio-output',snapshot);outputLayout.apply()}});
// Prefs → Audio engine → Buffer size: a latencyHint for the next context; a change restarts the engine.
const audioBuffer=mountAudioBufferPref($,{
 canRestart:()=>!(sidEngineBusy()||recordBusy||sidRecorder?.recording||outputDiagnosticRestart.disabled),
 engineRunning:()=>Boolean(sidAudio),
 restart:()=>outputDiagnosticRestart.click(),
 onChange:snapshot=>traceStudio('audio-buffer',snapshot)
});
// Prefs → Audio engine → Sample rate: a sampleRate for the next context; a change restarts the engine.
const audioSampleRate=mountAudioSampleRatePref($,{
 canRestart:()=>!(sidEngineBusy()||recordBusy||sidRecorder?.recording||outputDiagnosticRestart.disabled),
 engineRunning:()=>Boolean(sidAudio),
 restart:()=>outputDiagnosticRestart.click(),
 onChange:snapshot=>traceStudio('audio-sample-rate',snapshot)
});
const releaseSilence=mountReleaseSilencePref($,{onChange:enabled=>sidAudio?.setReleaseSilence?.(enabled)});
function syncWorkletGameArpReport(){
 const prior=audioTiming.workletGameArp??{};
 audioTiming.workletGameArp={...prior,reason:arpsUnavailableReason(audioTiming.sequencerModules),active:workletGenerators.unavailable()===null,playing:workletRunning()};
}
function receiveGeneratorReport(event){
 applyWorkletReport(event);
 const prior=audioTiming.workletGameArp??{};
 const skipped={...(prior.skipped??{})};
 for(const [reason,count] of Object.entries(event.counts?.skipped??{}))skipped[reason]=(skipped[reason]??0)+count;
 const sync=CLOCK_NAMES.reduce((total,clock)=>{
  const stats=event.sync?.[clock];
  if(!stats)return total;
  return {syncs:total.syncs+stats.syncs,shiftMaxMs:Math.max(total.shiftMaxMs,stats.shiftMax/event.sampleRate*1000),skipped:total.skipped+stats.skipped};
 },{syncs:prior.syncs??0,shiftMaxMs:prior.shiftMaxMs??0,skipped:prior.syncSkipped??0});
 audioTiming.workletGameArp={...prior,steps:(prior.steps??0)+(event.counts?.steps??0),notes:(prior.notes??0)+(event.counts?.notes??0),
  skipped,syncs:sync.syncs,shiftMaxMs:sync.shiftMaxMs,syncSkipped:sync.skipped,dropped:(prior.dropped??0)+(event.dropped??0),
  leadMs:event.lead!==null&&event.lead!==undefined?event.lead/event.sampleRate*1000:prior.leadMs??null,
  error:event.error??prior.error??null,playing:workletRunning()};
 if(event.error)traceStudio('worklet-game-arp-error',{error:event.error});
 if(event.events?.length&&sidAudio){
  const audioNowSec=sidAudio.context.currentTime,pageNowMs=performance.now();
  for(const [kind,note,source,frame] of event.events){
   studioTrace.add(kind==='on'?'note-on':'note-off',{atMs:pageNowMs-(audioNowSec-frame/event.sampleRate)*1000,note,source,player:'worklet',frame});
  }
 }
 if($('audioTimingDetails').open)updateAudioTimingReport();
}
const CLOCK_NAMES=['root','game'];
// Step G2: who turns note calls into SID 1–6 writes. The worklet, once it reports that it can;
// it makes the same writes as the page's controller, applied at block start.
let noteControllers=null;
function noteControllerOptions(){
 const inst=performanceInstrument.getState();
 return {voiceCount:inst.voiceCount,unisonCount:inst.unisonCount,mode:inst.mode,detune:inst.detune,velocityAmount:inst.velocity/100,
  onDrumNoteEvicted:note=>clearDrumOwnersForMidiNote(note),liveGetter:voiceSettingsForSlot};
}
function syncNoteControllerReport(){
 const prior=audioTiming.noteController??{};
 audioTiming.noteController={...prior,active:Boolean(sidController?.worklet)};
}
function selectNoteController(){
 if(!sidController||!noteControllers)return;
 const worklet=noteControllers.supported(audioTiming.sequencerModules);
 if(Boolean(sidController.worklet)!==worklet){
  // Release every note through the old controller first: one writer at a time. What was
  // playing carries on through the new one (the switch can land just after Seq or Preview
  // starts, when the worklet reports in after page load).
  const playback=capturePlayback();
  panic('note-controller-switch');
  sidController=noteControllers[worklet?'worklet':'direct'](noteControllerOptions());
  traceStudio('note-controller',{worklet});
  updateModulation();
  resumePlayback(playback);
 }
 syncNoteControllerReport();
}
/** A key held, or Preview pressed, before the audio thread could play the arps: they start now. */
function playWaitingArps(){
 if(arpsPlaying()&&!workletRunning())restartGenerators({keepStep:true});
}
/** The worklet can play the drums; else the page's timer does (worklet-clock.js). */
function drumsOnAudioClock(){return drumsPageClockReason(audioTiming.sequencerModules)===null}
function syncWorkletDrumTimingReport(){
 audioTiming.workletDrumTiming={reason:drumsPageClockReason(audioTiming.sequencerModules),active:drumsOnAudioClock(),playing:drum.running&&drum.worklet};
}
syncWorkletDrumTimingReport();
({drumStart,drumStop,drumRestartIfRunning,drumGrid}=mountDrumPerformance({
 $,drum,
 transport,
 triggerDrumStep,
  stopDrumVoices,
 refreshPresetDirty,
 onStep:index=>{drumPanelUi.setActiveStep(index);midiPadSequencer?.setPlayhead(index)},
 shadow:drumShadow,
 onGridSync:()=>syncToDrums(),
 tempoClock:clockFollow,
 workletDrums:()=>Boolean(sidAudio)&&drumsOnAudioClock(),
 arpGrid:()=>phaseLocked(transport.getState())?generatorGrid():null,
 onTransportChange:running=>{performanceDrum.setRunning(running);syncWorkletDrumTimingReport()},
 onDrumStart:()=>{
  if(performanceArp.gameOn&&seqPreview){
   game.step=0;
   gameRestart();
  }
 }
}));
function toggleDrumTransport(){
 if(drum.running)drumStop();
 else drumStart();
 refreshPresetDirty();
}
guard.part('Generator buttons',()=>mountGeneratorLeds($,{performanceArp,performanceDrum,toggleDrumTransport,onGeneratorToggle:()=>refreshPresetDirty()}));
// Groove library (drafts plan D5): the user grooves, kept next to the user kits.
let userGrooves=[],userGrooveStorageError=null;
try{userGrooves=readUserGrooves(localStorage)}
catch(error){userGrooveStorageError=error.message||String(error)}
// The groove the pattern came from: its My grooves id (null after a file or preset load) and
// name (null: the kit's name), and the pattern and kit as loaded or saved, to tell changes.
// grooveBaseline null after loading a groove draft: it counts as changed until saved or replaced.
let currentGrooveId=null,currentGrooveName=null,grooveBaseline='';
/** The current pattern and kit as a groove (what Export and Save as… write). */
function currentGroove(name=currentGrooveName??drumKit.name){
 return buildDrumGroove({
  name,
  drumSequence:validateDrumSequence(transport.drumSequence),
  drumKit:validateDrumKit(drumKit),
  drumEngine:engines[3],
  drumLfos:drumLfoRowsForSave(),
  drumSids:[3,4,5].map(chip=>({model:engines[chip].model,filter:{...engines[chip].filter}})),
  drumFx:currentDrumsFx()
 });
}
const grooveContent=()=>JSON.stringify(currentGroove('groove'));
/** After a groove or a preset with drums is loaded, or a groove saved: the new starting point. */
function markGrooveLoaded({id=null,name=null}={}){
 currentGrooveId=id;currentGrooveName=name;
 grooveBaseline=grooveContent();
}
function grooveChanged(){return grooveBaseline===null||grooveContent()!==grooveBaseline}
function saveUserGrooves(next){
 if(userGrooveStorageError)throw new Error('Grooves can\'t be saved: local storage is unavailable ('+userGrooveStorageError+')');
 let storage;
 try{storage=localStorage}
 catch{throw new Error('Grooves can\'t be saved: local storage is unavailable')}
 try{userGrooves=writeUserGrooves(storage,next)}
 catch(error){
  if(error instanceof RangeError||error instanceof TypeError)throw error;
  throw new Error('Grooves can\'t be saved: local storage is full or blocked ('+(error.message||String(error))+')');
 }
 syncGrooveStepButtons();
 return userGrooves;
}
function userGrooveIndex(id){
 const index=userGrooves.findIndex(groove=>groove.id===id);
 if(index<0)throw new RangeError('Unknown groove '+id);
 return index;
}
/** Loads a groove (from My grooves or a file); false when the person chose to keep the current one. */
function loadGroove(groove,{id=null}={}){
 if(!keepDraftsForLoad({replaces:['kit','groove']}))return false;
 applyDrumGroove(groove);
 markGrooveLoaded({id,name:groove.name});
 traceStudio('drum-groove',{id});
 return true;
}
/** Factory grooves, then My grooves: the Groove library's order, and groove ▲ ▼'s. */
function allGrooves(){
 return [...FACTORY_GROOVES,...userGrooves];
}
/** Loads a factory groove or one of My grooves by id. */
function loadGrooveById(id){
 const groove=allGrooves().find(row=>row.id===id);
 if(!groove)throw new RangeError('Unknown groove '+id);
 return loadGroove(groove,{id});
}
function saveGrooveAs(name){
 const groove={...currentGroove(cleanPresetName(name)),id:newUserGrooveId()};
 saveUserGrooves([...userGrooves,groove]);
 markGrooveLoaded({id:groove.id,name:groove.name});
 return groove;
}
function saveGrooveOver(id){
 const index=userGrooveIndex(id);
 const groove={...currentGroove(userGrooves[index].name),id};
 saveUserGrooves(userGrooves.map((old,i)=>i===index?groove:old));
 markGrooveLoaded({id,name:groove.name});
 return groove;
}
function renameUserGroove(id,name){
 const index=userGrooveIndex(id);
 const next=saveUserGrooves(userGrooves.map((old,i)=>i===index?{...old,name:cleanPresetName(name)}:old));
 if(currentGrooveId===id)currentGrooveName=next[index].name;
 return next[index];
}
/** Removes a user groove; the pattern keeps playing as it is. */
function deleteUserGroove(id){
 const index=userGrooveIndex(id);
 saveUserGrooves(userGrooves.filter((_,i)=>i!==index));
 if(currentGrooveId===id)currentGrooveId=null;
}
/**
 * Adds the grooves in a groove or bank file to My grooves; a file with one groove is also
 * loaded, as Import groove… always did. Returns {imported, replaced, loaded} (loaded: null when
 * nothing was to be loaded, false when the person chose to keep the current pattern).
 */
function importUserGrooves(text){
 const parsed=parseGrooveFileText(text).grooves;
 const {grooves,imported,replaced}=mergeImportedGrooves(userGrooves,parsed);
 saveUserGrooves(grooves);
 const loaded=imported.length===1?loadGroove(imported[0],{id:imported[0].id}):null;
 return {imported,replaced,loaded};
}
// Groove drafts (drafts plan D6): kept by keepDraftsForLoad, listed in the Groove library.
function grooveDraft(id){
 const draft=draftStore.list('groove').find(row=>row.id===id);
 if(!draft)throw new RangeError(DRAFT_TEXT.draftGone);
 return draft;
}
/** Loads a groove draft as the current, unsaved pattern and kit; it leaves Drafts. False when canceled. */
function applyGrooveDraft(id){
 const draft=grooveDraft(id);
 if(!keepDraftsForLoad({replaces:['kit','groove']}))return false;
 applyDrumGroove(draft.data.groove);
 markGrooveLoaded({name:draft.name});
 grooveBaseline=null;
 try{draftStore.remove(id)}catch{/* stays in Drafts; loading it again does no harm */}
 traceStudio('drum-groove-draft',{id});
 return true;
}
/** Saves a groove draft in My grooves as `name`; the current pattern stays as it is. */
function saveGrooveDraft(id,name){
 const draft=grooveDraft(id);
 const groove={...draft.data.groove,id:newUserGrooveId(),name:cleanPresetName(name)};
 saveUserGrooves([...userGrooves,groove]);
 try{draftStore.remove(id)}catch{/* saved; the draft row stays until storage works */}
 return userGrooves.find(saved=>saved.id===groove.id)??groove;
}
guard.part('Groove library',()=>mountDrumGrooveLibrary({
 $,
 getFactoryGrooves:()=>FACTORY_GROOVES,
 getUserGrooves:()=>userGrooves,
 getCurrentId:()=>currentGrooveId,
 isChanged:grooveChanged,
 getCurrentGroove:()=>currentGroove(),
 getStorageError:()=>userGrooveStorageError,
 loadGroove:loadGrooveById,
 saveAs:saveGrooveAs,
 saveOver:saveGrooveOver,
 rename:renameUserGroove,
 remove:deleteUserGroove,
 importText:importUserGrooves,
 getDrafts:()=>draftStore.list('groove'),
 applyDraft:applyGrooveDraft,
 saveDraft:saveGrooveDraft,
 clearDrafts:()=>draftStore.clear('groove')
}));
markGrooveLoaded();
// Sequence library (agents/game-sequences-plan.md): Game Arp sequences of your own. Presets keep
// their own copy of a sequence; a library load is an edit of the steps, like changing each by hand.
let userSequences=[],userSequenceStorageError=null;
try{userSequences=readUserSequences(localStorage)}
catch(error){userSequenceStorageError=error.message||String(error)}
// The library sequence the steps came from (null after a preset load or a file with several),
// and the steps and rate as loaded or saved, to tell changes.
let currentSequenceId=null,sequenceBaseline=null;
// The factory phrase the steps started from, to name a draft of them; null otherwise.
let sequenceSourceName=null;
/** The steps, length and rate on the page, as a sequence. */
function currentSequence(name){
 const known=userSequences.find(row=>row.id===currentSequenceId);
 return {name:name??known?.name??sequenceSourceName??'Sequence',length:transport.sequence.length,
  steps:transport.sequence.steps.map(step=>({...step})),rate:Number($('gameRate').value)};
}
const sequenceContent=()=>{const {length,steps,rate}=currentSequence();return JSON.stringify({length,steps,rate})};
function markSequenceLoaded(id=null,sourceName=null){currentSequenceId=id;sequenceSourceName=sourceName;sequenceBaseline=sequenceContent()}
function sequenceChanged(){return sequenceBaseline===null||sequenceContent()!==sequenceBaseline}
/**
 * A built-in phrase counts as current while the Pattern picker shows it; one the picker has no
 * name for, while the steps and Rate are still its own.
 */
function currentSequenceLibraryId(){
 const style=$('gameArpStyle').value;
 if(style!=='custom')return 'factory-'+style;
 if(currentSequenceId!==null)return currentSequenceId;
 const content=sequenceContent();
 return FACTORY_SEQUENCES.find(({style:own,length,steps,rate})=>own==='custom'&&JSON.stringify({length,steps,rate})===content)?.id??null;
}
function saveUserSequences(next){
 if(userSequenceStorageError)throw new Error('Sequences can\'t be saved: local storage is unavailable ('+userSequenceStorageError+')');
 let storage;
 try{storage=localStorage}
 catch{throw new Error('Sequences can\'t be saved: local storage is unavailable')}
 try{userSequences=writeUserSequences(storage,next)}
 catch(error){
  if(error instanceof RangeError||error instanceof TypeError)throw error;
  throw new Error('Sequences can\'t be saved: local storage is full or blocked ('+(error.message||String(error))+')');
 }
 return userSequences;
}
function userSequenceIndex(id){
 const index=userSequences.findIndex(sequence=>sequence.id===id);
 if(index<0)throw new RangeError('Unknown sequence '+id);
 return index;
}
/**
 * Before a library load replaces the steps: keeps them as a sequence draft when they were
 * changed by hand since they were loaded or saved (plan G4). An untouched built-in phrase is
 * not kept. False when the draft couldn't be kept and the person chose to keep what they have.
 */
function keepSequenceDraft(){
 if($('gameArpStyle').value!=='custom'||!sequenceChanged())return true;
 const sequence=currentSequence();
 try{draftStore.keep({kind:'sequence',name:sequence.name,data:{sequence}});return true}
 catch{return window.confirm(DRAFT_TEXT.sequenceNotKept)}
}
function sequenceDraft(id){
 const draft=draftStore.list('sequence').find(row=>row.id===id);
 if(!draft)throw new RangeError(DRAFT_TEXT.draftGone);
 return draft;
}
/** Loads a sequence draft as the current, unsaved steps; it leaves Drafts. False when canceled. */
function applySequenceDraft(id){
 const draft=sequenceDraft(id);
 if(!keepSequenceDraft())return false;
 loadSequenceSteps(draft.data.sequence);
 currentSequenceId=null;sequenceSourceName=draft.name;sequenceBaseline=null;
 try{draftStore.remove(id)}catch{/* stays in Drafts; loading it again does no harm */}
 traceStudio('game-sequence-draft',{id});
 return true;
}
/** Saves a sequence draft in My sequences as `name`; the steps on the page stay as they are. */
function saveSequenceDraft(id,name){
 const draft=sequenceDraft(id);
 const sequence={...draft.data.sequence,id:newUserSequenceId(),name:cleanPresetName(name)};
 saveUserSequences([...userSequences,sequence]);
 try{draftStore.remove(id)}catch{/* saved; the draft row stays until storage works */}
 return sequence;
}
/** Puts one of My sequences on the page. False when the person kept their changed steps. */
function loadUserSequence(sequence){
 if(!keepSequenceDraft())return false;
 loadSequenceSteps(sequence);
 markSequenceLoaded(sequence.id);
 traceStudio('game-sequence',{id:sequence.id});
 return true;
}
/** Loads a factory phrase (as the Pattern picker does) or one of My sequences by id. */
function loadSequenceById(id){
 const factory=FACTORY_SEQUENCES.find(row=>row.id===id);
 if(factory){
  if(!keepSequenceDraft())return false;
  if(factory.style==='custom')loadSequenceSteps(factory);
  else{
   $('gameArpStyle').value=factory.style;
   $('gameArpStyle').dispatchEvent(new Event('change',{bubbles:true}));
  }
  markSequenceLoaded(null,factory.name);
  traceStudio('game-sequence',{id});
  return true;
 }
 return loadUserSequence(userSequences[userSequenceIndex(id)]);
}
function saveSequenceAs(name){
 const sequence={id:newUserSequenceId(),...currentSequence(cleanPresetName(name))};
 saveUserSequences([...userSequences,sequence]);
 $('gameArpStyle').value='custom';
 markSequenceLoaded(sequence.id);
 return sequence;
}
function saveSequenceOver(id){
 const index=userSequenceIndex(id);
 const sequence={id,...currentSequence(userSequences[index].name)};
 saveUserSequences(userSequences.map((old,i)=>i===index?sequence:old));
 markSequenceLoaded(id);
 return sequence;
}
function renameUserSequence(id,name){
 const index=userSequenceIndex(id);
 return saveUserSequences(userSequences.map((old,i)=>i===index?{...old,name:cleanPresetName(name)}:old))[index];
}
/** Removes a user sequence; the steps on the page stay as they are. */
function deleteUserSequence(id){
 const index=userSequenceIndex(id);
 saveUserSequences(userSequences.filter((_,i)=>i!==index));
 if(currentSequenceId===id)currentSequenceId=null;
}
/** Adds the sequences in a sequence or bank file to My sequences; a file with one is also loaded. */
function importUserSequences(text){
 const parsed=parseSequenceFileText(text).sequences;
 const {sequences,imported,replaced}=mergeImportedSequences(userSequences,parsed);
 saveUserSequences(sequences);
 const loaded=imported.length===1?loadUserSequence(imported[0]):null;
 return {imported,replaced,loaded};
}
guard.part('Sequence library',()=>mountGameSequenceLibrary({
 $,
 getFactorySequences:()=>FACTORY_SEQUENCES,
 getUserSequences:()=>userSequences,
 getCurrentId:currentSequenceLibraryId,
 isChanged:sequenceChanged,
 getCurrentSequence:()=>currentSequence(),
 getStorageError:()=>userSequenceStorageError,
 getDrafts:()=>draftStore.list('sequence'),
 applyDraft:applySequenceDraft,
 saveDraft:saveSequenceDraft,
 clearDrafts:()=>draftStore.clear('sequence'),
 loadSequence:loadSequenceById,
 saveAs:saveSequenceAs,
 saveOver:saveSequenceOver,
 rename:renameUserSequence,
 remove:deleteUserSequence,
 importText:importUserSequences
}));
// ▲ ▼ next to Grooves…: step through factory grooves, then My grooves; there is no groove readout,
// so the name goes to the status line.
const GROOVE_STEP_TEXT={loaded:name=>'Groove: '+name};
function syncGrooveStepButtons(){
 for(const id of ['drumGroovePrev','drumGrooveNext']){const button=$(id);if(button)button.disabled=!allGrooves().length}
}
function stepGroove(delta){
 const id=stepLibraryId(allGrooves().map(groove=>groove.id),currentGrooveId,delta);
 if(id&&loadGrooveById(id))announceStatus(GROOVE_STEP_TEXT.loaded(currentGrooveName));
}
$('drumGroovePrev')?.addEventListener('click',()=>stepGroove(-1));
$('drumGrooveNext')?.addEventListener('click',()=>stepGroove(1));
syncGrooveStepButtons();
let renderKeyboard=()=>{},showScale=()=>{};
({flushQueuedKeys,clearQueuedKeys,keyDown,keyUp,renderKeyboard,showScale}=mountKeyboard({
 $,keys,names,keyboardState,audioTiming,sidEventLog,
 getSidContext:()=>sidContext,
 sidMusicalInputBlocked,armSidResume,
 hasController:()=>Boolean(sidController),
 countKeyPress(){
  sidKeys++;
  $('sidPlaybackStatus').textContent='SID key presses: '+sidKeys+' · waiting for audio samples…';
 },
 activeNotes,gameEnabled,arpEnabled,latchOn,directOwned,play,stop,restartGenerators,stopGenerators,
 performanceNote,syncChord,
 transport,
 keyboardVelocity:()=>onScreenVelocity,
 isSeqPreview:()=>seqPreview,
 getScaleState:()=>transport.scale,
 pitchInScale:note=>isPitchInScale(note,transport.scale),
 traceInput,panic,refreshPresetDirty,getArpKeyVisual:()=>arpKeyVisual,
 // A Seq preview with no key held plays from the keyboard's octave: it follows without starting again.
 octaveChanged(){syncGeneratorConfig();for(const note of chordDisplay.notes)keys.get(note)?.classList.add('chord-playing')},
 generatorsRunning:()=>generatorsRunning(),workletRunning:()=>workletRunning(),
 releaseWorkletRoot:note=>sendGenerators({action:'release-root',note})
}));
for(const id of ['scaleKey','scaleId','scaleLock']){
 $(id)?.addEventListener('change',()=>{
  showScale();renderChord();
  refreshPresetDirty();
 });
}
guard.part('Prefs dialog',()=>mountPreferencesDialog($));
// MIDI pitch bend (semitones) bends the melodic SIDs the keyboard plays; drum SIDs never bend.
let midiPitchBend=0;
function applyPitchBend(){sidController?.setPitchBend?.(midiPitchBend,routeMask(performanceRouting.keyboard))}
// MIDI mod wheel: extra vibrato depth (cents) on the same SIDs; live, never saved.
function applyModWheel(){sidAudio?.setModWheel?.(midiModWheel,routeMask(performanceRouting.keyboard))}
// Aftertouch route controls (Modulation → Aftertouch; the LFOs header in UI v2): two target
// pickers (LFO targets without Volume) and amounts −100…+100 %.
function syncAftertouchControls(){
 aftertouchState.routes.forEach((route,i)=>{
  const target=$('atTarget'+(i+1)),amount=$('atAmount'+(i+1)),out=$('atAmount'+(i+1)+'Value');
  if(target)target.value=route.target;
  if(amount)amount.value=String(Math.round(route.amount*100));
  if(out)out.textContent=Math.round(route.amount*100)+'%';
 });
}
function readAftertouchControls(){
 aftertouchState=normalizeAftertouch({routes:aftertouchState.routes.map((route,i)=>({
  target:$('atTarget'+(i+1))?.value??route.target,
  amount:Number($('atAmount'+(i+1))?.value??route.amount*100)/100
 }))});
 syncAftertouchControls();
 if(midiPressure>0&&!pressureArmed&&routesMovePitch(aftertouchState.routes))pressureArmed=true;
 refreshPresetDirty();
 updateModulation();
}
for(let i=1;i<=2;i++){
 const target=$('atTarget'+i);
 if(target&&!target.options.length)for(const id of AFTERTOUCH_TARGETS){
  const option=document.createElement('option');
  option.value=id;option.textContent=LFO_TARGET_LABELS[id]??id;
  target.append(option);
 }
 target?.addEventListener('change',readAftertouchControls);
 $('atAmount'+i)?.addEventListener('input',readAftertouchControls);
}
syncAftertouchControls();
// Aftertouch: the worklet applies filter and pitch routes on the audio clock; page-side
// routes (pulse, ADSR…) refresh the live voices at most once per frame.
function applyPressure(){sidAudio?.setAftertouch?.(midiPressure,routeMask(performanceRouting.keyboard))}
function setMidiPressure(pressure){
 midiPressure=pressure;
 // Vibrato runs from note-on: once pressure arrives with a pitch route, melodic notes start it.
 if(pressure>0&&!pressureArmed&&routesMovePitch(aftertouchState.routes)){pressureArmed=true;updateModulation()}
 applyPressure();
 if(pressureFrame===null&&aftertouchState.routes.some(route=>route.amount&&PAGE_AFTERTOUCH_TARGETS.includes(route.target)))
  pressureFrame=requestAnimationFrame(()=>{pressureFrame=null;updateModulation()});
}
function setMidiModWheel(cents){
 midiModWheel=cents;
 // Vibrato runs from note-on: once the wheel has moved, melodic notes start it
 // (at their own depth, often 0) so the wheel also reaches notes already held.
 if(cents>0&&!modWheelArmed){modWheelArmed=true;updateModulation()}
 applyModWheel();
}
$('keyboardRoute')?.addEventListener('change',applyPitchBend);
$('keyboardRoute')?.addEventListener('change',applyModWheel);
$('keyboardRoute')?.addEventListener('change',applyPressure);
// MIDI knobs move the focused SID's sliders (Track ◀ ▶: SID 1, 2, 3, All; on the DRUMS page SID 4, 5, 6, All drums).
let midiKnobsActive=false;
const midiKnobs=createMidiKnobControl({
 findInput:(chip,param)=>findKnobSlider(document,chip,param),
 schedule:fn=>requestAnimationFrame(fn),
 getFocusSet:()=>$('workspace')?.dataset?.tab==='drum'?'drums':'synth',
 // Prefs → Knob pickup (MIDI settings, on by default).
 pickup:()=>midiInput?.settings.state.knobPickup!==false,
 onFocus:focus=>{paintMidiKnobs();announceStatus('Knobs 1–8 → '+focus.label)},
 // Pickup: say once which way to turn a knob that has not reached its slider yet.
 onWaiting:(key,input,direction)=>announceStatus((input.getAttribute('aria-label')||'Knob')+': turn the knob '+direction
  +' to '+(input.getAttribute('aria-valuetext')||input.value)+' to take over'),
 // The Launchkey screen (Prefs) shows the slider a knob moved: its name and the value the fader shows.
 onWrite:(key,input)=>{
  const lcd=midiInput?.lcd;
  if(!lcd)return;
  const param=/^\d+:(.+)$/.exec(key)?.[1];
  // Focus All writes each SID in turn: name the range ("SID1-3 Cutoff"), not the last SID.
  lcd.show({name:lcdKnobLabel(input.getAttribute('aria-label')||'',midiKnobs.focusChips),value:input.getAttribute('aria-valuetext')||input.value,
   pot:param?KNOB_PARAMS.indexOf(param):null});
 }
});
// MIDI buttons (Launchkey Play, Stop, Record, Loop, pads ▲ ▼ ▶): the on-screen controls' own paths.
const midiButtons=createMidiButtonActions({
 $,
 drums:{running:()=>drum.running,toggle:toggleDrumTransport},
 seqPreview:()=>seqPreview,
 toggleLatch:()=>{
  if(performanceArp.set({latchOn:!performanceArp.latchOn}))refreshPresetDirty();
  announceStatus('Latch '+(performanceArp.latchOn?'on':'off'));
 },
 activateTab:name=>activateEditorTab($,name)
});
// Status footer for the transport buttons (the patch buttons announce through the patch library).
for(const [action,text] of [['transport-play','Playing: pattern and drums'],['transport-stop','Stopped']]){
 const press=midiButtons[action];
 midiButtons[action]=()=>{press();announceStatus(text)};
}
function paintMidiKnobs(){
 paintMidiFocus(document,midiKnobsActive?midiKnobs.focusChips:[]);
 const status=$('midiKnobStatus');
 if(status)status.textContent=knobStatusText(midiKnobsActive,midiKnobs.focusLabel);
 // Map mode tags the knobs on the focused SID.
 midiMap?.refresh();
}
// MIDI map mode: the current controller's own mappings, cached until they change.
const midiMapLast=new Map();
let midiMapping={profile:null,list:[]};
function midiMappingsFor(profile){
 if(!profile)return [];
 if(midiMapping.profile!==profile)midiMapping={profile,list:midiInput.settings.profileSettings(profile).mappings};
 return midiMapping.list;
}
function handleMappedCc(msg,profile){
 if(midiMap?.learn(msg.channel,msg.controller))return true;
 const mapping=midiMappingsFor(profile).find(m=>(m.msg??'cc')==='cc'&&m.channel===msg.channel&&m.cc===msg.controller);
 if(!mapping)return false;
 applyMapping(mapping,msg.value,{doc:document,knobs:midiKnobs,last:midiMapLast});
 return true;
}
// Notes: learned in map mode (pads or buttons that send notes, e.g. a Components custom mode);
// a mapped note presses its control on note-on (velocity as the value) and releases on note-off.
function handleMappedNote(msg,profile){
 const pressed=msg.kind==='note-on';
 if(midiMap?.learn(msg.channel,msg.note,{msg:'note',pressed}))return true;
 const mapping=midiMappingsFor(profile).find(m=>m.msg==='note'&&m.channel===msg.channel&&m.cc===msg.note);
 if(!mapping)return false;
 const lane=/^pad:([a-z]+)$/.exec(mapping.key)?.[1];
 if(lane){
  // A note mapped to a drum pad plays its lane at the note's velocity, as the controller's pads do.
  if(pressed&&msg.velocity>0&&!sidMusicalInputBlocked())auditionDrumLane(lane,{velocity:msg.curvedVelocity??msg.velocity});
  return true;
 }
 applyMapping(mapping,pressed?msg.velocity:0,{doc:document,knobs:midiKnobs,last:midiMapLast});
 return true;
}
const midiInput=guard.part('MIDI',()=>mountMidiInput({
 $,traceInput,keyDown,keyUp,isBlocked:sidMusicalInputBlocked,
 pitchPhysicallyHeld:note=>transport.isHeld(note)||directOwned.has(note),
 onPitchBend:semitones=>{midiPitchBend=semitones;applyPitchBend()},
 // Drum pads play a lane as the on-screen pads do.
 // velocity after the controller's curve (Prefs).
 onDrumHit:(lane,velocity)=>{if(!sidMusicalInputBlocked())auditionDrumLane(lane,{velocity})},
 onPressure:setMidiPressure,
 onControl:(control,value)=>handleMidiControl(control,value,{knobs:midiKnobs,setModWheel:setMidiModWheel,buttons:midiButtons}),
 onProfile:profile=>{midiKnobsActive=profileHasKnobs(profile);paintMidiKnobs();paintMidiMapPrefs();midiMap?.refresh()},
 onCc:handleMappedCc,
 clockListening:()=>tempoSource==='midi-clock',
 // Devices plugged in or out, for the activity log.
 onDevice:port=>{if(port)traceStudio('midi-device',{name:port.name||port.id,type:port.type,state:port.state,connection:port.connection})},
 onPorts:list=>{
  const ids=new Set(list.map(port=>port.id));
  for(const id of clockPortIds)if(!ids.has(id))clockPorts.drop(id);
  clockPortIds=ids;
  clockPortPref.setPorts(list);
 },
 onNote:handleMappedNote,
 onRealtime:(bytes,at,port)=>{
  // Only the clock port's messages (Auto: the first input sending clock) reach the follower.
  if(!clockPorts.accept(port,bytes,at))return;
  // The Prefs status lines: about once per quarter note, and on start, continue and stop.
  if(clockFollow.message(bytes,at)&&(bytes[0]!==0xf8||++clockMessages%24===0)){
   tempoSourcePref.refresh();
   clockPortPref.refresh();
   syncMasterTempo();
  }
 },
 // Launchkey DAW mode (Prefs): status for now; the pad sequencer and lights build on it.
 onDawPad:(note,velocity)=>midiPadSequencer?.pad(note,velocity),
 onDawState:state=>{
  announceDawChange(midiDawState,state);
  midiDawState=state;
  midiPadSequencer?.setActive(state.active&&state.padMode==='session');
  midiDrumPadLights?.setActive(state.active&&state.padMode==='drum');
  paintMidiDawStatus();
 }
}),{profile:null,daw:null,lcd:null,releaseAll(){},syncClockListeners(){},settings:{profileSettings:()=>({mappings:[]}),setProfileSettings(){}}});
// Session-layout pads edit the drum grid through the cells' own tap path.
let midiDawState={active:false,padMode:'unknown',message:''};
// Status footer: DAW mode on/off, the pad layout, and connection problems (not every status refresh).
function announceDawChange(before,state){
 if(state.active!==before.active)announceStatus(state.active?'Launchkey DAW mode on: pad lights':'Launchkey DAW mode off');
 else if(state.active&&state.padMode!==before.padMode&&state.padMode!=='unknown'){
  announceStatus('Launchkey pads: '+(state.padMode==='session'?'step sequencer ('+LANE_LABELS[midiPadSequencer?.lane??'kick']+'; ▲ ▼ change lane)'
   :state.padMode==='drum'?'drums':state.padMode));
 }
 if(state.message!==before.message&&/^(No DAW port|Parameter readout needs)/.test(state.message))announceStatus(state.message);
}
function paintMidiDawStatus(){
 const line=$('midiDawStatus');
 if(!line)return;
 const state=midiDawState;
 line.textContent=state.message+(state.active?' Pad layout: '+state.padMode+(midiPadSequencer?.active?' (step sequencer, '+LANE_LABELS[midiPadSequencer.lane]+' lane; ▲ ▼ select the lane)':'')+'.':'');
}
midiPadSequencer=createPadSequencer({
 send:bytes=>midiInput.daw?.send(bytes),
 getGrid:()=>transport.drumSequence?.grid,
 isAudible:lane=>transport.drumLaneAudible(lane),
 toggleStep:(lane,step)=>document.querySelector('.drum-cell[data-lane="'+lane+'"][data-step="'+step+'"]')?.click(),
 // Every grid, mute and solo change (cells, patch loads, M/S) goes through the transport state.
 subscribe:fn=>transport.subscribe(fn),
 // The DRUMS page outlines the lane the pads edit.
 onLane:lane=>{
  if(lane)document.documentElement.dataset.padLane=lane;
  else delete document.documentElement.dataset.padLane;
  paintMidiDawStatus();
 }
});
midiDrumPadLights=createDrumPadLights({
 send:bytes=>midiInput.daw?.send(bytes),
 getDrumNotes:()=>midiInput.profile?.drumNotes??null,
 isAudible:lane=>transport.drumLaneAudible(lane),
 // Mute and solo changes go through the transport state.
 subscribe:fn=>transport.subscribe(fn)
});
// Pads ▲ ▼ change the sequencer lane while the pads are in step mode, and do nothing otherwise
// (the Launchkey never changes the patch: Edward, 2026-12-10).
for(const [action,delta] of [['lane-prev',-1],['lane-next',1]]){
 midiButtons[action]=()=>{
  if(!midiPadSequencer.active)return;
  if(midiPadSequencer.stepLane(delta))announceStatus('Pads edit: '+LANE_LABELS[midiPadSequencer.lane]);
 };
}
releaseMidiNotes=midiInput.releaseAll;
// The DRUMS page has its own knob focus (SID 4–6): repaint the outline and Prefs line when the page changes.
{
 const workspace=$('workspace');
 if(workspace&&typeof MutationObserver==='function'){
  let tab=workspace.dataset.tab;
  new MutationObserver(()=>{
   if(workspace.dataset.tab===tab)return;
   // Page changes go in the trace: a dropout entry lists what happened just before it.
   studioTrace.add('page',{tab:workspace.dataset.tab});
   const wasDrums=tab==='drum',isDrums=workspace.dataset.tab==='drum';
   tab=workspace.dataset.tab;
   if(wasDrums===isDrums||!midiKnobsActive)return;
   paintMidiKnobs();
   announceStatus('Knobs 1–8 → '+midiKnobs.focusLabel);
  }).observe(workspace,{attributes:true,attributeFilter:['data-tab']});
 }
}
// Built-in mappings, tagged in map mode: the knobs on the focused SID, and the buttons with an on-screen twin.
const PROFILE_TAG_TARGETS={record:'#recordToggle',latch:'#genLedLatch'};
const FILTER_KNOBS=['cutoff','resonance','volume'];
function midiProfileTags(){
 const profile=midiInput.profile;
 const tags=[];
 for(const control of profile?.controls??[]){
  if(control.daw)continue;
  const base={channel:control.channel||1,cc:control.cc,label:control.label??ccName(profile,control.channel,control.cc),short:control.short??''};
  if(control.action==='knob'&&KNOB_PARAMS.includes(control.param)&&midiKnobsActive){
   for(const chip of midiKnobs.focusChips)
    tags.push({...base,key:'sid'+(chip+1)+'.'+(FILTER_KNOBS.includes(control.param)?'filter.':'')+control.param});
  }else if(PROFILE_TAG_TARGETS[control.action])tags.push({...base,key:PROFILE_TAG_TARGETS[control.action]});
 }
 // The controller's drum pads play the on-screen drum pads (PADS; map targets `pad:<lane>`).
 const drumChannel=profile?.drumChannel??10;
 for(const [note,lane] of Object.entries(profile?.drumNotes??{})){
  tags.push({key:'pad:'+lane,channel:drumChannel,cc:Number(note),
   label:ccName(profile,drumChannel,Number(note),{msg:'note'}),short:ccName(profile,drumChannel,Number(note),{msg:'note',short:true})});
 }
 return tags;
}

const midiMap=createMidiMapMode({
 doc:document,win:window,toggle:$('midiMapToggle'),
 getMappings:()=>midiMappingsFor(midiInput.profile),
 setMappings:list=>{
  const profile=midiInput.profile;
  if(!profile)return;
  midiInput.settings.setProfileSettings(profile,{mappings:list});
  midiMapping={profile:null,list:[]};
  paintMidiMapPrefs();
 },
 getProfileTags:midiProfileTags,
 ccName:(channel,cc,opts)=>ccName(midiInput.profile,channel,cc,opts),
 midiState:()=>({ready:Boolean(midiInput.profile),controller:midiInput.profile?.name??'controller'})
});
function paintMidiMapPrefs(){
 const status=$('midiMapStatus'),clear=$('midiMapClearAll');
 const profile=midiInput?.profile;
 const count=profile?midiMappingsFor(profile).length:0;
 if(status)status.textContent=!profile?'Turn on MIDI input to use MIDI map.'
  :count?count+' mapped control'+(count===1?'':'s')+' for the '+profile.name+'. MAP in the top bar shows and edits them.'
  :'No mapped controls for the '+profile.name+'. Press MAP in the top bar, tap an on-screen control, then move a knob, fader or button.';
 if(clear)clear.disabled=!count;
}
$('midiMapClearAll')?.addEventListener('click',()=>{
 const profile=midiInput.profile;
 const count=profile?midiMappingsFor(profile).length:0;
 if(!count||!window.confirm('Clear all '+count+' MIDI mappings for the '+profile.name+'?'))return;
 midiInput.settings.setProfileSettings(profile,{mappings:[]});
 midiMapping={profile:null,list:[]};
 paintMidiMapPrefs();midiMap.refresh();
});
paintMidiMapPrefs();

function updateSidFilter(overrides={},engineIndex=0){
  if(!sidController)return;
  const filter={...engines[engineIndex].filter,...overrides};
  if(useAudioClockLfo)return;
  const regs=filterRegistersFromUi(filter);
  if(isDrumChip(engineIndex)){
   sidController.setFilter(drumSlotFilterRegisters(regs,0),engineIndex);
   return;
  }
  sidController.setFilter(regs,engineIndex);
}
function pushAudioModulationConfig(){
 if(!sidAudio?.setModulationConfig)return;
 const bpm=masterTempoBpm();
 sidAudio.setModulationConfig({
  bpm,
  engines:engines.map(engine=>({
   filter:{...engine.filter},
   voice:{wave:engine.voice.wave}
  })),
  lfos:[
   ...lfoState.map(lfo=>({...lfo,engines:lfo.engines??'all'})),
   // Drum LFOs run on the main thread (the worklet skips drum chips); listed for phase bookkeeping only.
   ...drumLfoStates.map((_,i)=>effectiveDrumLfoRow(i,bpm)).filter(row=>row.enabled&&row.depth)
  ],
  // Aftertouch routes: the worklet applies the filter and pitch ones (velocity plan V3).
  aftertouch:{routes:aftertouchState.routes.map(route=>({...route}))}
 });
}
function modulationBaseForEngine(chip){
 const engine=engines[chip];
 return {
  cutoff:Number(engine.filter.cutoff),resonance:Number(engine.filter.resonance),volume:Number(engine.filter.volume),
  pan:Number(engine.pan),pulse:Number(engine.voice.pulse),detune:performanceInstrument.detune,
  attack:Number(engine.voice.attack),decay:Number(engine.voice.decay),sustain:Number(engine.voice.sustain),
  release:Number(engine.voice.release),pwmDepth:Number(engine.voice.pwmDepth),pwmRate:Number(engine.voice.pwmRate)
 };
}
function modulationTargetEnabled(chipLfos,values,target,pulseActive,unisonActive){
 const active=chipLfos.some(lfo=>lfo.enabled&&lfo.depth>0);
 return ((active&&chipLfos.some(lfo=>lfo.enabled&&lfo.depth>0&&lfo.target===target))
   ||(target==='pulse'&&pulseActive&&values.pwmDepth>0))
  &&(!['pulse','pwmDepth','pwmRate'].includes(target)||pulseActive)
  &&(target!=='detune'||unisonActive);
}
function modulationPresentationRoot(input,target){
 if(!input)return null;
 return input.closest('label')??input.closest('.param-row')??null;
}
function presentModulatedSlider(root,target,baseValue,effectiveValue,enabled){
 if(!root)return;
 let input=null;
 if(root)input=root.querySelector('[data-prop="'+target+'"],input[data-filter="'+target+'"],select[data-filter="'+target+'"]');
 const container=modulationPresentationRoot(input,target);
 if(!container)return;
 const valueHost=container.querySelector('.param-values')??container;
 let baseDisplay=valueHost.querySelector('output:not(.modulated-value)');
 if(!baseDisplay){
  baseDisplay=document.createElement('output');baseDisplay.className='base-value';valueHost.append(baseDisplay);
 }
 baseDisplay.classList.add('base-value');
 const baseText=formatControlValue(target,baseValue);
 if(baseDisplay.textContent!==baseText)baseDisplay.textContent=baseText;
 let display=valueHost.querySelector('.modulated-value');
 if(!display){
  display=document.createElement('output');display.className='modulated-value';
  display.setAttribute('aria-label',target+' effective value');valueHost.append(display);
 }
 display.hidden=!enabled;
 if(input)setModulationTrack(input,baseValue,effectiveValue,enabled);
 if(enabled){
  const effectiveText=formatControlValue(target,effectiveValue);
  if(display.textContent!==effectiveText)display.textContent=effectiveText;
 }
}
// Overlay a noninteractive range thumb: the actual input retains the base value.
function setModulationTrack(input,base,effective,enabled){
 if(!input||input.type!=='range')return;
 let stack=input.parentElement;
 if(!stack?.classList.contains('slider-stack')){
  stack=document.createElement('span');stack.className='slider-stack';
  input.before(stack);stack.append(input);
 }
 let band=stack.querySelector('.modulation-band');
 if(!band){
  band=document.createElement('span');band.className='modulation-band';
  band.setAttribute('aria-hidden','true');stack.prepend(band);
 }
 const lo=Number(input.min),hi=Number(input.max);
 if(!Number.isFinite(lo)||!Number.isFinite(hi)||hi<=lo)return;
 const track=modulationTrack(base,effective,lo,hi,enabled);
 if(stack.style.getPropertyValue('--center')!==track.center)
  stack.style.setProperty('--center',track.center);
 if(band.style.getPropertyValue('--band-start')!==track.start)
  band.style.setProperty('--band-start',track.start);
 if(band.style.getPropertyValue('--band-end')!==track.end)
  band.style.setProperty('--band-end',track.end);
 band.hidden=!track.active;
}
function drumLfoRowsForSave(){
 return validateDrumLfos(drumLfoStates.map(row=>({...row})));
}
function effectiveDrumLfoRow(index,bpm){
 const row=drumLfoStates[index];
 return row.sync&&modulation?{...row,rate:modulation.syncedLfoHz(bpm,row.syncDivision)}:row;
}
/** Melodic LFOs never reach a drum chip; each drum chip has its own drum LFO (E1). */
function chipLfoScopes(chip,effectiveLfos){
 const scopes=lfosForEngine(effectiveLfos,chip);
 if(!isDrumChip(chip))return scopes;
 const drum=effectiveDrumLfoRow(chip-3,masterTempoBpm());
 if(!drum.enabled||!drum.depth)return scopes.filter(lfo=>lfo.engines!=='4'&&lfo.engines!=='drums');
 return [...scopes.filter(lfo=>lfo.engines!=='4'&&lfo.engines!=='drums'),drum];
}
function modulationUiNeeded(){
 if(lfoState.some(lfo=>lfo.enabled&&lfo.depth>0))return true;
 if(drumLfoStates.some(row=>row.enabled&&row.depth>0))return true;
 return engines.some(engine=>engine.voice.wave==='square'&&Number(engine.voice.pwmDepth)>0);
}
let modulationUiFrame=null;
function stopModulationUiLoop(){
 if(modulationUiFrame!==null){cancelAnimationFrame(modulationUiFrame);modulationUiFrame=null}
}
function scheduleModulationUiLoop(){
 if(modulationUiFrame!==null||!modulationUiNeeded()||visualPaused())return;
 modulationUiFrame=requestAnimationFrame(()=>{
  modulationUiFrame=null;
  if(!modulationUiNeeded())return;
  if(!visualPaused())timeVisualWork('modulationUi',()=>updateModulation({uiOnly:true}));
  scheduleModulationUiLoop();
 });
}
function syncModulationUiLoop(){modulationUiNeeded()?scheduleModulationUiLoop():stopModulationUiLoop()}
function updateModulation({uiOnly=false}={}){
 syncLegacyFilterInputs();
 Object.assign(settings[0],engines[0].voice);
 const unisonActive=performanceInstrument.unisonCount>1;
 const bpm=masterTempoBpm();
 const effectiveLfos=lfoState.map(lfo=>lfo.sync&&modulation
  ?{...lfo,rate:modulation.syncedLfoHz(bpm,lfo.syncDivision)}:lfo);
 const time=(performance.now()-lfoStarted)/1000;
 const detuneBase={detune:performanceInstrument.detune};
 const engineModValues=new Array(engines.length);
 for(let chip=0;chip<engines.length;chip++){
  const sound=engines[chip].voice;
  const pulseActive=sound.wave==='square';
  const base=modulationBaseForEngine(chip);
  const chipLfos=chipLfoScopes(chip,effectiveLfos);
  const active=chipLfos.some(lfo=>lfo.enabled&&lfo.depth>0);
  const lfoValues=active&&modulation
   ?modulation.modulate(base,chipLfos,time,{pulseActive,unisonActive}):base;
  // Aftertouch page-side routes on the SIDs the keyboard plays (filter and pitch: the worklet).
  const pressed=!isDrumChip(chip)&&routeMask(performanceRouting.keyboard).includes(chip)
   ?pressureOffsets(aftertouchState.routes,midiPressure,{only:PAGE_AFTERTOUCH_TARGETS}):{};
  const values=Object.keys(pressed).length?{...lfoValues}:lfoValues;
  for(const [target,offset] of Object.entries(pressed)){
   const [min,max]=LFO_TARGETS[target];
   values[target]=Math.max(min,Math.min(max,Number(values[target])+offset));
  }
  engineModValues[chip]=values;
  const livePulse=pulseActive&&modulation
   ?modulation.pulseWithPwm(values.pulse,values.pwmDepth,values.pwmRate,time):values.pulse;
  const live={...sound,pitchEnvelope:sound.pitchEnvelope,pulse:livePulse,
   attack:values.attack,decay:values.decay,sustain:values.sustain,release:values.release,
   pitchLfo:((modWheelArmed||pressureArmed)&&!isDrumChip(chip))||chipLfos.some(lfo=>lfo.enabled&&lfo.depth>0&&PITCH_LFO_TARGETS.includes(lfo.target))};
  engineLiveSettings[chip]=live;
  if(chip===0)currentSidSettings=live;
  // The frame loop changes no slider: the pages show an LFO as a band, set when its controls change.
  if(uiOnly)continue;
  const card=querySidEngineCard(chip);
  for(const target of SLIDER_TARGETS){
   if(target==='detune')continue;
   const enabled=modulationTargetEnabled(chipLfos,values,target,pulseActive,unisonActive);
   const effective=target==='pulse'?livePulse:values[target];
   presentModulatedSlider(card,target,base[target],effective,enabled);
  }
 }
 const globalDetuneLfos=effectiveLfos.filter(lfo=>lfo.enabled&&lfo.depth>0&&lfo.target==='detune'&&(lfo.engines??'all')==='all');
 const detuneEnabled=unisonActive&&globalDetuneLfos.length>0&&modulation;
 const globalDetune=detuneEnabled
  ?modulation.modulate({...detuneBase,cutoff:0,volume:0,resonance:0,pulse:50,attack:0,decay:0,sustain:0,release:.01,pwmDepth:0,pwmRate:1},
   globalDetuneLfos,time,{pulseActive:false,unisonActive}).detune
  :detuneBase.detune;
 // Drum LFOs on cutoff/resonance/volume: the worklet skips drum chips, so write them here
 // (applyDrumChipFilter only writes when the registers change).
 for(let chip=0;chip<engines.length;chip++){
  if(!isDrumChip(chip))continue;
  const base=modulationBaseForEngine(chip),values=engineModValues[chip];
  const delta={cutoff:values.cutoff-base.cutoff,resonance:values.resonance-base.resonance,volume:values.volume-base.volume};
  const moving=delta.cutoff||delta.resonance||delta.volume;
  if(!moving&&!drumLfoFilterDelta[chip])continue;
  drumLfoFilterDelta[chip]=moving?delta:undefined;
  applyDrumChipFilter(chip,drumLaneVolume[chip]===undefined?{}:{volume:drumLaneVolume[chip]});
 }
 // Pan is a chip setting the worklet does not modulate, so the frame loop (uiOnly) must
 // post the modulated value too; before, it only moved the slider (owner, iPad, 2026-12-04).
 if(sidAudio)for(let chip=0;chip<engines.length;chip++)sendChipPan(chip,engineModValues[chip].pan);
 syncModulationUiLoop();
 if(!uiOnly){syncWorkletMirror();syncGeneratorConfig()}
 // Worklet note controller: its copy of the live settings, for notes the worklet starts itself.
 sidController?.syncLive?.();
 if(!sidController)return;
 if(uiOnly)return;
 if(useAudioClockLfo)pushAudioModulationConfig();
 else{
  for(let chip=0;chip<engines.length;chip++)updateSidFilter(engineModValues[chip],chip);
 }
 sidController.setLiveDetune(globalDetune);
 // A new note controller starts unbent; re-send the wheel's position.
 applyPitchBend();
 // A new audio engine has no mod wheel or aftertouch either.
 applyModWheel();
 applyPressure();
 for(let chip=0;chip<engines.length;chip++){
  // Drum ADSR and pulse belong to the lane hit. Rewriting them from the
  // engine card voice (often a sustaining square) while the sequencer runs
  // turns hats into a stuck hiss.
  if(isDrumChip(chip))continue;
  const live=engineLiveSettings[chip];
  sidController.setEnvelope(live,chip);
  if(engines[chip].voice.wave==='square')sidController.setPulse(0,live.pulse,chip);
 }
}
$('masterBpm').addEventListener('input',()=>{const n=Number($('masterBpm').value);if(!Number.isFinite(n)||n<40||n>240)return;paintMasterTempo($,clockFollow.bpm());updateModulation();publishFxFromDom();if($('arpSync').checked)restartGenerators();});
$('arpSync').addEventListener('change',()=>{restartGenerators();});
['volume','cutoff','resonance','mode'].forEach(id=>$(id).addEventListener('input',updateModulation));
function updateSidLed(){
  const led=$('sidLed');
  const state=sidLedState({hasAudio:Boolean(sidAudio),contextState:sidContext?.state,starting:sidStarting});
  led.dataset.state=state;
  led.setAttribute('aria-label',sidLedAriaLabel(state));
}
let pendingSidStartup=null,sidAttempt=0,sidCleanupBlocked=false,sidContextRetired=false;
let sidProgress='';
function showSidProgress(message){
 sidProgress=message;
 $('sidEngineStatus').textContent=formatSidProgressMessage(message,sidContext?.state);
}
function updateSidActivation(){
 $('sidUnlock').hidden=!shouldShowSidUnlock({contextRetired:sidContextRetired,context:sidContext});
 updateSidLed();
}
function refreshEngineStatus(){
 if(!sidAudio||!sidContext)return;
 $('sidEngineStatus').textContent=formatActiveSidStatus(sidContext.state,activeSidModel,{afterInit:true});
 updateAudioTimingReport();
}
// Opt-in threaded render: a device preference shared by Prefs and Diagnostics,
// off by default and applied by restarting the engine.
const threadedRenderPref=createThreadedRenderPref();
let {enabled:threadedRenderRequested,leadBlocks:threadLeadBlocks,workers:threadWorkerCount}=threadedRenderPref.state;
async function startSid({gesture=false}={}){
  if(pendingSidStartup)return pendingSidStartup;
  if(pendingSidClose)return pendingSidClose.then(()=>startSid());
  if(sidAudio)return;
  // Never accumulate contexts after failed or stalled cleanup.
  if(sidCleanupBlocked||(sidContext&&sidContext.state!=='closed'))return;
  const attempt=++sidAttempt;
  const load=async()=>{
  const button=$('sidStart'),status=$('sidEngineStatus');
  let context=null,audio=null;
  const started=performance.now();
  const current=()=>attempt===sidAttempt;
  const trace=message=>{
    if(!current())return;
    sidStartupLog.push(Math.round(performance.now()-started)+' ms · '+message+' [context: '+(context?.state??'none')+']');
    if(sidStartupLog.length>24)sidStartupLog.shift();
    updateAudioTimingReport();
  };
  const progress=(message,stage,part)=>{
    if(!current())return;
    if(message!==null){trace(message);showSidProgress(message)}
    if(stage)loadingSheet.stage(stage,part);
  };
  loadingSheet.begin({threaded:threadedRenderRequested,reason:'engine-start'});
  sidStartupLog.length=0;
  sidStarting=true;button.disabled=true;$('sidSpinner').hidden=false;updateSidLed();
  status.textContent='Loading SID…';
  try{
    // Retry's click resumes before the first await. Page load must not:
    // an ungestured resume() can stay pending and block later presses.
    const wantedRate=audioSampleRate.requested();
    const contextOptions={latencyHint:audioBuffer.latencyHint(wantedRate)};
    if(wantedRate)contextOptions.sampleRate=wantedRate;
    try{context=new AudioContext(contextOptions)}
    catch(error){
     // A browser may refuse a rate; start at the device's rate and say so in Prefs.
     if(!wantedRate)throw error;
     audioSampleRate.rejected(wantedRate);
     context=new AudioContext({latencyHint:audioBuffer.latencyHint()});
    }
    sidContext=context;sidContextRetired=false;
    audioOutput.attach(context).then(()=>outputLayout.apply(),()=>{});
    if(gesture)context.resume().catch(()=>{});
    context.onstatechange=()=>{
      if(!current()||sidContext!==context)return;
      trace('Audio context changed to '+context.state+'.');
      sidEventLog.add('context-state',{contextId:attempt,state:context.state,baseLatencyMs:context.baseLatency*1000,outputLatencyMs:Number.isFinite(context.outputLatency)?context.outputLatency*1000:null});
      updateSidActivation();
      if(sidStarting)showSidProgress(sidProgress);
      else if(sidAudio)refreshEngineStatus();
      flushQueuedKeys();
    };
    updateSidActivation();
    progress('Loading SID JavaScript modules…');
    let moduleTimeout;
    const modules=Promise.all([
      import('./create-residfp-audio.js?v=__BUILD_ID__'),import('./unison-sid-controller.js?v=__BUILD_ID__'),import('./lfo-modulation.js?v=__BUILD_ID__'),
      import('./worklet-note-controller.js?v=__BUILD_ID__')]);
    const [{createReSidFpAudio},{UnisonSidController},lfoModule,noteControllerModule]=await Promise.race([
      modules,
      new Promise((_,reject)=>{moduleTimeout=setTimeout(()=>reject(new Error('SID JavaScript module loading timed out after 15 seconds')),15000)})
    ]).finally(()=>clearTimeout(moduleTimeout));
    let resolveReady,rejectReady,startupError=null;
    const ready=new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject});
    // Attach a rejection handler immediately, including WASM-fetch failures.
    void ready.catch(()=>{});
    let timeout;
    const requestedModel=Number($('chip').value);
    audio=await createReSidFpAudio({context,eventLog:sidEventLog,contextId:attempt,model:requestedModel,threadedRender:threadedRenderRequested,threadLeadBlocks,threadWorkers:threadWorkerCount,forceModel:forcedSidModel(),onProgress:progress,onStatus:event=>{
      if(event?.type==='output-layout'){if(current())outputLayout.apply();return}
      if(event?.type==='fx-levels'){if(current()&&!visualPaused())timeVisualWork('fxMeterDispatch',()=>publishFxLevels(event));return}
      if(!current())return;
      if(event.type==='ready'&&event.renderer)resolveReady();
      if(event.type==='error'){
        startupError=new Error(event.message);rejectReady(startupError);
        if(!sidStarting)void failActiveSid(new Error(event.message),attempt);
        return;
      }
      if(event.type==='record-limit'){void stopAndSaveRecording({atLimit:true});return}
      if(event.type==='latency-probe'){
        audioTiming.source=event.source;
        audioTiming.roundTripMs=event.dispatchToWorkletRoundTripMs;
        audioTiming.probeSkipped=false;
        updateAudioTimingReport();
        return;
      }
      if(event.type==='sequencer-support'){
        const {type:_type,...support}=event;
        audioTiming.sequencerModules=support;
        const reason=arpsUnavailableReason(support);
        if(reason)traceStudio('sequencer-modules-unavailable',{reason});
        syncWorkletDrumTimingReport();
        selectNoteController();
        playWaitingArps();
        syncWorkletGameArpReport();
        updateAudioTimingReport();
        return;
      }
      if(event.type==='sequencer-generators-status'){receiveGeneratorReport(event);return}
      if(event.type==='note-controller-status'){
        const total=audioTiming.noteController??{};
        audioTiming.noteController={...total,ops:(total.ops??0)+event.ops,writes:(total.writes??0)+event.writes,
         errors:(total.errors??0)+event.errors,missing:(total.missing??0)+(event.missing??0),lastError:event.lastError??total.lastError??null};
        if(event.errors||event.missing)traceStudio('note-controller-error',{errors:event.errors,missing:event.missing??0,lastError:event.lastError});
        if($('audioTimingDetails').open)updateAudioTimingReport();
        return;
      }
      if(event.type==='sequencer-shadow-status'){
        drumShadow.receive(event);
        audioTiming.drumShadow=drumShadow.summary();
        if(event.drums?.events?.length){
         const lines=workletDrumTraceEntries(event.drums.events,{sampleRate:event.sampleRate,
          audioNowSec:sidAudio?.context.currentTime??0,pageNowMs:performance.now()});
         for(const {type,details} of lines)studioTrace.add(type,details);
         if(diagnosticsUi.isVisible?.())diagnosticsUi.refresh();
        }
        // Redraw only while the panel is open: a layout 4×/s can delay the drum timer.
        if($('audioTimingDetails').open)updateAudioTimingReport();
        return;
      }
      if(event.type==='sequencer-mirror-status'){
        audioTiming.sequencerMirror=compareMirrorStatus(event,workletMirror);
        if($('audioTimingDetails').open)updateAudioTimingReport();
        return;
      }
      if(event.type==='latency-probe-skipped'){
        audioTiming.probeSkipped=true;
        updateAudioTimingReport();
        return;
      }
      if(event.type==='first-energy'){
        applyFirstEnergyTiming(audioTiming,event,context);
        updateAudioTimingReport();
        return;
      }
      if(event.type==='meter-levels'){
        if(Array.isArray(event.chipPeaks))chipPeakLevels=event.chipPeaks;
        if(!visualPaused())publishVoiceGates(event.voiceGates);
        if(!visualPaused())timeVisualWork('sidMeterDispatch',()=>{
          publishChipLevels(chipPeakLevels);updateMasterLoudnessFromLevels(event.masterPeak,chipPeakLevels);
        });
        return;
      }
      if(event.type==='audio-stats'){
        audioTiming.renderAvgMs=event.renderAvgMs;
        audioTiming.renderMaxMs=event.renderMaxMs;
        audioTiming.renderBudgetMs=event.renderBudgetMs;
        audioTiming.lastWorkletFrame=event.audioFrame??null;
        audioTiming.lastWorkletReportAtMs=performance.now();
        audioTiming.threaded=event.threaded??null;
        missedBlocksLog.report(audioTiming.threaded,event.renderBudgetMs);
        if($('audioTimingDetails').open)updateAudioTimingReport();
        const peak=(event.peak*100).toFixed(2);
        if(Array.isArray(event.chipPeaks))chipPeakLevels=event.chipPeaks;
        if(!visualPaused())timeVisualWork('sidMeterDispatch',()=>{
          publishChipLevels(chipPeakLevels);if(Number.isFinite(event.peak))updateMasterLoudnessFromLevels(event.peak,chipPeakLevels);
        });
        $('sidPlaybackStatus').textContent='SID key presses: '+sidKeys+' · register writes (recent): '+event.writes+' · audio peak: '+peak+'%';
      }
    }});
    timeout=setTimeout(()=>rejectReady(new Error('SID initialization timed out at: '+sidProgress+' (context: '+context.state+')')),12000);
    try{await ready;if(startupError)throw startupError}finally{clearTimeout(timeout)}
    panic();sidAudio=audio;workletMirror.reset();
    // Now, not with the next modulation update: a drum Run that reached the worklet before the
    // sequence was dropped, and the drums stayed silent while shown as running.
    syncWorkletMirror();
    sidKeys=0;modulation=lfoModule;updateSidLed();
    if(typeof audio.setFxChains==='function')sendFxToAudio(audio);
    setEqEngine({createProbe:options=>audio.createEqProbe(options),setListen:(chain,band,name)=>audio.setEqListen?.(chain,band,name)});
    audio.setDcBlock?.(fxDcBlock.enabled);
    outputLayout.apply();
    audio.setFxAlign?.(fxAlign.enabled);
    audio.setReleaseSilence?.(releaseSilence.enabled);
    audio.setKeyLatencyMeasureEnabled(true);
    audio.setTimingEnabled($('audioTimingDetails').open);
    audio.setEventLogging(sidEventLog.enabled);
    sidRecorder=createSidRecorder(audio);
    $('recordFormat').querySelector('[value="m4a"]').disabled=!sidRecorder.supportsM4a;
    if(!sidRecorder.supportsM4a)$('recordFormat').value='wav';
    $('recordToggle').disabled=false;
    $('recordStatus').textContent='';
    noteControllers={
     direct:options=>new UnisonSidController((register,value)=>audio.write(register,value),{...options,onChipLevel:(chip,level)=>audio.chipLevel(chip,level),onPitchStart:(slot,note,envelope,vibrato,glide)=>audio.startPitchEnvelope(slot,note,envelope,vibrato,glide),onPitchStop:slot=>audio.stopPitchEnvelope(slot),onPitchRetune:(slot,note,glide)=>audio.retunePitchEnvelope(slot,note,glide)}),
     worklet:options=>noteControllerModule.createNoteControllerProxy(op=>audio.noteOp(op),options),
     supported:noteControllerModule.workletNotesSupported
    };
    // The page writes notes until the worklet reports it can run note ops (sequencer-support).
    sidController=noteControllers.direct(noteControllerOptions());
    syncNoteControllerReport();
    activeSidModel=requestedModel;
    progress('SID '+activeSidModel+' ready.');
    sidEventLog.add('sid-ready',{contextId:attempt,model:activeSidModel});
    syncEnginePans();
    syncSynthSidMutes();
    await syncEngineChipModels();
    updateModulation();
    // LFO runs on the audio clock in the worklet; no main-thread modulation timer.
    const base=audio.context.baseLatency,output=audio.context.outputLatency;
    audioTiming.baseMs=Number.isFinite(base)?base*1000:null;
    audioTiming.outputMs=Number.isFinite(output)?output*1000:null;
    audioBuffer.engineStarted(audio.context);
    audioSampleRate.engineStarted(audio.context);
    updateAudioTimingReport();
    button.hidden=true;button.disabled=false;
    if(audio.context.state==='suspended'||audio.context.state==='running')refreshEngineStatus();
  }catch(err){
    // Retire callbacks before cleanup, including delayed resume/port events.
    ++sidAttempt;sidContextRetired=true;
    if(context)context.onstatechange=null;
    sidAudio=null;sidController=null;noteControllers=null;sidRecorder=null;activeSidModel=null;setEqEngine(null);missedBlocksLog.reset();
    $('recordToggle').disabled=true;
    let message=err.message||String(err);
    try{if(audio)await audio.close();else if(context)await closeSidContext(context)}catch(cleanup){sidCleanupBlocked=true;message+='; '+cleanup.message}
    sidContext=context?.state==='closed'?null:context;
    status.textContent='SID unavailable: '+message;
    sidStartupLog.push('Failed: '+message);updateAudioTimingReport();
    button.disabled=sidCleanupBlocked||Boolean(sidContext);button.hidden=false;
    if(sidCleanupBlocked||sidContext)status.textContent+=' Reload the page before retrying.';
  }finally{sidStarting=false;$('sidSpinner').hidden=true;updateSidActivation();if(!sidAudio)$('sidUnlock').hidden=true;loadingSheet.finish({ok:Boolean(sidAudio)})}
  };
  pendingSidStartup=load();
  try{return await pendingSidStartup}
  finally{pendingSidStartup=null}
}
let pendingSidClose=null;
async function retireSidAudio(){
  if(pendingSidClose)return pendingSidClose;
  const audio=sidAudio,context=sidContext;
  ++sidAttempt;sidContextRetired=true;
  if(context)context.onstatechange=null;
  panic();
  sidAudio=null;sidController=null;noteControllers=null;sidRecorder=null;activeSidModel=null;setEqEngine(null);missedBlocksLog.reset();
  pendingSidClose=(async()=>{
    try{if(audio)await audio.close();else if(context)await closeSidContext(context)}
    catch(error){sidCleanupBlocked=true;throw error}
    finally{if(context?.state==='closed')sidContext=null;updateSidActivation()}
  })();
  try{await pendingSidClose}finally{pendingSidClose=null}
}
async function failActiveSid(error,attempt){
  if(attempt!==sidAttempt)return;
  $('recordToggle').disabled=true;
  let message=error.message;
  try{await retireSidAudio()}catch(cleanup){message+='; '+cleanup.message}
  if(sidAttempt!==attempt+1)return;
  $('sidEngineStatus').textContent='SID unavailable: '+message+(sidCleanupBlocked||sidContext?' Reload the page before retrying.':'');
  $('sidStart').hidden=false;$('sidStart').disabled=sidCleanupBlocked||Boolean(sidContext);
  $('sidUnlock').hidden=true;
}
async function ensureSidModel(model){
  if(pendingSidClose)await pendingSidClose;
  // Serialize audio reinitialization with pending initial page startup.
  if(pendingSidStartup)await pendingSidStartup;
  if(Number($('chip').value)!==model)return; // Another preset was selected meanwhile.
  if(sidAudio&&activeSidModel===model)return;
  if(!sidAudio){
    await startSid();
  }else{
    silenceSidOutput();
    $('sidEngineStatus').textContent='Switching SID to '+model+'…';
    await sidAudio.setModel(model);
    activeSidModel=model;
    updateSidFilter();
    sidOutputMuted=false;
    sidEventLog.add('sid-model',{contextId:sidAttempt,model});
    refreshEngineStatus();
    updateSidLed();
  }
  if(!sidAudio||activeSidModel!==model)
    throw new Error('Unable to start the '+model+' SID engine.');
}
const recordButtonFace=createRecordButtonFace($('recordToggle'));
async function stopAndSaveRecording({atLimit=false}={}){
 if(!sidRecorder?.recording||recordBusy)return;
 recordBusy=true;
 $('recordToggle').disabled=true;
 if(recordTimer!==null){clearTimeout(recordTimer);recordTimer=null}
 stopRecordClock?.();stopRecordClock=null;
 const saveLog=startRecordingSaveLog({trace:traceStudio}),saved={};
 try{
  $('recordStatus').textContent='Finalizing recording…';
  const {blob,extension}=await sidRecorder.stop();
  saveLog.step('fileMs');Object.assign(saved,{format:extension,bytes:blob.size});
  if(recordDownloadUrl)URL.revokeObjectURL(recordDownloadUrl);
  const {url,filename}=prepareRecordingDownload(blob,extension,$('recordDownload'));
  recordDownloadUrl=url;
  saveLog.step('downloadMs');
  $('recordStatus').textContent=(atLimit?'Recording stopped at the '+RECORD_LIMIT_SECONDS/60+' minute limit. Ready: ':'Recording ready: ')+filename;
 }catch(error){
  saved.error=error.message||String(error);
  $('recordStatus').textContent='Recording failed: '+saved.error;
 }finally{
  saveLog.finish({...saved,hidden:document.hidden,threaded:sidAudio?.threadInfo?.transport??null});
  recordBusy=false;
  $('recordToggle').disabled=false;
  $('recordToggle').dataset.recording='false';
  recordButtonFace.rest();
  $('recordToggle').setAttribute('aria-label','Record');
  $('recordFormat').disabled=false;
 }
}
$('recordToggle').addEventListener('click',async()=>{
 if(recordBusy||!sidRecorder)return;
 if(sidRecorder.recording){await stopAndSaveRecording();return}
 recordBusy=true;$('recordToggle').disabled=true;
 try{
  const format=$('recordFormat').value;
  $('recordDownload').hidden=true;
  await sidRecorder.start(format);
  $('recordFormat').disabled=true;
  $('recordStatus').textContent='Recording '+format.toUpperCase()+' · stops by itself after '+RECORD_LIMIT_SECONDS/60+' minutes';
  $('recordToggle').dataset.recording='true';
  $('recordToggle').setAttribute('aria-label','Stop and save recording');
  stopRecordClock=startRecordClock(left=>recordButtonFace.show('■ '+left));
  // Bound memory on iPad. This timer is for ending capture, not musical events.
  recordTimer=setTimeout(()=>{void stopAndSaveRecording({atLimit:true})},RECORD_LIMIT_SECONDS*1000);
 }catch(error){
  $('recordStatus').textContent='Recording unavailable: '+(error.message||error);
 }finally{
  recordBusy=false;$('recordToggle').disabled=false;
 }
});
$('sidStart').addEventListener('click',()=>{void startSid({gesture:true})});
$('sidUnlock').addEventListener('click',unlockSidAudio);
function armSidResume(){
  const context=sidContext,attempt=sidAttempt;
  if(sidContextRetired||!context||!needsAudioResume(context.state))return;
  // Call resume() for this gesture even if an older resume() is still pending.
  context.resume().then(()=>{
    if(context!==sidContext||attempt!==sidAttempt)return;
    if(sidAudio&&context.state==='running')refreshEngineStatus();
    updateSidActivation();
    flushQueuedKeys();
  }).catch(err=>{
    if(context!==sidContext||attempt!==sidAttempt)return;
    $('sidEngineStatus').textContent='Tap Enable audio again: '+err.message;
    updateSidActivation();
  });
}
function unlockSidAudio(){
  armSidResume();
}
document.addEventListener('pointerdown',unlockSidAudio,{capture:true});
document.addEventListener('keydown',unlockSidAudio,{capture:true});
// Safari may not count a touch's pointerdown as a gesture, and nothing else on the sheet takes the tap.
$('loadingSheet').addEventListener('click',unlockSidAudio);
let referenceToneCount=0;
let lastReferenceTone=null;
$('sidReferenceTone').addEventListener('click',()=>{
 const context=sidAudio?.context;
 const status=$('sidReferenceStatus');
 if(!context||context.state!=='running'){
  status.textContent='Enable audio and wait for SID to be ready, then try again.';
  return;
 }
 const start=context.currentTime;
 if(lastReferenceTone?.context===context&&start<lastReferenceTone.end)return;

 const oscillator=context.createOscillator();
 const gain=context.createGain();
 const end=start+0.15;
 oscillator.frequency.value=660;
 gain.gain.setValueAtTime(0,start);
 gain.gain.linearRampToValueAtTime(0.12,start+0.005);
 gain.gain.setValueAtTime(0.12,end-0.02);
 gain.gain.linearRampToValueAtTime(0,end);
 oscillator.connect(gain);
 gain.connect(context.destination);
 oscillator.onended=()=>{oscillator.disconnect();gain.disconnect()};
 oscillator.start(start);
 oscillator.stop(end);

 lastReferenceTone={context,end};
 status.textContent='Reference tone triggered ('+(++referenceToneCount)+').';
 sidEventLog.add('reference-tone',{contextId:sidAttempt,contextState:context.state,scheduledAudioTimeSeconds:start});
});
// Live-output isolation: opt-in probes, no saved setting or default graph change.
const outputDiagnosticStatus=$('outputDiagnosticStatus');
const outputDiagnosticReport=$('outputDiagnosticReport');
const outputDiagnosticMeasure=$('outputDiagnosticMeasure');
const outputDiagnosticRestart=$('outputDiagnosticRestart');
const outputDiagnosticChips=$('outputDiagnosticChips');
const outputDiagnosticVisuals=$('outputDiagnosticVisuals');
outputDiagnosticVisuals.checked=false;
outputDiagnosticVisuals.addEventListener('change',()=>{
 setVisualPause(outputDiagnosticVisuals.checked);
 if(visualPaused())stopModulationUiLoop();else syncModulationUiLoop();
 rememberOutputDiagnostic({type:'visual-pause',paused:visualPaused()});
});
let diagnosticChipUncertain=false;
function syncOutputDiagnosticChips(){
 outputDiagnosticChips.value=String(sidAudio?.getDiagnosticChipCount?.()??6);
}
$('outputDiagnosticTone').addEventListener('click',()=>{
 $('sidReferenceTone').click();
 outputDiagnosticStatus.textContent=$('sidReferenceStatus').textContent;
 rememberOutputDiagnostic({type:'reference-tone',status:outputDiagnosticStatus.textContent,chipCount:sidAudio?.getDiagnosticChipCount?.()??null});
});
outputDiagnosticChips.addEventListener('change',async()=>{
 const audio=sidAudio,count=Number(outputDiagnosticChips.value);
 if(audio?.threadInfo){
  outputDiagnosticStatus.textContent='Chip limits are unavailable with threaded render. Turn it off first.';
  syncOutputDiagnosticChips();return;
 }
 if(!audio||sidEngineBusy()||recordBusy||sidRecorder?.recording||diagnosticChipUncertain){
  outputDiagnosticStatus.textContent='Stop recording and wait for SID; restart if the chip count is uncertain.';
  syncOutputDiagnosticChips();return;
 }
 outputDiagnosticChips.disabled=true;outputDiagnosticMeasure.disabled=true;outputDiagnosticRestart.disabled=true;
 try{
  clearQueuedKeys();panic('diagnostic-chip-count');transport.clearNotes();
  await audio.setDiagnosticChipCount(count);
  if(audio!==sidAudio)throw new Error('Engine changed during chip-limit request');
  traceStudio('diagnostic-chip-count',{count});
  rememberOutputDiagnostic({type:'chip-count',count});
  outputDiagnosticStatus.textContent=count+' SID chips rendered. Play a note or measure.';
 }catch(error){
  diagnosticChipUncertain=true;
  outputDiagnosticStatus.textContent=String(error.message||error)+'. Restart audio engine.';
 }finally{
  outputDiagnosticChips.disabled=false;outputDiagnosticMeasure.disabled=false;outputDiagnosticRestart.disabled=false;
  syncOutputDiagnosticChips();
 }
});
outputDiagnosticMeasure.addEventListener('click',async()=>{
 const audio=sidAudio,context=audio?.context;
 if(!audio||context.state!=='running'||sidEngineBusy()||diagnosticChipUncertain){
  outputDiagnosticStatus.textContent='Enable audio and wait for SID to be ready.';return;
 }
 let probe,probeFrame=null;
 const chipCount=audio.getDiagnosticChipCount();
 const visualsPaused=visualPaused();outputDiagnosticVisuals.disabled=true;
 outputDiagnosticChips.disabled=true;
 outputDiagnosticMeasure.disabled=true;outputDiagnosticRestart.disabled=true;
 try{
  probe=audio.createOutputProbe();
  const start=performance.now(),audioStart=context.currentTime,threadStart=audioTiming.threaded?{...audioTiming.threaded}:null;
  let pre=0,post=0;
  const samples=[],visualStats=beginVisualMeasurement();
  const frameStats={count:0,maxGapMs:0,over50ms:0};
  let lastFrame=null;
  const tick=now=>{
   if(lastFrame!==null){const gap=now-lastFrame;frameStats.count++;frameStats.maxGapMs=Math.max(frameStats.maxGapMs,gap);if(gap>50)frameStats.over50ms++}
   lastFrame=now;probeFrame=requestAnimationFrame(tick);
  };
  probeFrame=requestAnimationFrame(tick);
  audio.setTimingEnabled(true);
  outputDiagnosticStatus.textContent='Measuring for 5 seconds — play or run a pattern.';
  while(performance.now()-start<5000){
   if(audio!==sidAudio||context.state!=='running')throw new Error('Audio context changed during measurement');
   const [a,b]=probe.read();pre=Math.max(pre,a);post=Math.max(post,b);
   const ts=context.getOutputTimestamp?.();
   if(samples.length<64)samples.push({wallMs:performance.now()-start,audioSeconds:context.currentTime-audioStart,
    prePeak:a,postPeak:b,outputContextTime:ts?.contextTime??null,outputPerformanceTime:ts?.performanceTime??null,
    workletFrame:audioTiming.lastWorkletFrame??null,workletReportAtMs:audioTiming.lastWorkletReportAtMs??null,
    renderAvgMs:audioTiming.renderAvgMs,renderMaxMs:audioTiming.renderMaxMs});
   await new Promise(resolve=>setTimeout(resolve,100));
  }
  if(audio!==sidAudio||context.state!=='running')throw new Error('Audio context changed during measurement');
  const wall=(performance.now()-start)/1000,elapsed=context.currentTime-audioStart;
  const db=value=>value>0?(20*Math.log10(value)).toFixed(1)+' dBFS':'silent';
  const ms=value=>Number.isFinite(value)?value.toFixed(2)+' ms':'not reported';
  const report={
   route:'output guard',chipCount,visualsPaused,
   sampleRate:context.sampleRate,baseLatency:context.baseLatency,outputLatency:context.outputLatency??null,
   visibility:document.visibilityState,visualStats,frameStats,samples,
   prePeak:pre,postPeak:post,wallSeconds:wall,audioSeconds:elapsed,
   renderAvgMs:audioTiming.renderAvgMs,renderMaxMs:audioTiming.renderMaxMs,
   renderBudgetMs:audioTiming.renderBudgetMs,contextState:context.state,
   threadInfo:audio.threadInfo??null,threadStats:audioTiming.threaded??null,
   threadWindow:threadStatsWindow(threadStart,audioTiming.threaded)
  };
  outputDiagnosticReport.textContent=[
   'Rendered SID chips: '+chipCount,'Visual updates: '+(visualsPaused?'paused':'on'),'Before output guard: '+db(pre),'After output guard: '+db(post),
   'Audio clock: '+elapsed.toFixed(2)+' s / '+wall.toFixed(2)+' s wall time',
   'Clock ratio: '+(elapsed/wall*100).toFixed(1)+'%',
   'WASM render avg/max: '+ms(report.renderAvgMs)+' / '+ms(report.renderMaxMs),
   'Render budget: '+ms(report.renderBudgetMs),
   'Threaded render: '+(report.threadInfo?report.threadInfo.workers+' workers · '+(report.threadInfo.transport==='shared'?'shared memory':'messages')+' · +'+report.threadInfo.latencyMs.toFixed(1)+' ms latency':'off'),
   ...(report.threadInfo?['Missing blocks this measurement: '+(report.threadWindow?report.threadWindow.missingBlocks+' of '+report.threadWindow.blocks:'not reported'),
    'Missing blocks since engine start: '+(report.threadStats?report.threadStats.missingBlocks+' of '+report.threadStats.blocks:'not reported')]:[]),
   'Animation frames: '+frameStats.count+' · longest gap '+ms(frameStats.maxGapMs)+' · >50 ms: '+frameStats.over50ms,
   ...Object.entries(visualStats).map(([name,stat])=>name+': '+stat.calls+' calls / '+ms(stat.totalMs)+' total / '+ms(stat.maxMs)+' max')
  ].join('\n');
  rememberOutputDiagnostic({type:'measurement',...report});
  traceStudio('live-output-probe',{chipCount,visualsPaused,clockRatio:elapsed/wall,prePeak:pre,postPeak:post});
  outputDiagnosticStatus.textContent='Measurement complete. Copy the values or diagnostic bundle.';
 }catch(error){outputDiagnosticStatus.textContent=String(error.message||error);rememberOutputDiagnostic({type:'measurement-error',message:String(error.message||error),chipCount,visualsPaused})}
 finally{
  if(probeFrame!==null)cancelAnimationFrame(probeFrame);
  endVisualMeasurement();outputDiagnosticVisuals.disabled=false;
  probe?.close();
  if(audio===sidAudio)audio.setTimingEnabled($('audioTimingDetails').open);
  outputDiagnosticMeasure.disabled=false;outputDiagnosticRestart.disabled=false;outputDiagnosticChips.disabled=false;
  syncOutputDiagnosticChips();
 }
});
outputDiagnosticRestart.addEventListener('click',async()=>{
 if(sidEngineBusy()||recordBusy||sidRecorder?.recording){
  outputDiagnosticStatus.textContent='Stop recording and wait for the engine to be ready.';return;
 }
 outputDiagnosticRestart.disabled=true;outputDiagnosticMeasure.disabled=true;outputDiagnosticChips.disabled=true;
 loadingSheet.begin({threaded:threadedRenderRequested,reason:'restart'});
 try{
  $('recordToggle').disabled=true;
  await retireSidAudio();
  await startSid();
  diagnosticChipUncertain=false;
  outputDiagnosticVisuals.checked=false;setVisualPause(false);syncModulationUiLoop();
  rememberOutputDiagnostic({type:'restart',success:Boolean(sidAudio)});
  outputDiagnosticStatus.textContent=sidAudio?'Engine restarted. Tap a key to enable audio.':'Restart failed; see engine status.';
 }catch(error){outputDiagnosticStatus.textContent='Restart failed: '+String(error.message||error)+'. Reload the page.'}
 finally{
  // The old engine may fail to close, or startSid() may refuse to start: neither ends the sheet.
  if(!sidAudio)loadingSheet.finish({ok:false});
  outputDiagnosticRestart.disabled=false;outputDiagnosticMeasure.disabled=false;outputDiagnosticChips.disabled=false;
  syncOutputDiagnosticChips();
 }
});
const outputDiagnosticThreaded=$('outputDiagnosticThreaded');
const outputDiagnosticThreadWorkers=$('outputDiagnosticThreadWorkers');
const outputDiagnosticThreadLead=$('outputDiagnosticThreadLead');
const threadedRenderPrefInput=$('threadedRenderPref');
function syncThreadedRenderControls(){
 const state=threadedRenderPref.state;
 setControlChecked(outputDiagnosticThreaded,state.enabled,{emitChange:false});
 setControlChecked(threadedRenderPrefInput,state.enabled,{emitChange:false});
 setControlValue(outputDiagnosticThreadWorkers,state.workers,{emitChange:false});
 setControlValue(outputDiagnosticThreadLead,state.leadBlocks,{emitChange:false});
 const status=$('threadedRenderPrefStatus');
 if(status)status.textContent=threadedRenderStatus(state,{heldUpByPage:threadedRenderHeldUpByPage()});
}
// Views request a change; while the engine is busy or recording, a change that
// would restart it is refused and the controls snap back.
function requestThreadedRender(patch){
 const restarts=patch.enabled!==undefined||threadedRenderPref.state.enabled;
 if(restarts&&(sidEngineBusy()||recordBusy||sidRecorder?.recording)){
  syncThreadedRenderControls();
  const message='Stop recording and wait for the engine to be ready.';
  outputDiagnosticStatus.textContent=message;
  const status=$('threadedRenderPrefStatus');
  if(status)status.textContent=message;
  return;
 }
 threadedRenderPref.set(patch);
}
threadedRenderPref.subscribe((next,previous)=>{
 threadedRenderRequested=next.enabled;threadWorkerCount=next.workers;threadLeadBlocks=next.leadBlocks;
 if(next.enabled)threadedSuggest?.hide();
 syncThreadedRenderControls();
 if(next.enabled!==previous.enabled)rememberOutputDiagnostic({type:'threaded-render',enabled:next.enabled});
 if(next.workers!==previous.workers)rememberOutputDiagnostic({type:'threaded-render-workers',workers:next.workers});
 if(next.leadBlocks!==previous.leadBlocks)rememberOutputDiagnostic({type:'threaded-render-lead',leadBlocks:next.leadBlocks});
 if(next.enabled===previous.enabled&&!next.enabled){
  outputDiagnosticStatus.textContent='Worker layout and render-ahead apply when threaded render is on.';return;
 }
 // Apply now if the engine is running; otherwise the next engine start uses it.
 if(sidAudio)outputDiagnosticRestart.click();
 else outputDiagnosticStatus.textContent='Threaded render setting saved; it applies when audio starts.';
});
outputDiagnosticThreaded.addEventListener('change',()=>requestThreadedRender({enabled:outputDiagnosticThreaded.checked}));
threadedRenderPrefInput?.addEventListener('change',()=>requestThreadedRender({enabled:threadedRenderPrefInput.checked}));
outputDiagnosticThreadWorkers.addEventListener('change',()=>requestThreadedRender({workers:Number(outputDiagnosticThreadWorkers.value)}));
outputDiagnosticThreadLead.addEventListener('change',()=>requestThreadedRender({leadBlocks:Number(outputDiagnosticThreadLead.value)}));
syncThreadedRenderControls();
$('diagnosticsOpen').addEventListener('click',syncOutputDiagnosticChips);
// Stop capture before Safari suspends background page timers.
document.addEventListener('visibilitychange',()=>{
 if(document.hidden&&sidRecorder?.recording&&!recordBusy)void stopAndSaveRecording();
});
// Sound + performance presets. Held/latching notes are intentionally not serialized.
function presetFxFromDom(includeDrums){
 const {synth,drums,master}=readFxChainsFromDom();
 return includeDrums?{synth,drums,master}:{synth,master};
}
function snapshotPresetSettings({includeDrums=true,parts=presetPartsFor({includeDrums})}={}){
 return stripPresetParts(readPageState('preset',{
 parts,
  sound:{
   engines:engines.map(engine=>({model:engine.model,pan:engine.pan,
    voice:{...engine.voice},filter:{...engine.filter}})),
   instrument:performanceInstrument.getState(),
   lfos:lfoState.map(lfo=>({...lfo})),
   drumLfos:drumLfoRowsForSave(),
   aftertouch:{routes:aftertouchState.routes.map(route=>({...route}))},
   drumBuses:drumBuses.map(bus=>({filter:{...bus.filter}})),
   fx:presetFxFromDom(parts.includes('kit'))
  },
  performance:{
   masterBpm:Number($('masterBpm').value),
   routing:performanceRouting.getState(),
   arp:{enabled:performanceArp.rootOn,latch:performanceArp.latchOn,pattern:$('arpPattern').value,
    rate:Number($('arpRate').value),sync:$('arpSync').checked,localBpm:Number($('arpBpm').value),
    gameTrigger:transport.arp.gameTrigger},
   game:{enabled:performanceArp.gameOn,style:$('gameArpStyle').value,
    rate:Number($('gameRate').value),sequence:transport.sequence},
   drumSequence:validateDrumSequence(transport.drumSequence),
   drumKit:validateDrumKit(drumKit),
   scale:transport.scale,chord:chordSettings
  }
 }));
}
// Loading drums leaves a running pattern running; resumePlayback restarts its clock if the timing changed.
function applyDrumFromPreset(perf,{kit=true,pattern=true}={}){
 if(kit)applyDrumKit(perf.drumKit);
 if(!pattern){drumPanelUi.render();return}
 const drumSequence=validateDrumSequence(perf.drumSequence);
 transport.setDrumGrid(drumSequence.grid);
 $('drumRate').value=String(drumSequence.rate);
 $('drumSync').checked=drumSequence.sync;
 $('drumBpm').value=String(drumSequence.localBpm);
 $('drumBpmValue').textContent=String(drumSequence.localBpm);
 transportDom.readDom();
 drumPanelUi.render();
}
function applyDrumGroove(groove){
 // A running pattern keeps its place (drafts plan D1); a new rate or tempo restarts its clock.
 const timing=drumTimingKey();
 const drumSequence=validateDrumSequence(groove.drumSequence);
 transport.setDrumGrid(drumSequence.grid);
 applyDrumKit(groove.drumKit);
 $('drumRate').value=String(drumSequence.rate);
 $('drumSync').checked=drumSequence.sync;
 $('drumBpm').value=String(drumSequence.localBpm);
 $('drumBpmValue').textContent=String(drumSequence.localBpm);
 transportDom.readDom();
 if(groove.drumEngine){
  const engine=groove.drumEngine;
  engines[3].model=engine.model;
  engines[3].pan=engine.pan;
  Object.assign(engines[3].voice,engine.voice);
  Object.assign(engines[3].filter,engine.filter);
  enginePanelsUi?.render();
 }
 if(groove.drumSids){
  applyDrumSidRows(groove.drumSids);
  enginePanelsUi?.render();
 }
 if(groove.drumLfos)groove.drumLfos.forEach((row,i)=>Object.assign(drumLfoStates[i],row));
 applyDrumsFx(groove.drumFx);
 if(!groove.drumFx&&groove.drumTrim!=null)applyDrumsTrim(groove.drumTrim);
 renderDrumLfo();
 drumPanelUi.render();
 if(drum.running&&drumTimingKey()!==timing)drumRestartIfRunning();
 markKitLoaded();
 refreshPresetDirty();
}
/** keepPhrase: the synth phrase carries on after the load, so its latched notes, Seq preview and steps stay. */
function resetPerformanceGenerators({keepDrums=false,keepPhrase=false}={}){
 blockChord.clear();clearQueuedKeys();
 if(!keepDrums){
  drumStop();
  performanceDrum.setRunning(false);
 }
 gameStop();
 stopArpClock();
 clearRootHighlight();
 if(keepPhrase)transport.clearHeld();
 else{transport.clearNotes();arp.step=0;game.step=0;seqPreview=false}
 setSeqTransportLabel();
 for(const key of keys.values())key.classList.remove('down');
}
/** The synth sequence is playing: Seq preview, or an arp running from latched notes. */
function synthPhrasePlaying(){
 return (gameEnabled()||arpEnabled())&&(seqPreview||transport.latched.length>0);
}
function drumTimingKey(){
 const sequence=transport.drumSequence;
 return [sequence.rate,sequence.sync,sequence.localBpm,transport.masterBpm].join('|');
}
/** Where the drums and the synth phrase are, so a load can carry on from there (drafts plan D1). */
function capturePlayback(){
 return {drumStep:drum.running?drum.step:null,drumTiming:drumTimingKey(),
  phrase:synthPhrasePlaying(),gameStep:game.step,arpStep:arp.step};
}
/**
 * Carries on from capturePlayback(): drums at their step (restarted if a Panic stopped them or the
 * timing changed), the synth phrase from its steps. Loading never starts playback that wasn't running.
 */
function resumePlayback(playback){
 if(playback.drumStep!==null){
  if(!drum.running)drumStart({step:playback.drumStep});
  else if(drumTimingKey()!==playback.drumTiming)drumRestartIfRunning();
 }
 if(playback.phrase&&(gameEnabled()||arpEnabled())){
  game.step=playback.gameStep;arp.step=playback.arpStep;
  restartGenerators({keepStep:true});
 }
}
/**
 * Applies validated preset settings. The drum pattern and a playing synth phrase carry on
 * (drafts plan D1): resumed here, or by the caller with the returned playback when
 * deferPlayback is set (a SID model switch after this Panics again).
 */
function applyPresetControls(next,{silenceAudio=true,deferPlayback=false}={}){
 // A preset leaves alone the parts it does not hold. Kit: the kit, SID 4–6 (except pan), drum
 // LFOs and the Drums effects. Pattern: the drum steps. The other parts arrive already filled
 // in from the current settings (keepUnheldParts).
 const keepDrums=!presetHasPart(next,'kit'),keepPattern=!presetHasPart(next,'pattern');
 const playback=capturePlayback();
 drumChipFilterStamp.fill('');
 // Before anything reaches the chips: what still sounds must not be heard at the new Synth trim.
 if(Math.abs((next.sound.fx?.synth?.trim??0)-Number($(FX_TRIM_ID.synth).value))>PATCH_TRIM_HOLD_DB)sidAudio?.holdSynthInput?.();
 // Full panic when routing/voices/models require silence; always reset arp/seq UI state.
 if(silenceAudio)panic();
 resetPerformanceGenerators({keepDrums:true,keepPhrase:playback.phrase});
 next.sound.engines.forEach((engine,index)=>{
  engines[index].pan=engine.pan;
  if(keepDrums&&index>=PRESET_DRUM_ENGINE_START)return;
  engines[index].model=engine.model;
  Object.assign(engines[index].voice,engine.voice);
  Object.assign(engines[index].filter,engine.filter);
 });
 Object.assign(settings[0],engines[0].voice);
 $('chip').value=String(engines[0].model);
 performanceRouting.applyFromPreset(next.performance);
 performanceInstrument.applyFromPreset(next.sound.instrument);
 syncVoiceCountOptions();
 syncUnisonCountOptions();
 next.sound.lfos.forEach((lfo,i)=>Object.assign(lfoState[i],lfo));
 aftertouchState=normalizeAftertouch(next.sound.aftertouch);
 syncAftertouchControls();
 if(!keepDrums)next.sound.drumLfos.forEach((row,i)=>Object.assign(drumLfoStates[i],row));
 $('masterBpm').value=String(next.performance.masterBpm);
 paintMasterTempo($,clockFollow.bpm());
 chordSettings=next.performance.chord;
 performanceArp.applyFromPreset(next.performance);
 $('arpPattern').value=next.performance.arp.pattern;
 $('arpGameTrigger').value=next.performance.arp.gameTrigger;
 $('arpRate').value=String(next.performance.arp.rate);
 $('arpSync').checked=next.performance.arp.sync;
 $('arpBpm').value=String(next.performance.arp.localBpm);
 $('bpmValue').textContent=String(next.performance.arp.localBpm);
 $('gameArpStyle').value=next.performance.game.style;
 $('gameRate').value=String(next.performance.game.rate);
 $('scaleKey').value=String(next.performance.scale.tonic);
 $('scaleId').value=next.performance.scale.id;
 $('scaleLock').checked=next.performance.scale.lock;
 transportDom.readDom();
 transport.setSequence(validateSequence(next.performance.game.sequence));
 renderSequenceSteps();
 loadBuiltInPhrase($('gameArpStyle').value);
 markSequenceLoaded(null);
 if(!keepDrums||!keepPattern)applyDrumFromPreset(next.performance,{kit:!keepDrums,pattern:!keepPattern});
 if(!keepDrums){
  drumBuses=validateDrumBusEngines(next.sound.drumBuses);
  for(let bus=0;bus<drumBuses.length;bus++){
   const chip=drumChipForBus(bus);
   if(engines[chip])engines[chip].filter={...drumBuses[bus].filter};
  }
 }
 // A playing phrase is restarted from its step by resumePlayback, not from step 1 here.
 renderKeyboard({restartPreview:!playback.phrase});renderChord();
 enginePanelsUi?.render();renderLfos();renderDrumLfo();updateUnison();updateModulation();
 applyPresetFxToDom(next.sound.fx);
 void syncEngineChipModels();
 if(!playback.phrase&&(performanceArp.gameOn||performanceArp.rootOn))restartGenerators();
 if(!deferPlayback)resumePlayback(playback);
 if(!keepDrums)markKitLoaded();
 // A groove is a kit and a pattern: it counts as loaded only when the preset brought both.
 if(!keepDrums&&!keepPattern)markGrooveLoaded();
 syncDrumKitPicker();
$('arpStatus').textContent=silenceAudio?'Preset ready · press a key':'Preset ready · held notes may continue';
 return playback;
}
function masterFxBpm(){
 // A MIDI clock's tempo is used as it is, also outside the slider's 40–240.
 const clock=clockFollow.bpm();
 if(clock!==null)return clock;
 const bpm=Number($('masterBpm').value);
 if(!Number.isFinite(bpm)||bpm<40||bpm>240)return 120;
 return bpm;
}
function readFxChainsFromDom(){
 return readPageState('fx-chains',readFxChainsDom($));
}
function sendFxToAudio(audio){
 const chains=readFxChainsFromDom();
 if(typeof audio?.setFxChains==='function')audio.setFxChains($(FX_BYPASS_ID).checked?bypassFxChains(chains):chains,masterFxBpm());
 if(typeof audio?.setFxMutes==='function')audio.setFxMutes(readFxMutesDom($));
}
function publishFxFromDom(){
 sendFxToAudio(sidAudio);
}
/** A preset's effects: the Synth chain and the master stage, and the Drums chain when it has one. */
function applyPresetFxToDom(fx){
 const next=validatePresetFxChains(fx);
 for(const part of ['synth','drums','master']){
  if(!next[part])continue;
  writeFxPartDom($,part,next[part]);
 }
 publishFxFromDom();
}
publishFxFromDom();
{
 const ids=fxControlIds();
 for(const {voice,presence} of fxVoiceIds())$(voice).addEventListener('change',()=>{
  setControlValue($(presence),distortionPresenceDefault($(voice).value),{emitChange:false});
 });
 // An effects edit is a change to the preset (or to the kit part, for the Drums chain).
 const edited=()=>{publishFxFromDom();refreshPresetDirty();syncDrumKitPicker()};
 for(const id of ids.change)$(id).addEventListener('change',edited);
 for(const id of ids.input)$(id).addEventListener('input',edited);
}
async function applyPresetSettings(value){
 if(sidRecorder?.recording||recordBusy)throw new Error('Finish recording before loading a preset');
 const previous=snapshotPresetSettings();
 // While the synth phrase plays, the preset brings its sound and the phrase carries on (drafts plan Q1).
 const loaded=validatePresetSettings(value);
 const filled=keepUnheldParts(loaded,previous);
 const next=synthPhrasePlaying()?keepPlayingPhrase(filled,previous):filled;
 const silenceAudio=presetLoadRequiresSilence(previous,next);
 const presetModel=next.sound.engines[0].model;
 sidEventLog.add('preset-apply',{contextId:sidAudio?sidAttempt:null,activeModel:activeSidModel,requestedModel:presetModel,silenceAudio});
 traceStudio('preset-apply',{name:$('presetCurrent')?.textContent??'preset',model:presetModel,
  voices:next.sound.instrument.voiceCount,unison:next.sound.instrument.unisonCount,mode:next.sound.instrument.mode,
  keyboardRoute:performanceRouting.keyboard,silenceAudio});
 const playback=applyPresetControls(next,{silenceAudio,deferPlayback:true});
 syncLegacyFilterInputs();syncEnginePans();
 try{
  await ensureSidModel(presetModel);
  for(let chip=0;chip<engines.length;chip++){
   if(sidAudio?.setChipModel)await sidAudio.setChipModel(chip,engines[chip].model);
  }
  if(activeSidModel!==presetModel)throw new Error('SID chip model does not match the selected preset');
 }catch(error){
  // Loading is transactional even if a device fails to initialize.
  applyPresetControls(previous,{silenceAudio:true,deferPlayback:true});
  try{await ensureSidModel(previous.sound.engines[0].model)}
  catch(recoveryError){
    throw new Error('Could not load preset: '+error.message+
      '. Previous controls restored, but audio recovery failed: '+recoveryError.message);
  }
  resumePlayback(playback);
  throw new Error('Could not load preset: '+error.message+'. Previous sound restored.');
 }
 // After the model switch: starting the new SID engine runs a Panic of its own.
 resumePlayback(playback);
 return {silenced:silenceAudio,phraseKept:next!==filled};
}
let presetLoading=false;
let presetLibrary;
function setPresetLoading(busy){
 presetLoading=busy;
 const selectedKind=presetLibrary.selectedKind();
 const userCount=presetLibrary.userCount();
 $('chip').disabled=busy;
 $('presetDialog').setAttribute('aria-busy',String(busy));
 const editable=selectedKind==='user';
 for(const [id,available] of [
  ['presetSave',editable],['presetSaveAs',true],['presetRename',editable],
  ['presetDelete',editable],['presetExport',true],['presetExportBank',userCount>0],
  ['presetImport',true]
 ])$(id).disabled=busy||!available;
 for(const id of ['factoryPresetList','userPresetList','presetDraftList'])
  $(id).querySelectorAll('button').forEach(button=>button.disabled=busy);
 $('presetDraftsClear').disabled=busy||!$('presetDraftList').querySelector('button');
}
function refreshPresetDirty(){presetLibrary.refreshDirty();syncWorkletMirror();syncGeneratorConfig();syncDrumKitPicker()}
presetLibrary=guard.part('Preset library',()=>mountPresetLibrary({
 $,
 snapshotSettings:snapshotPresetSettings,
 applySettings:applyPresetSettings,
 setLoading:setPresetLoading,
 isLoading:()=>presetLoading,
 drafts:draftStore,
 // A preset replaces the kit and the pattern it holds: kept as a kit or groove draft unless
 // the preset draft holds them. A pattern is only held by a groove draft.
 keepOtherDrafts:({presetChanged,presetHasKit,presetHasPattern,replacesKit,replacesPattern})=>
  keepDraftsForLoad({replaces:['preset',...(replacesKit?['kit']:[]),...(replacesPattern?['groove']:[])],presetChanged,presetHasKit,presetHasPattern})
}),{refreshDirty(){},loadLabDraft:async()=>false,selectFactoryPreset(){},selectedKind:()=>null,userCount:()=>0,
 userPresets(){throw new Error('The preset library did not start')},replaceUserPresets(){throw new Error('The preset library did not start')}});
// Every saved sound in one file (System preferences, Saved sounds).
guard.part('All sounds',()=>mountAllSounds({
 $,
 read(){
  const unreadable=userKitStorageError??userGrooveStorageError??userSequenceStorageError;
  if(unreadable)throw new Error('Some saved sounds could not be read: '+unreadable);
  return {presets:presetLibrary.userPresets(),kits:userDrumKits,grooves:userGrooves,sequences:userSequences,
   drafts:readDrafts(window.localStorage).drafts};
 },
 save:{
  presets:next=>presetLibrary.replaceUserPresets(next),
  kits:next=>{saveUserKits(next);refreshPresetDirty()},
  grooves:saveUserGrooves,
  sequences:saveUserSequences,
  drafts:next=>writeDrafts(window.localStorage,next)
 }
}));
// Lab "Audition on keyboard": a separate keyboard plays a rendering of the Lab's sound
// (a recording, transposed per key). The main keyboard is hidden, and every other sound
// source, including all SID chips, is stopped and muted.
const labSamples=createLabSamplePlayer(()=>sidAudio?.context);
const labAudition=createLabAuditionKeyboard({
 panel:$('keyboardPanel'),names,startOctave:keyboardState.octave,
 isBusy:sidEngineBusy,
 play:(sample,note)=>labSamples.play(sample,note),
 onExit:()=>$('audition-note')?.click(),
 compact:()=>matchMedia('(max-width:900px), (max-height:620px)').matches
});
$('labPanel')?.addEventListener('lab-keyboard',event=>{
 const sample=event.detail?.sample??null;
 const wasActive=labAuditionActive;
 labAuditionActive=Boolean(sample);
 if(labAuditionActive&&!wasActive){
  clearQueuedKeys();panic('lab-audition');transport.clearHeld();seqPreview=false;setSeqTransportLabel();
  drumStop();
  sidController?.releaseVoices?.();
 }
 if(!sample)labSamples.stop();
 labAudition.set(sample);
 syncSynthSidMutes();
});
$('labPanel')?.addEventListener('lab-apply-preset',event=>{
 const {preset,resolve,reject}=event.detail;
 presetLibrary.loadLabDraft(preset).then(resolve,reject);
});
const startupPreset=FACTORY_PRESETS.find(preset=>preset.id===STARTUP_FACTORY_PRESET_ID);
if(startupPreset){
 // Boot sets up the drums too (pattern, Factory 6581 kit, drum controls), from the default
 // drum fields the startup preset holds in memory, as before presets could leave drums out.
 applyPresetControls({...startupPreset.settings,parts:[...PRESET_PARTS]},{silenceAudio:false});
 presetLibrary.selectFactoryPreset(STARTUP_FACTORY_PRESET_ID);
}
$('chip').addEventListener('change',async event=>{
 const chip=event.currentTarget;
 const model=Number(chip.value);
 const previousModel=activeSidModel;
 if(presetLoading||model===previousModel)return;
 if(sidRecorder?.recording||recordBusy){
  chip.value=String(previousModel);
  $('sidEngineStatus').textContent='Finish recording before switching SID models.';
  return;
 }
 setPresetLoading(true);
 panic();transport.clearNotes();
 seqPreview=false;setSeqTransportLabel();
 for(const key of keys.values())key.classList.remove('down');
 try{
  await ensureSidModel(model);
 }catch(error){
  let message='Could not switch to SID '+model+': '+error.message;
  if(previousModel!==null){
   chip.value=String(previousModel);
   try{await ensureSidModel(previousModel)}
   catch(recoveryError){message+=' Previous model recovery failed: '+recoveryError.message}
  }
  $('sidEngineStatus').textContent=message;
 }finally{
  setPresetLoading(false);
  refreshPresetDirty();
 }
});
async function captureTestHooksPcmWav(durationMs){
 const ms=Math.round(Number(durationMs));
 if(!Number.isFinite(ms)||ms<50||ms>180_000)throw new RangeError('durationMs must be 50–180000');
 if(recordBusy||!sidRecorder)throw new Error('SID recorder is not ready');
 if(sidRecorder.recording)throw new Error('A recording is already active');
 await sidRecorder.start('wav');
 await new Promise(resolve=>setTimeout(resolve,ms));
 const {blob}=await sidRecorder.stop();
 const buffer=await blob.arrayBuffer();
 return {bytes:new Uint8Array(buffer),sampleRate:sidAudio?.context?.sampleRate??48000};
}
if(testHooksEnabled()){
 globalThis.__project6581Test=mountStudioTestHooks({
  studioTrace,
  getSidReady:()=>Boolean(sidController)&&sidContext?.state==='running',
  validateDrumSequence,
  getDrumSequence:()=>transport.drumSequence,
  setDrumSequence:value=>{transport.setDrumGrid(validateDrumSequence(value).grid)},
  renderDrumPanel:()=>drumPanelUi.render(),
  triggerDrumLane:auditionDrumLane,
  drumStart,
  drumStop,
  getDrumRunning:()=>drum.running,
  setMasterBpm:bpm=>{
   const n=Math.round(Number(bpm));
   if(!Number.isFinite(n)||n<40||n>240)return;
   $('masterBpm').value=String(n);
   paintMasterTempo($,clockFollow.bpm());
   transportDom.readDom();
   updateModulation();
   publishFxFromDom();
   if($('arpSync').checked)restartGenerators();
  },
  capturePcmWav:captureTestHooksPcmWav,
  getMidiClock:()=>({...clockFollow.snapshot(performance.now()),port:clockPorts.snapshot(performance.now()).source}),
  getAudioTiming:()=>audioTiming,
  getSidModel:()=>activeSidModel,
  getThreadedRender:()=>({info:sidAudio?.threadInfo??null,stats:audioTiming.threaded??null}),
  getMasterTempo:()=>({bpm:masterTempoBpm(),fxBpm:masterFxBpm(),slider:Number($('masterBpm').value)}),
  panic,
  applyDrumKit:applyKitById,
  getDrumKitMatch:currentDrumKitMatch,
  saveKitAs:saveCurrentKitAs,
  saveKitOver:saveCurrentKitOver,
  renameUserKit,
  deleteUserKit,
  importUserKits,
  getUserKits:()=>structuredClone(userDrumKits),
  getUserSequences:()=>structuredClone(userSequences),
  measureFx:()=>fxProbeUi?.measure()??null,
  getStartupFailures:()=>guard.failed(),
  getPlayback:()=>({drumRunning:drum.running,drumStep:drum.step,seqPreview,phrase:synthPhrasePlaying(),
   gameStep:game.step,gameOn:performanceArp.gameOn,worklet:workletRunning(),sequence:structuredClone(transport.sequence)}),
 });
}
reportStartupFailures($('startupPartsStatus'),guard.failed());
startSid();
}
