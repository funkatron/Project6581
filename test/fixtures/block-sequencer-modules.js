// For Playwright's addInitScript({path}): the sequencer modules do not load in the AudioWorklet, so
// the page's own timer plays the drums, and the arps cannot play. Playwright's route().abort() is not enough: Chrome does not
// pass worklet modules through it. (Node's test runner also loads this file; it has no AudioWorklet.)
{
 const worklet=globalThis.AudioWorklet?.prototype;
 if(worklet){
  const addModule=worklet.addModule;
  worklet.addModule=function(url,options){
   if(String(url).includes('sequencer-worklet-modules'))return Promise.reject(new Error('blocked by the test'));
   return addModule.call(this,url,options);
  };
 }
}
