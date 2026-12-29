import {exportJsonFile} from './export-file.js?v=__BUILD_ID__';
import {formatSidDiagnosticReport} from './sid-event-log.js?v=__BUILD_ID__';
import {formatStudioTraceReport} from './studio-trace-log.js?v=__BUILD_ID__';
import {formatDiagnosticActivityText} from './diagnostics-format.js?v=__BUILD_ID__';
import {sendDiagnosticsMail,describeSendError,DIAGNOSTICS_MAIL_ENDPOINT} from './diagnostics-mail.js?v=__BUILD_ID__';

const EDITOR_TABS=['voice','play','drum','fx','lab'];

function setWorkspaceTab($,name,options={}){
 const workspace=$('workspace');
 if(!workspace)return;
 workspace.dataset.tab=name;
 const tabButtons={voice:'tabVoice',play:'tabPlay',drum:'tabDrum',fx:'tabFx',lab:'tabLab'};
 for(const [tabName,id] of Object.entries(tabButtons))
  $(id)?.setAttribute('aria-selected',String(name===tabName));
 for(const panel of workspace.querySelectorAll(':scope > [role="tabpanel"]')){
  if(name==='diag'){
   panel.hidden=panel.id!=='diagPanel';
   continue;
  }
  if(panel.id==='diagPanel'){panel.hidden=true;continue}
  panel.hidden=panel.getAttribute('aria-labelledby')!==tabButtons[name];
 }
 options.onChange?.(name);
}

function buildBundle(studioTrace,sidEventLog,getReportContext){
 const environment=getReportContext?.()??{};
 return JSON.stringify({
  studioTrace:JSON.parse(formatStudioTraceReport(studioTrace.snapshot(),environment)),
  noteEvents:sidEventLog.enabled?JSON.parse(formatSidDiagnosticReport(sidEventLog,environment)):null
 },null,2);
}

function downloadText(filename,text){
 const link=document.createElement('a');
 link.rel='noopener';
 // In the page while it is clicked: the iPad app catches downloads on the document (platform/ipad-save.js).
 document.body.append(link);
 exportJsonFile({text,filename,anchor:link});
 link.remove();
}

export function mountDiagnosticsPanel({getDevice=()=>null,
 $,studioTrace,sidEventLog,getReportContext,renderAudioTimingReport,
 mailEndpoint=DIAGNOSTICS_MAIL_ENDPOINT,fetchImpl
}={}){
 if(!$||!studioTrace||!sidEventLog)throw new TypeError('mountDiagnosticsPanel requires $, studioTrace, and sidEventLog');
 const panel=$('diagPanel');
 if(!panel)return {refresh:()=>{},isVisible:()=>false};
 const activityView=$('diagnosticsActivityView');
 const timingView=$('diagnosticsTimingView');
 const status=$('diagnosticsStatus');
 let returnTab='voice';
 let tailTimer=null;
 function isVisible(){return $('workspace')?.dataset.tab==='diag'}
 function refresh(){
  const activityText=formatDiagnosticActivityText(studioTrace.snapshot(),sidEventLog.snapshot());
  if(activityView)activityView.textContent=activityText;
  renderAudioTimingReport?.();
  if(timingView&&$('audioTimingSummary'))timingView.textContent=$('audioTimingSummary').textContent;
 }
 function openPanel(){
  // Which device this is, on every view (iPad Safari reports itself as a Mac).
  const device=$('diagnosticsDevice');
  if(device){const text=getDevice();device.textContent=text?'Device: '+text:'';device.hidden=!text}
  const workspace=$('workspace');
  const current=workspace?.dataset.tab;
  if(current&&EDITOR_TABS.includes(current))returnTab=current;
  if($('diagnosticsNoteLogging')&&!$('sidEventLogging').checked){
   $('diagnosticsNoteLogging').checked=true;
   syncNoteLogging();
  }else if($('diagnosticsNoteLogging')&&$('sidEventLogging'))
   $('diagnosticsNoteLogging').checked=$('sidEventLogging').checked;
  refresh();
  setWorkspaceTab($,'diag');
  if(tailTimer)clearInterval(tailTimer);
  tailTimer=setInterval(()=>{if(isVisible())refresh()},500);
  panel.scrollTop=0;
 }
 function closePanel(){
  if(tailTimer){clearInterval(tailTimer);tailTimer=null}
  const tab=EDITOR_TABS.includes(returnTab)?returnTab:'voice';
  setWorkspaceTab($,tab);
  if(status)status.textContent='';
 }
 // The log views: one big screen shows one of them at a time.
 const VIEWS={activity:['diagnosticsShowActivity','diagnosticsActivityView'],timing:['diagnosticsShowTiming','diagnosticsTimingView'],
  measurement:['diagnosticsShowMeasurement','outputDiagnosticReport'],fx:['diagnosticsShowFxCost','fxProbeReport']};
 function showView(name){
  if(!VIEWS[name])return;
  for(const [key,[buttonId,viewId]] of Object.entries(VIEWS)){
   const view=$(viewId);
   if(view)view.hidden=key!==name;
   $(buttonId)?.setAttribute('aria-pressed',String(key===name));
  }
 }
 for(const [key,[buttonId]] of Object.entries(VIEWS))$(buttonId)?.addEventListener('click',()=>showView(key));
 // A measurement shows its report in the big screen.
 $('outputDiagnosticMeasure')?.addEventListener('click',()=>showView('measurement'));
 $('fxProbeRun')?.addEventListener('click',()=>showView('fx'));
 $('fxProbeLive')?.addEventListener('click',()=>showView('fx'));
 $('diagnosticsOpen')?.addEventListener('click',openPanel);
 $('diagnosticsBack')?.addEventListener('click',closePanel);
 const syncNoteLogging=()=>{
  const on=$('diagnosticsNoteLogging')?.checked;
  if($('sidEventLogging'))$('sidEventLogging').checked=on;
  $('sidEventLogging')?.dispatchEvent(new Event('change',{bubbles:true}));
 };
 $('diagnosticsNoteLogging')?.addEventListener('change',syncNoteLogging);
 $('diagnosticsClearTrace')?.addEventListener('click',()=>{
  studioTrace.clear();
  refresh();
  if(status)status.textContent='Studio trace cleared.';
 });
 $('diagnosticsClearAll')?.addEventListener('click',()=>{
  studioTrace.clear();
  $('sidClearLog')?.click();
  refresh();
  if(status)status.textContent='Studio trace and note log cleared.';
 });
 $('diagnosticsCopy')?.addEventListener('click',async()=>{
  refresh();
  const report=buildBundle(studioTrace,sidEventLog,getReportContext);
  try{
   await navigator.clipboard.writeText(report);
   if(status)status.textContent='Diagnostic bundle copied.';
  }catch{
   const field=$('diagnosticsCopyFallback');
   if(field){field.value=report;field.hidden=false;field.focus();field.select()}
   if(status)status.textContent='Select and copy the report field below.';
  }
 });
 $('diagnosticsDownload')?.addEventListener('click',()=>{
  refresh();
  const stamp=new Date().toISOString().replace(/\.\d{3}Z$/,'Z').replace(/:/g,'-');
  downloadText(`project6581-diagnostics-${stamp}.json`,buildBundle(studioTrace,sidEventLog,getReportContext));
  if(status)status.textContent='Diagnostic bundle ready.';
 });
 // Send to support: asks what went wrong, then emails the same bundle that Download log saves.
 const sendDialog=$('diagnosticsSendDialog');
 const sendMessage=$('diagnosticsSendMessage');
 const sendReplyTo=$('diagnosticsSendReplyTo');
 const sendStatus=$('diagnosticsSendStatus');
 const sendConfirm=$('diagnosticsSendConfirm');
 let sending=false;
 $('diagnosticsSend')?.addEventListener('click',()=>{
  if(sendStatus)sendStatus.textContent='';
  sendDialog?.showModal?.();
  sendMessage?.focus();
 });
 $('diagnosticsSendCancel')?.addEventListener('click',()=>{if(!sending)sendDialog?.close()});
 $('diagnosticsSendForm')?.addEventListener('submit',async event=>{
  event.preventDefault();
  if(sending)return;
  if(!sendMessage?.value.trim()){
   if(sendStatus)sendStatus.textContent=describeSendError('message-required');
   sendMessage?.focus();
   return;
  }
  sending=true;
  if(sendConfirm)sendConfirm.disabled=true;
  if(sendStatus)sendStatus.textContent='Sending…';
  refresh();
  let bundle=null,result;
  try{bundle=buildBundle(studioTrace,sidEventLog,getReportContext)}catch(error){
   result={ok:false,error:'bundle-build',status:null,detail:String(error?.message??error).slice(0,200)};
  }
  if(bundle!==null)result=await sendDiagnosticsMail({
   message:sendMessage.value,replyTo:sendReplyTo?.value??'',bundle,
   endpoint:mailEndpoint,...(fetchImpl?{fetchImpl}:{})
  });
  // The send outcome goes in the studio trace, so a failure shows in Activity and in the next bundle.
  studioTrace.add(result.ok?'support-send':'support-send-failed',
   {...(result.ok?{}:{error:result.error}),status:result.status,detail:result.detail,bundleChars:bundle?.length??null});
  refresh();
  sending=false;
  if(sendConfirm)sendConfirm.disabled=false;
  if(result.ok){
   sendMessage.value='';
   if(sendStatus)sendStatus.textContent='';
   sendDialog?.close();
   if(status)status.textContent='Diagnostic bundle sent to support.';
  }else if(sendStatus)sendStatus.textContent=describeSendError(result.error);
 });
 // Main editor tabs exit diagnostics without leaving a stale data-tab value.
 for(const id of ['tabVoice','tabPlay','tabDrum','tabFx','tabLab'])
  $(id)?.addEventListener('click',()=>{if(isVisible())if(status)status.textContent=''});
 return {refresh,showView,isVisible:()=>isVisible(),afterNoteEvent:()=>{if(isVisible())refresh()}};
}