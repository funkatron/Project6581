// A stalled browser close must not keep the loading UI pending forever.
// Callers must retain an unclosed context and refuse to create another one.
const closing=new WeakMap();
// WebKit 26.0 can crash the page when a context closes while its AudioWorklet thread is inside a
// render block: about one engine restart in six (2026-12-28). WebKit 26.4 and later do not.
// Neither disconnect() nor a finished suspend() waits for that block, so this does: 50 ms is
// several blocks, also at the iPad's 512-frame buffer. Callers disconnect their nodes first.
export const RENDER_SETTLE_MS=50;
export function closeSidContext(context,timeoutMs=2000){
  if(closing.has(context))return closing.get(context);
  if(context.state==='closed')return Promise.resolve();
  const result=(async()=>{
    await new Promise(resolve=>setTimeout(resolve,RENDER_SETTLE_MS));
    let timer;
    try{
      await Promise.race([
        context.close(),
        new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Audio context cleanup timed out; reload before retrying')),timeoutMs)})
      ]);
      if(context.state!=='closed')throw new Error('Audio context did not close; reload before retrying');
    }finally{clearTimeout(timer)}
  })();
  closing.set(context,result);
  return result;
}
