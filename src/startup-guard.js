// Startup safety net (agents/startup-errors-plan.md). An optional part of the studio that throws
// while starting is turned off on its own: the failure goes in the studio trace and the rest of
// the studio keeps starting. Core parts (engines, transport, audio) are not guarded.

function errorMessage(error){
 if(error&&error.message)return String(error.message);
 if(error!=null)return String(error);
 return 'unknown error';
}

/** "Drum kit library" → "drum-kit-library": the form ?failStartupPart= takes. */
export function partSlug(name){
 return String(name).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
}

/**
 * part(name, fn, stub) runs fn and returns its result; if fn throws it returns stub instead.
 * partAsync(name, fn) does the same for a promise and resolves to undefined on failure.
 * failed() lists the parts that failed, oldest first.
 * failPart (a partSlug, for tests only) makes that part fail on purpose.
 */
export function createStartupGuard({trace=()=>{},failPart=null}={}){
 const failures=[];
 const breakOnPurpose=name=>{
  if(failPart&&partSlug(name)===failPart)throw new Error('failed on purpose (failStartupPart)');
 };
 const record=(name,error)=>{
  const message=errorMessage(error);
  failures.push({part:name,message});
  try{trace('startup-part-failed',{part:name,message})}
  catch{/* the trace must never turn a contained failure into a fatal one */}
 };
 return {
  part(name,fn,stub){
   try{breakOnPurpose(name);return fn()}
   catch(error){record(name,error);return stub}
  },
  async partAsync(name,fn){
   try{breakOnPurpose(name);return await fn()}
   catch(error){record(name,error);return undefined}
  },
  failed:()=>failures.map(failure=>({...failure})),
 };
}

/** Runs each [name, mount] in order; one that fails does not stop the ones after it. */
export async function mountInOrder(guard,parts){
 for(const [name,mount] of parts)await guard.partAsync(name,mount);
}

/** Records errors nothing else caught (after startup too) in the trace. It only logs. */
export function watchUncaughtErrors(target,trace){
 const add=(type,details)=>{
  try{trace(type,details)}
  catch{/* never throw from an error handler */}
 };
 target.addEventListener('error',event=>{
  add('uncaught-error',{message:errorMessage(event.error??event.message),
   source:event.filename||undefined,line:event.lineno||undefined});
 });
 target.addEventListener('unhandledrejection',event=>{
  add('uncaught-error',{message:errorMessage(event.reason),source:'promise'});
 });
}

/**
 * Shows which parts failed in the status line under the engine status (Prefs), or hides it when
 * none did. The UI v2 shell lights the Prefs button while it shows.
 */
export function reportStartupFailures(element,failures){
 if(!element)return;
 const names=[...new Set(failures.map(failure=>failure.part))];
 element.hidden=names.length===0;
 element.textContent=names.length
  ?'Some parts didn\'t start: '+names.join(', ')+'. The rest of the studio works; Diagnostics has the details.'
  :'';
}

/**
 * When the studio cannot start: shows the Copy diagnostics button, which copies getReport() to
 * the clipboard, or shows it in field, selected, where the clipboard is refused (iPad, file URL).
 */
export function offerStartupDiagnostics({button,field,getReport,clipboard}){
 if(!button)return;
 button.hidden=false;
 button.addEventListener('click',async()=>{
  const report=getReport();
  try{
   await clipboard.writeText(report);
   button.textContent='Diagnostics copied';
  }catch{
   if(!field)return;
   field.value=report;
   field.hidden=false;
   field.focus();
   field.select();
  }
 });
}

/**
 * getElementById that remembers the last id it did not find. Startup reads about 175 elements
 * with no check, so a missing one throws "Cannot read properties of null"; the fatal message then
 * names the element (describeStartupError). lastMissing() is null while every lookup succeeded.
 */
export function createElementLookup(doc){
 let lastMissing=null;
 const $=id=>{
  const element=doc.getElementById(id);
  if(!element)lastMissing=id;
  return element;
 };
 $.lastMissing=()=>lastMissing;
 return $;
}

/** The fatal startup message: the error, plus the last missing element when null was read. */
export function describeStartupError(error,lastMissing=null){
 let detail='unknown error';
 if(error&&error.message)detail=String(error.message);
 else if(error!=null)detail=String(error);
 if(lastMissing&&error instanceof TypeError&&/null|undefined/.test(detail))
  detail+=' (last missing element: #'+lastMissing+')';
 return detail;
}
