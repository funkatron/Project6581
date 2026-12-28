/**
 * A stand-in for the arps on the audio thread, for performance-play.js: records what the page
 * asks as {action, …, at}. reason(): why it cannot play (worklet-clock.js), or null.
 */
export function fakeArpWorklet(clock,{reason=()=>null}={}){
 const posted=[];
 let run=0;
 const post=(action,message={})=>posted.push({action,...message,at:clock.now()});
 return {posted,
  runs:()=>posted.filter(message=>message.action==='run'),
  syncs:()=>posted.filter(message=>message.action==='sync'),
  currentRun:()=>run,
  workletGenerators:{leadMs:50,unavailable:reason,run(options){post('run',options);return ++run},
   sync:message=>post('sync',message),stop:()=>post('stop'),
   // The stand-in's audio clock is the test's clock, with one frame per millisecond.
   pageTimeOf:frame=>frame}
 };
}
