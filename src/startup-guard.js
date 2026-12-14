// Startup safety net (agents/startup-errors-plan.md). An optional part of the studio that throws
// while starting is turned off on its own: the failure goes in the studio trace and the rest of
// the studio keeps starting. Core parts (engines, transport, audio) are not guarded.

function errorMessage(error){
 if(error&&error.message)return String(error.message);
 if(error!=null)return String(error);
 return 'unknown error';
}

/**
 * part(name, fn, stub) runs fn and returns its result; if fn throws it returns stub instead.
 * partAsync(name, fn) does the same for a promise and resolves to undefined on failure.
 * failed() lists the parts that failed, oldest first.
 */
export function createStartupGuard({trace=()=>{}}={}){
 const failures=[];
 const record=(name,error)=>{
  const message=errorMessage(error);
  failures.push({part:name,message});
  try{trace('startup-part-failed',{part:name,message})}
  catch{/* the trace must never turn a contained failure into a fatal one */}
 };
 return {
  part(name,fn,stub){
   try{return fn()}
   catch(error){record(name,error);return stub}
  },
  async partAsync(name,fn){
   try{return await fn()}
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
