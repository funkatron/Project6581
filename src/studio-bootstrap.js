import {deviceInfo} from './device-info.js?v=__BUILD_ID__';
import {startSidStudio} from './sid-studio.js?v=__BUILD_ID__';
import {createLoadingSheet} from './loading-sheet.js?v=__BUILD_ID__';
import {readThreadedRender} from './threaded-render-pref.js?v=__BUILD_ID__';
import {resetControlsToMarkup} from './form-defaults.js?v=__BUILD_ID__';
import {ui2GalleryRequested} from './ui-version.js?v=__BUILD_ID__';
import {createStudioTraceLog,formatStudioTraceReport} from './studio-trace-log.js?v=__BUILD_ID__';
import {createElementLookup,createStartupGuard,describeStartupError,mountInOrder,offerStartupDiagnostics,reportStartupFailures,watchUncaughtErrors} from './startup-guard.js?v=__BUILD_ID__';
import {testHooksEnabled} from './studio-test-hooks.js?v=__BUILD_ID__';
import {mountPreferencesDialog} from './studio-preferences-ui.js?v=__BUILD_ID__';
import {mountLabPref} from './lab-pref.js?v=__BUILD_ID__';
import {mountThemePref} from './ui-theme.js?v=__BUILD_ID__';
import {installIpadSaving} from './platform/ipad-save.js?v=__BUILD_ID__';
import {installIpadMidi} from './platform/ipad-midi.js?v=__BUILD_ID__';
import {installIpadBackup} from './platform/ipad-backup.js?v=__BUILD_ID__';

export function bootSidStudio(){
 // The trace exists before anything starts, so a failure anywhere (startup, a page module,
 // a later uncaught error) shows in Prefs → Diagnostics.
 const studioTrace=createStudioTraceLog();
 // First of all: the sheet covers the page until the interface and the sound engine are ready.
 const loadingSheet=createLoadingSheet({
  dialog:document.getElementById('loadingSheet'),
  trace:(type,details)=>studioTrace.add(type,details),
  reducedMotion:()=>matchMedia('(prefers-reduced-motion: reduce)').matches,
 });
 loadingSheet.begin({reason:'page-load',threaded:readThreadedRender().enabled});
 // iPad app only: download links save through the share sheet. Installed before any UI mounts.
 installIpadSaving();
 // iPad app only: Web MIDI on the native Core MIDI plugin. Installed before the MIDI panel and
 // the UI v2 shell look for navigator.requestMIDIAccess.
 installIpadMidi();
 // iPad app only: saved sounds are put back from the backup file if iPadOS cleared storage. The
 // studio reads storage as it starts, so it waits for that. Elsewhere it starts at once.
 const restoring=installIpadBackup();
 if(restoring)return restoring.then(()=>startStudio({studioTrace,loadingSheet}));
 return startStudio({studioTrace,loadingSheet});
}

function startStudio({studioTrace,loadingSheet}){
 const trace=(type,details)=>studioTrace.add(type,details);
 watchUncaughtErrors(window,trace);
 // Tests only: ?testHooks=1&failStartupPart=help makes that part fail on purpose.
 const failPart=testHooksEnabled()?new URLSearchParams(location.search).get('failStartupPart'):null;
 const guard=createStartupGuard({trace,failPart});
 const $=createElementLookup(document);
 try{
  resetControlsToMarkup(document);
  // Before the studio, so that it can be changed even if the studio fails to start.
  mountThemePref($);
  startSidStudio({studioTrace,guard,$,loadingSheet});
  // After the tabs: turning Lab off while it is open goes to SYNTH.
  guard.part('Lab setting',()=>mountLabPref($));
 }
 catch(error){
  loadingSheet.finish({ok:false});
  document.getElementById('sidSpinner').hidden=true;
  const detail=describeStartupError(error,$.lastMissing());
  trace('startup-failed',{message:detail,stack:error?.stack});
  document.getElementById('sidEngineStatus').textContent='SID failed to start: '+detail;
  // The status line is in Prefs (UI v2), so Prefs must open even though the studio did not start.
  mountPreferencesDialog(id=>document.getElementById(id));
  // Diagnostics never mounted, so offer the trace here, to send from the iPad.
  offerStartupDiagnostics({
   button:document.getElementById('startupCopyDiagnostics'),
   field:document.getElementById('startupDiagnosticsReport'),
   clipboard:navigator.clipboard,
   getReport:()=>formatStudioTraceReport(studioTrace.snapshot(),{
    build:document.getElementById('buildInfo')?.textContent,browser:navigator.userAgent,device:deviceInfo(),route:location.pathname,
   }),
  });
 }
 // Each UI v2 module mounts on its own: one that fails leaves the others (and the v1 controls
 // underneath it) working.
 const parts=[
  ['UI v2 shell',()=>import('./ui2/shell.js?v=__BUILD_ID__').then(module=>module.mountUi2Shell(document))],
  ['SYNTH page',()=>import('./ui2/page-synth.js?v=__BUILD_ID__').then(module=>module.mountSynthPage(document))],
  ['SEQ page',()=>import('./ui2/page-seq.js?v=__BUILD_ID__').then(module=>module.mountSeqPage(document))],
  ['DRUMS page',()=>import('./ui2/page-drums.js?v=__BUILD_ID__').then(module=>module.mountDrumsPage(document))],
  ['Drum pads',()=>import('./ui2/drum-pads.js?v=__BUILD_ID__').then(module=>module.mountDrumPads({doc:document,win:window}))],
  ['FX page',()=>import('./ui2/page-fx.js?v=__BUILD_ID__').then(module=>module.mountFxPage(document))],
 ];
 if(ui2GalleryRequested())
  parts.push(['UI v2 gallery',()=>import('./ui2/gallery.js?v=__BUILD_ID__').then(module=>module.mountUi2Gallery(document))]);
 mountInOrder(guard,parts)
  .then(()=>reportStartupFailures(document.getElementById('startupPartsStatus'),guard.failed()))
  .finally(()=>loadingSheet.interfaceReady());
}
