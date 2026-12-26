// Always-on, local-only log of studio lifecycle events (allocation, panic, presets) and compact notes.
// Separate from the opt-in note/register event log in sid-event-log.js.

/** Lines that come with every note or drum hit. They have a ring of their own, so playing does not push the events out. */
export const NOTE_TRACE_TYPES=new Set(['note-on','note-off','note-skipped','drum-bus-apply']);

/** The newest `capacity` entries, oldest first. */
function createRing(capacity){
 if(!Number.isInteger(capacity)||capacity<1)throw new RangeError('Invalid trace capacity');
 const entries=new Array(capacity);
 let count=0,cursor=0,overwritten=0;
 return {
  capacity,
  add(entry){
   entries[cursor]=entry;
   cursor=(cursor+1)%capacity;
   if(count<capacity)count++;else overwritten++;
  },
  clear(){entries.fill(undefined);count=0;cursor=0;overwritten=0},
  list:()=>Array.from({length:count},(_,i)=>entries[(cursor-count+i+capacity)%capacity]),
  get overwritten(){return overwritten}
 };
}

/**
 * `capacity` is how many events it keeps, `noteCapacity` how many note lines. snapshot() has both in the
 * order they were added; `overwritten` counts every line dropped, `overwrittenEvents` those that were events.
 */
export function createStudioTraceLog({capacity=1024,noteCapacity=512,now=()=>performance.now()}={}){
 const events=createRing(capacity),notes=createRing(noteCapacity);
 let added=0;
 return {
  add(type,details={}){(NOTE_TRACE_TYPES.has(type)?notes:events).add({order:added++,entry:{type,atMs:now(),...details}})},
  clear(){events.clear();notes.clear()},
  snapshot(){
   const entries=[...events.list(),...notes.list()].sort((a,b)=>a.order-b.order).map(line=>line.entry);
   return {capacity,noteCapacity,overwritten:events.overwritten+notes.overwritten,overwrittenEvents:events.overwritten,entries};
  }
 };
}

function formatTraceDetail(details){
 const skip=new Set(['type','atMs']);
 const parts=[];
 for(const [key,value] of Object.entries(details)){
  if(skip.has(key))continue;
  if(value==null)continue;
  if(typeof value==='object')parts.push(key+'='+JSON.stringify(value));
  else parts.push(key+'='+String(value));
 }
 return parts.join(' · ');
}

export function formatStudioTraceText(snapshot,{headerLines=[],newestFirst=false,maxLines=Infinity}={}){
 const lines=[...headerLines];
 if(snapshot.overwritten)lines.push('('+snapshot.overwritten+' earlier trace lines dropped)');
 const shown=snapshot.entries.slice(Math.max(0,snapshot.entries.length-maxLines));
 if(shown.length<snapshot.entries.length)lines.push('('+(snapshot.entries.length-shown.length)+' earlier trace lines are in the bundle)');
 const entries=newestFirst?shown.reverse():shown;
 for(const entry of entries){
  const ms=Number.isFinite(entry.atMs)?entry.atMs.toFixed(1):'?';
  const detail=formatTraceDetail(entry);
  lines.push(ms+' ms · '+entry.type+(detail?': '+detail:''));
 }
 if(!snapshot.entries.length)lines.push('No studio trace lines yet.');
 return lines.join('\n');
}

export function formatStudioTraceReport(snapshot,environment){
 return JSON.stringify({schemaVersion:1,kind:'studio-trace',
  notice:'Always-on local studio trace (includes compact note lines). Full register detail lives in noteEvents when logging is enabled.',
  environment,trace:snapshot},null,2);
}