import {startSidStudio} from './sid-studio.js?v=0.160.0+20261218T033718707Z';
import {resetControlsToMarkup} from './form-defaults.js?v=0.160.0+20261218T033718707Z';
import {ui2GalleryRequested} from './ui-version.js?v=0.160.0+20261218T033718707Z';
import {createStudioTraceLog,formatStudioTraceReport} from './studio-trace-log.js?v=0.160.0+20261218T033718707Z';
import {createElementLookup,createStartupGuard,describeStartupError,mountInOrder,offerStartupDiagnostics,reportStartupFailures,watchUncaughtErrors} from './startup-guard.js?v=0.160.0+20261218T033718707Z';
import {testHooksEnabled} from './studio-test-hooks.js?v=0.160.0+20261218T033718707Z';
import {mountPreferencesDialog} from './studio-preferences-ui.js?v=0.160.0+20261218T033718707Z';

export function bootSidStudio(){
 // The trace exists before anything starts, so a failure anywhere (startup, a page module,
 // a later uncaught error) shows in Prefs → Diagnostics.
 const studioTrace=createStudioTraceLog();
 const trace=(type,details)=>studioTrace.add(type,details);
 watchUncaughtErrors(window,trace);
 // Tests only: ?testHooks=1&failStartupPart=help makes that part fail on purpose.
 const failPart=testHooksEnabled()?new URLSearchParams(location.search).get('failStartupPart'):null;
 const guard=createStartupGuard({trace,failPart});
 const $=createElementLookup(document);
 try{
  resetControlsToMarkup(document);
  startSidStudio({studioTrace,guard,$});
 }
 catch(error){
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
    build:document.getElementById('buildInfo')?.textContent,browser:navigator.userAgent,route:location.pathname,
   }),
  });
 }
 // Each UI v2 module mounts on its own: one that fails leaves the others (and the v1 controls
 // underneath it) working.
 const parts=[
  ['UI v2 shell',()=>import('./ui2/shell.js?v=0.160.0+20261218T033718707Z').then(module=>module.mountUi2Shell(document))],
  ['SYNTH page',()=>import('./ui2/page-synth.js?v=0.160.0+20261218T033718707Z').then(module=>module.mountSynthPage(document))],
  ['SEQ page',()=>import('./ui2/page-seq.js?v=0.160.0+20261218T033718707Z').then(module=>module.mountSeqPage(document))],
  ['DRUMS page',()=>import('./ui2/page-drums.js?v=0.160.0+20261218T033718707Z').then(module=>module.mountDrumsPage(document))],
  ['Drum pads',()=>import('./ui2/drum-pads.js?v=0.160.0+20261218T033718707Z').then(module=>module.mountDrumPads({doc:document,win:window}))],
  ['FX page',()=>import('./ui2/page-fx.js?v=0.160.0+20261218T033718707Z').then(module=>module.mountFxPage(document))],
 ];
 if(ui2GalleryRequested())
  parts.push(['UI v2 gallery',()=>import('./ui2/gallery.js?v=0.160.0+20261218T033718707Z').then(module=>module.mountUi2Gallery(document))]);
 mountInOrder(guard,parts)
  .then(()=>reportStartupFailures(document.getElementById('startupPartsStatus'),guard.failed()));
}
